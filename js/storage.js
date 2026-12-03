// Persistance locale (IndexedDB) : les documents restent sur l'iPad, hors ligne.
const DB = 'cicero';
const STORE = 'docs';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const r = fn(store);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  });
}

export const saveDoc = (id, doc) => tx('readwrite', (s) => s.put({ id, name: doc.name, updated: Date.now(), pages: doc.pages.length, doc }));
export const loadDoc = (id) => tx('readonly', (s) => s.get(id)).then((r) => r && r.doc);
export const deleteDoc = (id) => tx('readwrite', (s) => s.delete(id));
export const listDocs = () => tx('readonly', (s) => s.getAll()).then((all) => (all || []).map(({ id, name, updated, pages }) => ({ id, name, updated, pages })).sort((a, b) => b.updated - a.updated));

export const getLastId = () => localStorage.getItem('cicero:last');
export const setLastId = (id) => localStorage.setItem('cicero:last', id);
