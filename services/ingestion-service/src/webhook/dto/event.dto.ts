import { IsString, IsNotEmpty, IsObject, IsOptional, IsEnum, IsISO8601 } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export enum EventSource {
    WEB = 'web',
    MOBILE = 'mobile',
    API = 'api',
    BACKEND = 'backend',
}

export enum FunnelStage {
    AWARENESS = 'awareness',
    CONSIDERATION = 'consideration',
    CONVERSION = 'conversion',
    RETENTION = 'retention',
}

export enum EventType {
    PAGE_VIEW = 'page_view',
    BUTTON_CLICK = 'button_click',
    FORM_SUBMIT = 'form_submit',
    PURCHASE = 'purchase',
    SIGNUP = 'signup',
    LOGIN = 'login',
    LOGOUT = 'logout',
    CUSTOM = 'custom',
}

export class BaseEventDto {
    @ApiProperty({
        description: 'Unique event identifier',
        example: 'evt_1234567890abcdef',
    })
    @IsString()
    @IsNotEmpty()
    eventId: string;

    @ApiProperty({
        description: 'Event timestamp in ISO 8601 format',
        example: '2026-01-08T12:00:00.000Z',
    })
    @IsISO8601()
    @IsNotEmpty()
    timestamp: string;

    @ApiProperty({
        description: 'Event version',
        example: 'v1',
        required: false,
    })
    @IsString()
    @IsOptional()
    version?: string;

    @ApiProperty({
        description: 'Event source',
        enum: EventSource,
        example: EventSource.WEB,
    })
    @IsEnum(EventSource)
    @IsNotEmpty()
    source: EventSource;

    @ApiProperty({
        description: 'Funnel stage',
        enum: FunnelStage,
        example: FunnelStage.CONVERSION,
    })
    @IsEnum(FunnelStage)
    @IsNotEmpty()
    funnelStage: FunnelStage;

    @ApiProperty({
        description: 'Event type',
        enum: EventType,
        example: EventType.BUTTON_CLICK,
    })
    @IsEnum(EventType)
    @IsNotEmpty()
    eventType: EventType;

    @ApiProperty({
        description: 'Event data payload',
        example: { userId: '12345', product: 'Premium Plan' },
    })
    @IsObject()
    @IsNotEmpty()
    data: Record<string, any>;
}
