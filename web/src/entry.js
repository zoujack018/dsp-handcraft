// 打开一页记一条（kind open，格式见 server/report/README.md）的前一半：这次是怎么进来的、从哪个网站点来、上一页是哪次打开、是不是第一次来。
// 要在页面把 ?s=、#plan= 从地址里拿掉、把设置存进浏览器之前读，所以单独放一个小文件；发由 telemetry.js 的 trackOpen 做（新版生成器的上报那块晚一点才下）。
// 不生成认人的编号：玩家浏览器里只存上次来的日子和一共来过几天，发出去的只有第几天来、隔了几天
const TEST_KEY = 'dsp-handcraft:report-test';
const OFF_KEY = 'dsphc-notrack';

export function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * 不想留使用记录的：浏览器里打开一次 dspbp.com/?notrack，这个浏览器以后各页都不发，访问统计也不加载（web/site.js 的 ANALYTICS），自己写的反馈照发；?notrack=0 再发。
 * 记下就从地址里拿掉，转发链接不会带给别人。回 true 不发了、false 又发了、null 地址里没写，或者浏览器不让存
 */
export function askNotrack() {
  try {
    const u = new URL(location.href), v = u.searchParams.get('notrack');
    if (v == null || globalThis.dsphcLeaving) return null; // 正要换去别的语言那一页：那一页再记（ui/lang-boot.js 照带地址参数）
    if (v === '0') localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, '1');
    u.searchParams.delete('notrack');
    history.replaceState(history.state, '', u.href);
    return v !== '0';
  } catch {
    return null;
  }
}
export const notrack = askNotrack(); // 要赶在这一页记「打开」之前

/** 这一页发不发：网站上发，本地文件、localhost、说过不发的（askNotrack）不发（开发时用 report-test 打开） */
export function reportOn() {
  if (stored(TEST_KEY)) return true;
  if (stored(OFF_KEY)) return false;
  return location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !location.hostname.endsWith('.localhost');
}

const LAST_KEY = 'dsphc-last'; // sessionStorage：这个标签页里上一页的 session，关了标签页就没了
const REF_KEY = 'dsphc-ref'; // sessionStorage：记过别的语言、刚进来就换去那种语言的入口时，页面开头那段把真正的来源放在这里（ui/lang-boot.js、旧版 head.js 和模板），这边取走就删
const BEEN_KEY = 'dsphc-been'; // localStorage：「日子.来过几天」，如 20813.4。日子是 1970 年起的第几天（UTC），同一天来几次都算一天
/** 有这几样里的一样，说明以前用过（加「来过」这个记号以前的老玩家也认得出） */
const USED = ['dsphc-gen-next', 'dsp-handcraft:settings', 'dsq-calc-tabs', 'dsq-calc-next', 'dsphc-tech', 'dsphc-theme', 'dsphc-lang', 'dsphc-fx', 'dsphc-line-hint'];
/**
 * 存着的那条、以前用没用过、今天 → { first 第一次来, day 第几天来, gap 离上一次来的那天隔了几天（当天又来是 0，不知道是 null）, been 要存回去的 }。
 * 发出去的 day 到 10（10 天以上）、gap 到 31（30 天以上）为止：数再大就只剩那么几个人，等于认得出是谁。
 * 以前用过、没存过日子的从第 2 天数起（至少来过一次），gap 不知道；电脑的日子往回调过的，gap 也当不知道
 */
export function dayOf(kept, used, today) {
  const m = /^(\d{1,6})\.(\d{1,5})$/.exec(kept ?? '');
  const first = !m && kept == null && !used;
  const n = !m ? (first ? 1 : 2) : Number(m[2]) + (today > Number(m[1]) ? 1 : 0);
  const gap = m && today >= Number(m[1]) ? Math.min(today - Number(m[1]), 31) : null;
  return { first, day: Math.min(n, 10), gap, been: `${today}.${Math.min(n, 99999)}` };
}

const ID = /^[a-z0-9]{6,20}$/i;
const idOf = (x) => (typeof x === 'string' && ID.test(x) ? x : null);
const bare = (host) => host.replace(/^www\./, '');
const SITE = /^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/i; // 像网站域名的：写成 IP 的、局域网里的机器名不记

/**
 * 从地址、来源、上一页判断这次是怎么进来的 → { how, ref, from }。
 * how：plan 带着方案过来（计算器、别的网页）/ reload 刷新、后退回来 / site 从本站别的页点来 / share 打开分享链接 / link 从别的网站点来 / direct 直接打开（或看不出来源）
 * ref：来源网站的域名，只留域名；本站的、不像网站域名的（写成 IP 的、局域网里的机器名）不记；from：上一页的 session（方案里的 via，或这个标签页里的上一页）
 */
export function entryOf({ search = '', hash = '', host = '', referrer = '', nav = '', last = null } = {}) {
  let ref = null;
  try {
    ref = bare(new URL(referrer).hostname).slice(0, 80) || null;
  } catch {
    /* 没有来源 */
  }
  const own = ref != null && ref === bare(host);
  const away = ref != null && !own;
  if (own || !SITE.test(ref ?? '')) ref = null;
  let via = null;
  const plan = /(?:^#|&)plan=([^&]*)/.exec(hash);
  if (plan) {
    try {
      via = idOf(JSON.parse(decodeURIComponent(plan[1]))?.via);
    } catch {
      /* 读不出来的方案页面自己会当没有 */
    }
  }
  const how = plan ? 'plan' : nav === 'reload' || nav === 'back_forward' ? 'reload' : own ? 'site' : new URLSearchParams(search).has('s') ? 'share' : away ? 'link' : 'direct';
  return { how, ref, from: via ?? idOf(last) };
}

/** 这一页刚打开时读一次 → { how, ref, from, first }，first 浏览器不让存就是 null。不上报的地方回 null，什么也不读 */
export function entryNow() {
  try {
    if (globalThis.dsphcLeaving) return null; // 正要换去别的语言那一页：来源留给那一页记，这一页不取走也不记（ui/lang-boot.js）
    if (!reportOn()) return null;
    let last = null, referrer = document.referrer;
    try {
      last = sessionStorage.getItem(LAST_KEY);
      const kept = sessionStorage.getItem(REF_KEY);
      if (kept != null) referrer = kept;
      sessionStorage.removeItem(REF_KEY);
    } catch {
      /* 不让读：接不上上一页，别的照记 */
    }
    let days = { first: null, day: null, gap: null };
    try {
      days = dayOf(localStorage.getItem(BEEN_KEY), USED.some((k) => localStorage.getItem(k) != null), Math.floor(Date.now() / 864e5));
    } catch {
      /* 不让读：不知道来没来过 */
    }
    const nav = performance.getEntriesByType?.('navigation')?.[0]?.type ?? '';
    return { ...entryOf({ search: location.search, hash: location.hash, host: location.hostname, referrer, nav, last }), ...days };
  } catch {
    return null;
  }
}

/** 记下这一页：这个标签页的「上一页」是它，这个浏览器今天来过了（been 是 dayOf 算好的，浏览器不让读时没有） */
export function markOpen(session, been) {
  try {
    sessionStorage.setItem(LAST_KEY, session);
  } catch {
    /* 不让存：下一页接不上 */
  }
  try {
    if (been) localStorage.setItem(BEEN_KEY, been);
  } catch {
    /* 不让存 */
  }
}

const by50 = (v) => Math.round(v / 50) * 50;
const pair = (w, h) => (w > 0 && h > 0 ? `${w}x${h}` : null);
/**
 * 屏幕和电脑的几样 → { screen, scale, win, ratio, cores }，量不到的写 null。
 * screen 屏幕分辨率（浏览器报的，系统缩放以后的），scale 缩放倍数（玩家自己放大网页也算在里面），win 窗口大小，取整到 50 像素（精确值几乎人人不同，不发），
 * ratio 画布宽比高，一位小数（手机和没有画布的页不记），cores 线程数分四档
 */
export function sizesOf({ sw, sh, dpr, w, h, sheet = null, cores } = {}) {
  const r = sheet && w > 640 ? Math.round((sheet.w / sheet.h) * 10) / 10 : NaN;
  return {
    screen: pair(Math.round(sw), Math.round(sh)),
    scale: dpr > 0 ? Math.round(dpr * 100) / 100 : null,
    win: pair(by50(w), by50(h)),
    ratio: r > 0 && r < 100 ? r : null,
    cores: !(cores > 0) ? null : cores < 6 ? '1-5' : cores < 12 ? '6-11' : cores < 16 ? '12-15' : '16+',
  };
}
