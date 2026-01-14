import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NatsService } from './nats.service';
import { PrometheusService } from '../prometheus/prometheus.service';

const METRICS_INTERVAL_MS = 5000;

@Injectable()
export class ConsumerMonitorService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(ConsumerMonitorService.name);
    private metricsInterval?: NodeJS.Timeout;

    constructor(
        private readonly natsService: NatsService,
        private readonly prometheus: PrometheusService,
        private readonly configService: ConfigService,
    ) {}

    async onModuleInit() {
        this.startMonitoring();
    }

    async onModuleDestroy() {
        if (this.metricsInterval) {
            clearInterval(this.metricsInterval);
        }
    }

    private startMonitoring() {
        const streamName = this.configService.get('NATS_STREAM', 'EVENTS');
        const consumerName = this.configService.get('NATS_CONSUMER_NAME', 'events_processor');

        this.metricsInterval = setInterval(async () => {
            try {
                const connection = this.natsService.getConnection();
                if (!connection) {
                    return;
                }

                const jsm = await connection.jetstreamManager();
                const consumerInfo = await jsm.consumers.info(streamName, consumerName);

                this.prometheus.setConsumerPending(consumerName, consumerInfo.num_pending);
                this.prometheus.setConsumerAckPending(consumerName, consumerInfo.num_ack_pending);
            } catch (error) {
                if (!error.message?.includes('consumer not found')) {
                    this.logger.error(`Failed to get consumer metrics: ${error.message}`);
                }
            }
        }, METRICS_INTERVAL_MS);

        this.logger.log(`📊 Started monitoring NATS consumer: ${consumerName} (every ${METRICS_INTERVAL_MS}ms)`);
    }
}
