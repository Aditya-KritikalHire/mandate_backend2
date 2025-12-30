import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThan } from 'typeorm';
import * as bcrypt from 'bcrypt';

import {
  VerificationCode,
  VerificationChannel,
  VerificationPurpose,
} from './verification-code.entity';

@Injectable()
export class VerificationService {
  constructor(
    @InjectRepository(VerificationCode)
    private repo: Repository<VerificationCode>,
  ) {}

  private generateNumericCode(length = 6) {
    // 6 digits
    const min = 10 ** (length - 1);
    const max = 10 ** length - 1;
    return String(Math.floor(min + Math.random() * (max - min)));
  }

  async createCode(params: {
    userId: string;
    channel: VerificationChannel;
    purpose: VerificationPurpose;
    ttlMinutes?: number;
  }) {
    const code = this.generateNumericCode(6);
    const codeHash = await bcrypt.hash(code, 10);

    const ttl = params.ttlMinutes ?? 10;
    const expiresAt = new Date(Date.now() + ttl * 60 * 1000);

    const record = this.repo.create({
      userId: params.userId,
      channel: params.channel,
      purpose: params.purpose,
      codeHash,
      expiresAt,
    });

    await this.repo.save(record);

    // IMPORTANT: return raw code ONLY to send via email/SMS.
    // Do NOT log it in production.
    console.log(
      `[Verification] ${params.purpose} ${params.channel} code for ${params.userId}: ${code}`,
    );
    return { code, expiresAt };
  }

  async verifyCode(params: {
    userId: string;
    channel: VerificationChannel;
    purpose: VerificationPurpose;
    code: string;
    maxAttempts?: number;
  }) {
    const maxAttempts = params.maxAttempts ?? 5;

    const record = await this.repo.findOne({
      where: {
        userId: params.userId,
        channel: params.channel,
        purpose: params.purpose,
        consumed: false,
      },
      order: { createdAt: 'DESC' },
    });

    if (!record) throw new BadRequestException('No verification code found.');
    if (record.expiresAt.getTime() < Date.now())
      throw new BadRequestException('Code expired.');
    if (record.attempts >= maxAttempts)
      throw new BadRequestException('Too many attempts.');

    const ok = await bcrypt.compare(params.code, record.codeHash);
    record.attempts += 1;

    if (!ok) {
      await this.repo.save(record);
      throw new BadRequestException('Invalid code.');
    }

    record.consumed = true;
    await this.repo.save(record);
    return true;
  }

  // optional cleanup
  async deleteExpired() {
    await this.repo.delete({ expiresAt: LessThan(new Date()) });
  }
}
