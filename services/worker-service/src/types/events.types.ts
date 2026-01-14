export interface Event {
    eventId: string;
    timestamp: string;
    version?: string;
    source: string;
    funnelStage: string;
    eventType: string;
    data: Record<string, any>;
}
