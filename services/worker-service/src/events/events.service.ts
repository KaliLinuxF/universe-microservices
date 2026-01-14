import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PrometheusService } from '../prometheus/prometheus.service';

@Injectable()
export class EventsService {
    private readonly logger = new Logger(EventsService.name);

    constructor(
        private readonly dataSource: DataSource,
        private readonly prometheus: PrometheusService,
    ) {
        this.startDbPoolMonitoring();
    }

    private startDbPoolMonitoring() {
        setInterval(() => {
            try {
                const driver = this.dataSource.driver as any;
                const pool = driver?.master;

                if (pool) {
                    const totalCount = pool.totalCount ?? 0;
                    const idleCount = pool.idleCount ?? 0;
                    const waitingCount = pool.waitingCount ?? 0;

                    const active = totalCount - idleCount;
                    const idle = idleCount;
                    const pending = waitingCount;

                    this.prometheus.setDbConnectionPool(active, idle, pending);

                    this.logger.log(
                        `DB Pool stats: totalCount=${totalCount}, idleCount=${idleCount}, waitingCount=${waitingCount} => active=${active}, idle=${idle}, pending=${pending}`,
                    );
                }
            } catch (error) {
                this.logger.warn(`Failed to collect DB pool stats: ${error.message}`);
            }
        }, 5000);
    }

    async saveEvent(event: any): Promise<void> {
        const startTime = Date.now();

        await this.dataSource.query(
            `
            INSERT INTO events (event_id, timestamp, source, funnel_stage, event_type, data)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (event_id, timestamp) DO NOTHING
        `,
            [
                event.eventId,
                new Date(event.timestamp),
                event.source,
                event.funnelStage,
                event.eventType,
                JSON.stringify(event.data),
            ],
        );

        const duration = (Date.now() - startTime) / 1000;
        this.prometheus.observeDbQuery('insert_single', duration);
    }

    async saveBatch(events: any[]): Promise<{ inserted: number; duplicates: number }> {
        if (events.length === 0) return { inserted: 0, duplicates: 0 };

        const startTime = Date.now();

        try {
            const result = await this.batchInsert(events);

            const durationMs = Date.now() - startTime;
            this.prometheus.observeDbQuery('insert_batch_total', durationMs / 1000);

            this.logger.debug(
                `Batch result: ${result.inserted} inserted, ${result.duplicates} duplicates in ${durationMs}ms`,
            );

            return result;
        } catch (error) {
            this.logger.error(
                `Batch insert failed (${events.length} events), falling back to individual processing: ${error.message}`,
            );
            return await this.insertIndividually(events);
        }
    }

    private async batchInsert(events: any[]): Promise<{ inserted: number; duplicates: number }> {
        const eventIds = events.map((e) => e.eventId);
        const timestamps = events.map((e) => new Date(e.timestamp));
        const sources = events.map((e) => (typeof e.source === 'string' ? e.source : String(e.source)));
        const funnelStages = events.map((e) =>
            typeof e.funnelStage === 'string' ? e.funnelStage : String(e.funnelStage),
        );
        const eventTypes = events.map((e) =>
            typeof e.eventType === 'string' ? e.eventType : JSON.stringify(e.eventType),
        );
        const dataJsons = events.map((e) => JSON.stringify(e.data));

        const queryStart = Date.now();
        const result = await this.dataSource.query(
            `
            INSERT INTO events (event_id, timestamp, source, funnel_stage, event_type, data)
            SELECT * FROM unnest(
                $1::text[],
                $2::timestamptz[],
                $3::varchar[],
                $4::varchar[],
                $5::varchar[],
                $6::jsonb[]
            )
            ON CONFLICT (event_id, timestamp) DO NOTHING
            RETURNING event_id
        `,
            [eventIds, timestamps, sources, funnelStages, eventTypes, dataJsons],
        );
        this.prometheus.observeDbQuery('insert_batch', (Date.now() - queryStart) / 1000);

        const inserted = result.length;
        const duplicates = events.length - inserted;

        return { inserted, duplicates };
    }

    private async insertIndividually(events: any[]): Promise<{ inserted: number; duplicates: number }> {
        let inserted = 0;
        let duplicates = 0;

        for (const event of events) {
            try {
                const result = await this.dataSource.query(
                    `
                    INSERT INTO events (event_id, timestamp, source, funnel_stage, event_type, data)
                    VALUES ($1, $2, $3, $4, $5, $6)
                    ON CONFLICT (event_id, timestamp) DO NOTHING
                    RETURNING event_id
                `,
                    [
                        event.eventId,
                        new Date(event.timestamp),
                        event.source,
                        event.funnelStage,
                        event.eventType,
                        JSON.stringify(event.data),
                    ],
                );

                if (result.length > 0) {
                    inserted++;
                } else {
                    duplicates++;
                }
            } catch (error) {
                if (error.code === '23505') {
                    duplicates++;
                } else {
                    throw error;
                }
            }
        }

        return { inserted, duplicates };
    }
}
