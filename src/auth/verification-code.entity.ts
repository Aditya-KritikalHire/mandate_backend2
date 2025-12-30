import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  Index,
  CreateDateColumn,
} from 'typeorm';

export type VerificationChannel = 'EMAIL' | 'PHONE';
export type VerificationPurpose =
  | 'SIGNUP_VERIFY'
  | 'LOGIN_2FA'
  | 'PASSWORD_RESET';

@Entity('verification_codes')
export class VerificationCode {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 10 })
  channel: VerificationChannel;

  @Column({ type: 'varchar', length: 30 })
  purpose: VerificationPurpose;

  // store hash, not raw code
  @Column({ type: 'varchar', length: 255 })
  codeHash: string;

  @Column()
  expiresAt: Date;

  @Column({ default: 0 })
  attempts: number;

  @Column({ default: false })
  consumed: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
