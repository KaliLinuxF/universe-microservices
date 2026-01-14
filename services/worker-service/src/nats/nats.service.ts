import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { connect, NatsConnection, JetStreamClient, JSONCodec, Consumer, JsMsg } from 'nats';
const FETCH_EXPIRES_MS = 1000; // 1000ms minimum required by NATS

@Injectable()
export class NatsService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(NatsService.name);
    private connection: NatsConnection;
    private jetstream: JetStreamClient;
    private jsonCodec = JSONCodec();
    private consumer: Consumer | null = null;
    private readonly batchSize: number;

    constructor(private configService: ConfigService) {
        this.batchSize = this.configService.get<number>('NATS_BATCH_SIZE', 5000);
    }

    async onModuleInit() {
        const natsUrl = this.configService.get<string>('NATS_URL');

        try {
            this.logger.log(`Connecting to NATS (${natsUrl})`);

            this.connection = await connect({
                servers: natsUrl,
                maxReconnectAttempts: -1,
                reconnectTimeWait: 5000,
            });

            this.jetstream = this.connection.jetstream();

            const streamName = this.configService.get('NATS_STREAM', 'EVENTS');
            const consumerName = this.configService.get('NATS_CONSUMER_NAME', 'events_processor');
            this.consumer = await this.jetstream.consumers.get(streamName, consumerName);

            this.logger.log(`Connected to NATS and consumer: ${consumerName}`);
        } catch (error) {
            this.logger.error(`Failed to connect to NATS: ${error.message}`, error.stack);
            throw error;
        }
    }

    async onModuleDestroy() {
        if (this.connection) {
            await this.connection.drain();
            await this.connection.close();
            this.logger.log('NATS connection closed');
        }
    }

    async fetchMessages(maxMessages: number): Promise<JsMsg[]> {
        if (!this.consumer) {
            throw new Error('NATS consumer not initialized');
        }
        const iter = await this.consumer.fetch({
            max_messages: maxMessages,
            expires: FETCH_EXPIRES_MS,
        });

        const batch: JsMsg[] = [];

        for await (const msg of iter) {
            batch.push(msg);
        }

        return batch;
    }

    async publishToDlq(subject: string, message: any): Promise<void> {
        const payload = this.jsonCodec.encode(message);
        await this.jetstream.publish(subject, payload);
    }

    decodeMessage<T = any>(msg: JsMsg): T {
        return this.jsonCodec.decode(msg.data) as T;
    }

    getJetStream(): JetStreamClient {
        return this.jetstream;
    }

    getConnection(): NatsConnection {
        return this.connection;
    }

    getJsonCodec() {
        return this.jsonCodec;
    }
}
