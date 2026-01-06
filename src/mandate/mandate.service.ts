import {
  BadRequestException,
  Injectable,
  Logger,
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
  private readonly logger = new Logger(MandateService.name);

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

  private toControlSnapshot(entity: ControlDocument) {
    const raw =
      typeof (entity as ControlDocument).toObject === 'function'
        ? (entity as ControlDocument).toObject()
        : { ...entity };
    const { _id, __v, history, ...rest } = raw;
    return {
      ...rest,
      _id: _id ? String(_id) : undefined,
    };
  }

  private summarizeControlChange(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
  ) {
    const changed = Object.keys({ ...before, ...after }).filter((key) => {
      const beforeValue = before[key];
      const afterValue = after[key];
      return JSON.stringify(beforeValue) !== JSON.stringify(afterValue);
    });
    if (!changed.length) {
      return 'No changes detected';
    }
    return `Updated: ${changed.join(', ')}`;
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
      const beforeSnapshot = this.toControlSnapshot(control);
      control.description = description;
      await control.save();
      const afterSnapshot = this.toControlSnapshot(control);
      const changeSummary = this.summarizeControlChange(
        beforeSnapshot,
        afterSnapshot,
      );
      control.history = [
        ...(control.history ?? []),
        {
          changed_at: new Date(),
          change_summary: changeSummary,
          previous: beforeSnapshot,
          next: afterSnapshot,
        },
      ];
      await control.save();
    } else {
      control = new this.controlModel({
        mandateId: id,
        description,
        isActive: true,
        history: [
          {
            changed_at: new Date(),
            change_summary: 'Created',
            previous: null,
            next: {
              mandateId: id,
              description,
              isActive: true,
            },
          },
        ],
      });
      await control.save();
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
      tests: controls.map((control) => {
        const isActive = control.isActive ?? false;
        return {
          controlId: control._id.toString(),
          isActive,
          status: isActive ? 'Active' : 'Inactive',
        };
      }),
      mandate: this.toMandate(mandate),
    };
  }

  async findControls(): Promise<Control[]> {
    const controls = await this.controlModel.find().exec();
    return controls.map((control) => this.toControl(control));
  }

  async getControlAuditHistory(controlId: string) {
    const control = await this.controlModel.findById(controlId).exec();
    if (!control) {
      throw new NotFoundException(`Control ${controlId} not found`);
    }
    const history = control.history ?? [];
    return [...history].sort((a: any, b: any) => {
      const aTime = a?.changed_at ? new Date(a.changed_at).getTime() : 0;
      const bTime = b?.changed_at ? new Date(b.changed_at).getTime() : 0;
      return bTime - aTime;
    });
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
      smaDueDate?: string;
      legalDueDate?: string;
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

    const normalizeDueDate = (value?: string) => {
      const trimmed = value?.trim();
      return trimmed ? trimmed : undefined;
    };
    const smaDueDateInput = emails.smaDueDate;
    const legalDueDateInput = emails.legalDueDate;
    const smaDueDate = normalizeDueDate(smaDueDateInput);
    const legalDueDate = normalizeDueDate(legalDueDateInput);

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

    const existing = await this.mandateModel.findById(id).exec();
    if (!existing) {
      throw new NotFoundException(`Mandate ${id} not found`);
    }
    const existingStatusMap = new Map<string, string>();
    existing.assignedSmas?.forEach((entry: any) => {
      if (typeof entry === 'string') {
        existingStatusMap.set(entry, 'Pending');
      } else if (entry?.email) {
        existingStatusMap.set(entry.email, entry.status ?? 'Pending');
      }
    });

    const [primarySma] = smaEmails;
    const assignedSmas = smaEmails.map((email) => ({
      email,
      status: existingStatusMap.get(email) ?? 'Pending',
    }));
    const update: UpdateQuery<MandateDocument> = {
      assignedSme: primarySma,
      assignedSma: primarySma,
      assignedSmas,
      assignedLegal: legalEmail,
      $unset: { legalNotificationSentAt: '' },
    };
    if (smaDueDateInput !== undefined) {
      if (smaDueDate) {
        update.smaDueDate = smaDueDate;
      } else {
        update.$unset = { ...(update.$unset ?? {}), smaDueDate: '' };
      }
      update.smaReminderHoursSent = [];
    }
    if (legalDueDateInput !== undefined) {
      if (legalDueDate) {
        update.legalDueDate = legalDueDate;
      } else {
        update.$unset = { ...(update.$unset ?? {}), legalDueDate: '' };
      }
      update.legalReminderHoursSent = [];
    }
    const mandate = await this.mandateModel
      .findByIdAndUpdate(id, update, { new: true })
      .exec();

    if (!mandate) {
      throw new NotFoundException(`Mandate ${id} not found`);
    }
    const transformed = this.toMandate(mandate);
    try {
      const formatDueDate = (value?: string) =>
        value ? ` Due date: ${value}.` : '';
      const smaDue = formatDueDate(transformed.smaDueDate);
      const legalDue = formatDueDate(transformed.legalDueDate);
      const notificationTargets = [
        ...smaEmails.map((email) =>
          this.emailService.sendAssignmentNotification({
            to: email,
            mandateId: transformed.id,
            subject: `Mandate assigned for review`,
            summary: `Mandate "${transformed.subject ?? transformed.id}" has landed in your SMA queue.${smaDue}`,
            ctaLabel: 'Open SMA workspace',
            ctaPath: '/sma',
          }),
        ),
        this.emailService.sendAssignmentNotification({
          to: legalEmail,
          mandateId: transformed.id,
          subject: 'Mandate assigned for legal review',
          summary: `Mandate "${transformed.subject ?? transformed.id}" has been assigned for legal review.${legalDue}`,
          ctaLabel: 'Open legal workspace',
          ctaPath: '/legal',
        }),
      ];
      const results = await Promise.allSettled(notificationTargets);
      const recipients = [...smaEmails, legalEmail];
      const failures = results
        .map((result, index) => {
          if (result.status === 'fulfilled') {
            return null;
          }
          const email = recipients[index];
          const reason =
            result.reason instanceof Error
              ? result.reason.message
              : String(result.reason);
          return `${email}: ${reason}`;
        })
        .filter((entry): entry is string => Boolean(entry));

      if (failures.length) {
        this.logger.warn(
          `Assignment email failures (${this.emailService.getDeliveryMode()}): ${failures.join(
            ' | ',
          )}`,
        );
      } else {
        this.logger.log(
          `Assignment emails sent (${this.emailService.getDeliveryMode()}) to ${recipients.join(
            ', ',
          )}`,
        );
      }
    } catch (error) {
      console.error('Failed to send assignment emails', error);
    }

    return transformed;
  }

  async notifySmaReviewers(
    id: string,
    options?: { smaDueDate?: string },
  ): Promise<{
    mandateId: string;
    notified: string[];
    failed: string[];
  }> {
    let mandate = await this.findMandateOrThrow(id);
    if (options && 'smaDueDate' in options) {
      const trimmed = options.smaDueDate?.trim();
      const update: UpdateQuery<MandateDocument> = trimmed
        ? { smaDueDate: trimmed, smaReminderHoursSent: [] }
        : { $unset: { smaDueDate: '' }, smaReminderHoursSent: [] };
      const updated = await this.mandateModel
        .findByIdAndUpdate(id, update, { new: true })
        .exec();
      if (updated) {
        mandate = updated;
      }
    }
    const assigned = mandate.assignedSmas ?? [];
    const smaEmails = Array.from(
      new Set(
        [
          ...assigned.map((entry: any) =>
            typeof entry === 'string' ? entry : entry.email,
          ),
          mandate.assignedSme,
          mandate.assignedSma,
        ]
          .filter((value): value is string => Boolean(value))
          .map((value) => value.trim()),
      ),
    );

    if (!smaEmails.length) {
      throw new BadRequestException('No SMA reviewers assigned');
    }

    const transformed = this.toMandate(mandate);
    const results = await Promise.allSettled(
      smaEmails.map((email) =>
        this.emailService.sendAssignmentNotification({
          to: email,
          mandateId: transformed.id,
          subject: 'Mandate assigned for review',
          summary: `Mandate "${transformed.subject ?? transformed.id}" has landed in your SMA queue.${
            transformed.smaDueDate ? ` Due date: ${transformed.smaDueDate}.` : ''
          }`,
          ctaLabel: 'Open SMA workspace',
          ctaPath: '/login',
        }),
      ),
    );

    const notified: string[] = [];
    const failed: string[] = [];
    results.forEach((result, index) => {
      const email = smaEmails[index];
      if (result.status === 'fulfilled') {
        notified.push(email);
      } else {
        failed.push(email);
      }
    });

    return { mandateId: transformed.id, notified, failed };
  }

  async notifyLegalReviewer(
    id: string,
    options?: { legalDueDate?: string },
  ): Promise<{
    mandateId: string;
    legal: string;
  }> {
    let mandate = await this.findMandateOrThrow(id);
    if (options && 'legalDueDate' in options) {
      const trimmed = options.legalDueDate?.trim();
      const update: UpdateQuery<MandateDocument> = trimmed
        ? { legalDueDate: trimmed, legalReminderHoursSent: [] }
        : { $unset: { legalDueDate: '' }, legalReminderHoursSent: [] };
      const updated = await this.mandateModel
        .findByIdAndUpdate(id, update, { new: true })
        .exec();
      if (updated) {
        mandate = updated;
      }
    }
    const legalEmail = mandate.assignedLegal?.trim();
    if (!legalEmail) {
      throw new BadRequestException('No legal reviewer assigned');
    }

    const transformed = this.toMandate(mandate);
    await this.emailService.sendAssignmentNotification({
      to: legalEmail,
      mandateId: transformed.id,
      subject: 'Mandate assigned for legal review',
      summary: `Mandate "${transformed.subject ?? transformed.id}" has been assigned for legal review.${
        transformed.legalDueDate ? ` Due date: ${transformed.legalDueDate}.` : ''
      }`,
      ctaLabel: 'Open legal workspace',
      ctaPath: '/login',
    });

    await this.mandateModel
      .findByIdAndUpdate(
        id,
        { legalNotificationSentAt: new Date() },
        { new: true },
      )
      .exec();

    return { mandateId: transformed.id, legal: legalEmail };
  }
}
