import type { IBaseRepository } from '../../src/repositories/interfaces/base.repository.interface.js';

export abstract class BaseInMemoryRepository<
  T extends { id: ID },
  ID = string,
> implements IBaseRepository<T, ID> {
  private readonly items: T[];

  constructor(initialData: readonly T[] = []) {
    this.items = initialData.map((item) => this.clone(item));
  }

  protected abstract clone(item: T): T;

  protected getAllSync(): T[] {
    return this.items;
  }

  protected findByIdSync(id: ID): T | undefined {
    return this.items.find((item) => item.id === id);
  }

  protected pushSync(item: T): T {
    const cloned = this.clone(item);
    this.items.push(cloned);
    return this.clone(cloned);
  }

  public async findAll(): Promise<T[]> {
    return this.items.map((item) => this.clone(item));
  }

  public async findById(id: ID): Promise<T | null> {
    const found = this.items.find((item) => item.id === id);
    return found ? this.clone(found) : null;
  }

  public async create(item: T): Promise<T> {
    const cloned = this.clone(item);
    this.items.push(cloned);
    return this.clone(cloned);
  }

  public async update(id: ID, data: Partial<T>): Promise<T | null> {
    const index = this.items.findIndex((item) => item.id === id);
    if (index === -1) {
      return null;
    }

    const existing = this.items[index] as T;
    const updated = this.clone({
      ...existing,
      ...data,
      id: existing.id,
    });
    this.items[index] = updated;

    return this.clone(updated);
  }

  public async delete(id: ID): Promise<boolean> {
    const index = this.items.findIndex((item) => item.id === id);
    if (index === -1) {
      return false;
    }

    this.items.splice(index, 1);
    return true;
  }
}
