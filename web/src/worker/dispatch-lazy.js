// 新版网站专用。开页就接着取排图代码，预告和工序图不用等它。
// 帮手用两段拼起来的 Blob，已经有 plan，不必每个线程再下同一个文件。
import FILES from 'dsphc:parts-files';
import { hub } from './state.js';
import { downloadScript } from '../script-download.js';

let pending;
const ready = () => globalThis.__dsphcParts?.plan;
async function load({ parts, src, planBackup }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000); // 比页面的排图时限（标准 50 秒）早：卡住时说下载失败，不说成排不完
  try {
    const text = await downloadScript(new URL(FILES.plan, parts), ctrl.signal, planBackup);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    try {
      importScripts(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    if (!ready()) throw Error('缺少排图代码');
    if (hub.helperUrl) {
      URL.revokeObjectURL(hub.helperUrl);
      hub.helperUrl = URL.createObjectURL(new Blob([src, '\n', text], { type: 'text/javascript' }));
    }
    return ready();
  } catch (e) {
    console.warn('[dsp-handcraft] 排图代码加载失败', e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
let init;
// 没取到的不留着：开页时网断一下，网好了再点生成就重新取
const fetchPlan = () => (pending ??= load(init).then((plan) => {
  if (!plan) pending = null;
  return plan;
}));
export function prepare(msg) {
  init = msg;
  fetchPlan();
}

// 下载中点了生成又取消，别等代码到齐再开始排那一张。
const waiting = new Set();
export async function dispatch(msg) {
  if (ready()) return ready().dispatch(msg);
  if (msg.type === 'cancel') {
    waiting.delete(msg.id);
    return;
  }
  const drawing = msg.type === 'plan' || msg.type === 'beltless';
  if (drawing) waiting.add(msg.id);
  const plan = init && (await fetchPlan());
  if (drawing && !waiting.delete(msg.id)) return;
  if (plan) return plan.dispatch(msg);
  // 预取或测速失败仍能改方案。真正需要排图时再走页面已有的重试入口。
  if (msg.type !== 'prefetch' && msg.type !== 'bench') self.postMessage({ type: 'parts', state: 'failed', name: 'plan' });
}
