// 量产计算器的分享短码：地址 ?s=<短码>（蓝图和配置都不存服务器，方案就写在地址里）。写法见 handoff.js 开头「分享短码」那段。
// 纯函数、不碰页面：calc-ext.js 打包进计算器旁边的 calc-ext.js，挂在 window.dsphcShareCode 上给 calc.js 用；测试直接引。

/** 默认值表，按版本冻结：以后页面默认值变了，老链接照它读，意思不变。新版本加一张新表，老表不改 */
export const SHARE_TABLES = {
  1: {
    // 设备：四类各一位数字，是在这张表里的第几个（游戏建筑 ID），第 0 个是默认
    machines: [
      ['smelter', [2302, 2315, 2319]], // 电弧熔炉、位面熔炉、负熵熔炉
      ['assembler', [2303, 2304, 2305, 2318]], // 制作台 Mk.Ⅰ、Mk.Ⅱ、Mk.Ⅲ、重组式制造台
      ['chemical', [2309, 2317]], // 化工厂、量子化工厂
      ['lab', [2901, 2902]], // 矩阵研究站、自演化研究站
    ],
    belt: '3', // 传送带默认极速
    sprayLevel: 0, // 增产剂默认不喷
    sprayModes: ['extra', 'speed', 'machines', 'power'], // 喷法一位数字，第 0 个（全增产）是默认
  },
};
export const SHARE_VERSION = 1;
const MAX_LEN = 4000;
const LIMIT = { t: 50, e: 300, r: 300 };

const isId = (x) => Number.isInteger(x) && x > 0 && x < 1e6;
/** 产量：最多三位小数，去掉尾巴上的 0（不出科学计数法） */
const rateText = (r) => String(Number(r.toFixed(3)));

/**
 * 计算器的方案（同 #plan= 的写法：targets [{ id, rate }]、ext、recipes、smelter / assembler / chemical / lab、belt、spray、sprayMode）→ 短码。
 * 只写和默认不一样的；没有合法目标返回 null。recipes、ext 由调用的一方先去掉和页面默认一样的（这里不知道默认配方）
 */
export function encodeShare(plan) {
  const T = SHARE_TABLES[SHARE_VERSION];
  const targets = [];
  for (const t of Array.isArray(plan?.targets) ? plan.targets : []) {
    const id = Number(t?.id);
    const rate = Number(t?.rate);
    if (!isId(id) || !(rate > 0 && rate < 1e9) || targets.some((x) => x.id === id)) continue;
    if (Number(rate.toFixed(3)) <= 0) continue;
    targets.push({ id, rate });
  }
  if (!targets.length) return null;
  let s = `${SHARE_VERSION}t${targets.slice(0, LIMIT.t).map((t) => `${t.id}-${rateText(t.rate)}`).join('~')}`;
  const ext = [...new Set((Array.isArray(plan.ext) ? plan.ext : []).map(Number).filter(isId))].slice(0, LIMIT.e);
  if (ext.length) s += `e${ext.join('~')}`;
  const recipes = Object.entries(plan.recipes && typeof plan.recipes === 'object' && !Array.isArray(plan.recipes) ? plan.recipes : {})
    .map(([k, v]) => [Number(k), Number(v)])
    .filter(([k, v]) => isId(k) && isId(v))
    .slice(0, LIMIT.r);
  if (recipes.length) s += `r${recipes.map(([k, v]) => `${k}-${v}`).join('~')}`;
  const ms = T.machines.map(([k, list]) => Math.max(0, list.indexOf(Number(plan[k]))));
  if (ms.some((x) => x)) s += `m${ms.join('')}`;
  const belt = ['1', '2', '3'].includes(String(plan.belt)) ? String(plan.belt) : T.belt;
  if (belt !== T.belt) s += `b${belt}`;
  const m = /^([0-3])(\|speed)?$/.exec(typeof plan.spray === 'string' ? plan.spray : '');
  const level = m ? Number(m[1]) : T.sprayLevel;
  const mode = T.sprayModes.includes(plan.sprayMode) ? plan.sprayMode : m?.[2] ? 'speed' : T.sprayModes[0];
  if (level !== T.sprayLevel || mode !== T.sprayModes[0]) s += `p${level}${T.sprayModes.indexOf(mode)}`;
  return s;
}

/** 短码 → 方案（同 #plan= 的写法，from: 'share'、auto: false，设备、传送带、增产剂没写的按这一版的默认值表补上）；解不出来、有不合法的返回 null */
export function decodeShare(code) {
  if (typeof code !== 'string' || code.length < 3 || code.length > MAX_LEN) return null;
  const T = SHARE_TABLES[code[0]];
  if (!T) return null;
  const body = code.slice(1);
  if (!/^(?:[a-z][0-9.~-]*)+$/.test(body)) return null;
  const sections = {};
  for (const [, tag, payload] of body.matchAll(/([a-z])([0-9.~-]*)/g)) {
    if (tag in sections) return null;
    sections[tag] = payload;
  }
  const num = (x) => (/^[1-9]\d{0,5}$/.test(x) ? Number(x) : null);
  const list = (p) => (p === '' ? null : p.split('~'));
  const pairs = (p, right) => {
    const out = [];
    for (const part of list(p) ?? []) {
      const m = /^([^-]+)-([^-]+)$/.exec(part);
      const a = m && num(m[1]);
      const b = m && right(m[2]);
      if (!a || !b) return null;
      out.push([a, b]);
    }
    return out.length ? out : null;
  };
  const plan = { from: 'share', auto: false, targets: [], ext: [], recipes: {} };
  for (const [tag, p] of Object.entries(sections)) {
    if (tag === 't') {
      const ts = pairs(p, (x) => (/^\d{1,9}(?:\.\d{1,3})?$/.test(x) && Number(x) > 0 ? Number(x) : null));
      if (!ts || ts.length > LIMIT.t || new Set(ts.map(([id]) => id)).size !== ts.length) return null;
      plan.targets = ts.map(([id, rate]) => ({ id, rate }));
    } else if (tag === 'e') {
      const ids = list(p)?.map(num);
      if (!ids || ids.length > LIMIT.e || ids.some((x) => !x)) return null;
      plan.ext = [...new Set(ids)];
    } else if (tag === 'r') {
      const rs = pairs(p, num);
      if (!rs || rs.length > LIMIT.r) return null;
      for (const [k, v] of rs) plan.recipes[k] = v;
    } else if (tag === 'm' || tag === 'b' || tag === 'p') {
      // 下面按默认值表统一补
    } else return null;
  }
  if (!plan.targets.length) return null;
  const ms = sections.m;
  if (ms != null && (ms.length !== T.machines.length || !/^\d+$/.test(ms))) return null;
  for (const [i, [k, ids]] of T.machines.entries()) {
    const id = ids[ms == null ? 0 : Number(ms[i])];
    if (id == null) return null;
    plan[k] = String(id);
  }
  if (sections.b != null && !/^[1-3]$/.test(sections.b)) return null;
  plan.belt = sections.b ?? T.belt;
  const sp = sections.p;
  if (sp != null && !/^[0-3]\d$/.test(sp)) return null;
  const level = sp == null ? T.sprayLevel : Number(sp[0]);
  const mode = sp == null ? T.sprayModes[0] : T.sprayModes[Number(sp[1])];
  if (!mode) return null;
  plan.spray = !level ? '0' : mode === 'speed' ? `${level}|speed` : String(level);
  plan.sprayMode = mode;
  return plan;
}
