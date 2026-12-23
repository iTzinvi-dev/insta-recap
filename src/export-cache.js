// Keep the last opened export on this device so Explore can reuse it after
// the Wrapped page. Nothing is uploaded. Cleared when the user picks another export.

const DB = 'insta-recap';
const STORE = 'last-export';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const req = fn(store);
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveExportCache({ files, items } = {}) {
  try {
    const payload = {
      files: (files || []).map((file) => ({ name: file.name, type: file.type, blob: file })),
      items: (items || []).map(({ path, file }) => ({ path, name: file.name, type: file.type, blob: file })),
      savedAt: Date.now(),
    };
    if (!payload.files.length && !payload.items.length) return;
    await withStore('readwrite', (store) => store.put(payload, 'current'));
  } catch { /* private mode or quota: Explore can still ask for the zip again */ }
}

export async function loadExportCache() {
  try {
    const payload = await withStore('readonly', (store) => store.get('current'));
    if (!payload) return null;
    const files = (payload.files || []).map((f) => new File([f.blob], f.name, { type: f.type }));
    const items = (payload.items || []).map((f) => ({ path: f.path, file: new File([f.blob], f.name, { type: f.type }) }));
    if (!files.length && !items.length) return null;
    return { files, items };
  } catch { return null; }
}

export async function clearExportCache() {
  try { await withStore('readwrite', (store) => store.delete('current')); } catch { /* ignore */ }
}
