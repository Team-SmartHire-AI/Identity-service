import type { HealthStatus } from '../health.service.ts';

export interface IHealthService {
  getHealthStatus(): HealthStatus;
}
