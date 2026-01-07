import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiService } from './ai.service';
import { ControlsController } from './controllers/controls.controller';
import { MetadataController } from './controllers/metadata.controller';
import { ControlSchema } from '../mandate/schemas/control.schema';
import { ControlExtractionSchema } from './schemas/control-extraction.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'Control', schema: ControlSchema },
      { name: 'ControlExtraction', schema: ControlExtractionSchema },
    ]),
  ],
  controllers: [ControlsController, MetadataController],
  providers: [AiService],
})
export class AiModule {}
