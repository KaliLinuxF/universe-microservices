import { Controller, Get } from '@nestjs/common';
import { HealthCheckService, HealthCheck, HealthCheckResult, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { NatsService } from '../nats/nats.service';

@Controller('health')
export class HealthController {
    constructor(
        private health: HealthCheckService,
        private natsService: NatsService,
        private db: TypeOrmHealthIndicator,
    ) {}

    @Get()
    @HealthCheck()
    async check(): Promise<HealthCheckResult> {
        return this.health.check([
            () => this.db.pingCheck('database'),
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
    async ready() {
        return { status: 'ready' };
    }

    @Get('live')
    async live() {
        return { status: 'alive' };
    }
}
