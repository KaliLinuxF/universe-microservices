import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Simplify database schema by removing:
 * - Partitioning (convert back to regular table)
 * - All indexes except PRIMARY KEY
 * - JSONB indexes
 * - Unused columns (version, processedAt)
 */
export class SimplifySchema1704200000000 implements MigrationInterface {
    private logger = {
        log: (message: string) => console.log(`[Migration] ${message}`),
    };

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE events_new (
                event_id TEXT NOT NULL,
                timestamp TIMESTAMPTZ NOT NULL,
                source VARCHAR(50) NOT NULL,
                funnel_stage VARCHAR(20) NOT NULL,
                event_type VARCHAR(100) NOT NULL,
                data JSONB NOT NULL,
                PRIMARY KEY (event_id, timestamp)
            )
        `);

        await queryRunner.query(`
            INSERT INTO events_new (event_id, timestamp, source, funnel_stage, event_type, data)
            SELECT event_id, timestamp, source, funnel_stage, event_type, data
            FROM events
        `);

        await queryRunner.query(`DROP TABLE IF EXISTS events CASCADE`);
        await queryRunner.query(`ALTER TABLE events_new RENAME TO events`);

        await queryRunner.query(`DROP FUNCTION IF EXISTS cleanup_event_dedup_cache()`);
        await queryRunner.query(`DROP TABLE IF EXISTS event_dedup_cache`);

        this.logger.log('Schema simplified: removed partitioning, indexes, and unused columns');
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE events_backup AS SELECT * FROM events
        `);

        await queryRunner.query(`DROP TABLE events`);
        await queryRunner.query(`
            CREATE TABLE events (
                event_id TEXT NOT NULL,
                timestamp TIMESTAMPTZ NOT NULL,
                version VARCHAR(10) NOT NULL DEFAULT 'v1',
                source VARCHAR(50) NOT NULL,
                funnel_stage VARCHAR(20) NOT NULL,
                event_type VARCHAR(100) NOT NULL,
                data JSONB NOT NULL,
                processed_at TIMESTAMPTZ DEFAULT NOW(),
                PRIMARY KEY (event_id, timestamp)
            ) PARTITION BY RANGE (timestamp)
        `);

        await queryRunner.query(`
            INSERT INTO events (event_id, timestamp, version, source, funnel_stage, event_type, data, processed_at)
            SELECT event_id, timestamp, 'v1', source, funnel_stage, event_type, data, NOW()
            FROM events_backup
        `);

        await queryRunner.query(`DROP TABLE events_backup`);
    }
}
