import type { Request, Response } from 'express';
import {
  CACHE_CONTROL_VALUES,
  HTTP_HEADERS,
  HTTP_STATUS,
  RESPONSE_MESSAGES,
} from '../constants/index.ts';
import type { IHealthService } from '../services/interfaces/health.service.interface.ts';
import type { IHealthController } from './interfaces/health.controller.interface.ts';
import { sendSuccess } from '../utils/api-response.ts';

export class HealthController implements IHealthController {
  constructor(private readonly healthService: IHealthService) {}

  public readonly getHealth = (_req: Request, res: Response): void => {
    const healthStatus = this.healthService.getHealthStatus();

    res.setHeader(HTTP_HEADERS.CACHE_CONTROL, CACHE_CONTROL_VALUES.NO_STORE);
    res.setHeader(HTTP_HEADERS.PRAGMA, CACHE_CONTROL_VALUES.NO_CACHE);
    res.setHeader(HTTP_HEADERS.EXPIRES, CACHE_CONTROL_VALUES.EXPIRES_ZERO);

    sendSuccess(res, HTTP_STATUS.OK, RESPONSE_MESSAGES.HEALTH_OK, healthStatus);
  };
}
