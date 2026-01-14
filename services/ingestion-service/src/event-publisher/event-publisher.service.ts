import { Injectable } from '@nestjs/common';
import { NatsService } from '../nats/nats.service';
import { ConfigService } from '@nestjs/config';
import { PrometheusService } from '../prometheus/prometheus.service';
import { BaseEventDto } from 'src/webhook/dto/event.dto';

@Injectable()
export class EventPublisherService {
    private readonly subjectPrefix: string;

    constructor(
        private readonly natsService: NatsService,
        private readonly configService: ConfigService,
        private readonly prometheus: PrometheusService,
    ) {
        this.subjectPrefix = this.configService.get('NATS_SUBJECT_PREFIX', 'events');
    }

    async publishBatch(events: BaseEventDto[]): Promise<number> {
        if (events.length === 0) return 0;

        const results = await Promise.allSettled(
            events.map((event) => {
                const subject = `${this.subjectPrefix}.${event.source}.${event.funnelStage}`;
                return this.natsService.publishEvent(subject, event);
            }),
        );

        return results.reduce((succeeded, result, index) => {
            const event = events[index];

            if (result.status === 'fulfilled') {
                this.prometheus.incrementEventsPublished(event.source, event.funnelStage);
                return succeeded + 1;
            }

            this.prometheus.incrementEventsFailed(event.source, 'publish_failed');
            return succeeded;
        }, 0);
    }
}
