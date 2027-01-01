// 收藏时留下当时的画法，供 DIY 复用。字和图片只存在自己的浏览器里。
import { likedKeys } from './likes.js';

const STORE = 'patterns';
const snapshot = (item) => typeof structuredClone === 'function' ? structuredClone(item) : item;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('dsphc-sphere-favorites', 1);
    let blocked = false;
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onerror = () => reject(req.error);
    req.onblocked = () => { blocked = true; resolve(null); };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

export function createFavorites() {
  const memory = new Map(), removed = new Set();
  let opening, latest = 0;

  async function access(mode, action) {
    try {
      const db = await (opening ??= openDB());
      if (!db) return;
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE, mode), request = action(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => resolve();
      });
    } catch { /* 没有 IndexedDB、禁止存储或空间不足时，保留当前页的快照 */ }
  }

  function save(key, record) {
    if (!key) return;
    latest = Math.max(latest + 1, Date.now());
    const item = { key, record: snapshot(record), at: latest };
    removed.delete(key);
    memory.set(key, item);
    return access('readwrite', (store) => store.put(item));
  }

  function remove(key) {
    if (!key) return;
    // 先从本页移除。已经开始的读取可能迟到，删除事务也可能被浏览器拒绝。
    memory.delete(key);
    removed.add(key);
    return access('readwrite', (store) => store.delete(key));
  }

  async function all() {
    const rows = await access('readonly', (store) => store.getAll());
    const entries = new Map((rows ?? []).map((item) => [item.key, item]));
    for (const [key, item] of memory) {
      // IndexedDB 读出的是独立副本。内存里的也复制一份，DIY 编辑时不动原图。
      if ((entries.get(key)?.at ?? 0) < item.at) entries.set(key, snapshot(item));
    }
    // 旧版只记喜欢的图案编号，交给生成器从模板复原，排在有准确时间的收藏后。
    for (const key of likedKeys()) if (!entries.has(key)) entries.set(key, { key, record: null, at: 0 });
    for (const key of removed) entries.delete(key);
    return [...entries.values()].sort((a, b) => b.at - a.at).map(({ key, record }) => ({ key, record }));
  }
  async function layerKeys() {
    const keys = await access('readonly', (store) => store.getAllKeys());
    const allKeys = new Set([...(keys ?? []), ...memory.keys()]);
    return [...allKeys].filter((k) => typeof k === 'string' && k.startsWith('layer:') && !removed.has(k));
  }
  return { save, remove, all, layerKeys };
}
