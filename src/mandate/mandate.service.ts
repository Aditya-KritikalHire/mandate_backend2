import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, UpdateQuery } from 'mongoose';
import { CreateMandateDto } from './dto/create-mandate.dto';
import { UpdateMandateDto } from './dto/update-mandate.dto';
import { Mandate } from './entities/mandate.entity';
import { Control } from './entities/control.entity';
import { EmailService } from '../email/email.service';
import { ControlDocument } from './schemas/control.schema';
import { MandateDocument } from './schemas/mandate.schema';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { Role } from '../auth/roles.enum';
import { UsersService } from '../users/users.service';

export type WorkflowStep =
  | 'intake'
  | 'receipt'
  | 'logRequirements'
  | 'logRegulations'
  | 'reviewSME'
  | 'reviewLegal'
  | 'applicable'
  | 'documentControls'
  | 'compareControls'
  | 'controlsRepo'
  | 'updateRegulations'
  | 'updateMandate'
  | 'controlsTesting';

export interface WorkflowResult {
  message: string;
  details?: string;
  mandate?: Mandate;
  control?: Control;
  controls?: Control[];
  tests?: Array<{ controlId: string; isActive: boolean; status: string }>;
}

type SmaDecision = 'accept' | 'reject' | 'review';

@Injectable()
export class MandateService {
  constructor(
    @InjectModel('Mandate')
    private readonly mandateModel: Model<MandateDocument>,
    @InjectModel('Control')
    private readonly controlModel: Model<ControlDocument>,
    private readonly emailService: EmailService,
    private readonly usersService: UsersService,
  ) {}

  private toMandate(entity: MandateDocument): Mandate {
    const { _id, __v, ...rest } = entity.toObject();
    return {
      id: _id.toString(),
      ...rest,
      controlIds: rest.controlIds?.map((value) => value.toString()) ?? [],
    };
  }

  private toControl(entity: ControlDocument): Control {
    const { _id, ...rest } = entity.toObject();
    return { id: _id.toString(), ...rest };
  }

  private async findMandateOrThrow(id: string): Promise<MandateDocument> {
    const mandate = await this.mandateModel.findById(id).exec();
    if (!mandate) {
      throw new NotFoundException(`Mandate with id ${id} was not found`);
    }
    return mandate;
  }

  private evaluateApplicability(mandate: MandateDocument): boolean {
    const text = `${mandate.subject} ${mandate.description}`.toLowerCase();
    return /compliance|risk|regulation|control/.test(text);
  }

  async create(dto: CreateMandateDto): Promise<Mandate> {
    const created = await this.mandateModel.create({
      ...dto,
      isApplicable: false,
      smeReviewed: false,
      legalReviewed: false,
      controlIds: [],
    });
    return this.toMandate(created);
  }

  async findAll(): Promise<Mandate[]> {
    const mandates = await this.mandateModel
      .find()
      .sort({ createdAt: -1 })
      .exec();
    return mandates.map((doc) => this.toMandate(doc));
  }

  async findOne(id: string): Promise<Mandate> {
    const mandate = await this.findMandateOrThrow(id);
    return this.toMandate(mandate);
  }

  async updateMandate(id: string, dto: UpdateMandateDto): Promise<Mandate> {
    const updated = await this.mandateModel
      .findByIdAndUpdate(id, dto, { new: true })
      .exec();
    if (!updated) {
      throw new NotFoundException(`Mandate with id ${id} not found`);
    }
    return this.toMandate(updated);
  }

  async performSMEReview(id: string): Promise<WorkflowResult> {
    const mandate = await this.findMandateOrThrow(id);
    const shouldApply = this.evaluateApplicability(mandate);
    const updated = await this.mandateModel
      .findByIdAndUpdate(
        id,
        {
          smeReviewed: true,
          isApplicable: shouldApply || mandate.isApplicable,
        },
        { new: true },
      )
      .exec();
    const updatedMandate = this.toMandate(updated!);
    return {
      message: 'SME review complete.',
      details: shouldApply
        ? 'Mandate tagged as applicable to compliance controls.'
        : 'Mandate does not match the compliance keywords we are tracking.',
      mandate: updatedMandate,
    };
  }

  async performLegalReview(id: string): Promise<WorkflowResult> {
    const mandate = await this.findMandateOrThrow(id);
    const legalKeywords = /legal|statutory|policies|regulatory/;
    const text = `${mandate.subject} ${mandate.description}`.toLowerCase();
    const legalMatch = legalKeywords.test(text);
    const updated = await this.mandateModel
      .findByIdAndUpdate(
        id,
        {
          legalReviewed: true,
          isApplicable: legalMatch || mandate.isApplicable,
        },
        { new: true },
      )
      .exec();
    const updatedMandate = this.toMandate(updated!);
    return {
      message: 'Legal review logged.',
      details: legalMatch
        ? 'Legal keywords detected; mandate passed to stakeholder repository.'
        : 'Mandate did not trigger the legal keyword vector.',
      mandate: updatedMandate,
    };
  }

  async documentControls(id: string): Promise<WorkflowResult> {
    const mandate = await this.findMandateOrThrow(id);
    if (!mandate.isApplicable) {
      return {
        message: 'Controls documentation skipped.',
        details: 'Mandate is not marked as applicable yet.',
        mandate: this.toMandate(mandate),
      };
    }

    const description = `${mandate.subject} — ${mandate.description}`.slice(
      0,
      200,
    );
    let control = await this.controlModel.findOne({ mandateId: id }).exec();
    if (control) {
      control.description = description;
      await control.save();
    } else {
      control = await this.controlModel.create({
        mandateId: id,
        description,
        isActive: true,
      });
    }

    const controlId = control._id.toString();
    if (!mandate.controlIds.includes(controlId)) {
      await this.mandateModel.findByIdAndUpdate(id, {
        controlIds: Array.from(new Set([...mandate.controlIds, controlId])),
      });
    }

    return {
      message: 'Controls documented.',
      details: 'Control repository updated with latest mandate context.',
      control: this.toControl(control),
      mandate: this.toMandate(await this.findMandateOrThrow(id)),
    };
  }

  async compareControls(id: string): Promise<WorkflowResult> {
    const mandate = await this.findMandateOrThrow(id);
    const keywords = mandate.subject
      .split(/\s+/)
      .filter((token) => token.length > 3)
      .slice(0, 4);

    // Fallback regex if keywords are too generic
    const regex = keywords.length
      ? new RegExp(keywords.join('|'), 'i')
      : new RegExp(mandate.subject, 'i');

    const controls = await this.controlModel
      .find({ description: { $regex: regex } })
      .exec();

    // AI Enhancement
    let aiAnalysis = '';
    if (process.env.GEMINI_API_KEY && controls.length > 0) {
      try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

        // Compare with the best match (first one)
        const bestMatch = controls[0];
        const prompt = `You are a GRC expert. Compare the following:
Mandate Requirement: "${mandate.subject}: ${mandate.description}"
Existing Control: "${bestMatch.description}"

Analyze if the control accurately covers the mandate. 
Output a concise summary starting with "AI Accuracy Rating: <High/Medium/Low>". Then provide a short reasoning.`;

        const result = await model.generateContent(prompt);
        aiAnalysis = result.response.text();
      } catch (error) {
        console.error('AI Comparison Error:', error);
        aiAnalysis = 'AI Accuracy Rating: Failed (API or Network Error)';
      }
    }

    return {
      message: 'Control comparison complete.',
      details: `Found ${controls.length} potential matches. ${aiAnalysis ? '\n\n' + aiAnalysis : ''}`,
      mandate: this.toMandate(mandate),
      controls: controls.map((control) => this.toControl(control)),
    };
  }

  async testControls(id: string): Promise<WorkflowResult> {
    const mandate = await this.findMandateOrThrow(id);
    const controls = await this.controlModel.find({ mandateId: id }).exec();
    return {
      message: 'Control testing simulated.',
      tests: controls.map((control) => ({
        controlId: control._id.toString(),
        isActive: control.isActive,
        status: control.isActive ? 'Active' : 'Inactive',
      })),
      mandate: this.toMandate(mandate),
    };
  }

  async findControls(): Promise<Control[]> {
    const controls = await this.controlModel.find().exec();
    return controls.map((control) => this.toControl(control));
  }

  async runWorkflowStep(
    step: WorkflowStep,
    id: string,
  ): Promise<WorkflowResult> {
    switch (step) {
      case 'intake': {
        const mandate = this.toMandate(await this.findMandateOrThrow(id));
        return {
          message: 'Entity intake processed.',
          mandate,
        };
      }
      case 'receipt':
        return { message: 'Mandate receipt acknowledged.' };
      case 'logRequirements':
      case 'reviewSME':
        return this.performSMEReview(id);
      case 'logRegulations':
      case 'reviewLegal':
        return this.performLegalReview(id);
      case 'applicable': {
        const mandate = await this.findMandateOrThrow(id);
        return {
          message: 'Mandate applicability evaluated.',
          details: mandate.isApplicable
            ? 'Mandate is treated as applicable and will flow to controls.'
            : 'Mandate is tagged as not applicable for controls.',
          mandate: this.toMandate(mandate),
        };
      }
      case 'documentControls':
        return this.documentControls(id);
      case 'compareControls':
        return this.compareControls(id);
      case 'controlsRepo':
        return {
          message: 'Controls repository retrieved.',
          controls: await this.findControls(),
        };
      case 'updateRegulations':
        return {
          message: 'Regulations review repository synced.',
          mandate: this.toMandate(await this.findMandateOrThrow(id)),
        };
      case 'updateMandate':
        return {
          message: 'Mandate review repository synced.',
          mandate: this.toMandate(await this.findMandateOrThrow(id)),
        };
      case 'controlsTesting':
        return this.testControls(id);
      default:
        throw new NotFoundException(`Workflow step ${step} is not registered.`);
    }
  }
  async assignReviewers(
    id: string,
    emails: {
      sma?: string;
      smas?: string[];
      legal: string;
    },
  ): Promise<Mandate> {
    const legalEmail = emails.legal?.trim();
    const rawSmas = [
      ...(emails.smas ?? []),
      ...(emails.sma ? [emails.sma] : []),
    ];
    const smaEmails = Array.from(
      new Set(
        rawSmas
          .map((value) => value?.trim())
          .filter((value): value is string => Boolean(value)),
      ),
    );
    if (!smaEmails.length || !legalEmail) {
      throw new BadRequestException(
        'At least one SMA and a legal email are required',
      );
    }

    const [smaUsers, legalUser] = await Promise.all([
      Promise.all(smaEmails.map((email) => this.usersService.findByEmail(email))),
      this.usersService.findByEmail(legalEmail),
    ]);

    const invalidSmas = smaEmails.filter((_email, index) => {
      const user = smaUsers[index];
      return !user || user.role !== Role.SMA;
    });
    if (invalidSmas.length) {
      throw new BadRequestException(
        `Invalid SMA reviewer(s): ${invalidSmas.join(', ')}`,
      );
    }

    if (!legalUser || legalUser.role !== Role.LEGAL_RECEIVER) {
      throw new BadRequestException(
        'Selected legal reviewer is not registered or has the wrong role',
      );
    }

    const [primarySma] = smaEmails;
    const update: UpdateQuery<MandateDocument> = {
      assignedSme: primarySma,
      assignedSma: primarySma,
      assignedSmas: smaEmails,
      assignedLegal: legalEmail,
      $unset: { legalNotificationSentAt: '' },
    };
    const mandate = await this.mandateModel
      .findByIdAndUpdate(id, update, { new: true })
      .exec();

    if (!mandate) {
      throw new NotFoundException(`Mandate ${id} not found`);
    }
    const transformed = this.toMandate(mandate);
    try {
      const notifications = smaEmails.map((email) =>
        this.emailService.sendAssignmentNotification({
          to: email,
          mandateId: transformed.id,
          subject: `Mandate assigned for review`,
          summary: `Mandate "${transformed.subject ?? transformed.id}" has landed in your SMA queue.`,
          ctaLabel: 'Open SMA workspace',
        }),
      );
      await Promise.allSettled(notifications);
    } catch (error) {
      console.error('Failed to send assignment email to SMA', error);
    }

    return transformed;
  }
}
