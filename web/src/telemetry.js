// 页面发给我们自己服务器的事件（server/report：Cloudflare Worker + D1，格式见 server/report/README.md）：
// 生成失败、生成成功、复制蓝图、点赞、分享、计算器的两个生成按钮。
// 不带个人信息：服务器不存 IP、不存浏览器标识。session 是这次打开页面时随手生成的随机串，不存进浏览器，关了页面就没了，
// 只用来把同一次打开里的几次尝试串起来（失败以后改了什么、最后排出来没有）。
// 本地文件、localhost 打开的不发；开发时 localStorage 的 dsp-handcraft:report-test 打开，dsp-handcraft:report-url 换成别的服务器地址
export const REPORT_BASE = 'https://dspbp-report.zoujack018.workers.dev';
const TEST_KEY = 'dsp-handcraft:report-test';
const URL_KEY = 'dsp-handcraft:report-url';

function stored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export const reportBase = () => stored(URL_KEY) || REPORT_BASE;

/** 这一页发不发：网站上发，本地文件、localhost 不发（开发时用 report-test 打开） */
export function reportOn() {
  if (stored(TEST_KEY)) return true;
  return location.protocol.startsWith('http') && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !location.hostname.endsWith('.localhost');
}

/** 这次打开页面的随机串（12 位） */
export const SESSION = (() => {
  try {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  } catch {
    return Math.random().toString(36).slice(2, 14);
  }
})();

/** 一页一个：page 是 gen / calc / view / seed，version 是网页版本 */
export function tracker(page, version) {
  const base = (kind, fields) => ({ kind, page, version, lang: globalThis.dsphcLang ?? null, host: location.hostname, session: SESSION, ...fields });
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

/** 两份设置哪几项不一样（只比第一层的键，targets 这类整个比）：失败以后玩家改了什么 */
export function changedKeys(a, b) {
  if (!a || !b) return [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  keys.delete('again');
  return [...keys].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
}
