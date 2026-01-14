import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { json, urlencoded } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
    const logger = new Logger('Analytics');

    const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        logger: ['error', 'warn', 'log', 'debug'],
    });

    app.use(json({ limit: '10mb' }));
    app.use(urlencoded({ extended: true, limit: '10mb' }));

    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: false,
            transform: true,
            transformOptions: {
                enableImplicitConversion: true,
            },
        }),
    );

    app.enableShutdownHooks();

    const config = new DocumentBuilder()
        .setTitle('Analytics Service API')
        .setDescription('Read-only analytics API for event data - optimized for reporting and dashboards')
        .setVersion('1.0')
        .addTag('analytics', 'Analytics and reporting endpoints')
        .addTag('health', 'Health check endpoints')
        .addTag('metrics', 'Prometheus metrics')
        .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api', app, document);

    const configService = app.get(ConfigService);
    const port = configService.get<number>('PORT', 3002);

    await app.listen(port, '0.0.0.0');

    logger.log(`Analytics Service running on http://localhost:${port}`);
    logger.log(`Metrics: http://localhost:${port}/metrics`);
    logger.log(`Swagger: http://localhost:${port}/api`);
}

bootstrap();
