import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
    const logger = new Logger('Worker');

    const app = await NestFactory.create(AppModule, {
        logger: ['error', 'warn', 'log', 'debug'],
    });

    const configService = app.get(ConfigService);
    const hostname = require('os').hostname();
    const workerId = configService.get<string>('WORKER_ID', hostname);
    const batchSize = configService.get<number>('NATS_BATCH_SIZE', 2000);
    const port = configService.get<number>('PORT', 3000);

    app.enableShutdownHooks();

    await app.listen(port, '0.0.0.0');

    logger.log(`Worker Service started: ${workerId}`);
    logger.log(`HTTP server listening port: ${port}`);
    logger.log(`Batch size: ${batchSize}`);
    logger.log(`Database pool: ${configService.get('DB_POOL_MIN')}-${configService.get('DB_POOL_MAX')} connections`);
    logger.log(`Processing events from NATS...`);
}

bootstrap();
