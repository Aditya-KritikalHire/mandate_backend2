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
            { 'assignedSmas.email': assignedEmail },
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
        { 'assignedSmas.email': assignedEmail },
        { assignedSmas: assignedEmail },
      ];
    }

    const current = await this.mandateModel.findOne(filter).exec();
    if (!current) {
      if (assignedEmail) {
        throw new ForbiddenException(
          'You are not assigned to this mandate or it does not exist.',
        );
      }
      throw new NotFoundException(`Mandate ${id} not found`);
    }

    const perSmaStatus = changes.smaApprovalStatus;
    const hasAssignedSmas =
      Array.isArray(current.assignedSmas) && current.assignedSmas.length > 0;
    const hasAssignedEntry =
      assignedEmail &&
      current.assignedSmas?.some((entry: any) =>
        typeof entry === 'string' ? entry === assignedEmail : entry.email === assignedEmail,
      );

    let updated: MandateDocument = current;
    if (assignedEmail && hasAssignedSmas && hasAssignedEntry) {
      const hasLegacyEntries = current.assignedSmas?.some(
        (entry: any) => typeof entry === 'string',
      );

      if (hasLegacyEntries) {
        const normalized = (current.assignedSmas ?? []).map((entry: any) => {
          const email = typeof entry === 'string' ? entry : entry.email;
          const status =
            typeof entry === 'string' ? 'Pending' : entry.status ?? 'Pending';
          return {
            email,
            status: email === assignedEmail ? perSmaStatus : status,
          };
        });
        const next = await this.mandateModel
          .findByIdAndUpdate(
            id,
            { assignedSmas: normalized, smaNotes: dto.comment },
            { new: true },
          )
          .exec();
        if (next) {
          updated = next;
        }
      } else {
        const next = await this.mandateModel
          .findOneAndUpdate(
            { _id: id, 'assignedSmas.email': assignedEmail },
            {
              $set: {
                'assignedSmas.$.status': perSmaStatus,
                smaNotes: dto.comment,
              },
            },
            { new: true },
          )
          .exec();
        if (next) {
          updated = next;
        }
      }

      const statuses =
        updated.assignedSmas?.map((entry: any) =>
          typeof entry === 'string' ? 'Pending' : entry.status,
        ) ?? [];
      const aggregate = this.aggregateSmaStatus(statuses);
      const aggregateUpdated = await this.mandateModel
        .findByIdAndUpdate(id, aggregate, { new: true })
        .exec();
      if (aggregateUpdated) {
        updated = aggregateUpdated;
      }
    } else {
      const next = await this.mandateModel
        .findOneAndUpdate(
          filter,
          {
            ...changes,
            smaNotes: dto.comment,
          },
          { new: true },
        )
        .exec();
      if (!next) {
        throw new NotFoundException(`Mandate ${id} not found`);
      }
      updated = next;
    }

    if (!updated) {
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
          summary: `Mandate "${finalMandate.subject ?? finalMandate.id}" is ready for legal review.${
            finalMandate.legalDueDate
              ? ` Due date: ${finalMandate.legalDueDate}.`
              : ''
          }`,
          ctaLabel: 'Open legal workspace',
          ctaPath: '/legal',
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
      mandate.assignedSmas?.some((entry: any) =>
        typeof entry === 'string' ? entry === email : entry.email === email,
      ) === true
    );
  }

  private aggregateSmaStatus(statuses: string[]) {
    const normalized = statuses.filter(Boolean);
    if (!normalized.length) {
      return { mandateStatus: 'Pending Review', smaApprovalStatus: 'Pending' };
    }
    if (normalized.every((status) => status === 'Approved')) {
      return { mandateStatus: 'Verified', smaApprovalStatus: 'Approved' };
    }
    if (normalized.some((status) => status === 'Rejected')) {
      return { mandateStatus: 'Pending Review', smaApprovalStatus: 'Rejected' };
    }
    return { mandateStatus: 'Under Implementation', smaApprovalStatus: 'Pending' };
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
