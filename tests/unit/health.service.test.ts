import { describe, expect, it } from 'vitest';
import { HEALTH_STATUS_VALUES } from '../../src/constants/index.js';
import { HealthService } from '../../src/services/health.service.js';

describe('HealthService', () => {
  it('returns UP status, configured service name, valid ISO timestamp, and non-negative uptime', () => {
    const healthService = new HealthService('identity-service');
    const result = healthService.getHealthStatus();

    expect(result.service).toBe('identity-service');
    expect(result.status).toBe(HEALTH_STATUS_VALUES.UP);
    expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
    expect(result.uptime).toBeGreaterThanOrEqual(0);
  });
});
