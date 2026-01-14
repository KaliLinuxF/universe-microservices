import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Registry, Counter, Gauge, Histogram, collectDefaultMetrics } from 'prom-client';
import { ConfigService } from '@nestjs/config';
import * as os from 'os';
import { monitorEventLoopDelay } from 'perf_hooks';

/*
 * REGISTERED METRICS:
 *
 * Throughput:
 * - events_processed_total: Counter - successfully processed events
 * - events_failed_total: Counter - failed processing events
 * - events_duplicate_total: Counter - duplicate events skipped
 * - events_retry_total: Counter - events retried (NAK)
 * - events_dlq_total: Counter - events sent to DLQ
 *
 * Latency:
 * - worker_batch_processing_duration_seconds: Histogram - batch processing time
 * - worker_actual_batch_size: Histogram - actual batch size distribution
 * - db_query_duration_seconds: Histogram - database query latency by operation
 *
 * Prefetch Queue:
 * - worker_prefetch_queue_size: Gauge - current size of prefetch message queue
 * - worker_prefetch_queue_utilization_percent: Gauge - queue utilization percentage (0-100)
 * - worker_prefetch_inflight_count: Gauge - messages currently being processed
 *
 * Event Loop / Utilization:
 * - nodejs_eventloop_lag_seconds: Gauge - event loop lag (mean)
 * - nodejs_eventloop_lag_p99_seconds: Gauge - event loop lag (p99)
 *
 * Database Connection Pool:
 * - db_connection_pool_active: Gauge - active connections
 * - db_connection_pool_idle: Gauge - idle connections
 * - db_connection_pool_pending: Gauge - pending connection requests
 *
 * Default Node.js metrics (from collectDefaultMetrics):
 * - process_cpu_user_seconds_total, process_cpu_system_seconds_total
 * - nodejs_heap_size_used_bytes, nodejs_heap_size_total_bytes
 * - nodejs_gc_duration_seconds
 */

@Injectable()
export class PrometheusService implements OnModuleInit {
    private readonly logger = new Logger(PrometheusService.name);
    public readonly registry: Registry;
    private readonly serviceName = 'worker-service';
    private readonly workerId: string;

    private eventsProcessedCounter: Counter;
    private eventsFailedCounter: Counter;
    private eventsDuplicateCounter: Counter;
    private batchProcessingHistogram: Histogram;
    private actualBatchSizeHistogram: Histogram;
    private retryCounter: Counter;
    private dlqCounter: Counter;
    private prefetchQueueSizeGauge: Gauge;
    private prefetchQueueUtilizationGauge: Gauge;
    private prefetchInFlightGauge: Gauge;

    private dbQueryDurationHistogram: Histogram;

    private dbConnectionPoolActiveGauge: Gauge;
    private dbConnectionPoolIdleGauge: Gauge;
    private dbConnectionPoolPendingGauge: Gauge;

    private eventLoopLagGauge: Gauge;
    private eventLoopLagP99Gauge: Gauge;
    private eventLoopMonitor: any;

    constructor(private readonly configService: ConfigService) {
        const hostname = os.hostname();
        this.workerId = this.configService.get('WORKER_ID', hostname);

        this.registry = new Registry();

        this.initMetrics();
    }

    onModuleInit() {
        this.startEventLoopMonitoring();
    }

    private initMetrics() {
        collectDefaultMetrics({
            register: this.registry,
            prefix: 'worker_',
            labels: {
                service: this.serviceName,
                worker_id: this.workerId,
            },
        });

        this.eventsProcessedCounter = new Counter({
            name: 'events_processed_total',
            help: 'Total number of events processed successfully',
            labelNames: ['service', 'worker_id', 'source'],
            registers: [this.registry],
        });

        this.eventsFailedCounter = new Counter({
            name: 'events_failed_total',
            help: 'Total number of events that failed to process',
            labelNames: ['service', 'worker_id', 'source', 'reason'],
            registers: [this.registry],
        });

        this.eventsDuplicateCounter = new Counter({
            name: 'events_duplicate_total',
            help: 'Total number of duplicate events skipped',
            labelNames: ['service', 'worker_id', 'source'],
            registers: [this.registry],
        });

        this.batchProcessingHistogram = new Histogram({
            name: 'worker_batch_processing_duration_seconds',
            help: 'Duration of batch processing operations',
            labelNames: ['service', 'worker_id'],
            buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
            registers: [this.registry],
        });

        this.prefetchQueueSizeGauge = new Gauge({
            name: 'worker_prefetch_queue_size',
            help: 'Current size of prefetch message queue',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.prefetchQueueUtilizationGauge = new Gauge({
            name: 'worker_prefetch_queue_utilization_percent',
            help: 'Prefetch queue utilization percentage (0-100)',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.prefetchInFlightGauge = new Gauge({
            name: 'worker_prefetch_inflight_count',
            help: 'Number of messages currently being processed (in-flight)',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.actualBatchSizeHistogram = new Histogram({
            name: 'worker_actual_batch_size',
            help: 'Actual batch sizes processed (including partial batches)',
            labelNames: ['service', 'worker_id'],
            buckets: [10, 50, 100, 500, 1000, 2000, 5000, 10000],
            registers: [this.registry],
        });

        this.retryCounter = new Counter({
            name: 'events_retry_total',
            help: 'Total number of events retried (NAK)',
            labelNames: ['service', 'worker_id', 'source'],
            registers: [this.registry],
        });

        this.dlqCounter = new Counter({
            name: 'events_dlq_total',
            help: 'Total number of events sent to DLQ (TERM)',
            labelNames: ['service', 'worker_id', 'source'],
            registers: [this.registry],
        });

        this.dbQueryDurationHistogram = new Histogram({
            name: 'db_query_duration_seconds',
            help: 'Database query latency by operation type',
            labelNames: ['service', 'worker_id', 'operation'],
            buckets: [0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1, 5, 10],
            registers: [this.registry],
        });

        this.dbConnectionPoolActiveGauge = new Gauge({
            name: 'db_connection_pool_active',
            help: 'Active database connections',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.dbConnectionPoolIdleGauge = new Gauge({
            name: 'db_connection_pool_idle',
            help: 'Idle database connections',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.dbConnectionPoolPendingGauge = new Gauge({
            name: 'db_connection_pool_pending',
            help: 'Pending database connection requests',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.eventLoopLagGauge = new Gauge({
            name: 'nodejs_eventloop_lag_seconds',
            help: 'Event loop lag in seconds (mean)',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.eventLoopLagP99Gauge = new Gauge({
            name: 'nodejs_eventloop_lag_p99_seconds',
            help: 'Event loop lag in seconds (p99)',
            labelNames: ['service', 'worker_id'],
            registers: [this.registry],
        });

        this.logger.log('✅ Prometheus metrics initialized');
    }

    private startEventLoopMonitoring() {
        this.eventLoopMonitor = monitorEventLoopDelay({ resolution: 1000 });
        this.eventLoopMonitor.enable();

        setInterval(() => {
            const labels = {
                service: this.serviceName,
                worker_id: this.workerId,
            };

            const meanSeconds = this.toSecondsSafe(this.eventLoopMonitor?.mean);
            const p99Seconds = this.toSecondsSafe(this.eventLoopMonitor?.percentile?.(99));

            this.eventLoopLagGauge.set(labels, meanSeconds);
            this.eventLoopLagP99Gauge.set(labels, p99Seconds);
            this.eventLoopMonitor.reset();
        }, 1000);
    }

    private toSecondsSafe(valueNanoseconds: unknown): number {
        const numeric = typeof valueNanoseconds === 'bigint' ? Number(valueNanoseconds) : (valueNanoseconds as number);
        if (!Number.isFinite(numeric) || numeric < 0) {
            return 0;
        }
        return numeric / 1e9;
    }

    incrementEventsProcessed(source: string, count: number = 1) {
        this.eventsProcessedCounter.inc({ service: this.serviceName, worker_id: this.workerId, source }, count);
    }

    incrementEventsFailed(source: string, reason: string) {
        this.eventsFailedCounter.inc({ service: this.serviceName, worker_id: this.workerId, source, reason });
    }

    incrementEventsDuplicate(source: string, count: number = 1) {
        this.eventsDuplicateCounter.inc({ service: this.serviceName, worker_id: this.workerId, source }, count);
    }

    observeBatchProcessingDuration(durationSeconds: number) {
        this.batchProcessingHistogram.observe({ service: this.serviceName, worker_id: this.workerId }, durationSeconds);
    }

    setPrefetchQueueSize(size: number) {
        this.prefetchQueueSizeGauge.set({ service: this.serviceName, worker_id: this.workerId }, size);
    }

    setPrefetchQueueUtilization(percent: number) {
        this.prefetchQueueUtilizationGauge.set({ service: this.serviceName, worker_id: this.workerId }, percent);
    }

    setPrefetchInFlight(count: number) {
        this.prefetchInFlightGauge.set({ service: this.serviceName, worker_id: this.workerId }, count);
    }

    observeActualBatchSize(size: number) {
        this.actualBatchSizeHistogram.observe({ service: this.serviceName, worker_id: this.workerId }, size);
    }

    incrementEventsRetry(source: string) {
        this.retryCounter.inc({ service: this.serviceName, worker_id: this.workerId, source });
    }

    incrementEventsDlq(source: string) {
        this.dlqCounter.inc({ service: this.serviceName, worker_id: this.workerId, source });
    }

    observeDbQuery(operation: string, durationSeconds: number) {
        this.dbQueryDurationHistogram.observe(
            {
                service: this.serviceName,
                worker_id: this.workerId,
                operation,
            },
            durationSeconds,
        );
    }

    setDbConnectionPool(active: number, idle: number, pending: number) {
        const labels = { service: this.serviceName, worker_id: this.workerId };
        this.dbConnectionPoolActiveGauge.set(labels, active);
        this.dbConnectionPoolIdleGauge.set(labels, idle);
        this.dbConnectionPoolPendingGauge.set(labels, pending);
    }

    async getMetrics(): Promise<string> {
        return this.registry.metrics();
    }
}
