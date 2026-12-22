import { describe, expect, it } from 'vitest';
import { getSanitizedRequestPath } from '../../src/utils/request.util.js';

describe('getSanitizedRequestPath', () => {
  it('strips query parameters from originalUrl', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '/api/v1/examples?token=secret-jwt&apiKey=123',
      baseUrl: '/api/v1',
      path: '/examples',
    });

    expect(result).toBe('/api/v1/examples');
  });

  it('strips hash fragments if present', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '/health#section?token=abc',
      baseUrl: '',
      path: '/health',
    });

    expect(result).toBe('/health');
  });

  it('falls back to baseUrl + path when originalUrl is empty', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '',
      baseUrl: '/api/v1',
      path: '/examples',
    });

    expect(result).toBe('/api/v1/examples');
  });

  it('returns root slash when all path fields are empty', () => {
    const result = getSanitizedRequestPath({
      originalUrl: '',
      baseUrl: '',
      path: '',
    });

    expect(result).toBe('/');
  });
});
