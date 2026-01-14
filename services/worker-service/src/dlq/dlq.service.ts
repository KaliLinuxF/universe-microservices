import { Injectable, Logger } from '@nestjs/common';
import { NatsService } from '../nats/nats.service';
import { ConfigService } from '@nestjs/config';
import { Event } from '../types/events.types';

@Injectable()
export class DlqService {
    private readonly logger = new Logger(DlqService.name);
    private readonly dlqSubject: string;

    constructor(
        private readonly natsService: NatsService,
        private readonly configService: ConfigService,
    ) {
        const prefix = this.configService.get('NATS_SUBJECT_PREFIX', 'events');
        this.dlqSubject = `${prefix}.dlq`;
    }

    async send(event: Event, error: Error, deliveryCount: number): Promise<void> {
        try {
            const dlqMessage = {
                originalEvent: event,
                error: {
                    message: error.message,
                    stack: error.stack,
                    code: (error as any).code,
                },
                deliveryCount,
                timestamp: new Date().toISOString(),
            };

            await this.natsService.publishToDlq(this.dlqSubject, dlqMessage);

            this.logger.warn(`Event sent to DLQ: ${event.eventId}`);
        } catch (dlqError) {
            this.logger.error(`Failed to send event to DLQ: ${dlqError.message}`, dlqError.stack);
        }
    }
}
