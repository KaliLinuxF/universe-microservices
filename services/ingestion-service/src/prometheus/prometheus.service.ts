import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Registry, Counter, Gauge, Histogram, collectDefaultMetrics } from 'prom-client';
import { monitorEventLoopDelay } from 'perf_hooks';

/*
 * REGISTERED METRICS:
 *
 * Throughput:
 * - events_received_total: Counter - total events received via webhook
 * - events_published_total: Counter - total events published to NATS
 * - events_failed_total: Counter - total failed events
 *
 * Latency:
 * - http_request_duration_seconds: Histogram - HTTP endpoint latency
 * - ingestion_publish_duration_seconds: Histogram - NATS publish duration
 *
 * Error Rate:
 * - http_requests_total: Counter - total HTTP requests (for rate calculation)
 * - circuit_breaker_open: Gauge - circuit breaker state
 * - circuit_breaker_state_changes_total: Counter - circuit breaker transitions
 *
 * Event Loop / Utilization:
 * - nodejs_eventloop_lag_seconds: Gauge - event loop lag (mean)
 * - nodejs_eventloop_lag_p99_seconds: Gauge - event loop lag (p99)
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
    private readonly serviceName = 'ingestion-service';

    private eventsReceivedCounter: Counter;
    private eventsPublishedCounter: Counter;
    private eventsFailedCounter: Counter;
    private publishDurationHistogram: Histogram;
    private circuitBreakerStateGauge: Gauge;

    private httpRequestDurationHistogram: Histogram;
    private httpRequestsCounter: Counter;

    private circuitBreakerStateChangesCounter: Counter;
    private previousCircuitBreakerState: boolean = false;

    private eventLoopLagGauge: Gauge;
    private eventLoopLagP99Gauge: Gauge;
    private eventLoopMonitor: any;

    // NATS consumer metrics
    private consumerPendingGauge: Gauge;
    private consumerAckPendingGauge: Gauge;

    constructor() {
        this.registry = new Registry();
        this.initMetrics();
    }

    onModuleInit() {
        this.startEventLoopMonitoring();
    }

    private initMetrics() {
        collectDefaultMetrics({
            register: this.registry,
            prefix: 'ingestion_',
            labels: { service: this.serviceName },
        });

        this.eventsReceivedCounter = new Counter({
            name: 'events_received_total',
            help: 'Total number of events received via webhook',
            labelNames: ['service', 'source'],
            registers: [this.registry],
        });

        this.eventsPublishedCounter = new Counter({
            name: 'events_published_total',
            help: 'Total number of events published to NATS',
            labelNames: ['service', 'source', 'funnel_stage'],
            registers: [this.registry],
        });

        this.eventsFailedCounter = new Counter({
            name: 'events_failed_total',
            help: 'Total number of events that failed to process',
            labelNames: ['service', 'source', 'reason'],
            registers: [this.registry],
        });

        this.circuitBreakerStateGauge = new Gauge({
            name: 'circuit_breaker_open',
            help: 'Circuit breaker state (0=closed, 1=open)',
            labelNames: ['service'],
            registers: [this.registry],
        });

        this.circuitBreakerStateChangesCounter = new Counter({
            name: 'circuit_breaker_state_changes_total',
            help: 'Total circuit breaker state transitions',
            labelNames: ['service', 'from_state', 'to_state'],
            registers: [this.registry],
        });

        this.publishDurationHistogram = new Histogram({
            name: 'ingestion_publish_duration_seconds',
            help: 'Duration of NATS publish operations',
            labelNames: ['service', 'source'],
            buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
            registers: [this.registry],
        });

        this.httpRequestDurationHistogram = new Histogram({
            name: 'http_request_duration_seconds',
            help: 'HTTP request latency in seconds',
            labelNames: ['service', 'method', 'route', 'status_code'],
            buckets: [0.1, 0.3, 0.5, 1, 2, 3, 5, 10, 20, 30],
            registers: [this.registry],
        });

        this.httpRequestsCounter = new Counter({
            name: 'http_requests_total',
            help: 'Total HTTP requests',
            labelNames: ['service', 'method', 'route', 'status_code'],
            registers: [this.registry],
        });

        this.eventLoopLagGauge = new Gauge({
            name: 'nodejs_eventloop_lag_seconds',
            help: 'Event loop lag in seconds (mean)',
            labelNames: ['service'],
            registers: [this.registry],
        });

        this.eventLoopLagP99Gauge = new Gauge({
            name: 'nodejs_eventloop_lag_p99_seconds',
            help: 'Event loop lag in seconds (p99)',
            labelNames: ['service'],
            registers: [this.registry],
        });

        // NATS consumer metrics (shared across all workers)
        this.consumerPendingGauge = new Gauge({
            name: 'jetstream_consumer_pending',
            help: 'Number of pending messages in NATS consumer (monitored from ingestion)',
            labelNames: ['service', 'consumer'],
            registers: [this.registry],
        });

        this.consumerAckPendingGauge = new Gauge({
            name: 'jetstream_consumer_ack_pending',
            help: 'Number of messages waiting for acknowledgment (monitored from ingestion)',
            labelNames: ['service', 'consumer'],
            registers: [this.registry],
        });

        this.logger.log('Prometheus metrics initialized');
    }

    private startEventLoopMonitoring() {
        this.eventLoopMonitor = monitorEventLoopDelay({ resolution: 1000 });
        this.eventLoopMonitor.enable();

        setInterval(() => {
            const labels = { service: this.serviceName };
            this.eventLoopLagGauge.set(labels, this.eventLoopMonitor.mean / 1e9);
            this.eventLoopLagP99Gauge.set(labels, this.eventLoopMonitor.percentile(99) / 1e9);
            this.eventLoopMonitor.reset();
        }, 1000);
    }

    incrementEventsReceived(source: string, count: number = 1) {
        this.eventsReceivedCounter.inc({ service: this.serviceName, source }, count);
    }

    incrementEventsPublished(source: string, funnelStage: string, count: number = 1) {
        this.eventsPublishedCounter.inc({ service: this.serviceName, source, funnel_stage: funnelStage }, count);
    }

    incrementEventsFailed(source: string, reason: string, count: number = 1) {
        this.eventsFailedCounter.inc({ service: this.serviceName, source, reason }, count);
    }

    setCircuitBreakerState(isOpen: boolean) {
        const currentState = isOpen;

        if (currentState !== this.previousCircuitBreakerState) {
            this.circuitBreakerStateChangesCounter.inc({
                service: this.serviceName,
                from_state: this.previousCircuitBreakerState ? 'open' : 'closed',
                to_state: currentState ? 'open' : 'closed',
            });
            this.previousCircuitBreakerState = currentState;
        }

        this.circuitBreakerStateGauge.set({ service: this.serviceName }, isOpen ? 1 : 0);
    }

    observePublishDuration(source: string, durationSeconds: number) {
        this.publishDurationHistogram.observe({ service: this.serviceName, source }, durationSeconds);
    }

    observeHttpRequest(method: string, route: string, statusCode: number, durationSeconds: number) {
        const labels = {
            service: this.serviceName,
            method,
            route: this.normalizeRoute(route),
            status_code: statusCode.toString(),
        };
        this.httpRequestDurationHistogram.observe(labels, durationSeconds);
        this.httpRequestsCounter.inc(labels);
    }

    private normalizeRoute(path: string): string {
        return path
            .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
            .replace(/\/\d+/g, '/:id');
    }

    setConsumerPending(consumerName: string, count: number) {
        this.consumerPendingGauge.set({ service: this.serviceName, consumer: consumerName }, count);
    }

    setConsumerAckPending(consumerName: string, count: number) {
        this.consumerAckPendingGauge.set({ service: this.serviceName, consumer: consumerName }, count);
    }

    async getMetrics(): Promise<string> {
        return this.registry.metrics();
    }
}
