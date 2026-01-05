import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import axios from 'axios';
import FormData from 'form-data';
import { diskStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Request } from 'express';
import { CreateMandateDto } from './dto/create-mandate.dto';
import { UpdateMandateDto } from './dto/update-mandate.dto';
import { MandateService } from './mandate.service';
import type { WorkflowStep } from './mandate.service';
import type { Mandate } from './entities/mandate.entity';

const uploadsDirectory = join(process.cwd(), 'uploads');
const mandateStorage = diskStorage({
  destination: uploadsDirectory,
  filename: (_req, file, callback) => {
    const sanitized = file.originalname.replace(/[^a-zA-Z0-9.\-_]/g, '_');
    const uniqueName = `${Date.now()}-${randomUUID()}-${sanitized}`;
    callback(null, uniqueName);
  },
});

const buildPublicUrl = (req: Request, path: string) => {
  const host = req.get('host');
  if (!host) return path;
  const protocol =
    (req.headers['x-forwarded-proto'] as string | undefined)
      ?.split(',')[0]
      ?.trim() || req.protocol;
  const base = `${protocol}://${host}`;
  return path.startsWith('/') ? `${base}${path}` : `${base}/${path}`;
};

@Controller('mandates')
export class MandateController {
  constructor(private readonly mandateService: MandateService) {}

  @Post()
  async createMandate(
    @Body() createMandateDto: CreateMandateDto,
  ): Promise<Mandate> {
    console.log('Creating mandate with payload:', createMandateDto);
    return this.mandateService.create(createMandateDto);
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { storage: mandateStorage }))
  async uploadMandate(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    if (!file) {
      throw new BadRequestException('PDF file is required');
    }
    console.log(
      `[Mandate Upload] Stored ${file.originalname} as ${file.filename} (${file.size} bytes)`,
    );
    const documentUrl = `/uploads/${file.filename}`;
    return {
      documentUrl,
      viewUrl: buildPublicUrl(req, documentUrl),
      filename: file.originalname ?? file.filename,
    };
  }

  @Post('extract')
  @UseInterceptors(FileInterceptor('file'))
  async extractMandate(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('PDF for extraction is required');
    }

    const extractorUrl =
      process.env.EXTRACTOR_URL ?? 'http://192.168.1.46:8501/extract';
    const formData = new FormData();
    formData.append('file', file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });

    try {
      const response = await axios.post(extractorUrl, formData, {
        headers: formData.getHeaders(),
      });
      return response.data;
    } catch (error) {
      console.error('Extraction proxy failed', error);
      throw new BadRequestException('Unable to extract mandate fields');
    }
  }

  @Get()
  async findAll(): Promise<Mandate[]> {
    return this.mandateService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string): Promise<Mandate> {
    return this.mandateService.findOne(id);
  }

  @Get('controls')
  async getControls() {
    return this.mandateService.findControls();
  }

  @Post(':id/workflow/:step')
  async runWorkflow(
    @Param('id') id: string,
    @Param('step') step: WorkflowStep,
  ) {
    return this.mandateService.runWorkflowStep(step, id);
  }

  @Post(':id/assign')
  async assignMandate(
    @Param('id') id: string,
    @Body() body: { sma?: string; smas?: string[]; legal: string },
  ) {
    return this.mandateService.assignReviewers(id, body);
  }

  @Patch(':id')
  async updateMandate(
    @Param('id') id: string,
    @Body() updateMandateDto: UpdateMandateDto,
  ) {
    console.log('Updating mandate', id, 'with', updateMandateDto);
    return this.mandateService.updateMandate(id, updateMandateDto);
  }
}
