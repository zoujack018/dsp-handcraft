// 物流站小窗（照游戏里星际物流站的面板），生成器和预览器共用：上面是站口示意，中间存储格一格一行（本地 / 星际供需、上限），
// 下面整站设置（充能功率、路程、起送量、轨道采集器、翘曲器必备）。这里只画面板、收操作，蓝图由各页自己改。
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const ROLE_NAMES = ['仓储', '供应', '需求'];
const NEXT_ROLE = [1, 2, 0]; // 点一下：仓储 → 供应、供应 → 需求、需求 → 仓储
export const SPRAY_IDS = [1141, 1142, 1143];
// 站口在站身上的位置（蓝图里朝北摆时，x 右 y 上，中心 ±2；同 emit/check.js 的 STATION_SLOT）：上边 0 1 2 从右到左，左边 3 4 5，下边 6 7 8，右边 9 10 11
const SLOT_AT = { 0: [1, 2], 1: [0, 2], 2: [-1, 2], 3: [-2, 1], 4: [-2, 0], 5: [-2, -1], 6: [-1, -2], 7: [0, -2], 8: [1, -2], 9: [2, -1], 10: [2, 0], 11: [2, 1] };
// 物流站设置：键、名字、滑条范围和步长、显示；运输船最远路程滑到 61 是无限（蓝图里存 10000）
const STATION_SETS = [
  { k: 'workEnergyPerTick', name: '最大充能功率', min: { ils: 30, pls: 6 }, max: { ils: 300, pls: 60 }, step: 1, show: (v) => `${v} MW` },
  { k: 'tripRangeOfDrones', name: '运输机最远路程', min: 20, max: 180, step: 1, show: (v) => `${v}°` },
  { k: 'tripRangeOfShips', name: '运输船最远路程', min: 1, max: 61, step: 1, ils: true, show: (v) => (v > 60 ? '∞' : `${v} ly`), get: (v) => (v > 60 ? 10000 : v), put: (v) => (v > 60 ? 61 : v) },
  { k: 'warpEnableDistance', name: '曲速启用路程', min: 0.5, max: 60, step: 0.5, ils: true, show: (v) => `${v} AU` },
  { k: 'deliveryAmountOfDrones', name: '运输机起送量', min: 1, max: 100, step: 1, show: (v) => `${v}%` },
  { k: 'deliveryAmountOfShips', name: '运输船起送量', min: 1, max: 100, step: 1, ils: true, show: (v) => `${v}%` },
];
const rangeOf = (v, type) => (typeof v === 'number' ? v : v[type]);
const MAX_CAP = { ils: 10000, pls: 5000 }; // 一格的基础容量；比它大的照原值、滑条放宽到两倍

/** 站口示意图：八角站身，12 个口在四边，接了带子的口画物品图标和箭头（朝外出站、朝里进站）；turn 站朝东几个直角（图标不跟着倒） */
function stationDiagram(cfg, { label, nameOf, drawIcon, turn = 0 }) {
  const marks = [];
  cfg.slots.forEach((sl, i) => {
    // 共享翘曲器的入口不占货格，转送时从星际站的专用槽（6）出。
    const warper = cfg.type === 2104 && ((sl.dir === 2 && sl.storageIdx === 0) || (sl.dir === 1 && sl.storageIdx === 6));
    const it = warper ? 1210 : sl.dir ? cfg.storage[sl.storageIdx - 1]?.itemId : 0;
    const [dx, dy] = SLOT_AT[i];
    const side = Math.abs(dx) === 2 ? [Math.sign(dx), 0] : [0, -Math.sign(dy)]; // 朝外的方向（画图 y 向下）
    const along = Math.abs(dx) === 2 ? [0, -dy * 1.25] : [dx * 1.25, 0];
    for (let n = 0; n < turn; n++) for (const v of [side, along]) v.unshift(-v.pop());
    const at = (r) => [along[0] + side[0] * r, along[1] + side[1] * r];
    const [ix, iy] = at(3.75);
    if (!it) {
      marks.push(`<circle cx="${ix}" cy="${iy}" r="0.1" fill="#5d7da1"/>`);
      return;
    }
    const out = sl.dir === 1;
    const [ax, ay] = at(out ? 2.95 : 2.65);
    const [bx, by] = at(out ? 2.65 : 2.95);
    const name = nameOf(it);
    marks.push(`<g><title>${i + 1} 号口 · ${out ? '出站' : '进站'} · ${esc(name)}</title><path d="M${bx - side[1] * 0.2} ${by - side[0] * 0.2}L${ax} ${ay}L${bx + side[1] * 0.2} ${by + side[0] * 0.2}Z" fill="${out ? '#9ad0f5' : '#ffd166'}"/><g transform="translate(${ix} ${iy}) scale(1.36)">${drawIcon(it) ?? ''}</g></g>`);
  });
  const o = 'M-1.9 -2.5H1.9L2.5 -1.9V1.9L1.9 2.5H-1.9L-2.5 1.9V-1.9Z';
  return `<svg class="st-map" viewBox="-4.6 -4.6 9.2 9.2" aria-hidden="true"><g><path d="${o}" fill="#112f52" stroke="#cfe0f2" stroke-width="0.1"/><circle r="1.5" fill="none" stroke="#7f9fc2" stroke-width="0.05"/>${marks.join('')}</g><text y="0.3" text-anchor="middle" font-size="0.85" fill="#e6f0ff" font-weight="600">${label}</text></svg>`;
}
/** 滑条填色到当前值（和游戏里的条一样左边白） */
const fillSlider = (el) => el.style.setProperty('--p', `${((el.value - el.min) / (el.max - el.min)) * 100}%`);
/**
 * 一座站的面板。cfg 同后台的 stationCfg：{ type, storage, slots, pilerCount, set }。o：
 *   label 图上的标号，nameOf / pic / drawIcon 按物品编号给名字、行里的图标、示意图里的图标，turn 站朝东几个直角；
 *   remember 翘曲器、增产剂格标「记住」（生成器）；setsNote 「物流站设置」旁边的小字，setsMore 标题下面另放的按钮
 */
export function stationPanel(cfg, o) {
  const { nameOf, pic, remember = false, setsNote = '', setsMore = '' } = o;
  const pls = cfg.type === 2103;
  const type = pls ? 'pls' : 'ils';
  const capBase = MAX_CAP[type];
  const rows = cfg.storage
    .map((x, i) => {
      if (!x.itemId) return '<div class="st-row is-empty"><span class="st-ico"><span class="st-hole"></span></span><span class="st-empty">空栏位</span></div>';
      const name = esc(nameOf(x.itemId) || x.itemId);
      const ports = cfg.slots.filter((sl) => sl.dir && sl.storageIdx === i + 1);
      const portTxt = ports.length ? `${ports.length} 个口${ports.every((sl) => sl.dir === 1) ? '出站' : ports.every((sl) => sl.dir === 2) ? '进站' : '进出'}` : '没接带子';
      const keep = remember && (x.itemId === 1210 || SPRAY_IDS.includes(x.itemId)) ? '<span class="st-keep" title="改了会记住，以后生成的蓝图也这样设">记住</span>' : '';
      const cap = Math.max(capBase, x.max > capBase ? capBase * 2 : 0);
      const role = (key, side) => `<button type="button" class="st-role r${x[key]}" data-k="${key}" data-v="${x[key]}" title="点一下换：供应 → 需求 → 仓储">${side}${ROLE_NAMES[x[key]]}</button>`;
      return `<div class="st-row r${pls ? 0 : x.remoteRole}" data-i="${i}"><span class="st-ico">${pic(x.itemId)}</span><div class="st-mid"><div class="st-name"><b>${name}</b><small>${portTxt}</small>${keep}</div><div class="st-cap">上限 <b class="num">${x.max}</b></div><input type="range" class="st-slider" data-k="max" min="0" max="${cap}" step="100" value="${x.max}" data-raw="${x.max}" aria-label="${name}上限"></div><div class="st-btns">${role('localRole', '本地')}${pls ? '' : role('remoteRole', '星际')}</div></div>`;
    })
    .join('');
  const set = cfg.set ?? {};
  const sets = STATION_SETS.filter((d) => set[d.k] != null && !(pls && d.ils))
    .map((d) => {
      const v = d.put ? d.put(set[d.k]) : set[d.k];
      return `<label class="st-set-row"><span>${d.name}</span><input type="range" class="st-slider" data-s="${d.k}" min="${rangeOf(d.min, type)}" max="${rangeOf(d.max, type)}" step="${d.step}" value="${v}"><b class="num">${d.show(v)}</b></label>`;
    })
    .join('');
  const checks = pls
    ? ''
    : [['includeOrbitCollector', '轨道采集器'], ['warperNecessary', '翘曲器必备']]
        .filter(([key]) => set[key] != null)
        .map(([key, name]) => `<label class="st-check"><input type="checkbox" data-s="${key}"${set[key] ? ' checked' : ''}>${name}</label>`)
        .join('');
  return (
    `${stationDiagram(cfg, o)}<div class="st-rows">${rows}</div>` +
    `<h3 class="st-h">物流站设置${setsNote ? `<small>${setsNote}</small>` : ''}${setsMore}</h3><div class="st-sets">${sets}<div class="st-checks">${checks}</div></div>` +
    `<p class="st-note">出货叠 ${cfg.pilerCount || 1} 层。改了就写进蓝图字符串。</p>`
  );
}

/** 面板放进 box 以后滑条按当前值填色 */
export const fillSliders = (box) => box.querySelectorAll('.st-slider').forEach(fillSlider);

/**
 * 接上面板里的操作（box 只接一次，里面换几次都行）：onStorage(i, { localRole, remoteRole, max }) 第 i 格改了（行星内站没有 remoteRole），
 * onSet(键, 值) 整站设置改了一项。拖滑条时数字跟着变，松手才算改
 */
export function wireStationPanel(box, { onStorage, onSet }) {
  const stored = (row) => {
    const remote = row.querySelector('[data-k="remoteRole"]');
    onStorage(Number(row.dataset.i), {
      localRole: Number(row.querySelector('[data-k="localRole"]').dataset.v),
      ...(remote ? { remoteRole: Number(remote.dataset.v) } : null),
      max: Number(row.querySelector('[data-k="max"]').dataset.raw), // 滑条只停整百，没拖过就照原数交回去
    });
  };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('.st-role');
    if (!b || b.disabled) return;
    const v = NEXT_ROLE[Number(b.dataset.v)];
    b.dataset.v = v;
    b.className = `st-role r${v}`;
    b.textContent = `${b.dataset.k === 'localRole' ? '本地' : '星际'}${ROLE_NAMES[v]}`;
    const row = b.closest('.st-row');
    if (b.dataset.k === 'remoteRole') row.className = `st-row r${v}`; // 左边色条跟着星际那头
    stored(row);
  });
  box.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.classList.contains('st-slider')) return;
    fillSlider(el);
    if (el.dataset.k === 'max') el.closest('.st-row').querySelector('.st-cap b').textContent = el.value;
    else el.nextElementSibling.textContent = STATION_SETS.find((x) => x.k === el.dataset.s).show(Number(el.value));
  });
  box.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.k === 'max') {
      el.dataset.raw = el.value;
      return stored(el.closest('.st-row'));
    }
    const key = el.dataset.s;
    if (!key) return;
    const set = STATION_SETS.find((x) => x.k === key);
    onSet(key, el.type === 'checkbox' ? el.checked : set.get ? set.get(Number(el.value)) : Number(el.value));
  });
}
