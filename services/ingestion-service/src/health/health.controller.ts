import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { HealthCheckService, HealthCheck, HealthCheckResult } from '@nestjs/terminus';
import { NatsService } from '../nats/nats.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
    constructor(
        private health: HealthCheckService,
        private natsService: NatsService,
    ) {}

    @Get()
    @HealthCheck()
    @ApiOperation({ summary: 'Health check' })
    async check(): Promise<HealthCheckResult> {
        return this.health.check([
            async () => {
                const isHealthy = this.natsService.getConnection()?.isClosed() === false;
                return {
                    nats: {
                        status: isHealthy ? 'up' : 'down',
                    },
                };
            },
        ]);
    }

    @Get('ready')
    @ApiOperation({ summary: 'Readiness check' })
    async ready() {
        return { status: 'ready' };
    }

    @Get('live')
    @ApiOperation({ summary: 'Liveness check' })
    async live() {
        return { status: 'alive' };
    }
}
