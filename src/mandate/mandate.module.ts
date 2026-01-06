import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MandateController } from './mandate.controller';
import { MandateService } from './mandate.service';
import { MandateSchema } from './schemas/mandate.schema';
import { ControlSchema } from './schemas/control.schema';
import { EmailModule } from '../email/email.module';
import { UsersModule } from '../users/users.module';
import { DueDateAlertService } from './due-date-alert.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'Mandate', schema: MandateSchema },
      { name: 'Control', schema: ControlSchema },
    ]),
    EmailModule,
    UsersModule,
  ],
  controllers: [MandateController],
  providers: [MandateService, DueDateAlertService],
})
export class MandateModule {}
