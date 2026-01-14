import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { JsMsg } from 'nats';
import { NatsService } from '../nats/nats.service';
import { EventsService } from './events.service';
import { PrometheusService } from '../prometheus/prometheus.service';
import { Event } from '../types/events.types';
import { ConfigService } from '@nestjs/config';
import pLimit from 'p-limit';
import { DlqService } from '../dlq/dlq.service';
import * as os from 'os';

@Injectable()
export class EventsConsumer implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(EventsConsumer.name);
    private running = true;
    private readonly batchSize: number;
    private readonly concurrency: number;
    private readonly workerId: string;
    private currentBatchProcessing: Promise<void> | null = null;

    constructor(
        private readonly natsService: NatsService,
        private readonly eventsService: EventsService,
        private readonly prometheus: PrometheusService,
        private readonly configService: ConfigService,
        private readonly dlqService: DlqService,
    ) {
        this.batchSize = this.configService.get<number>('NATS_BATCH_SIZE', 5000);
        this.concurrency = this.configService.get<number>('NATS_CONCURRENCY', 100);
        const hostname = os.hostname();
        this.workerId = this.configService.get<string>('WORKER_ID', hostname);
    }

    async onModuleInit() {
        this.logger.log(`Starting NATS consumer: (worker: ${this.workerId})`);
        this.logger.log(`Batch size: ${this.batchSize}, Concurrency: ${this.concurrency}`);
        this.processInBatches();
    }

    async onModuleDestroy() {
        this.logger.log('Shutting down event consumer gracefully');

        this.running = false;

        if (this.currentBatchProcessing) {
            this.logger.log('Waiting for current batch to complete...');
            await this.currentBatchProcessing;
            this.logger.log('Current batch processing completed');
        }

        this.logger.log('Graceful shutdown completed');
    }

    private async processInBatches() {
        this.logger.log(`Started pull-based consumer with batch processing`);

        while (this.running) {
            try {
                const messagesToProcess = await this.natsService.fetchMessages(this.batchSize);

                if (messagesToProcess.length === 0) {
                    await new Promise((resolve) => setTimeout(resolve, 50));
                    continue;
                }

                this.prometheus.observeActualBatchSize(messagesToProcess.length);

                this.currentBatchProcessing = this.processBatch(messagesToProcess);
                await this.currentBatchProcessing;
                this.currentBatchProcessing = null;
            } catch (error) {
                this.handleFetchError(error);
            }
        }
    }

    private async processBatch(messages: JsMsg[]) {
        const batchStart = Date.now();
        const events: Event[] = [];
        const messageEventMap = new Map<JsMsg, Event>();

        for (const msg of messages) {
            try {
                const event = this.natsService.decodeMessage<Event>(msg);

                if (!event.eventId) {
                    this.logger.error(`Event missing eventId, terminating: ${JSON.stringify(event)}`);
                    msg.term();
                    this.prometheus.incrementEventsFailed(event?.source || 'unknown', 'missing_eventId');
                    continue;
                }

                events.push(event);
                messageEventMap.set(msg, event);
            } catch (error) {
                this.logger.error(`Failed to decode message: ${error.message}`);
                msg.nak();
            }
        }

        if (events.length === 0) {
            return;
        }

        try {
            const { inserted, duplicates } = await this.eventsService.saveBatch(events);

            const processedBySource = new Map<string, number>();

            for (const event of events) {
                processedBySource.set(event.source, (processedBySource.get(event.source) || 0) + 1);
            }

            for (const msg of messageEventMap.keys()) {
                msg.ack();
            }

            if (inserted > 0) {
                for (const [source, count] of processedBySource.entries()) {
                    const actualInserted = Math.round(count * (inserted / events.length));
                    if (actualInserted > 0) {
                        this.prometheus.incrementEventsProcessed(source, actualInserted);
                    }
                }
            }

            if (duplicates > 0) {
                this.prometheus.incrementEventsDuplicate('batch', duplicates);
            }

            const batchDuration = (Date.now() - batchStart) / 1000;
            this.prometheus.observeBatchProcessingDuration(batchDuration);
        } catch (error) {
            this.logger.error(`Batch insert failed, falling back to individual processing: ${error.message}`);
            const limit = pLimit(Math.max(1, this.concurrency));

            await Promise.all(
                Array.from(messageEventMap.entries()).map(([msg, event]) =>
                    limit(() => this.processMessage(msg, event)),
                ),
            );
        }
    }

    private async processMessage(msg: JsMsg, event: Event) {
        try {
            await this.eventsService.saveEvent(event);
            msg.ack();
            this.prometheus.incrementEventsProcessed(event.source);
        } catch (error) {
            if (error.code === '23505') {
                msg.ack();
                this.prometheus.incrementEventsDuplicate(event.source, 1);
                return;
            }

            const deliveryCount = msg.info?.deliveryCount || 0;

            if (deliveryCount >= 5) {
                await this.dlqService.send(event, error, deliveryCount);
                msg.term();
                this.prometheus.incrementEventsFailed(event.source, 'max_retries_exceeded');
                this.prometheus.incrementEventsDlq(event.source);
                this.logger.error(
                    `Event sent to DLQ after ${deliveryCount} retries: eventId=${event.eventId}, error=${error.message}`,
                );
            } else {
                msg.nak();
                this.prometheus.incrementEventsFailed(event.source, 'db_error');
                this.prometheus.incrementEventsRetry(event.source);
                this.logger.error(`Error processing event (retry ${deliveryCount}/5): ${error.message}`);
            }
        }
    }

    private async handleFetchError(error: Error) {
        if (!error.message?.includes('timeout') && !error.message?.includes('no messages')) {
            this.logger.error(`Batch fetch error: ${error.message}`);
        }

        await this.sleep(1000);
    }

    private sleep(ms: number) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}
