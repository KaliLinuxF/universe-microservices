import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { PrometheusService } from './prometheus.service';

@ApiTags('metrics')
@Controller('metrics')
export class PrometheusController {
    constructor(private readonly prometheusService: PrometheusService) {}

    @Get()
    @Header('Content-Type', 'text/plain')
    @ApiOperation({
        summary: 'Get Prometheus metrics',
        description: 'Returns metrics in Prometheus format',
    })
    async getMetrics(): Promise<string> {
        return this.prometheusService.getMetrics();
    }
}
