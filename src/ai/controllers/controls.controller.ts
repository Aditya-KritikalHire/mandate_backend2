import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AiService } from '../ai.service';
import { SyncControlsRequestDto } from '../dto/sync-controls-request.dto';
import { SingleControlCompareRequestDto } from '../dto/single-control-compare-request.dto';

@ApiTags('ai-controls')
@Controller('api/controls')
export class ControlsController {
  constructor(private readonly aiService: AiService) {}

  @Get()
  async listControls(@Query('reference_number') referenceNumber?: string) {
    return this.aiService.listControls(referenceNumber?.trim());
  }

  @Get('extractions')
  async listExtractions(
    @Query('reference_number') referenceNumber?: string,
    @Query('input_hash') inputHash?: string,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number(limit) : undefined;
    if (limit && Number.isNaN(parsedLimit)) {
      throw new BadRequestException('limit must be a number');
    }
    return this.aiService.listExtractions(
      referenceNumber?.trim(),
      inputHash?.trim(),
      parsedLimit ?? 200,
    );
  }

  @Post('extract')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        reference_number: { type: 'string' },
        effective_from: { type: 'string' },
        mandate_text: { type: 'string' },
        mandate_pdf: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('mandate_pdf'))
  async extractControls(
    @Body()
    body: {
      reference_number?: string;
      effective_from?: string;
      mandate_text?: string;
    },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.aiService.extractControls(
      {
        reference_number: body.reference_number?.trim(),
        effective_from: body.effective_from?.trim(),
        mandate_text: body.mandate_text,
      },
      file,
      'extract',
    );
  }

  @Post('extract-and-sync')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        reference_number: { type: 'string' },
        effective_from: { type: 'string' },
        mandate_text: { type: 'string' },
        mandate_pdf: { type: 'string', format: 'binary' },
      },
    },
  })
  @UseInterceptors(FileInterceptor('mandate_pdf'))
  async extractAndSyncControls(
    @Body()
    body: {
      reference_number?: string;
      effective_from?: string;
      mandate_text?: string;
    },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.aiService.extractControls(
      {
        reference_number: body.reference_number?.trim(),
        effective_from: body.effective_from?.trim(),
        mandate_text: body.mandate_text,
      },
      file,
      'extract-and-sync',
    );
  }

  @Post('sync')
  async syncControls(@Body() body: SyncControlsRequestDto) {
    return this.aiService.syncControls(body, 'sync');
  }

  @Post('add')
  async addControls(@Body() body: SyncControlsRequestDto) {
    return this.aiService.syncControls(body, 'add');
  }

  @Post('update')
  async updateControls(@Body() body: SyncControlsRequestDto) {
    return this.aiService.syncControls(body, 'update');
  }

  @Post('compare')
  async compareControls(@Body() body: SyncControlsRequestDto) {
    return this.aiService.compareControls(body);
  }

  @Post('compare-one')
  async compareOne(@Body() body: SingleControlCompareRequestDto) {
    return this.aiService.compareOne(body);
  }
}
