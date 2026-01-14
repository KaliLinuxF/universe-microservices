import { Module, Global } from '@nestjs/common';
import { NatsService } from './nats.service';
import { ConsumerMonitorService } from './consumer-monitor.service';
import { PrometheusModule } from '../prometheus/prometheus.module';

@Global()
@Module({
    imports: [PrometheusModule],
    providers: [NatsService, ConsumerMonitorService],
    exports: [NatsService],
})
export class NatsModule {}
