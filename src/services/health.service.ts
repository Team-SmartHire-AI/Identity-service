import { HEALTH_STATUS_VALUES } from '../constants/index.js';
import type { IHealthService } from './interfaces/health.service.interface.js';

export interface HealthStatus {
  service: string;
  status: typeof HEALTH_STATUS_VALUES.UP;
  timestamp: string;
  uptime: number;
}

export class HealthService implements IHealthService {
  constructor(private readonly serviceName: string) {}

  public getHealthStatus(): HealthStatus {
    return {
      service: this.serviceName,
      status: HEALTH_STATUS_VALUES.UP,
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
    };
  }
}
