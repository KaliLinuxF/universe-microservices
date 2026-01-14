import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PrometheusService } from '../../prometheus/prometheus.service';

@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
    constructor(private readonly prometheus: PrometheusService) {}

    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        const request = context.switchToHttp().getRequest();
        const response = context.switchToHttp().getResponse();
        const startTime = Date.now();

        return next.handle().pipe(
            tap({
                next: () => {
                    const duration = (Date.now() - startTime) / 1000;
                    this.prometheus.observeHttpRequest(
                        request.method,
                        request.route?.path || request.url,
                        response.statusCode,
                        duration,
                    );
                },
                error: (error) => {
                    const duration = (Date.now() - startTime) / 1000;
                    this.prometheus.observeHttpRequest(
                        request.method,
                        request.route?.path || request.url,
                        error.status || 500,
                        duration,
                    );
                },
            }),
        );
    }
}
