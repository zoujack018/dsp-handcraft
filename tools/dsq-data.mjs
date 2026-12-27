// 读计算器的两份数据（Node 里用：新版计算器的打包 tools/build-next.mjs 和测试）：
// web/calc/dsq-data.js 是 DSQ 的 Scripts/data.js 原样抄来的（GPL-3.0，普通脚本，留下一堆全局变量，后半是老页面的 jQuery 代码），
// 在一个假的环境里跑一遍，只取 data（配方）和 GAME_ITEM_IDS（物品名 → 游戏物品 ID）；
// web/calc/calc-icons.js 是图集里每格的名字和在游戏物品面板里的行列（window.CALC_ICONS）。两份文件都不改
import fs from 'node:fs';
import path from 'node:path';

export function loadDsq(root) {
  const src = fs.readFileSync(path.join(root, 'web/calc/dsq-data.js'), 'utf8');
  const noop = () => {};
  const store = { getItem: () => null, setItem: noop, removeItem: noop };
  const run = new Function('$', 'jQuery', 'window', 'localStorage', 'document', `${src}\n;return { data, GAME_ITEM_IDS };`);
  const got = run(noop, noop, { localStorage: store }, store, {});
  if (!Array.isArray(got.data)) throw new Error('dsq-data.js 里没读到 data');
  return { data: got.data, gameIds: got.GAME_ITEM_IDS ?? {} };
}

export function loadIcons(root) {
  const fake = {};
  new Function('window', fs.readFileSync(path.join(root, 'web/calc/calc-icons.js'), 'utf8'))(fake);
  return fake.CALC_ICONS;
}
