import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.js';

const BASE = { DATABASE_URL: 'postgres://localhost/wardrobe' };

describe('loadConfig', () => {
  it('applies development defaults', () => {
    expect(loadConfig(BASE)).toEqual({
      port: 4000,
      databaseUrl: 'postgres://localhost/wardrobe',
      corsOrigins: ['http://localhost:5173'],
      maxUploadBytes: 10 * 1024 * 1024,
      storage: { driver: 'local', uploadDir: './uploads', publicBaseUrl: 'http://localhost:4000' },
      ai: { enabled: false, model: 'claude-opus-5-5', requestsPerHour: 30 },
    });
  });

  it('turns AI on when an Anthropic key is set, with an optional model override', () => {
    const config = loadConfig({ ...BASE, ANTHROPIC_API_KEY: 'sk-ant-test', ANTHROPIC_MODEL: 'claude-sonnet-5-5' });
    expect(config.ai).toEqual({ enabled: true, model: 'claude-sonnet-5-5', requestsPerHour: 30 });
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(new ConfigError('DATABASE_URL is required'));
  });

  it('parses a list of CORS origins', () => {
    const config = loadConfig({ ...BASE, CORS_ORIGIN: 'https://a.example.com/, https://b.example.com' });
    expect(config.corsOrigins).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('builds the default S3 public URL from bucket and region', () => {
    const config = loadConfig({ ...BASE, STORAGE_DRIVER: 's3', S3_BUCKET: 'closet', S3_REGION: 'us-east-2' });
    expect(config.storage).toEqual({
      driver: 's3',
      bucket: 'closet',
      region: 'us-east-2',
      endpoint: undefined,
      forcePathStyle: false,
      publicBaseUrl: 'https://closet.s3.us-east-2.amazonaws.com',
    });
  });

  it('requires bucket and region for S3', () => {
    expect(() => loadConfig({ ...BASE, STORAGE_DRIVER: 's3' })).toThrow('S3_BUCKET is required');
  });

  it('rejects an unknown storage driver', () => {
    expect(() => loadConfig({ ...BASE, STORAGE_DRIVER: 'firebase' })).toThrow(/STORAGE_DRIVER/);
  });

  it('rejects a non-numeric upload limit', () => {
    expect(() => loadConfig({ ...BASE, MAX_UPLOAD_BYTES: '10MB' })).toThrow(/MAX_UPLOAD_BYTES/);
  });
});
