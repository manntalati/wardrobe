import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FileStorage, PutFileInput } from './types.js';

/** Mount path the app serves local uploads from. */
export const LOCAL_UPLOADS_ROUTE = '/uploads';

const SAFE_KEY = /^[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*\.[a-z0-9]+$/;

/**
 * Stores files on local disk. Meant for development: files are lost whenever
 * a hosted container is replaced.
 */
export class LocalFileStorage implements FileStorage {
  private readonly root: string;

  constructor(
    rootDir: string,
    private readonly publicBaseUrl: string,
  ) {
    this.root = path.resolve(rootDir);
  }

  get directory(): string {
    return this.root;
  }

  async put({ key, body }: PutFileInput): Promise<{ url: string }> {
    const filePath = this.resolve(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, body);
    return { url: `${this.publicBaseUrl}${LOCAL_UPLOADS_ROUTE}/${key}` };
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  private resolve(key: string): string {
    if (!SAFE_KEY.test(key)) throw new Error(`Refusing unsafe storage key: ${key}`);
    return path.join(this.root, key);
  }
}
