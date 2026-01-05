import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Mandate } from '../mandate/entities/mandate.entity';
import { MandateDocument } from '../mandate/schemas/mandate.schema';
import { EmailService } from '../email/email.service';
import { SmaDecisionDto } from './dto/sma-decision.dto';

@Injectable()
export class SmaService {
  constructor(
    @InjectModel('Mandate')
    private readonly mandateModel: Model<MandateDocument>,
    private readonly emailService: EmailService,
  ) {}

  async listMandates(assignedEmail?: string): Promise<Mandate[]> {
    const query = assignedEmail
      ? {
          $or: [
            { assignedSma: assignedEmail },
            { assignedSme: assignedEmail },
            { assignedSmas: assignedEmail },
          ],
        }
      : {};
    const mandates = await this.mandateModel
      .find(query)
      .sort({ createdAt: -1 })
      .exec();
    return mandates.map((doc) => this.transform(doc));
  }

  async getMandate(id: string, assignedEmail?: string): Promise<Mandate> {
    const mandate = await this.mandateModel.findById(id).exec();
    if (!mandate) {
      throw new NotFoundException(`Mandate ${id} not found`);
    }
    if (assignedEmail && !this.isAssignedTo(mandate, assignedEmail)) {
      throw new ForbiddenException('You are not assigned to this mandate.');
    }
    return this.transform(mandate);
  }

  async applyDecision(
    id: string,
    dto: SmaDecisionDto,
    assignedEmail?: string,
  ): Promise<Mandate> {
    const decisionMap: Record<
      SmaDecisionDto['decision'],
      { mandateStatus: string; smaApprovalStatus: string }
    > = {
      accept: { mandateStatus: 'Verified', smaApprovalStatus: 'Approved' },
      reject: {
        mandateStatus: 'Pending Review',
        smaApprovalStatus: 'Rejected',
      },
      review: {
        mandateStatus: 'Under Implementation',
        smaApprovalStatus: 'Pending',
      },
    };

    const changes = decisionMap[dto.decision];

    const filter: Record<string, unknown> = { _id: id };
    if (assignedEmail) {
      filter.$or = [
        { assignedSma: assignedEmail },
        { assignedSme: assignedEmail },
        { assignedSmas: assignedEmail },
      ];
    }
    const updated = await this.mandateModel
      .findOneAndUpdate(
        filter,
        {
          ...changes,
          smaNotes: dto.comment,
        },
        { new: true },
      )
      .exec();

    if (!updated) {
      if (assignedEmail) {
        throw new ForbiddenException(
          'You are not assigned to this mandate or it does not exist.',
        );
      }
      throw new NotFoundException(`Mandate ${id} not found`);
    }

    let finalMandate = updated;
    const shouldNotifyLegal =
      finalMandate.assignedLegal && !finalMandate.legalNotificationSentAt;
    if (shouldNotifyLegal) {
      try {
        await this.emailService.sendAssignmentNotification({
          to: finalMandate.assignedLegal!,
          mandateId: this.transform(finalMandate).id,
          subject: 'Mandate ready for legal review',
          summary: `Mandate "${finalMandate.subject ?? finalMandate.id}" is ready for legal review.`,
          ctaLabel: 'Open SMA workspace',
        });
        const updatedLegal = await this.mandateModel
          .findByIdAndUpdate(
            finalMandate._id,
            { legalNotificationSentAt: new Date() },
            { new: true },
          )
          .exec();
        if (updatedLegal) {
          finalMandate = updatedLegal;
        }
      } catch (error) {
        console.error('Failed to notify legal reviewer', error);
      }
    }

    return this.transform(finalMandate);
  }

  private isAssignedTo(mandate: MandateDocument, email: string): boolean {
    return (
      mandate.assignedSma === email ||
      mandate.assignedSme === email ||
      mandate.assignedSmas?.includes(email) === true
    );
  }

  private transform(entity: MandateDocument | Mandate): Mandate {
    const raw: Partial<Mandate> & { _id?: unknown; __v?: unknown } =
      typeof (entity as MandateDocument).toObject === 'function'
        ? (entity as MandateDocument).toObject()
        : { ...entity };
    const { _id, __v, ...rest } = raw;
    const baseId =
      (rest as Mandate & { id?: string }).id ??
      (_id ? String(_id) : undefined) ??
      'unknown';
    const controlIds =
      (rest as Mandate).controlIds?.map((value) => value.toString()) ?? [];
    return {
      id: baseId,
      ...rest,
      controlIds,
    } as Mandate;
  }
}
