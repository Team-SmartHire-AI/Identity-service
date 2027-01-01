export interface IFileStorageService {
  save(storageKey: string, content: Buffer): Promise<void>;
  delete(storageKey: string): Promise<void>;
  getReadStream(storageKey: string): Promise<NodeJS.ReadableStream>;
}
