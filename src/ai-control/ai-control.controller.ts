import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { AIControlDto } from './dto/ai-control.dto';
import { SyncControlsRequestDto } from './dto/sync-controls-request.dto';
import { AiControlService } from './ai-control.service';

@Controller('ai-controls')
export class AiControlController {
  constructor(private readonly aiControlService: AiControlService) {}

  @Post()
  async create(@Body() dto: AIControlDto) {
    return this.aiControlService.create(dto);
  }

  @Post('sync')
  async sync(
    @Body() dto: SyncControlsRequestDto,
    @Headers('authorization') authorization?: string,
  ) {
    return this.aiControlService.syncControls(dto, authorization);
  }

  @Get()
  async findAll() {
    return this.aiControlService.findAll();
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return this.aiControlService.findOne(id);
  }
}
