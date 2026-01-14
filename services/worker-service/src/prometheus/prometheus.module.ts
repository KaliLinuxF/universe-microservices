import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrometheusService } from './prometheus.service';
import { PrometheusController } from './prometheus.controller';

@Global()
@Module({
    imports: [ConfigModule],
    providers: [PrometheusService],
    controllers: [PrometheusController],
    exports: [PrometheusService],
})
export class PrometheusModule {}
