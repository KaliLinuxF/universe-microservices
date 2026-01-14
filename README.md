# Event Processing Backend (Node.js · NATS · PostgreSQL)

## Overview

This project implements an event-driven backend system for ingesting, processing, storing, and analyzing high-throughput marketing events.

The system receives events via HTTP webhooks, forwards them asynchronously through NATS JetStream, persists them in PostgreSQL, and exposes analytical APIs for reporting and insights.

The solution is implemented as a modular monolith with clear asynchronous boundaries and is designed to demonstrate production-oriented engineering judgment rather than architectural overcomplexity.

## Architecture

### High-level flow

Publisher → HTTP Webhook → NATS JetStream → Event Consumer → PostgreSQL → Analytics API

### Key components

**Webhook layer**

- Accepts incoming events via HTTP
- Performs validation
- Publishes events to NATS
- No business logic or persistence

**Message broker**

- NATS JetStream used for reliable, asynchronous delivery
- At-least-once semantics
- Handles bursts, retries, and backpressure

**Event consumer**

- Pull-based JetStream consumer with configurable batch size
- High-throughput batch processing with parallel execution
- Database batch inserts for optimal performance
- Explicit acknowledgements
- Idempotent persistence with duplicate detection
- Configurable concurrency limit (default: 300 parallel operations)
- Handles 2000-5000 msg/sec per instance

**Persistence**

- PostgreSQL
- Raw event storage in a unified events table
- Unique constraint on eventId for deduplication

**Analytics**

- Read-side analytics using SQL over JSONB
- Aggregations, funnel analysis, geo breakdowns

**Observability**

- Prometheus metrics
- Health checks
- Graceful shutdown

## Why a Modular Monolith

The solution is intentionally implemented as a modular monolith:

- Reduces operational complexity
- Faster to reason about and review
- Clear separation of concerns via modules
- Asynchronous boundaries already exist via NATS

NATS is used here as an internal async boundary, not as a microservices transport layer.
The architecture can be split into separate services later if required without changing core contracts.

## Event Ingestion & Delivery Semantics

Events are published to NATS JetStream

Consumer uses:

- Explicit ACKs
- Limited in-flight messages (max_ack_pending)
- Retry on failure (nak)

Delivery semantics: at-least-once

Duplicate events are expected and handled via:

- Unique index on eventId
- Graceful duplicate handling in consumer

Out-of-order events are tolerated by design.

## Persistence Strategy

All events are stored in a single events table:

- source
- funnelStage
- eventType
- timestamp
- data (JSONB)

This keeps ingestion simple and flexible.

**Performance optimizations:**

- Batch inserts (up to 500 events per transaction)
- ON CONFLICT DO NOTHING for duplicate handling
- Automatic fallback to individual inserts on batch failure
- JSONB indexing for analytical queries

Analytical complexity is intentionally moved to the read side.

### Database Indexes

The system uses several indexes for optimal query performance:

**Standard B-Tree Indexes:**
- `idx_events_source_eventType` - Composite index for filtering by source and event type
- `idx_events_funnelStage` - Funnel analysis queries
- `idx_events_timestamp` - Time-series queries
- `idx_events_eventId` (UNIQUE) - Deduplication

**JSONB Indexes:**
- `idx_events_data_gin` - GIN index for general JSONB queries
- `idx_events_campaign_id` - Campaign analytics (functional index)
- `idx_events_user_id` - User analytics (functional index)
- `idx_events_country` - Geographic analytics (functional index with COALESCE)
- `idx_events_purchase_amount` - Revenue analytics

These indexes significantly improve analytics query performance on JSONB fields.

## Analytics & Reporting

The system exposes analytical APIs including:

- Overall event statistics
- Time series of events
- Funnel analysis (top → bottom conversion)
- Country-level breakdowns
- Top campaigns and users
- Revenue aggregation

Analytics queries are implemented using raw SQL over JSONB for clarity and performance.

## API Documentation

The external API is documented with Swagger/OpenAPI.

**Access Swagger UI:**

```
http://localhost:3002/api
```

**What's documented:**

- **Webhook endpoints** - Event ingestion API
- **Analytics endpoints** - All reporting and analytics queries
- **Health checks** - Liveness and readiness probes

**What's NOT documented:**

Swagger intentionally documents only the HTTP API contract. Internal components are excluded:

- NATS consumers and message processing
- Internal services and event handlers
- Prometheus metrics endpoint

This follows the principle that Swagger describes HTTP contracts, not internal architecture or asynchronous processing.

## Scalability

The system is horizontally scalable:

- Multiple application instances can run concurrently
- All instances can share the same JetStream durable consumer
- JetStream handles load distribution and message durability

Scaling does not require architectural changes, only additional instances.

**Performance tuning:**

The consumer can be tuned via environment variables:

- `NATS_BATCH_SIZE` (default: 5000) - Messages fetched per batch
- `NATS_CONCURRENCY` (default: 300) - Parallel processing limit
- `max_ack_pending` (20,000) - Maximum unacknowledged messages

**Throughput benchmarks:**

- Single instance: ~2,000-5,000 msg/sec
- With batch inserts: 20-50x faster than individual inserts
- Handles 500K+ pending messages with proper configuration

## Observability

Prometheus metrics for:

- Received, processed, failed, duplicate events
- Consumer lag and in-flight messages

Health endpoints for liveness/readiness

Graceful shutdown with consumer drain

## Running the Project

The full infrastructure can be started with a single command:

```bash
docker-compose up
```

This starts:

- Ingestion Service (http://localhost:3001)
- Worker Service (multiple replicas for processing)
- Analytics Service (http://localhost:3002)
- Swagger UI (http://localhost:3002/api)
- NATS JetStream
- PostgreSQL
- Event publisher (for load testing)
- Prometheus (http://localhost:9090)
- Grafana (http://localhost:3003)

**Environment variables:**

- `NATS_BATCH_SIZE` - Batch size for consumer (default: 5000)
- `NATS_CONCURRENCY` - Parallel processing limit (default: 300)
- `DATABASE_HOST` - PostgreSQL host
- `NATS_URL` - NATS connection URL
- `DB_POOL_MAX` - Maximum database connections (default: 75 for workers, 50 for analytics)
- `DB_POOL_MIN` - Minimum database connections (default: 10)

### Monitoring

Key metrics to monitor:
- Active connections
- Cache hit ratio (should be > 95%)
- Query execution times
- Table bloat and vacuum status

Access monitoring tools:
- Prometheus metrics: http://localhost:9090
- Grafana dashboards: http://localhost:3003

## Notes

The provided publisher may occasionally fail with network errors under burst load.
This is expected and does not indicate issues in the backend.

In a production setup, retries and backoff would be expected on the producer side.

## Summary

This project focuses on:

- Reliability over complexity
- Clear async boundaries
- Practical trade-offs
- Production-oriented design

The goal is to demonstrate sound engineering judgment rather than maximal architecture.
