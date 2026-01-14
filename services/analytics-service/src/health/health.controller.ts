import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { HealthCheckService, HealthCheck, HealthCheckResult, TypeOrmHealthIndicator } from '@nestjs/terminus';

@ApiTags('health')
@Controller('health')
export class HealthController {
    constructor(
        private health: HealthCheckService,
        private db: TypeOrmHealthIndicator,
    ) {}

    @Get()
    @HealthCheck()
    @ApiOperation({ summary: 'Health check' })
    async check(): Promise<HealthCheckResult> {
        return this.health.check([() => this.db.pingCheck('database')]);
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
