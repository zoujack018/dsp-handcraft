// 游戏资料「一台轨道采集器每分钟能采多少」里的小计算器：算法、页面和脚本，旧版（web/site.js）和新版（web/next/tools/tips）共用。
// 每分钟 = 每秒的数 × 倍率 8 × 60 ×（1 + 矿物利用每级 10% − 自用电 ÷ 倍率 ÷ 每秒采到的热值）。
// 自用电 30 MW，热值：氢、重氢 9 MJ，可燃冰 4.8 MJ（PlanetTransport.cs 的 NewStationComponent、GameTick，UIPlanetDetail.cs）
export const COLLECTOR = { speed: 8, work: 30, up: 0.1, heat: { gas: [9, 9], ice: [4.8, 9] }, start: { gas: [0.966, 0.04], ice: [0.7, 0.3] } };
export const collectorRate = (rates, heats, level, c = COLLECTOR) => {
  const heat = rates.reduce((s, r, i) => s + r * heats[i], 0);
  const k = heat > 0 ? Math.max(0, 1 + c.up * level - c.work / c.speed / heat) : 0;
  return rates.map((r) => r * c.speed * 60 * k);
};
const show = (n) => String(n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
/** t：{ title, kinds: [气态巨星, 冰巨星], gas: [氢, 重氢], ice: [可燃冰, 氢], level, out }；不开脚本时整块藏着，下面的表照样能查 */
export const collectorHtml = (t, esc) => {
  const row = (kind, i) => {
    const v = COLLECTOR.start[kind][i], name = esc(t[kind][i]);
    return `<div class="cc-row" data-kind="${kind}"${kind === 'gas' ? '' : ' hidden'}><span class="cc-n">${name}</span>` +
      `<input type="range" min="0" max="${i ? 1 : 3}" step="0.001" value="${v}" aria-label="${name}" tabindex="-1">` +
      `<span class="cc-v"><input type="number" min="0" step="any" inputmode="decimal" value="${v.toFixed(4)}" aria-label="${name}（/s）"> /s</span>` +
      `<output>${show(collectorRate(COLLECTOR.start[kind], COLLECTOR.heat[kind], 0)[i])}</output></div>`;
  };
  return `<div class="ccalc" data-c="${esc(JSON.stringify({ ...COLLECTOR }))}" role="group" aria-label="${esc(t.title)}" hidden><p class="cc-t">${esc(t.title)}</p>` +
    `<div class="cc-k">${['gas', 'ice'].map((k, i) => `<button type="button" data-kind="${k}" aria-pressed="${!i}">${esc(t.kinds[i])}</button>`).join('')}</div>` +
    `<div class="cc-h"><span>${esc(t.out)}</span></div>${row('gas', 0)}${row('gas', 1)}${row('ice', 0)}${row('ice', 1)}` +
    `<label class="cc-l"><span class="cc-n">${esc(t.level)}</span><input type="number" min="0" step="1" inputmode="numeric" value="0"></label></div>`;
};
/** 接上脚本。旧版把这个函数的源码直接写进页面，所以里面不能用外面的东西，也不写注释 */
export function wireCollector(doc) {
  doc.querySelectorAll('.ccalc').forEach((box) => {
    const c = JSON.parse(box.dataset.c);
    const level = box.querySelector('.cc-l input');
    const rows = [...box.querySelectorAll('.cc-row')];
    const buttons = [...box.querySelectorAll('.cc-k button')];
    const num = (input) => Math.max(0, Number(input.value) || 0);
    const draw = () => ['gas', 'ice'].forEach((kind) => {
      const own = rows.filter((r) => r.dataset.kind === kind);
      const rates = own.map((r) => num(r.querySelector('[type=number]')));
      const heat = rates.reduce((s, r, i) => s + r * c.heat[kind][i], 0);
      const k = heat > 0 ? Math.max(0, 1 + c.up * Math.floor(num(level)) - c.work / c.speed / heat) : 0;
      own.forEach((r, i) => {
        const n = rates[i] * c.speed * 60 * k;
        r.querySelector('output').textContent = String(n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
      });
    });
    rows.forEach((r) => {
      const range = r.querySelector('[type=range]'), exact = r.querySelector('[type=number]');
      range.addEventListener('input', () => { exact.value = Number(range.value).toFixed(3); draw(); });
      exact.addEventListener('input', () => { range.value = exact.value; draw(); });
    });
    level.addEventListener('input', draw);
    buttons.forEach((b) => b.addEventListener('click', () => {
      buttons.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      rows.forEach((r) => { r.hidden = r.dataset.kind !== b.dataset.kind; });
    }));
    draw();
    box.hidden = false;
  });
}
