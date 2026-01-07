import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly sesClient?: SESClient;
  private readonly sourceEmail?: string;
  private readonly frontendUrl: string;
  private readonly sesEnabled: boolean;
  private readonly sesMissing: string[];

  constructor(private readonly config: ConfigService) {
    this.frontendUrl = (
      this.config.get<string>('FRONTEND_URL') ?? 'http://192.168.1.13:3000'
    ).replace(/\/$/, '');
    this.sourceEmail =
      this.config.get<string>('SES_SOURCE_EMAIL') ??
      this.config.get<string>('SES_FROM_ADDRESS') ??
      this.config.get<string>('AWS_SES_SOURCE_EMAIL');
    const region =
      this.config.get<string>('AWS_REGION') ??
      this.config.get<string>('AWS_SES_REGION');
    const accessKey =
      this.config.get<string>('AWS_ACCESS_KEY_ID') ??
      this.config.get<string>('AWS_SES_ACCESS_KEY_ID') ??
      this.config.get<string>('SES_ACCESS_KEY_ID');
    const secretKey =
      this.config.get<string>('AWS_SECRET_ACCESS_KEY') ??
      this.config.get<string>('AWS_SES_SECRET_ACCESS_KEY') ??
      this.config.get<string>('SES_SECRET_ACCESS_KEY');

    const missing: string[] = [];
    if (!region) missing.push('AWS_REGION/AWS_SES_REGION');
    if (!accessKey) missing.push('AWS_ACCESS_KEY_ID/AWS_SES_ACCESS_KEY_ID');
    if (!secretKey)
      missing.push('AWS_SECRET_ACCESS_KEY/AWS_SES_SECRET_ACCESS_KEY');
    if (!this.sourceEmail)
      missing.push('SES_SOURCE_EMAIL/SES_FROM_ADDRESS/AWS_SES_SOURCE_EMAIL');
    this.sesMissing = missing;
    this.sesEnabled = Boolean(
      region && accessKey && secretKey && this.sourceEmail,
    );

    if (this.sesEnabled) {
      this.sesClient = new SESClient({
        region: region!,
        credentials: {
          accessKeyId: accessKey!,
          secretAccessKey: secretKey!,
        },
      });
    } else {
      const detail = this.sesMissing.length
        ? `Missing: ${this.sesMissing.join(', ')}. `
        : '';
      this.logger.warn(
        `${detail}AWS SES is not configured. Assignment notifications will be logged instead of sent.`,
      );
    }
  }

  async sendAssignmentNotification(options: {
    to: string;
    mandateId: string;
    subject?: string;
    summary?: string;
    ctaLabel?: string;
    ctaPath?: string;
    ctaUrl?: string;
  }) {
    const subject = options.subject ?? 'New mandate assigned to you';
    const summary =
      options.summary ??
      `Mandate ${options.mandateId} has been routed to your SMA review queue.`;
    const ctaLabel = options.ctaLabel ?? 'Open SMA workspace';
    const ctaUrl =
      options.ctaUrl ??
      (options.ctaPath
        ? `${this.frontendUrl}${
            options.ctaPath.startsWith('/')
              ? options.ctaPath
              : `/${options.ctaPath}`
          }`
        : `${this.frontendUrl}/sma`);
    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif; color:#111827;">
        <p>${summary}</p>
        <a
          href="${ctaUrl}"
          style="display:inline-flex; padding:12px 20px; border-radius:8px; background:#111827; color:#ffffff; text-decoration:none; font-weight:600;"
        >
          ${ctaLabel}
        </a>
      </div>
    `;
    const textBody = `${summary}\n\n${ctaLabel}: ${ctaUrl}`;

    await this.deliverEmail({
      to: options.to,
      subject,
      htmlBody,
      textBody,
      logContext: 'Assignment email',
    });
  }

  async sendDueDateReminder(options: {
    to: string;
    mandateId: string;
    subject?: string;
    summary?: string;
    dueDateLabel?: string;
    hoursRemaining?: number;
    ctaLabel?: string;
    ctaPath?: string;
    ctaUrl?: string;
  }) {
    const hoursText =
      options.hoursRemaining !== undefined
        ? `${options.hoursRemaining} hours`
        : 'soon';
    const subject =
      options.subject ?? `Mandate due in ${hoursText}`;
    const summary =
      options.summary ??
      `Mandate ${options.mandateId} is due in ${hoursText}.`;
    const dueDateLabel = options.dueDateLabel ?? 'Not provided';
    const ctaLabel = options.ctaLabel ?? 'Open workspace';
    const ctaUrl =
      options.ctaUrl ??
      (options.ctaPath
        ? `${this.frontendUrl}${
            options.ctaPath.startsWith('/')
              ? options.ctaPath
              : `/${options.ctaPath}`
          }`
        : `${this.frontendUrl}`);
    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif; color:#111827; max-width:560px;">
        <h2 style="margin:0 0 12px; font-size:18px;">Due date reminder</h2>
        <p style="margin:0 0 12px;">${summary}</p>
        <div style="background:#f9fafb; border:1px solid #e5e7eb; border-radius:8px; padding:12px; margin-bottom:16px;">
          <p style="margin:0 0 6px;"><strong>Mandate ID:</strong> ${options.mandateId}</p>
          <p style="margin:0 0 6px;"><strong>Hours remaining:</strong> ${hoursText}</p>
          <p style="margin:0;"><strong>Due date:</strong> ${dueDateLabel}</p>
        </div>
        <a
          href="${ctaUrl}"
          style="display:inline-flex; padding:12px 20px; border-radius:8px; background:#111827; color:#ffffff; text-decoration:none; font-weight:600;"
        >
          ${ctaLabel}
        </a>
      </div>
    `;
    const textBody = `Due date reminder\n\n${summary}\nMandate ID: ${options.mandateId}\nHours remaining: ${hoursText}\nDue date: ${dueDateLabel}\n${ctaLabel}: ${ctaUrl}`;

    await this.deliverEmail({
      to: options.to,
      subject,
      htmlBody,
      textBody,
      logContext: 'Due date reminder email',
    });
  }

  async sendSignupOtpCode(options: {
    to: string;
    code: string;
    purpose?: string;
    expiresAt?: Date;
  }) {
    const purpose = options.purpose ?? 'Verification';
    const subject = `${purpose} code`;
    const expiryText = options.expiresAt
      ? `This code expires at ${options.expiresAt.toLocaleString()}`
      : 'This code expires in 10 minutes.';
    const htmlBody = `
      <div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif; color:#111827;">
        <p>Your ${purpose.toLowerCase()} code is:</p>
        <p style="font-size:1.6rem; font-weight:600; letter-spacing:0.2em; margin:0.5rem 0;">${options.code}</p>
        <p>${expiryText}</p>
        <p>If you did not request this, you can ignore this email.</p>
        <p>Log in here: <a href="${this.frontendUrl}">${this.frontendUrl}</a></p>
      </div>
    `;
    const textBody = `Your ${purpose.toLowerCase()} code is ${options.code}. ${expiryText} Visit ${this.frontendUrl} to continue.`;

    await this.deliverEmail({
      to: options.to,
      subject,
      htmlBody,
      textBody,
      logContext: 'Signup OTP email',
    });
  }

  private async deliverEmail(params: {
    to: string;
    subject: string;
    htmlBody: string;
    textBody: string;
    logContext: string;
  }) {
    if (!this.sesEnabled || !this.sesClient || !this.sourceEmail) {
      this.logger.log(
        `[Email Service] (mock) ${params.logContext} To: ${params.to}, Subject: ${params.subject}`,
      );
      this.logger.log(params.textBody);
      return;
    }

    try {
      await this.sesClient.send(
        new SendEmailCommand({
          Source: this.sourceEmail,
          Destination: { ToAddresses: [params.to] },
          Message: {
            Subject: { Data: params.subject },
            Body: {
              Html: { Data: params.htmlBody },
              Text: { Data: params.textBody },
            },
          },
        }),
      );
      this.logger.log(
        `[Email Service] ${params.logContext} sent to ${params.to}`,
      );
    } catch (error) {
      const errorDetails =
        error instanceof Error
          ? error.stack ?? error.message
          : String(error);
      this.logger.error(
        `Failed to deliver email to ${params.to}`,
        errorDetails,
      );
      throw error;
    }
  }

  getFrontendUrl() {
    return this.frontendUrl;
  }

  getDeliveryMode() {
    return this.sesEnabled ? 'ses' : 'mock';
  }
}
