import { classify } from '../../src/report-codes.js';

// 只拦生成时也必然失败的设置。下载失败要能重试，其他错误仍走正常生成和错误报告。
// line：有带的那种排法页面上叫什么，新版「整条产线」，旧版「直接生成」
export function forecastProblem(d, params, line = '整条产线') {
  if (!d?.error || d.partsFailed || d.restarted) return '';
  const msg = d.error;
  const { code, cat } = classify({ msg });
  if (code === 'tower_station_slots') {
    const canUpgrade = /要 5 种物品，行星内物流站只有 4 格/.test(msg);
    return msg + (canUpgrade ? '。换成星际物流站。' : `。请改用「${line}」，让多座物流站分担。`);
  }
  if (cat === 'guard') return msg;
  if (msg.endsWith('产线里没有要排的工厂。')) {
    return msg + (msg.startsWith('「硅石」') ? '在配方里选用石矿冶炼硅石。' : '请选择能在工厂生产的目标。');
  }
  if (msg.startsWith('轨道采集器一圈最多') || msg.startsWith('太阳能环先只做了绕赤道一圈')) return msg;
  if (params.layout === 'tower' && msg.endsWith('每台的用料超过一条带的运力，或分拣器太慢')) {
    if (/矩阵 /.test(msg) && params.labstack > 1) return msg + '。请降低研究站堆叠层数。';
    return `${msg}。请改用「${line}」。`;
  }
  return '';
}
