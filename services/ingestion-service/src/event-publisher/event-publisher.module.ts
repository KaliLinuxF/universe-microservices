import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventPublisherService } from './event-publisher.service';
import { NatsModule } from '../nats/nats.module';
import { PrometheusModule } from '../prometheus/prometheus.module';

@Module({
    imports: [ConfigModule, NatsModule, PrometheusModule],
    providers: [EventPublisherService],
    exports: [EventPublisherService],
})
export class EventPublisherModule {}
