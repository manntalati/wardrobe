export type StorageConfig =
  | {
      driver: 'local';
      uploadDir: string;
      /** Public URL of this API; photo URLs become `${publicBaseUrl}/uploads/<key>`. */
      publicBaseUrl: string;
    }
  | {
      driver: 's3';
      bucket: string;
      region: string;
      /** Base URL objects are publicly readable from; photo URLs become `${publicBaseUrl}/<key>`. */
      publicBaseUrl: string;
      endpoint?: string;
      forcePathStyle: boolean;
    };

export interface AiConfig {
  /** False when ANTHROPIC_API_KEY is unset; AI features then return 503. */
  enabled: boolean;
  model: string;
  /** Per-client limit on outfit and shopping requests, which cost money. */
  requestsPerHour: number;
}

export interface Config {
  port: number;
  databaseUrl: string;
  corsOrigins: string[] | '*';
  maxUploadBytes: number;
  storage: StorageConfig;
  ai: AiConfig;
}

type Env = Record<string, string | undefined>;

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const DEFAULT_PORT = 4000;
const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const DEFAULT_MODEL = 'claude-opus-5-5';
const DEFAULT_AI_REQUESTS_PER_HOUR = 30;

export function loadDatabaseUrl(env: Env = process.env): string {
  return required(env, 'DATABASE_URL');
}

export function loadConfig(env: Env = process.env): Config {
  const port = positiveInt(env, 'PORT', DEFAULT_PORT);
  return {
    port,
    databaseUrl: loadDatabaseUrl(env),
    corsOrigins: parseCorsOrigins(env.CORS_ORIGIN),
    maxUploadBytes: positiveInt(env, 'MAX_UPLOAD_BYTES', DEFAULT_MAX_UPLOAD_BYTES),
    storage: loadStorageConfig(env, port),
    ai: {
      enabled: Boolean(env.ANTHROPIC_API_KEY?.trim()),
      model: env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL,
      requestsPerHour: positiveInt(env, 'AI_REQUESTS_PER_HOUR', DEFAULT_AI_REQUESTS_PER_HOUR),
    },
  };
}

function loadStorageConfig(env: Env, port: number): StorageConfig {
  const driver = (env.STORAGE_DRIVER ?? 'local').trim().toLowerCase();

  if (driver === 'local') {
    return {
      driver: 'local',
      uploadDir: env.LOCAL_UPLOAD_DIR?.trim() || './uploads',
      publicBaseUrl: stripTrailingSlash(env.PUBLIC_BASE_URL?.trim() || `http://localhost:${port}`),
    };
  }

  if (driver === 's3') {
    const bucket = required(env, 'S3_BUCKET');
    const region = required(env, 'S3_REGION');
    const endpoint = env.S3_ENDPOINT?.trim() || undefined;
    const forcePathStyle = env.S3_FORCE_PATH_STYLE?.trim().toLowerCase() === 'true';
    const publicBaseUrl =
      env.S3_PUBLIC_BASE_URL?.trim() ||
      (endpoint ? undefined : `https://${bucket}.s3.${region}.amazonaws.com`);
    if (!publicBaseUrl) {
      throw new ConfigError('S3_PUBLIC_BASE_URL is required when S3_ENDPOINT is set');
    }
    return {
      driver: 's3',
      bucket,
      region,
      endpoint,
      forcePathStyle,
      publicBaseUrl: stripTrailingSlash(publicBaseUrl),
    };
  }

  throw new ConfigError(`STORAGE_DRIVER must be "local" or "s3", got "${env.STORAGE_DRIVER}"`);
}

function parseCorsOrigins(value: string | undefined): string[] | '*' {
  const raw = value?.trim() || 'http://localhost:5173';
  if (raw === '*') return '*';
  return raw
    .split(',')
    .map((origin) => stripTrailingSlash(origin.trim()))
    .filter(Boolean);
}

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(`${name} is required`);
  return value;
}

function positiveInt(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new ConfigError(`${name} must be a positive integer, got "${raw}"`);
  }
  return value;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}
