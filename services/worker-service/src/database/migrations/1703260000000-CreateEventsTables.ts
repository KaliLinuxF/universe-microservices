import { MigrationInterface, QueryRunner, Table, TableIndex } from 'typeorm';

export class CreateEventsTables1703260000000 implements MigrationInterface {
    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.createTable(
            new Table({
                name: 'events',
                columns: [
                    {
                        name: 'event_id',
                        type: 'text',
                        isPrimary: true,
                    },
                    {
                        name: 'timestamp',
                        type: 'timestamp with time zone',
                        isNullable: false,
                    },
                    {
                        name: 'version',
                        type: 'varchar',
                        length: '10',
                        default: "'v1'",
                    },
                    {
                        name: 'source',
                        type: 'varchar',
                        length: '50',
                        isNullable: false,
                    },
                    {
                        name: 'funnel_stage',
                        type: 'varchar',
                        length: '20',
                        isNullable: false,
                    },
                    {
                        name: 'event_type',
                        type: 'varchar',
                        length: '100',
                        isNullable: false,
                    },
                    {
                        name: 'data',
                        type: 'jsonb',
                        isNullable: false,
                    },
                    {
                        name: 'processed_at',
                        type: 'timestamp with time zone',
                        default: 'CURRENT_TIMESTAMP',
                    },
                ],
            }),
            true,
        );
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropTable('events');
    }
}
