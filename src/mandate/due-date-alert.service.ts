import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { MandateDocument } from './schemas/mandate.schema';
import { EmailService } from '../email/email.service';

const HOURS_IN_MS = 60 * 60 * 1000;
const DEFAULT_REMINDER_INTERVAL_HOURS = 6;
const DEFAULT_REMINDER_WINDOW_HOURS = 48;

@Injectable()
export class DueDateAlertService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DueDateAlertService.name);
  private interval?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectModel('Mandate')
    private readonly mandateModel: Model<MandateDocument>,
    private readonly emailService: EmailService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    const enabledFlag =
      this.config.get<string>('DUE_DATE_ALERT_ENABLED') ?? 'true';
    const enabled = enabledFlag.toLowerCase() !== 'false';
    if (!enabled) {
      this.logger.log('Due date alerts are disabled.');
      return;
    }

    const intervalMinutes = Number(
      this.config.get<string>('DUE_DATE_ALERT_INTERVAL_MINUTES') ?? '15',
    );
    const intervalMs = Math.max(1, intervalMinutes) * 60 * 1000;
    this.interval = setInterval(() => {
      void this.runCheck();
    }, intervalMs);
    void this.runCheck();
    this.logger.log(`Due date alert checks scheduled every ${intervalMinutes}m.`);
  }

  onModuleDestroy() {
    if (this.interval) {
      clearInterval(this.interval);
    }
  }

  private async runCheck() {
    if (this.running) return;
    this.running = true;
    try {
      this.logger.log('Running due date alert check...');
      const mandates = await this.mandateModel
        .find({
          $or: [
            { smaDueDate: { $exists: true, $nin: [null, ''] } },
            { legalDueDate: { $exists: true, $nin: [null, ''] } },
          ],
        })
        .exec();
      const now = new Date();

      this.logger.log(`Due date alert check found ${mandates.length} mandate(s).`);
      for (const mandate of mandates) {
        await this.processMandate(mandate, now);
      }
      this.logger.log('Due date alert check complete.');
    } catch (error) {
      this.logger.error('Failed to run due date alert check', error as Error);
    } finally {
      this.running = false;
    }
  }

  private async processMandate(mandate: MandateDocument, now: Date) {
    const updates: Partial<MandateDocument> = {};

    if (mandate.smaDueDate) {
      const threshold = this.getThresholdToSend(
        mandate.smaDueDate,
        now,
        mandate.smaReminderHoursSent ?? [],
      );
      if (threshold !== null) {
        this.logger.log(
          `SMA reminder ${threshold}h for mandate ${mandate._id}`,
        );
        const sent = await this.sendSmaReminder(mandate, threshold);
        if (sent) {
          updates.smaReminderHoursSent = Array.from(
            new Set([...(mandate.smaReminderHoursSent ?? []), threshold]),
          );
        }
      }
    }

    if (mandate.legalDueDate) {
      const threshold = this.getThresholdToSend(
        mandate.legalDueDate,
        now,
        mandate.legalReminderHoursSent ?? [],
      );
      if (threshold !== null) {
        this.logger.log(
          `Legal reminder ${threshold}h for mandate ${mandate._id}`,
        );
        const sent = await this.sendLegalReminder(mandate, threshold);
        if (sent) {
          updates.legalReminderHoursSent = Array.from(
            new Set([...(mandate.legalReminderHoursSent ?? []), threshold]),
          );
        }
      }
    }

    if (Object.keys(updates).length) {
      await this.mandateModel
        .findByIdAndUpdate(mandate._id, updates, { new: true })
        .exec();
      this.logger.log(`Reminder status updated for mandate ${mandate._id}`);
    }
  }

  private getThresholdToSend(
    dueDateValue: string,
    now: Date,
    sent: number[],
  ) {
    const dueDate = this.parseDueDate(dueDateValue);
    if (!dueDate) return null;
    const hoursLeft = (dueDate.getTime() - now.getTime()) / HOURS_IN_MS;
    if (hoursLeft <= 0) return null;
    const reminderInterval = this.getReminderIntervalHours();
    const reminderWindow = this.getReminderWindowHours();
    if (hoursLeft > reminderWindow) return null;
    const threshold =
      Math.ceil(hoursLeft / reminderInterval) * reminderInterval;
    if (threshold <= 0 || sent.includes(threshold)) return null;
    return threshold;
  }

  private getReminderIntervalHours() {
    const intervalValue = Number(
      this.config.get<string>('DUE_DATE_ALERT_REMINDER_INTERVAL_HOURS') ??
        DEFAULT_REMINDER_INTERVAL_HOURS,
    );
    return Math.max(1, intervalValue);
  }

  private getReminderWindowHours() {
    const windowValue = Number(
      this.config.get<string>('DUE_DATE_ALERT_WINDOW_HOURS') ??
        DEFAULT_REMINDER_WINDOW_HOURS,
    );
    return Math.max(1, windowValue);
  }

  private parseDueDate(value: string): Date | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) {
      const [, year, month, day] = isoMatch.map(Number);
      return new Date(year, month - 1, day, 23, 59, 59, 999);
    }
    const altMatch = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
    if (altMatch) {
      const [, day, month, year] = altMatch.map(Number);
      return new Date(year, month - 1, day, 23, 59, 59, 999);
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private async sendSmaReminder(
    mandate: MandateDocument,
    threshold: number,
  ): Promise<boolean> {
    const assigned = mandate.assignedSmas ?? [];
    const recipients = Array.from(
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
    if (!recipients.length) return false;

    const dueDateLabel = mandate.smaDueDate ?? 'soon';
    const subject = `Mandate due in ${threshold} hours`;
    const summary = `Mandate "${mandate.subject ?? mandate._id}" is due in ${threshold} hours.`;

    const results = await Promise.allSettled(
      recipients.map((email) =>
        this.emailService.sendDueDateReminder({
          to: email,
          mandateId: mandate._id.toString(),
          subject,
          summary,
          dueDateLabel,
          hoursRemaining: threshold,
          ctaLabel: 'Open SMA workspace',
          ctaPath: '/sma',
        }),
      ),
    );
    const failed = results.some((result) => result.status === 'rejected');
    if (failed) {
      this.logger.warn(
        `SMA due date reminder had failures for mandate ${mandate._id}`,
      );
    } else {
      this.logger.log(
        `SMA due date reminder sent to ${recipients.join(', ')}`,
      );
    }
    return !failed;
  }

  private async sendLegalReminder(
    mandate: MandateDocument,
    threshold: number,
  ): Promise<boolean> {
    const legalEmail = mandate.assignedLegal?.trim();
    if (!legalEmail) return false;

    const dueDateLabel = mandate.legalDueDate ?? 'soon';
    const subject = `Mandate due in ${threshold} hours`;
    const summary = `Mandate "${mandate.subject ?? mandate._id}" is due in ${threshold} hours.`;

    try {
      await this.emailService.sendDueDateReminder({
        to: legalEmail,
        mandateId: mandate._id.toString(),
        subject,
        summary,
        dueDateLabel,
        hoursRemaining: threshold,
        ctaLabel: 'Open legal workspace',
        ctaPath: '/legal',
      });
      this.logger.log(`Legal due date reminder sent to ${legalEmail}`);
      return true;
    } catch (error) {
      this.logger.warn(
        `Legal due date reminder failed for mandate ${mandate._id}`,
      );
      return false;
    }
  }
}
