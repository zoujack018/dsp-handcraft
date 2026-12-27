// 种子查找器的输入：种子框里认的几种写法，地址栏 # 后面那串（分享链接）。页面（seed-app.js）和测试共用。

/** 页面上的恒星数（游戏新建存档的滑条范围） */
export const STAR_MIN = 32;
export const STAR_MAX = 64;
/** 游戏新建存档的资源倍率（UIGalaxySelect 的滑条那几档）：0.1 是「极少」，100 是「无限」 */
export const RESOURCE_OPTIONS = [0.1, 0.3, 0.5, 0.8, 1, 1.5, 2, 3, 5, 8, 100];
export const DEFAULTS = { starCount: 64, resource: 1 };

export const pad8 = (seed) => String(seed).padStart(8, '0');

/** 星区地址里 ×10 的两位数（GameDesc.clusterString）→ 资源倍率；99 是无限；不是那几档返回 null */
function resourceOfCode(code) {
  if (code === '99') return 100;
  const v = Number(code) / 10;
  return RESOURCE_OPTIONS.find((x) => Math.abs(x - v) < 1e-6) ?? null;
}

/**
 * 种子框里的字 → { seed, starCount?, resource? }；认不出来返回 { error: 'empty' | 'format' | 'stars' | 'resource' }。
 * 认：8 位以内的数字，中间可以有空格（「1318 9359」）；游戏里的星区地址「00725778-64-Z10-99」或「0072 5778 - 64 - Z10 - 99」
 * （种子-恒星数-模式和资源倍率-难度；模式 A、Z、S 后面可以跟 E，星区和模式无关）
 */
export function parseSeedInput(text) {
  const s = String(text ?? '').replace(/[\s　]+/g, '');
  if (!s) return { error: 'empty' };
  if (/^\d{1,8}$/.test(s)) return { seed: Number(s) };
  const m = /^(\d{1,8})-(\d{1,3})-([AZS])(E?)(\d{2})(?:-(\d{1,3}))?$/i.exec(s);
  if (!m) return { error: 'format' };
  const starCount = Number(m[2]);
  if (starCount < STAR_MIN || starCount > STAR_MAX) return { error: 'stars' };
  const resource = resourceOfCode(m[5]);
  if (resource == null) return { error: 'resource' };
  return { seed: Number(m[1]), starCount, resource };
}

const resText = (r) => String(Number(r.toFixed(2)));

/** 分享链接 # 后面那串：「13189359-64-1」 */
export function formatHash({ seed, starCount = DEFAULTS.starCount, resource = DEFAULTS.resource }) {
  return `${pad8(seed)}-${starCount}-${resText(resource)}`;
}

/** 地址栏的 #…（有没有 # 都行）→ 完整的设置；认不出来返回 null。也认种子框认的写法（只写种子的其余用默认）；旧链接末尾的「-peace」不管它 */
export function parseHash(hash) {
  let s;
  try {
    s = decodeURIComponent(String(hash ?? '').replace(/^#/, '')).trim();
  } catch {
    return null; // 解不出来的 %xx（如 #%E0）：当没有
  }
  if (!s) return null;
  const m = /^(\d{1,8})-(\d{1,3})-(\d+(?:\.\d+)?)(-peace)?$/.exec(s);
  if (m) {
    const starCount = Number(m[2]);
    const resource = RESOURCE_OPTIONS.find((x) => Math.abs(x - Number(m[3])) < 1e-6);
    if (starCount < STAR_MIN || starCount > STAR_MAX || resource == null) return null;
    return { seed: Number(m[1]), starCount, resource };
  }
  const p = parseSeedInput(s);
  return p.error ? null : { ...DEFAULTS, ...p };
}
