import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { SmaService } from './sma.service';
import { SmaDecisionDto } from './dto/sma-decision.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@ApiTags('sma')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('sma')
export class SmaController {
  constructor(private readonly smaService: SmaService) {}

  @Get('mandates')
  async listMandates(@Req() req: any) {
    return this.smaService.listMandates(req.user.email);
  }

  @Get('mandates/:id')
  async getMandate(@Req() req: any, @Param('id') id: string) {
    return this.smaService.getMandate(id, req.user.email);
  }

  @Patch('mandates/:id/decision')
  @ApiBody({ type: SmaDecisionDto })
  async decideMandate(
    @Req() req: any,
    @Param('id') id: string,
    @Body() decision: SmaDecisionDto,
  ) {
    return this.smaService.applyDecision(id, decision, req.user.email);
  }
}
