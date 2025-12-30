import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service';
import { SignupDto } from './dto/signup.dto';
import { Role } from './roles.enum';
import { VerificationService } from './verification.service';
import { UserDocument } from '../users/schemas/user.schema';
import { EmailService } from '../email/email.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly verification: VerificationService,
    private readonly emailService: EmailService,
  ) {}

  async signup(dto: SignupDto) {
    const existsEmail = await this.users.findByEmail(dto.email);
    if (existsEmail) throw new BadRequestException('Email already in use.');

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.users.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      role: dto.role,
      isEmailVerified: false,
    });

    // create OTPs and send (replace senders with real providers)
    const userId = this.getUserId(user);
    const emailOtp = await this.verification.createCode({
      userId,
      channel: 'EMAIL',
      purpose: 'SIGNUP_VERIFY',
      ttlMinutes: 10,
    });

    // TODO integrate real sending
    // await this.mailer.sendOtp(user.email, emailOtp.code)

    try {
      await this.emailService.sendSignupOtpCode({
        to: user.email,
        code: emailOtp.code,
        purpose: 'Signup verification',
        expiresAt: emailOtp.expiresAt,
      });
    } catch (error) {
      this.logger.error(
        `Failed to deliver signup OTP to ${user.email}`,
        error as Error,
      );
    }

    return {
      userId,
      message:
        'Signup created. Verify your email using the OTP delivered to your inbox.',
    };
  }

  async verifySignupOtp(userId: string, code: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new BadRequestException('User not found.');

    const actualUserId = this.getUserId(user);
    await this.verification.verifyCode({
      userId: actualUserId,
      channel: 'EMAIL',
      purpose: 'SIGNUP_VERIFY',
      code,
    });

    user.isEmailVerified = true;
    await this.users.save(user);

    return {
      message: 'Email verified.',
      isEmailVerified: user.isEmailVerified,
    };
  }

  async validateUser(email: string, password: string) {
    const user = await this.users.findByEmail(email.toLowerCase());

    if (!user) throw new UnauthorizedException('Invalid credentials.');

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid credentials.');

    // Require email verification before allowing login
    if (!user.isEmailVerified) {
      throw new ForbiddenException('Email not verified.');
    }

    return user;
  }

  private getUserId(user: UserDocument) {
    return user._id.toString();
  }

  private signToken(user: { id: string; email: string; role: Role }) {
    const payload = { sub: user.id, email: user.email, role: user.role };
    return this.jwt.sign(payload);
  }

  async login(params: { email: string; password: string }) {
    const user = await this.validateUser(params.email, params.password);

    const userId = this.getUserId(user);
    const accessToken = this.signToken({
      id: userId,
      email: user.email,
      role: user.role,
    });
    return {
      accessToken,
      user: {
        id: userId,
        email: user.email,
        role: user.role,
      },
    };
  }
}
