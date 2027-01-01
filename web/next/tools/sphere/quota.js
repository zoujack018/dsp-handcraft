// 「换一批」限次：一开始有几次，用掉以后隔一会儿回一次，这个浏览器的几个标签页共用。
// 每一类手上那批也记着：刷新、换个分类再回来，出的还是刚才那批，捞不到新图。
// 都只存在玩家的浏览器里，不发给服务器；清掉浏览器数据就重新算，这里挡不住（docs/sphere.md「限次」）。
import { stored } from '../../../src/entry.js';

/** most 一开始几次，也是最多攒几次，写 0 就不限，出图也回到每次全新；every 隔几秒回一次；keep 隔几分钟没来，再打开就出新的一批 */
export const LIMIT = { most: 5, every: 15, keep: 60 };

const FULL = 'dsphc-sphere-quota', BATCHES = 'dsphc-sphere-batch';
const save = (store, key, value) => { try { globalThis[store].setItem(key, value); } catch { /* 不让存：只记到关掉这一页 */ } };
/** 存着的 { last 正看着哪一类, at 上次来, kinds: { 分类: { seed 批号, ids 出过的图案，照次序 } } }，读不出来的当没有 */
function load(store) {
  try {
    const x = JSON.parse(globalThis[store].getItem(BATCHES));
    return x && Number.isFinite(x.at) && x.kinds && typeof x.kinds === 'object' ? x : null;
  } catch { return null; }
}
const good = (b) => Number.isSafeInteger(b?.seed) && Array.isArray(b.ids);

/** tell(一句话) 在页面下方弹通知：头一回用光时说一次规矩，没次数还点就再说 */
export function createQuota({ most, every, keep } = LIMIT, tell = () => {}) {
  const step = every * 1000;
  // 只记一个数：几点能攒满。晚一格就是少一次，不用定时去加
  let mine = 0;
  function put(full) { mine = full; save('localStorage', FULL, String(full)); }
  function full() {
    const top = Date.now() + most * step;
    mine = Math.max(mine, Number(stored(FULL)) || 0); // 别的标签页用掉的也记着，存的被清了还在
    // 电脑的时间往回拨过，攒满的时刻就远在后头：当作刚用完，存回去接着攒，不多给也不锁死
    if (mine > top) put(top);
    return mine;
  }
  /** 还要等几毫秒才能换，0 是现在就能 */
  const wait = () => (most ? Math.max(0, full() - Date.now() - (most - 1) * step) : 0);
  let told = false;
  /** 用掉一次，回成没成 */
  function spend() {
    if (!most) return true;
    const ok = !wait();
    if (ok) put(Math.max(full(), Date.now()) + step);
    show();
    if (!ok || (!told && wait())) { told = true; tell(`连着最多换 ${most} 次，之后每 ${every} 秒换一次`); }
    return ok;
  }

  // 按钮上直接写还要等几秒，到点自己变回来。页面每次重画左栏都会写回「换一批」，画完叫一次
  let timer = 0;
  function show() {
    clearTimeout(timer);
    const all = globalThis.document?.querySelectorAll('[data-act="more"], [data-act="options"]') ?? [], ms = wait(), left = Math.ceil(ms / 1000);
    for (const b of all) {
      const at = Number(b.dataset.wait ?? 0), text = b.querySelector('span').firstChild;
      if (at === left) continue;
      if (left) { b.dataset.wait = left; b.setAttribute('aria-disabled', 'true'); text.data = `等 ${left} 秒`; } else { delete b.dataset.wait; b.removeAttribute('aria-disabled'); text.data = '换一批'; }
    }
    if (ms && all.length) timer = setTimeout(show, ms % 1000 || 1000);
  }

  // 每一类手上那批：这个标签页自己的先看（sessionStorage，刷新还在），没有再看别的标签页留下的
  const recent = (x) => (x && Math.abs(Date.now() - x.at) < keep * 6e4 ? x : null);
  let tab = (most && recent(load('sessionStorage'))) || { last: null, kinds: {} };
  function write() {
    if (!most) return;
    tab.at = Date.now();
    save('sessionStorage', BATCHES, JSON.stringify(tab));
    save('localStorage', BATCHES, JSON.stringify({ at: tab.at, kinds: { ...recent(load('localStorage'))?.kinds, ...tab.kinds } }));
  }
  const held = (kind) => [tab, most && recent(load('localStorage'))].map((x) => x?.kinds[kind]).find(good);
  /** 这一类出哪批 → { seed, ids 照次序先出这几样, again 是刚才那批 }。next 是出新的时用的批号；more 点了「换一批」，一定出新的 */
  function batch(kind, next, more = false) {
    const old = more || !most ? null : held(kind);
    tab.last = kind;
    tab.kinds[kind] = old ?? { seed: next, ids: [] };
    write();
    return { seed: tab.kinds[kind].seed, ids: [...tab.kinds[kind].ids], again: !!old };
  }
  /** 出了一颗，记下来。回它是不是头一次出（刚才那批重出的不是） */
  function came(kind, id) {
    const b = tab.kinds[kind];
    if (!b || b.ids.includes(id)) return !b;
    b.ids.push(id);
    write();
    return true;
  }

  // 别的标签页用掉了次数，这边跟着变；切回来时补上睡着没走的倒数；离开时记下几点走的
  globalThis.addEventListener?.('storage', (e) => { if (e.key === FULL || e.key === null) show(); });
  globalThis.document?.addEventListener('visibilitychange', show);
  globalThis.addEventListener?.('pagehide', () => { if (tab.last) write(); });
  return { wait, spend, show, batch, came, last: () => tab.last };
}
