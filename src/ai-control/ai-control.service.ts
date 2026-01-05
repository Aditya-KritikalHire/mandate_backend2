import {
  BadGatewayException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import axios from 'axios';
import { AIControlDto } from './dto/ai-control.dto';
import { SyncControlsRequestDto } from './dto/sync-controls-request.dto';
import { AIControl } from './entities/ai-control.entity';
import { AIControlDocument } from './schemas/ai-control.schema';

@Injectable()
export class AiControlService {
  constructor(
    @InjectModel('AiControl')
    private readonly aiControlModel: Model<AIControlDocument>,
  ) {}

  private toAIControl(entity: AIControlDocument): AIControl {
    const { _id, __v, ...rest } = entity.toObject();
    return {
      id: _id.toString(),
      ...rest,
    };
  }

  private resolveSyncUrl(): string {
    const baseUrl =
      process.env.AI_BACKEND_URL ?? 'http://localhost:8080';
    if (!baseUrl) {
      throw new ServiceUnavailableException(
        'AI_BACKEND_URL is not configured',
      );
    }
    const path = process.env.AI_CONTROLS_SYNC_PATH ?? '/controls/sync';
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return new URL(normalizedPath, baseUrl).toString();
  }

  async create(dto: AIControlDto): Promise<AIControl> {
    const created = await this.aiControlModel.create(dto);
    return this.toAIControl(created);
  }

  async findAll(): Promise<AIControl[]> {
    const controls = await this.aiControlModel
      .find()
      .sort({ createdAt: -1 })
      .exec();
    return controls.map((control) => this.toAIControl(control));
  }

  async findOne(id: string): Promise<AIControl> {
    const control = await this.aiControlModel.findById(id).exec();
    if (!control) {
      throw new NotFoundException(`AI control with id ${id} was not found`);
    }
    return this.toAIControl(control);
  }

  async syncControls(
    request: SyncControlsRequestDto,
    authHeader?: string,
  ): Promise<{ controls: AIControl[]; synced: number }> {
    const url = this.resolveSyncUrl();
    try {
      const response = await axios.post(url, request, {
        headers: authHeader ? { Authorization: authHeader } : undefined,
      });
      return response.data;
    } catch (error) {
      throw new BadGatewayException('AI backend sync failed');
    }
  }
}
