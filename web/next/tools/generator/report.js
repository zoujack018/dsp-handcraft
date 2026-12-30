// 上报（同旧版 web/src/app.js：web/src/telemetry.js 的 tracker，格式见 server/report/README.md）：打开页面 open、生成成功 ok、没排成 error / infeasible / check /
// beltless / crash、继续优化 ok（detail 'improve'）、复制 copy、点赞 like、分享 share、页面脚本出错、整页崩溃 jserror；页面底下的反馈 feedback。
// 不带个人信息（服务器不存 IP、浏览器标识）；本地文件、localhost 打开的不发（telemetry.js 的 reportOn），反馈除外（用户自己点的，同旧版）
import { tracker, reportBase, SESSION, catchErrors, trackOpen } from '../../../src/telemetry.js';
import { watchAlive } from '../../../src/alive.js';
import { DSQ } from '../../lib/links.js';
import { sentMs, withSpeedBand } from '../../../src/estimate-speed.js';
import { planResult, flatResult, prevOf, improveResult } from '../../../src/gen-events.js';
import { classify } from '../../../../src/report-codes.js';
import { version } from '../../../../package.json';

export const VERSION = version;
export const events = tracker('gen', version);
catchErrors('gen', version);
/** live(哪一步, 正在排什么)：记下正在做什么，整页崩了下次打开补报（alive.js） */
export const live = DSQ ? () => {} : watchAlive(SESSION, version, events.send); // DSQ 那份底下的说明没写这一条，先不记

let opened = false;
/** 打开了记一条 open：came 是页面刚打开时读的（entry.js 的 entryNow），canvas 是画布。引擎重试会再来一次，只记第一次 */
export function reportOpen(came, canvas) {
  if (opened) return;
  opened = true;
  trackOpen('gen', version, { came, sheet: () => canvas });
}

const reported = new Set(); // 同一种失败、同一份设置，打开页面期间只报一次（连点「生成蓝图」不刷）
let lastFailed = null; // 上一次没排成的（失败以后接着生成的带上 prev：改了什么）
/**
 * 后台这一次实际是哪份引擎排的、退回 JS 几次（worker.js 的 engineRun；继续优化的在 improve 里）。
 * broken：Rust 引擎的 wasm 取不到（页面已经改回 JS）的记一次 broken，不然看着像本来就照 JS 排的（同旧版 engineOf）
 */
export const engineOf = (d, broken = false) => {
  const r = d?.engineRun ?? d?.improve?.engineRun;
  return r ? { engine: r.engine, fallbacks: broken ? { ...r.fallbacks, broken: 1 } : r.fallbacks } : {};
};

/** 第 seq 次生成没排成。kind：error 没排出来 / infeasible 不可行 / check 独立检查没过 / beltless 无带蓝图没出来 / crash 后台线程崩了 */
export function reportFail(kind, msg, details, { seq, params, ms, machines, benchMs }) {
  try {
    msg = String(msg ?? '').slice(0, 600);
    const code = classify({ kind, msg, params }).code;
    const prev = prevOf(lastFailed, seq, params);
    lastFailed = { seq, kind, code, params };
    const { again, rust, ...same } = params ?? {};
    const key = `${kind}|${JSON.stringify(same)}`;
    if (reported.has(key)) return;
    reported.add(key);
    events.send(kind, { seq, msg, details: details?.length ? details.slice(0, 8) : null, code, targets: params?.targets ?? null, machines: machines ?? null, ms: Number.isFinite(ms) ? Math.round(ms) : null, params, result: withSpeedBand(benchMs), prev });
  } catch {
    /* 报不出去不影响页面 */
  }
}
/** 第 seq 次生成排出来了：result 是 gen-events.js 的 planResult / flatResult。全球里的一张图（params.plots）不单报，整颗星排完报一条（reportGlobe） */
function reportOk(result, { seq, params, ms, machines, benchMs }) {
  if (Array.isArray(params?.plots)) return;
  try {
    const prev = prevOf(lastFailed, seq, params);
    lastFailed = null;
    events.send('ok', { seq, targets: params?.targets ?? null, machines: machines ?? null, ms: Number.isFinite(ms) ? Math.round(ms) : null, params, result: withSpeedBand(benchMs, result), prev });
  } catch {
    /* 报不出去不影响页面 */
  }
}
/**
 * 排回来一张（同旧版 reportResult）：没排出来、不可行、独立检查没过的各报一次，排出来了报 ok。flat 是无带蓝图（stats：宽、高、带数）。
 * ctx：{ seq 第几次生成, params 上报带的设置（state.js 的 reportParams）, machines 预告的建筑数, benchMs 开排时已有的测速（只发档位）, broken Rust 引擎加载失败 }
 */
export function reportResult(d, ctx, { flat = null } = {}) {
  const c = { ...ctx, ms: sentMs(d) };
  if (!d || d.error) return reportFail(flat ? 'beltless' : 'error', d?.error ?? '后台没回结果', d?.suggestRaw ? [`建议外部供应：${d.suggestRaw}`] : null, c);
  if (flat) return reportOk(flatResult({ stats: flat, cells: d.cells, zone: d.zone, issues: d.check?.errors ?? [] }), c);
  if (!d.feasible) {
    const msgs = [...(d.penalties ?? []).map((p) => p.msg), ...(d.validate?.errors ?? [])];
    return reportFail('infeasible', msgs[0] ?? '不可行', msgs.slice(1), c);
  }
  if (!d.check?.ok) return reportFail('check', d.check?.errors?.[0] ?? '检查没过', d.check?.errors?.slice(1), c);
  reportOk({ ...planResult(d), ...engineOf(d, ctx?.broken) }, c);
}
/**
 * 全球：按一次「生成蓝图」报一条，不管几块、几张图（哪张没排成的已经各报过一条失败）。params 是几块共用的设置，plots 写每块做什么；里面没有 targets，拿不去重跑。
 * missing 没排成的几块；error 是拼的时候查出来的问题，有就报 check
 */
export function reportGlobe({ seq, params, targets, machines, secs, buildings, parts, stations, missing, error, benchMs }) {
  try {
    lastFailed = null;
    const ms = Math.round(secs * 1000), same = { seq, targets, machines, ms, params };
    const msg = `全球拼成一张：${error}`.slice(0, 600);
    if (error) return events.send('check', { ...same, msg, details: null, code: classify({ kind: 'check', msg, params }).code });
    events.send('ok', { ...same, result: withSpeedBand(benchMs, { layout: 'globe', buildings, stations, parts, ...(missing.length ? { missing } : {}) }) });
  } catch {
    /* 报不出去不影响页面 */
  }
}
/** 继续优化回来了（换没换都报，同旧版 onImproved） */
export function reportImproved(d, { seq, params, machines, benchMs, broken = false }) {
  try {
    events.send('ok', { seq, detail: 'improve', targets: params?.targets ?? null, machines: machines ?? null, ms: Math.round(d.improve?.ms ?? 0), params, result: withSpeedBand(benchMs, { ...improveResult(d), ...engineOf(d, broken) }) });
  } catch {
    /* 报不出去不影响页面 */
  }
}

/** 页面底下的反馈：写的字，勾了的再带设备信息、任务目标（目标和设置），发到同一个服务器（kind: feedback）。回 true 发出去了 */
export async function sendFeedback({ msg, device, params, machines }) {
  const details = device
    ? [
        `ua: ${navigator.userAgent}`,
        `cores: ${navigator.hardwareConcurrency ?? '?'}${navigator.deviceMemory ? `, memory: ${navigator.deviceMemory} GB` : ''}`,
        `screen: ${screen.width}×${screen.height} @${devicePixelRatio}x, window: ${innerWidth}×${innerHeight}`,
        `languages: ${(navigator.languages ?? [navigator.language]).join(', ')}`,
        `page: ${location.protocol === 'file:' ? `file ${location.pathname.split('/').pop()}` : location.pathname}`, // 本地文件只写文件名（路径里有电脑上的用户名）
      ].map((s) => s.slice(0, 300))
    : null;
  const body = JSON.stringify({ kind: 'feedback', page: 'gen', version, ui: version, lang: globalThis.dsphcLang ?? null, host: location.hostname, session: SESSION, msg: msg.slice(0, 4000), details, targets: params?.targets ?? null, machines: machines ?? null, params });
  try {
    const r = await fetch(`${reportBase()}/report`, { method: 'POST', body });
    return r.ok;
  } catch {
    return false;
  }
}
