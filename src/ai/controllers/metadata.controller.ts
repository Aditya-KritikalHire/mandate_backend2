import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AiService } from '../ai.service';

@ApiTags('ai-metadata')
@Controller('api/metadata')
export class MetadataController {
  constructor(private readonly aiService: AiService) {}

  @Post('extract')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        use_openai: { type: 'boolean' },
        model: { type: 'string' },
        use_rule_fallback: { type: 'boolean' },
        null_threshold: { type: 'integer' },
      },
      required: ['file'],
    },
  })
  @UseInterceptors(FileInterceptor('file'))
  async extractMetadata(
    @Body()
    body: {
      use_openai?: string | boolean;
      model?: string;
      use_rule_fallback?: string | boolean;
      null_threshold?: string | number;
    },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('file is required');
    }
    const toBoolean = (value?: string | boolean) => {
      if (value === undefined) {
        return undefined;
      }
      if (typeof value === 'boolean') {
        return value;
      }
      return value.toLowerCase() === 'true';
    };
    const toNumber = (value?: string | number) => {
      if (value === undefined) {
        return undefined;
      }
      const parsed = Number(value);
      return Number.isNaN(parsed) ? undefined : parsed;
    };

    return this.aiService.extractMetadata(
      {
        use_openai: toBoolean(body.use_openai),
        model: body.model?.trim(),
        use_rule_fallback: toBoolean(body.use_rule_fallback),
        null_threshold: toNumber(body.null_threshold),
      },
      file,
    );
  }
}
