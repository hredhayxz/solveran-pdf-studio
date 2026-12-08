/**
 * Signature vault: persisted locally in IndexedDB for 1-click reuse.
 * Gracefully degrades to an in-memory map when IndexedDB is unavailable
 * (private mode, jsdom) so the UI never breaks.
 */

export interface SavedSignature {
  id: string;
  name: string;
  /** Transparent PNG data URL. */
  dataUrl: string;
  createdAt: number;
}

const DB_NAME = 'solveran-pdf-studio';
const DB_VERSION = 1;
const STORE = 'signatures';

const memoryFallback: SavedSignature[] = [];
let memoryMode = false;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export async function listSignatures(): Promise<SavedSignature[]> {
  if (memoryMode) return [...memoryFallback].sort((a, b) => b.createdAt - a.createdAt);
  try {
    const db = await openDb();
    const all = await requestToPromise(
      db.transaction(STORE, 'readonly').objectStore(STORE).getAll() as IDBRequest<SavedSignature[]>,
    );
    db.close();
    return all.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    memoryMode = true;
    return [...memoryFallback].sort((a, b) => b.createdAt - a.createdAt);
  }
}

export async function saveSignature(name: string, dataUrl: string): Promise<SavedSignature> {
  const entry: SavedSignature = {
    id: `sig-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim() || 'Signature',
    dataUrl,
    createdAt: Date.now(),
  };
  if (memoryMode) {
    memoryFallback.push(entry);
    return entry;
  }
  try {
    const db = await openDb();
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).add(entry));
    db.close();
    return entry;
  } catch {
    memoryMode = true;
    memoryFallback.push(entry);
    return entry;
  }
}

export async function deleteSignature(id: string): Promise<void> {
  if (memoryMode) {
    const index = memoryFallback.findIndex((entry) => entry.id === id);
    if (index >= 0) memoryFallback.splice(index, 1);
    return;
  }
  try {
    const db = await openDb();
    await requestToPromise(db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id));
    db.close();
  } catch {
    memoryMode = true;
    const index = memoryFallback.findIndex((entry) => entry.id === id);
    if (index >= 0) memoryFallback.splice(index, 1);
  }
}

/** Test hook. */
export function resetSignatureVault(): void {
  memoryFallback.length = 0;
  memoryMode = false;
}
