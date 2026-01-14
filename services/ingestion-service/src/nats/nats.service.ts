import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
    connect,
    NatsConnection,
    JetStreamClient,
    JSONCodec,
    RetentionPolicy,
    StorageType,
    DiscardPolicy,
    AckPolicy,
    DeliverPolicy,
    ReplayPolicy,
} from 'nats';

@Injectable()
export class NatsService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(NatsService.name);
    private connection: NatsConnection;
    private jetstream: JetStreamClient;
    private jsonCodec = JSONCodec();

    constructor(private configService: ConfigService) {}

    async onModuleInit() {
        const natsUrl = this.configService.get<string>('NATS_URL', 'nats://localhost:4222');

        try {
            this.logger.log(`Connecting to NATS at ${natsUrl}`);

            this.connection = await connect({
                servers: natsUrl,
                maxReconnectAttempts: -1,
                reconnectTimeWait: 20000,
                maxPingOut: 3,
                pingInterval: 20000,
            });

            this.jetstream = this.connection.jetstream({
                timeout: 20000,
            });

            await this.ensureStreamExists();

            this.logger.log('Connected to NATS successfully');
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

    private async ensureStreamExists() {
        const jsm = await this.connection.jetstreamManager();
        const streamName = this.configService.get('NATS_STREAM', 'EVENTS');
        const prefix = this.configService.get('NATS_SUBJECT_PREFIX', 'events');

        try {
            await jsm.streams.info(streamName);
            this.logger.log(`Stream ${streamName} already exists`);
        } catch (error) {
            this.logger.log(`Creating stream ${streamName}`);

            await jsm.streams.add({
                name: streamName,
                subjects: [`${prefix}.>`],

                retention: RetentionPolicy.Limits,
                max_age: 7 * 24 * 60 * 60 * 1_000_000_000,
                max_bytes: 10_000_000_000,
                max_msgs: 100_000_000,
                max_msg_size: 10485760,

                storage: StorageType.File,
                num_replicas: 1,

                duplicate_window: 300_000_000_000,

                discard: DiscardPolicy.Old,
                allow_rollup_hdrs: true,
            });

            this.logger.log(`Stream ${streamName} created successfully`);
        }

        await this.ensureConsumerExists(jsm, streamName);
    }

    private async ensureConsumerExists(jsm: any, streamName: string) {
        const consumerName = this.configService.get('NATS_CONSUMER_NAME', 'events_processor');
        const batchSize = this.configService.get<number>('NATS_BATCH_SIZE', 5000);
        const concurrency = this.configService.get<number>('NATS_CONCURRENCY', 100);

        try {
            await jsm.consumers.info(streamName, consumerName);
            this.logger.log(`Consumer ${consumerName} already exists`);
        } catch (error) {
            this.logger.log(`Creating consumer ${consumerName}`);

            const maxAckPending = batchSize * concurrency * 2;

            await jsm.consumers.add(streamName, {
                durable_name: consumerName,
                ack_policy: AckPolicy.Explicit,
                max_ack_pending: maxAckPending,
                max_deliver: 5,
                deliver_policy: DeliverPolicy.All,
                ack_wait: 90_000_000_000,
                replay_policy: ReplayPolicy.Instant,
            });

            this.logger.log(`Consumer ${consumerName} (max_ack_pending: ${maxAckPending})`);
        }
    }

    async publishEvent(subject: string, event: any, attempt = 1): Promise<void> {
        const payload = this.jsonCodec.encode(event);

        try {
            await this.jetstream.publish(subject, payload, {
                timeout: 5000,
                msgID: event.eventId,
            });
        } catch (error) {
            if (attempt < 3) {
                const delay = 100 * Math.pow(2, attempt - 1);
                await new Promise((resolve) => setTimeout(resolve, delay));
                return this.publishEvent(subject, event, attempt + 1);
            }
            throw error;
        }
    }

    getConnection(): NatsConnection {
        return this.connection;
    }
}
