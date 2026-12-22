import type { HealthStatus } from '../health.service.js';

export interface IHealthService {
  getHealthStatus(): HealthStatus;
}
