import {
  Controller,
  Get,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../http/auth/public.decorator';
import { MetricsService } from './metrics.service';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Public()
  @Get()
  @ApiBearerAuth('metrics-token')
  @ApiOperation({
    summary: 'Prometheus metrics',
    description:
      'Requires the dedicated METRICS_TOKEN configured on the API. Login JWTs are not accepted.',
  })
  @ApiProduces('text/plain')
  @ApiUnauthorizedResponse({
    description: 'Missing or invalid METRICS_TOKEN (independent of login JWTs)',
  })
  async get(@Req() req: Request, @Res() res: Response) {
    const token = process.env.METRICS_TOKEN;
    const actual = Buffer.from(req.headers.authorization ?? '');
    const expected = Buffer.from(`Bearer ${token ?? ''}`);
    if (
      !token ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    ) {
      throw new UnauthorizedException(
        'Missing or invalid metrics token. Use the dedicated METRICS_TOKEN, not a login JWT.',
      );
    }
    res.setHeader('Content-Type', this.metrics.registry.contentType);
    res.send(await this.metrics.registry.metrics());
  }
}
