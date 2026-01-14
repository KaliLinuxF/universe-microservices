import { Entity, Column, PrimaryColumn, Index } from 'typeorm';

@Entity('events')
@Index(['source', 'eventType'])
@Index(['funnelStage'])
@Index(['timestamp'])
export class EventEntity {
    @PrimaryColumn('text', { name: 'event_id' })
    eventId: string;

    @PrimaryColumn({ type: 'timestamp with time zone' })
    @Index()
    timestamp: Date;

    @Column({ type: 'varchar', length: 50 })
    source: string;

    @Column({ type: 'varchar', length: 20, name: 'funnel_stage' })
    funnelStage: string;

    @Column({ type: 'varchar', length: 100, name: 'event_type' })
    eventType: string;

    @Column({ type: 'jsonb' })
    data: Record<string, any>;
}
