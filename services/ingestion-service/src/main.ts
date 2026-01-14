import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { json, urlencoded } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
    const logger = new Logger('Ingestion');

    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        logger: ['error', 'warn', 'log', 'debug'],
    });

    app.use(json({ limit: '200mb' }));
    app.use(urlencoded({ extended: true, limit: '200mb' }));

    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: false,
            transform: true,
            transformOptions: {
                enableImplicitConversion: true,
            },
            disableErrorMessages: false,
        }),
    );

    app.enableShutdownHooks();

    const config = new DocumentBuilder()
        .setTitle('Ingestion Service API')
        .setDescription('High-throughput event ingestion service - 50k events/sec')
        .setVersion('1.0')
        .addTag('webhook', 'Event ingestion endpoint')
        .addTag('health', 'Health check endpoints')
        .addTag('metrics', 'Prometheus metrics')
        .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api', app, document);

    const configService = app.get(ConfigService);
    const port = configService.get<number>('PORT', 3001);

    await app.listen(port, '0.0.0.0');

    logger.log(`Ingestion Service running on http://localhost:${port}`);
    logger.log(`Metrics: http://localhost:${port}/metrics`);
    logger.log(`Swagger: http://localhost:${port}/api`);
}

bootstrap();
