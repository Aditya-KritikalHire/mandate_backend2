import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import FormData from 'form-data';
import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import { AiControlDto } from './dto/ai-control.dto';
import { SyncControlsRequestDto } from './dto/sync-controls-request.dto';
import { SingleControlCompareRequestDto } from './dto/single-control-compare-request.dto';
import { Control } from '../mandate/entities/control.entity';
import { ControlDocument } from '../mandate/schemas/control.schema';
import {
  ControlExtractionDocument,
} from './schemas/control-extraction.schema';

type SyncMode = 'sync' | 'add' | 'update';

interface ExtractionResponse {
  controls: AiControlDto[];
  input_hash?: string;
}

@Injectable()
export class AiService {
  constructor(
    @InjectModel('Control')
    private readonly controlModel: Model<ControlDocument>,
    @InjectModel('ControlExtraction')
    private readonly controlExtractionModel: Model<ControlExtractionDocument>,
  ) {}

  private toControl(entity: ControlDocument): Control {
    const { _id, ...rest } = entity.toObject();
    return { id: _id.toString(), ...rest };
  }

  private buildControlKey(
    referenceNumber: string | undefined,
    control: AiControlDto,
  ) {
    const raw = [
      referenceNumber ?? '',
      control.title ?? '',
      control.objective ?? '',
      control.description ?? '',
      control.type ?? '',
      ...(control.clause_refs ?? []),
    ]
      .map((value) => value.trim())
      .filter(Boolean)
      .join('|');
    const content = raw || JSON.stringify(control);
    return createHash('sha256').update(content).digest('hex');
  }

  private buildInputHash(mandateText?: string, file?: Express.Multer.File) {
    const hash = createHash('sha256');
    if (mandateText) {
      hash.update(mandateText);
    }
    if (file?.buffer) {
      hash.update(file.buffer);
    }
    const digest = hash.digest('hex');
    return digest.length ? digest : undefined;
  }

  private getControlsExtractorUrl(mode: 'extract' | 'extract-and-sync') {
    const explicit = process.env.CONTROL_EXTRACTOR_URL;
    if (explicit) {
      return explicit;
    }
    const base = process.env.AI_BACKEND_URL;
    if (!base) {
      throw new BadRequestException(
        'AI_BACKEND_URL or CONTROL_EXTRACTOR_URL must be configured for extraction',
      );
    }
    const sanitized = base.replace(/\/$/, '');
    return `${sanitized}/api/controls/${mode}`;
  }

  private getMetadataExtractorUrl() {
    const explicit = process.env.METADATA_EXTRACTOR_URL;
    if (explicit) {
      return explicit;
    }
    const base = process.env.AI_BACKEND_URL;
    if (!base) {
      throw new BadRequestException(
        'AI_BACKEND_URL or METADATA_EXTRACTOR_URL must be configured for metadata extraction',
      );
    }
    const sanitized = base.replace(/\/$/, '');
    return `${sanitized}/api/metadata/extract`;
  }

  private async requestControlsExtraction(
    payload: {
      reference_number?: string;
      effective_from?: string;
      mandate_text?: string;
    },
    file?: Express.Multer.File,
    mode: 'extract' | 'extract-and-sync' = 'extract',
  ): Promise<ExtractionResponse> {
    const url = this.getControlsExtractorUrl(mode);
    const formData = new FormData();
    if (payload.reference_number) {
      formData.append('reference_number', payload.reference_number);
    }
    if (payload.effective_from) {
      formData.append('effective_from', payload.effective_from);
    }
    if (payload.mandate_text) {
      formData.append('mandate_text', payload.mandate_text);
    }
    if (file) {
      formData.append('mandate_pdf', file.buffer, {
        filename: file.originalname,
        contentType: file.mimetype,
      });
    }
    const response = await axios.post(url, formData, {
      headers: formData.getHeaders(),
    });
    const data = response.data;
    if (Array.isArray(data)) {
      return { controls: data };
    }
    if (data && Array.isArray(data.controls)) {
      return { controls: data.controls, input_hash: data.input_hash };
    }
    if (data?.data && Array.isArray(data.data.controls)) {
      return {
        controls: data.data.controls,
        input_hash: data.data.input_hash,
      };
    }
    return { controls: [] };
  }

  async listControls(referenceNumber?: string) {
    const filter = referenceNumber
      ? { reference_number: referenceNumber }
      : {};
    const controls = await this.controlModel.find(filter).exec();
    return controls.map((control) => this.toControl(control));
  }

  async listExtractions(
    referenceNumber?: string,
    inputHash?: string,
    limit = 200,
  ) {
    const filter: Record<string, string> = {};
    if (referenceNumber) {
      filter.reference_number = referenceNumber;
    }
    if (inputHash) {
      filter.input_hash = inputHash;
    }
    const safeLimit = Math.max(1, Math.min(1000, limit));
    const extractions = await this.controlExtractionModel
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .exec();
    return extractions.map((entry) => {
      const { _id, ...rest } = entry.toObject();
      return { ...rest, id: _id.toString() };
    });
  }

  async extractControls(
    payload: {
      reference_number?: string;
      effective_from?: string;
      mandate_text?: string;
    },
    file?: Express.Multer.File,
    mode: 'extract' | 'extract-and-sync' = 'extract',
  ) {
    if (!payload.mandate_text && !file) {
      throw new BadRequestException(
        'mandate_text or mandate_pdf must be provided',
      );
    }
    const extractionResponse = await this.requestControlsExtraction(
      payload,
      file,
      mode,
    );
    const inputHash =
      extractionResponse.input_hash ??
      this.buildInputHash(payload.mandate_text, file);
    const record = await this.controlExtractionModel.create({
      reference_number: payload.reference_number,
      effective_from: payload.effective_from,
      input_hash: inputHash,
      controls: extractionResponse.controls,
    });
    if (mode === 'extract-and-sync') {
      await this.syncControls(
        {
          reference_number: payload.reference_number,
          effective_from: payload.effective_from,
          input_hash: inputHash,
          controls: extractionResponse.controls,
        },
        'sync',
      );
    }
    return {
      extraction_id: record._id.toString(),
      reference_number: payload.reference_number,
      effective_from: payload.effective_from,
      input_hash: inputHash,
      controls: extractionResponse.controls,
    };
  }

  async syncControls(request: SyncControlsRequestDto, mode: SyncMode) {
    const referenceNumber = request.reference_number?.trim();
    const inputHash = request.input_hash?.trim();
    let added = 0;
    let updated = 0;
    let skipped = 0;
    const saved: Control[] = [];
    const now = new Date();

    for (const control of request.controls) {
      const controlKey = this.buildControlKey(referenceNumber, control);
      const existing = await this.controlModel
        .findOne({ control_key: controlKey, reference_number: referenceNumber })
        .exec();

      if (existing) {
        if (mode === 'add') {
          skipped += 1;
          continue;
        }
        existing.set({
          clause_refs: control.clause_refs ?? [],
          title: control.title,
          objective: control.objective,
          description: control.description,
          type: control.type,
          reference_number: referenceNumber,
          control_key: controlKey,
          last_seen_run_id: inputHash,
          updated_at: now,
        });
        await existing.save();
        updated += 1;
        saved.push(this.toControl(existing));
        continue;
      }

      if (mode === 'update') {
        skipped += 1;
        continue;
      }

      const created = await this.controlModel.create({
        clause_refs: control.clause_refs ?? [],
        title: control.title,
        objective: control.objective,
        description: control.description,
        type: control.type,
        reference_number: referenceNumber,
        control_key: controlKey,
        last_seen_run_id: inputHash,
        created_at: now,
        updated_at: now,
      });
      added += 1;
      saved.push(this.toControl(created));
    }

    return {
      reference_number: referenceNumber,
      effective_from: request.effective_from,
      input_hash: inputHash,
      counts: { added, updated, skipped },
      controls: saved,
    };
  }

  async compareControls(request: SyncControlsRequestDto) {
    const referenceNumber = request.reference_number?.trim();
    const comparisons = await Promise.all(
      request.controls.map(async (control) => {
        const controlKey = this.buildControlKey(referenceNumber, control);
        const existing = await this.controlModel
          .findOne({ control_key: controlKey, reference_number: referenceNumber })
          .exec();
        if (!existing) {
          return { control_key: controlKey, match: false };
        }
        const diffs = this.diffControl(control, existing);
        return {
          control_key: controlKey,
          match: true,
          existing_id: existing._id.toString(),
          differences: diffs,
        };
      }),
    );
    const matched = comparisons.filter((entry) => entry.match).length;
    return {
      reference_number: referenceNumber,
      matched,
      missing: comparisons.length - matched,
      results: comparisons,
    };
  }

  async compareOne(request: SingleControlCompareRequestDto) {
    const referenceNumber = request.reference_number?.trim();
    const controlKey = this.buildControlKey(referenceNumber, request.control);
    const existing = await this.controlModel
      .findOne({ control_key: controlKey, reference_number: referenceNumber })
      .exec();
    if (!existing) {
      return { control_key: controlKey, match: false };
    }
    return {
      control_key: controlKey,
      match: true,
      existing_id: existing._id.toString(),
      differences: this.diffControl(request.control, existing),
    };
  }

  async extractMetadata(
    payload: {
      use_openai?: boolean;
      model?: string;
      use_rule_fallback?: boolean;
      null_threshold?: number;
    },
    file: Express.Multer.File,
  ) {
    const url = this.getMetadataExtractorUrl();
    const formData = new FormData();
    formData.append('file', file.buffer, {
      filename: file.originalname,
      contentType: file.mimetype,
    });
    if (payload.use_openai !== undefined) {
      formData.append('use_openai', String(payload.use_openai));
    }
    if (payload.model) {
      formData.append('model', payload.model);
    }
    if (payload.use_rule_fallback !== undefined) {
      formData.append('use_rule_fallback', String(payload.use_rule_fallback));
    }
    if (payload.null_threshold !== undefined) {
      formData.append('null_threshold', String(payload.null_threshold));
    }
    const response = await axios.post(url, formData, {
      headers: formData.getHeaders(),
    });
    return response.data;
  }

  private diffControl(control: AiControlDto, existing: ControlDocument) {
    const differences: Array<{
      field: string;
      input?: unknown;
      existing?: unknown;
    }> = [];
    const fields: Array<keyof AiControlDto> = [
      'clause_refs',
      'title',
      'objective',
      'description',
      'type',
    ];
    fields.forEach((field) => {
      const inputValue = control[field];
      const existingValue = (existing as any)[field];
      if (JSON.stringify(inputValue ?? null) !== JSON.stringify(existingValue ?? null)) {
        differences.push({
          field,
          input: inputValue,
          existing: existingValue,
        });
      }
    });
    return differences;
  }
}
