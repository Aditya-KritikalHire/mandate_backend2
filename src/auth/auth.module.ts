import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';

import { VerificationCode } from './verification-code.entity';
import { VerificationService } from './verification.service';

@Module({
  imports: [
    UsersModule,
    EmailModule,
    TypeOrmModule.forFeature([VerificationCode]),
    JwtModule.register({
      secret: process.env.JWT_SECRET!,
      signOptions: { expiresIn: '1d' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, VerificationService],
  exports: [AuthService],
})
export class AuthModule {}
