import { Injectable, Logger } from '@nestjs/common';
import { EventPublisherService } from '../event-publisher/event-publisher.service';
import { PrometheusService } from '../prometheus/prometheus.service';
import { BaseEventDto } from './dto/event.dto';

@Injectable()
export class WebhookService {
    constructor(
        private readonly eventPublisher: EventPublisherService,
        private readonly prometheus: PrometheusService,
    ) {}

    async handleBatch(events: BaseEventDto[]): Promise<number> {
        if (events.length === 0) return 0;

        const eventsBySource = events.reduce(
            (acc, event) => {
                acc[event.source] = (acc[event.source] || 0) + 1;
                return acc;
            },
            {} as Record<string, number>,
        );

        for (const [source, count] of Object.entries(eventsBySource)) {
            this.prometheus.incrementEventsReceived(source, count);
        }

        return await this.eventPublisher.publishBatch(events);
    }
}
