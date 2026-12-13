/** 供应商适配器注册表：新增供应商只需实现 SupplierAdapter 并在此注册 */
import type { SupplierAdapterCtor } from '@digital-mall/supplier-sdk';
import { MockSupplierAdapterCtor } from './mock/adapter';
import { HttpSupplierAdapterCtor } from './http/adapter';
import { CsvSupplierAdapterCtor } from './csv/adapter';

const registry = new Map<string, SupplierAdapterCtor>();

export function registerAdapter(id: string, ctor: SupplierAdapterCtor): void {
  registry.set(id, ctor);
}

export function getAdapterCtor(id: string): SupplierAdapterCtor | undefined {
  return registry.get(id) ?? registry.get('mock');
}

export function listAdapters(): { id: string; ctor: SupplierAdapterCtor }[] {
  return [...registry.entries()].map(([id, ctor]) => ({ id, ctor }));
}

registerAdapter('mock', MockSupplierAdapterCtor);
registerAdapter('http', HttpSupplierAdapterCtor);
registerAdapter('csv', CsvSupplierAdapterCtor);
