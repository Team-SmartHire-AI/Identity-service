import { describe, expect, it } from 'vitest';
import { extractCookieValue, getSanitizedRequestPath } from '../../src/utils/request.util.js';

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

describe('extractCookieValue', () => {
  it('extracts and decodes the matching cookie value cleanly', () => {
    const header = 'sessionHint=abc; refreshToken=token%2Evalue%2E123; theme=dark';
    expect(extractCookieValue(header, 'refreshToken')).toBe('token.value.123');
  });

  it('returns null when cookie header is missing or cookie does not exist', () => {
    expect(extractCookieValue(undefined, 'refreshToken')).toBeNull();
    expect(extractCookieValue('other=123', 'refreshToken')).toBeNull();
  });
});
