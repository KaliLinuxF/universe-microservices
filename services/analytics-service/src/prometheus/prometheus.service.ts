import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Registry, Counter, Histogram, collectDefaultMetrics } from 'prom-client';
import { monitorEventLoopDelay } from 'perf_hooks';

/*
 * REGISTERED METRICS:
 *
 * Throughput:
 * - analytics_queries_total: Counter - total analytics API requests
 * - http_requests_total: Counter - total HTTP requests (for rate calculation)
 *
 * Latency:
 * - analytics_query_duration_seconds: Histogram - analytics query latency
 * - http_request_duration_seconds: Histogram - HTTP endpoint latency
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
    private readonly serviceName = 'analytics-service';

    private analyticsRequestsCounter: Counter;
    private analyticsQueryDurationHistogram: Histogram;

    private httpRequestDurationHistogram: Histogram;
    private httpRequestsCounter: Counter;

    private eventLoopLagGauge: any;
    private eventLoopLagP99Gauge: any;
    private eventLoopMonitor: any;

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
            prefix: 'analytics_',
            labels: { service: this.serviceName },
        });

        this.analyticsRequestsCounter = new Counter({
            name: 'analytics_queries_total',
            help: 'Total number of analytics requests',
            labelNames: ['service', 'endpoint', 'status'],
            registers: [this.registry],
        });

        this.analyticsQueryDurationHistogram = new Histogram({
            name: 'analytics_query_duration_seconds',
            help: 'Duration of analytics database queries',
            labelNames: ['service', 'query_type'],
            buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
            registers: [this.registry],
        });

        this.httpRequestDurationHistogram = new Histogram({
            name: 'http_request_duration_seconds',
            help: 'HTTP request latency in seconds',
            labelNames: ['service', 'method', 'route', 'status_code'],
            buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10, 30],
            registers: [this.registry],
        });

        this.httpRequestsCounter = new Counter({
            name: 'http_requests_total',
            help: 'Total HTTP requests',
            labelNames: ['service', 'method', 'route', 'status_code'],
            registers: [this.registry],
        });

        const { Gauge } = require('prom-client');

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

    incrementAnalyticsRequests(endpoint: string, status: 'success' | 'error') {
        this.analyticsRequestsCounter.inc({ service: this.serviceName, endpoint, status });
    }

    observeQueryDuration(queryType: string, durationSeconds: number) {
        this.analyticsQueryDurationHistogram.observe(
            { service: this.serviceName, query_type: queryType },
            durationSeconds,
        );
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

    async getMetrics(): Promise<string> {
        return this.registry.metrics();
    }
}
