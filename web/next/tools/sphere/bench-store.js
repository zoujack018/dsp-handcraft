// DIY 拼到一半的球存在自己的浏览器里，下次接着拼。单独一个库，和收藏互不影响；存不了就只留到关掉这一页
const NAME = 'dsphc-sphere-bench', STORE = 'now';
let opening = null;
const db = () => (opening ??= new Promise((ok, fail) => {
  const req = indexedDB.open(NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; ok(req.result); };
  req.onerror = req.onblocked = () => fail(req.error);
}));
async function access(mode, action) {
  try {
    const store = (await db()).transaction(STORE, mode).objectStore(STORE), req = action(store);
    return await new Promise((ok) => { req.onsuccess = () => ok(req.result); req.onerror = () => ok(null); });
  } catch { return null; }
}
export const load = () => access('readonly', (s) => s.get(1));
export const save = (value) => access('readwrite', (s) => s.put(value, 1));
