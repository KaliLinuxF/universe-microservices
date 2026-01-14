import { Controller, Post, Body, HttpCode, HttpStatus, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { WebhookService } from './webhook.service';
import { BaseEventDto } from './dto/event.dto';
import { HttpMetricsInterceptor } from '../common/interceptors/http-metrics.interceptor';

@ApiTags('webhook')
@Controller('webhook')
@UseGuards(ThrottlerGuard)
@UseInterceptors(HttpMetricsInterceptor)
export class WebhookController {
    constructor(private readonly webhookService: WebhookService) {}

    @Post()
    @HttpCode(HttpStatus.ACCEPTED)
    @ApiOperation({
        summary: 'Receive events in batch',
        description: 'Accepts single event or array of events. Batch publishing to NATS for performance.',
    })
    @ApiBody({
        type: BaseEventDto,
        isArray: true,
        examples: {
            single: {
                summary: 'Single event',
                value: {
                    eventId: '123e4567-e89b-12d3-a456-426614174000',
                    timestamp: '2025-01-08T10:00:00Z',
                    source: 'facebook',
                    funnelStage: 'top',
                    eventType: 'ad.view',
                    data: {},
                },
            },
            batch: {
                summary: 'Batch of events',
                value: [
                    {
                        eventId: '123',
                        timestamp: '2025-01-08T10:00:00Z',
                        source: 'facebook',
                        funnelStage: 'top',
                        eventType: 'ad.view',
                        data: {},
                    },
                    {
                        eventId: '456',
                        timestamp: '2025-01-08T10:00:01Z',
                        source: 'tiktok',
                        funnelStage: 'bottom',
                        eventType: 'purchase',
                        data: {},
                    },
                ],
            },
        },
    })
    @ApiResponse({ status: 202, description: 'Events accepted for processing' })
    @ApiResponse({ status: 400, description: 'Invalid event data' })
    async receiveEvent(@Body() body: BaseEventDto | BaseEventDto[]): Promise<{
        status: string;
        received: number;
    }> {
        const events = Array.isArray(body) ? body : [body];
        const received = await this.webhookService.handleBatch(events);

        return {
            status: 'accepted',
            received,
        };
    }
}
