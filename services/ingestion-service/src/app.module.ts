import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TerminusModule } from '@nestjs/terminus';
import { ThrottlerModule } from '@nestjs/throttler';
import { WebhookModule } from './webhook/webhook.module';
import { HealthModule } from './health/health.module';
import { PrometheusModule } from './prometheus/prometheus.module';
import { NatsModule } from './nats/nats.module';
import { EventPublisherModule } from './event-publisher/event-publisher.module';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            envFilePath: ['.env', '.env.local'],
        }),
        // Rate limiting: 60k requests per minute (1000 req/sec)
        ThrottlerModule.forRoot([
            {
                ttl: 60000, // 1 minute
                limit: 60000, // 60k requests per minute
            },
        ]),
        TerminusModule,
        NatsModule,
        EventPublisherModule,
        PrometheusModule,
        WebhookModule,
        HealthModule,
    ],
})
export class AppModule {}
