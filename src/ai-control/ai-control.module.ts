import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiControlController } from './ai-control.controller';
import { AiControlService } from './ai-control.service';
import { AIControlSchema } from './schemas/ai-control.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'AiControl', schema: AIControlSchema },
    ]),
  ],
  controllers: [AiControlController],
  providers: [AiControlService],
})
export class AiControlModule {}
