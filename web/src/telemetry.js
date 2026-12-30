// 页面发给我们自己服务器的事件（server/report：Cloudflare Worker + D1，格式见 server/report/README.md）：
// 打开页面、生成失败、生成成功、复制蓝图、点赞、分享、计算器的两个生成按钮。
// 不带个人信息：服务器不存 IP、不存浏览器标识（自动发的里只有整页崩溃的补报带浏览器的名字、版本和系统，alive.js；反馈里玩家自己勾的「附带设备信息」另算）。session 是这次打开页面时随手生成的随机串，
// 只用来把同一次打开里的几次尝试串起来（失败以后改了什么、最后排出来没有）。换一页、刷新就是新的一串；上一页的那串记在 sessionStorage
//（只在这个标签页里，关了就没了）或计算器带来的方案里，open 事件带着它，好把同一趟的几页接起来。过几天再来的认不出是同一个人。
// 本地文件、localhost 打开的不发；开发时 localStorage 的 dsp-handcraft:report-test 打开，dsp-handcraft:report-url 换成别的服务器地址
import { stored, reportOn, entryNow, markOpen, sizesOf } from './entry.js';

export { reportOn };
/** 旧版界面（网站 /ov/ 下面那套）写给玩家看的版本号，同 web/next/lib/version.js 的 OLD_VERSION（旧版不引新版，测试查两边一样） */
export const OLD_UI = '4.6.4';
// 挂在自己的域名上：以前用 workers.dev，国内打不开，国内玩家的记录丢了八成以上（12/30 和 Cloudflare 的访问统计对出来的）
export const REPORT_BASE = 'https://report.dspbp.com';
const URL_KEY = 'dsp-handcraft:report-url';
export const reportBase = () => stored(URL_KEY) || REPORT_BASE;

/** 这次打开页面的随机串（12 位） */
export const SESSION = (() => {
  try {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } catch {
    return Math.random().toString(36).slice(2, 14);
  }
})();

/** 一页一个：page 是 gen / calc / view / seed，version 是发布的版本（package.json，两版界面一样），ui 是玩家看到的版本：旧版界面传 OLD_UI，新版不传、和 version 一样 */
export function tracker(page, version, ui = version) {
  const base = (kind, fields) => ({ kind, page, version, ui, lang: globalThis.dsphcLang ?? null, host: location.hostname, session: SESSION, ...fields });
  return {
    /** 发一条（发不出去就算了，不影响页面） */
    send(kind, fields = {}) {
      try {
        if (!reportOn()) return;
        const body = JSON.stringify(base(kind, fields));
        const url = `${reportBase()}/report`;
        if (!navigator.sendBeacon?.(url, body)) fetch(url, { method: 'POST', body, mode: 'no-cors', keepalive: true }).catch(() => {});
      } catch {
        /* 报不出去不影响页面 */
      }
    },
    /** 点赞总数（大家的），取不到是 null */
    async likes() {
      try {
        const r = await fetch(`${reportBase()}/likes`, { cache: 'no-store', referrerPolicy: 'no-referrer' });
        const j = await r.json();
        return Number.isFinite(j?.value) ? j.value : null;
      } catch {
        return null;
      }
    },
    /** 点一个赞：记一条 like 事件、总数加一，回加完的总数；本地打开的不加，只回现在的数 */
    async like(fields = {}) {
      try {
        if (!reportOn()) return await this.likes();
        const r = await fetch(`${reportBase()}/like`, { method: 'POST', body: JSON.stringify(base('like', fields)), referrerPolicy: 'no-referrer' });
        const j = await r.json();
        return Number.isFinite(j?.value) ? j.value : null;
      } catch {
        return null;
      }
    },
  };
}

/**
 * 打开了一页：记一条 open（怎么进来的、来源网站、上一页、第几天来、隔了几天，加上屏幕、窗口、画布、线程数），再记下「上一页」和今天来过。
 * came 是页面刚打开时读的那份（entry.js 的 entryNow），不给就现读：要在页面拿掉地址里的 ?s=、#plan= 之前。sheet 回画布那个元素（只有生成器、预览器有）。
 * 浏览器预先载入、还没给人看的，等真打开了再记
 */
export function trackOpen(page, version, { came = entryNow(), sheet = null, session = SESSION, ui = version, send = tracker(page, version, ui).send } = {}) {
  if (!came) return;
  const go = () => {
    try {
      const { how, been, ...rest } = came;
      const el = sheet?.();
      const size = sizesOf({
        sw: globalThis.screen?.width, sh: globalThis.screen?.height, dpr: globalThis.devicePixelRatio, w: globalThis.innerWidth, h: globalThis.innerHeight,
        sheet: el ? { w: el.clientWidth, h: el.clientHeight } : null, cores: navigator.hardwareConcurrency,
      });
      markOpen(session, been);
      send('open', { detail: how, result: { ...rest, ...size } });
    } catch {
      /* 报不出去不影响页面 */
    }
  };
  if (document.prerendering) document.addEventListener('prerenderingchange', go, { once: true });
  else go();
}

/** 两份设置哪几项不一样（只比第一层的键，targets 这类整个比）：失败以后玩家改了什么 */
export function changedKeys(a, b) {
  if (!a || !b) return [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete('again');
  return [...keys].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
}

// ---------- 页面脚本出错（kind jserror）：只报我们自己的脚本，浏览器插件、别家脚本、浏览器自己的杂音不报；同一种错一次打开只报一次，最多 5 种 ----------
const NOISE = [/ResizeObserver loop/i, /^Script error\.?$/i];
const FOREIGN = /(chrome|moz|safari-web)-extension:\/\/|webkit-masked-url:/;
/** 地址只留路径：去掉站点、问号和井号后面的（井号后面是分享的方案） */
const shortUrl = (u, origin) => String(u ?? '').replace(/^blob:/, '').replace(origin, '').replace(/[?#][^\s:)]*/g, '');

/**
 * 一次出错 → 要发的 { key, msg, details }，不该报的回 null。
 * e：{ message, filename, lineno, colno, stack }（error 事件或没接住的 Promise 拒绝，拆好的）；origin：本站（location.origin）
 */
export function errorReport(e, origin) {
  const msg = String(e?.message ?? '').trim();
  if (!msg || NOISE.some((r) => r.test(msg))) return null;
  const file = String(e.filename ?? '');
  const stack = String(e.stack ?? '');
  if (FOREIGN.test(file) || FOREIGN.test(stack)) return null;
  if (file && !file.replace(/^blob:/, '').startsWith(origin)) return null; // 别家的脚本（统计、插件注入的）
  const where = file ? `${shortUrl(file, origin)}:${e.lineno ?? '?'}:${e.colno ?? '?'}` : '';
  const lines = stack
    .split('\n')
    .map((l) => shortUrl(l.trim(), origin))
    .filter((l) => l && l !== msg && !l.endsWith(msg))
    .slice(0, 4)
    .map((l) => l.slice(0, 300));
  const details = [where, ...lines].filter(Boolean);
  return { key: `${msg}|${where || lines[0] || ''}`, msg: msg.slice(0, 300), details: details.length ? details : null };
}

/** 装上：这一页出了错就发 jserror（发不出去就算了） */
export function catchErrors(page, version, ui = version) {
  const t = tracker(page, version, ui);
  const seen = new Set();
  const report = (e) => {
    try {
      const r = errorReport(e, location.origin);
      if (!r || seen.has(r.key) || seen.size >= 5) return;
      seen.add(r.key);
      t.send('jserror', { msg: r.msg, details: r.details });
    } catch {
      /* 报错的地方自己不能再出错 */
    }
  };
  addEventListener('error', (ev) => {
    if (!(ev instanceof ErrorEvent)) return; // 图片、脚本没载入这类资源错误不算
    report({ message: errText(ev.error) || String(ev.message ?? '').replace(/^Uncaught\s+/, ''), filename: ev.filename, lineno: ev.lineno, colno: ev.colno, stack: ev.error?.stack });
  });
  addEventListener('unhandledrejection', (ev) => {
    const why = ev.reason;
    report({ message: errText(why) || (typeof why === 'string' ? why : why == null ? '' : String(why)), stack: why?.stack });
  });
}
/** 「类型: 原文」（TypeError: …），不是 Error 的回空 */
const errText = (err) => (err instanceof Error && err.message ? `${err.name}: ${err.message}` : '');
