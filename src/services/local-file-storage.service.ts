import { createReadStream } from 'node:fs';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { IFileStorageService } from './interfaces/file-storage.interface.js';

export class LocalFileStorageService implements IFileStorageService {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  public async save(storageKey: string, content: Buffer): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    await mkdir(path.dirname(filePath), { recursive: true });
    // 'wx' fails if the file already exists, preventing accidental overwrites.
    await writeFile(filePath, content, { flag: 'wx' });
  }

  public async delete(storageKey: string): Promise<void> {
    const filePath = this.resolveSafePath(storageKey);
    try {
      await unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }

  public async getReadStream(storageKey: string): Promise<NodeJS.ReadableStream> {
    const filePath = this.resolveSafePath(storageKey);
    await access(filePath);
    return createReadStream(filePath);
  }

  private resolveSafePath(storageKey: string): string {
    const resolved = path.resolve(this.baseDir, storageKey);
    if (!resolved.startsWith(`${this.baseDir}${path.sep}`)) {
      throw new Error('Invalid storage path');
    }
    return resolved;
  }
}
