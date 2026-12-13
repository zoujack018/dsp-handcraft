// 编号独立于设置、短码和排布种子。每次抽号前重读，刷新或切换标签页也能避开已用编号。
const KEY = 'dsp-handcraft:monitor-ips';
export const validIP = (id) => Number.isInteger(id) && id >= 1 && id <= 999;

export function createIPPool(storage, random = Math.random) {
  let history = [];
  return () => {
    try {
      const saved = JSON.parse(storage?.getItem(KEY) ?? 'null');
      if (Array.isArray(saved)) history = [...new Set(saved.filter(validIP))];
    } catch { /* 旧数据损坏时用本页记录 */ }
    const used = new Set(history);
    const fresh = used.size === 999;
    const choices = [];
    for (let i = 1; i <= 999; i++) {
      if (fresh ? i !== history.at(-1) : !used.has(i)) choices.push(i);
    }
    const id = choices[Math.floor(random() * choices.length)];
    history = fresh ? [id] : [...history, id];
    try {
      storage?.setItem(KEY, JSON.stringify(history));
    } catch {
      storage = null; // 存储已满时不能再从旧记录覆盖内存
    }
    return id;
  };
}

let store;
try { if (typeof window !== 'undefined') store = window.localStorage; } catch { /* 浏览器禁用存储 */ }
export const drawMonitorIP = createIPPool(store);
