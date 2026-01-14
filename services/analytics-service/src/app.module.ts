import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TerminusModule } from '@nestjs/terminus';
import { AnalyticsModule } from './analytics/analytics.module';
import { HealthModule } from './health/health.module';
import { PrometheusModule } from './prometheus/prometheus.module';

@Module({
    imports: [
        ConfigModule.forRoot({
            isGlobal: true,
            envFilePath: ['.env', '.env.local'],
        }),

        TypeOrmModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: (configService: ConfigService) => ({
                type: 'postgres',
                host: configService.get('DATABASE_HOST'),
                port: configService.get('DATABASE_PORT'),
                username: configService.get('DATABASE_USER'),
                password: configService.get('DATABASE_PASSWORD'),
                database: configService.get('DATABASE_NAME'),
                entities: [__dirname + '/**/*.entity{.ts,.js}'],
                synchronize: false,
                logging: configService.get('DB_LOGGING') === 'true',
                extra: {
                    max: parseInt(configService.get('DB_POOL_MAX') || '50', 10),
                    min: parseInt(configService.get('DB_POOL_MIN') || '10', 10),
                    idleTimeoutMillis: 30000,
                    connectionTimeoutMillis: 5000,
                    statement_timeout: 60000, // Longer timeout for analytics queries
                    application_name: 'analytics-service',
                },
            }),
            inject: [ConfigService],
        }),

        TerminusModule,
        PrometheusModule,
        AnalyticsModule,
        HealthModule,
    ],
})
export class AppModule {}
