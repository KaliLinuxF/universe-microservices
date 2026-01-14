import { Module } from '@nestjs/common';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';
import { EventPublisherModule } from '../event-publisher/event-publisher.module';
import { PrometheusModule } from '../prometheus/prometheus.module';

@Module({
    imports: [EventPublisherModule, PrometheusModule],
    controllers: [WebhookController],
    providers: [WebhookService],
})
export class WebhookModule {}
