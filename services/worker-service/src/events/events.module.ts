import { Module } from '@nestjs/common';
import { EventsService } from './events.service';
import { EventsConsumer } from './events.consumer';
import { DlqModule } from '../dlq/dlq.module';

@Module({
    imports: [DlqModule],
    providers: [EventsService, EventsConsumer],
    exports: [EventsService],
})
export class EventsModule {}
