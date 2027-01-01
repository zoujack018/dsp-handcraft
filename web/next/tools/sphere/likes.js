// 按图案记收藏，兼容原来的喜欢记录，换种子、换配色还是同一颗。普通球、窄带、太阳帆的编号会重名。
// 定制的 id 是固定的模板名，只传模板代号，不传字、图、颜色或玩家标识。
import { stored } from '../../../src/entry.js';
import { reportBase, reportOn } from '../../../src/telemetry.js';

const OWN = new Map(Object.entries({
  灯牌: 'sign', 写字: 'text', 前后拼: 'two', 绕一圈: 'round', 腰带: 'belt', 棋盘腰带: 'check', 斜纹腰带: 'stripe', 圆珠腰带: 'bead',
  字带: 'line', 色块: 'tiles', 跑马灯: 'lights', 锯齿: 'teeth', 警戒线: 'warning', 胶片: 'film',
}));
export function keyOf(ball) {
  if (!ball || typeof ball.id !== 'string') return null;
  if (OWN.has(ball.id)) return 'own:' + OWN.get(ball.id);
  if (!/^[a-z0-9_-]{1,20}$/.test(ball.id)) return null;
  return (ball.rings ? 'sail:' : ball.band ? 'band:' : 'ball:') + ball.id;
}

const PREFIX = 'dsphc-sphere-like:';
const online = () => globalThis.location && reportOn() && globalThis.navigator?.onLine !== false;
/** 只读大家的数，不带任何东西，不算上报：说过不留记录的（?notrack）也读，不然下架的在那儿照样出。本地打开的不读 */
const reads = () => online() || (globalThis.location?.protocol.startsWith('http') && location.hostname.includes('.') && !/^127\.|\.localhost$/.test(location.hostname) && globalThis.navigator?.onLine !== false);
const valid = (n) => Number.isSafeInteger(n) && n > 0;

/** 旧版只记了点过的图案和计数，没有当时的配色、种子与时间。 */
export function likedKeys() {
  const keys = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (!name?.startsWith(PREFIX)) continue;
      const key = name.slice(PREFIX.length);
      if (/^(ball|band|sail|own):[a-z0-9_-]{1,20}$/.test(key) && valid(Number(stored(name)))) keys.push(key);
    }
  } catch { /* 本地存储被禁用 */ }
  return keys;
}

export function createLikes(onUpdate) {
  const totals = new Map(), mine = new Map();
  let loading, board = null;
  // 旧的正数仍代表已收藏。取消时保留同一计数的负值，重新收藏不重复上报。
  function mark(key) {
    const n = mine.get(key) ?? Number(stored(PREFIX + key));
    return valid(Math.abs(n)) ? n : 0;
  }
  function read(ball) {
    const key = keyOf(ball), saved = mark(key);
    const count = Math.max(Math.abs(saved), totals.get(key) ?? 0);
    return { count: saved < 0 ? count - 1 : count, liked: saved > 0 };
  }
  function remember(key, count) {
    mine.set(key, count);
    try { localStorage.setItem(PREFIX + key, String(count)); } catch { /* 禁止存储时只记到关掉这一页 */ }
    onUpdate();
  }
  globalThis.addEventListener?.('storage', (e) => {
    if (!e.key?.startsWith(PREFIX)) return;
    mine.delete(e.key.slice(PREFIX.length));
    onUpdate();
  });

  // 一次取所有现有计数，不必随每批生成的图案发请求。晚回来的读数不能盖掉刚收藏的数。
  // 同一次还带回各出现几次、下架了哪些，发牌用（worker.js 的 rank）。旧服务器不带这两样
  async function totalsOfAll() {
    try {
      const res = await fetch(reportBase() + '/sphere-likes', { referrerPolicy: 'no-referrer' });
      if (!res.ok) return;
      const { counts, shown = {}, off = [] } = await res.json();
      for (const [key, count] of Object.entries(counts)) if (valid(count)) totals.set(key, count);
      board = { counts, shown, off };
    } catch { return; }
    onUpdate();
  }
  /** 打开一次只取一次，回 { counts, shown, off }；取不到、本地打开的回 null */
  async function load() {
    if (reads()) await (loading ??= totalsOfAll());
    return board;
  }
  async function add(ball) {
    const key = keyOf(ball), { count, liked } = read(ball);
    if (!key || liked) return;
    const first = !mark(key);
    remember(key, count + 1);
    if (!first || !online()) return;
    // 回执丢了也可能已经加过。只保留本地记号，不自动补发。
    try {
      const res = await fetch(reportBase() + '/sphere-like', {
        method: 'POST', referrerPolicy: 'no-referrer', keepalive: true, body: JSON.stringify({ kind: 'sphere', ball: key }),
      });
      if (!res.ok) return;
      const { value } = await res.json();
      // 回执到达时可能已经取消。只更新读数，不把取消过的书签点亮。
      const current = mark(key);
      if (current && valid(value) && value > Math.abs(current)) remember(key, Math.sign(current) * value);
    } catch { /* 离线也能点 */ }
  }
  function remove(ball) {
    const key = keyOf(ball), { liked, count } = read(ball);
    if (key && liked) remember(key, -count);
  }
  return { read, add, remove, load };
}
