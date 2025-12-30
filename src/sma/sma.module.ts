import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EmailModule } from '../email/email.module';
import { MandateSchema } from '../mandate/schemas/mandate.schema';
import { SmaController } from './sma.controller';
import { SmaService } from './sma.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: 'Mandate', schema: MandateSchema }]),
    EmailModule,
  ],
  controllers: [SmaController],
  providers: [SmaService],
})
export class SmaModule {}
