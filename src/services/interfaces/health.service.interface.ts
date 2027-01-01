import type { HealthStatus } from '../health.service';

export interface IHealthService {
  getHealthStatus(): HealthStatus;
}
