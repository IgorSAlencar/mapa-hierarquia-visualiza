import type { TerritoryData } from './territoryApi';

export const TERRITORY_TTL = 60 * 60_000;
const STORE = 'snapshots';
const MAX_ENTRIES = 8;
type Snapshot = { data: TerritoryData; expiresAt: number };

// The national GeoJSON can exceed the localStorage quota. Keep the browser
// cache optional so private browsing and quota errors never block the map.
let generation = 0;
function openStore(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('mapa-territorios', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE).createIndex('expiresAt', 'expiresAt');
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Cache de territórios bloqueado.'));
    request.onsuccess = () => {
      const db = request.result;
      try {
        resolve(db.transaction(STORE, mode).objectStore(STORE));
      } catch (error) {
        reject(error);
      } finally {
        db.close(); // Close after the transaction completes.
      }
    };
  });
}

async function read(key: string): Promise<Snapshot | undefined> {
  const store = await openStore('readonly');
  return new Promise((resolve, reject) => {
    const request = store.get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function save(key: string, snapshot: Snapshot, version: number) {
  const store = await openStore('readwrite');
  if (version !== generation) return;
  if (!snapshot.data.available) {
    store.delete(key);
    return;
  }
  store.put(snapshot, key);
  // Iterate only the index, without decoding the other maps.
  const cursor = store.index('expiresAt').openKeyCursor(null, 'prev');
  let count = 0;
  cursor.onsuccess = () => {
    const entry = cursor.result;
    if (!entry) return;
    if (Number(entry.key) <= Date.now() || ++count > MAX_ENTRIES) store.delete(entry.primaryKey);
    entry.continue();
  };
}

export function clearTerritoryCache() {
  generation++;
  void openStore('readwrite').then(store => store.clear()).catch(() => undefined);
}

export async function cachedTerritory(scope: string, signal: AbortSignal, useStored: boolean,
  load: () => Promise<TerritoryData>): Promise<Snapshot> {
  const key = JSON.stringify([import.meta.env.VITE_API_BASE_URL ?? '', scope]);
  const version = generation;
  if (useStored) {
    const saved = await read(key).catch(() => undefined);
    signal.throwIfAborted();
    if (version === generation && saved?.data.available && saved.expiresAt > Date.now()) return saved;
  }
  const data = await load();
  signal.throwIfAborted();
  const snapshot = { data, expiresAt: Date.now() + (data.available ? TERRITORY_TTL : 5 * 60_000) };
  void save(key, snapshot, version).catch(() => undefined);
  return snapshot;
}
