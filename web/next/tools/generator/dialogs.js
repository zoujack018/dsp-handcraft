// 生成器的几个说明和弹窗（样子照样图 11-菜单和小注、15-说明弹窗；字照旧版 web/index.template.html 的小问号）：
// - 设置标签的小注：排列方案（三种各一张小图）、建设纬度、全息信标、准备翘曲器；
// - 这条线很大：要几台工厂，建议改用一塔一物（科技换成高科技（黑雾），同旧版 ROUTE_TUNE），或者照样排带子；
// - 无带蓝图怎么用：三步（贴下去、拆掉带子、原地再贴），这次打开页面第一次出无带蓝图时弹一次（同旧版 flatHowto）
import { html, raw } from '../../ui/html.js';
import { openDialog } from '../../ui/dialog.js';
import { num } from '../../lib/format.js';

// 三种排列方案的小图（96×56，线条走样式里的颜色）
const box = (x, y, s = 14) => `<rect x="${x}" y="${y}" width="${s}" height="${s}"/>`;
const PICS = {
  line: `${box(14, 6)}${box(36, 6)}${box(24, 36)}${box(46, 36)}<path class="b" d="M8 27H90"/>`,
  flat: `${box(14, 8)}${box(34, 8)}${box(54, 8)}${box(14, 32)}${box(34, 32)}${box(54, 32)}`,
  tower: `<path d="M10 16l6-6h12l6 6v20l-6 6h-12l-6-6z"/>${box(60, 8)}${box(60, 34)}<path class="b" d="M34 26H90"/>`,
};
const pic = (k) => `<svg class="gn-pic" width="96" height="56" viewBox="0 0 96 56" aria-hidden="true">${PICS[k]}</svg>`;

/** 设置标签的小注（指着带点线的标签时出来） */
export const HELP = {
  layout: `<div class="gn-help">${[['line', '整条产线', '从原矿做到成品，带子都连好，贴一次就能用'], ['flat', '无带产线', '机器之间用分拣器直接递货。要贴两次：建好，只拆传送带，原地再贴一次'], ['tower', '一塔一物', '一座物流站只做一种东西，原料由物流站运来']]
    .map(([k, t, s]) => `<div class="gn-help-r">${pic(k)}<p><b>${t}</b><br>${s}</p></div>`).join('')}</div>`,
  lat: '<p><b>赤道</b>：占地小，只能建在赤道附近。</p><p><b>高纬度</b>：占地大一点，最远能贴到南北纬 64.8°，看图的宽和高。太高的图会分成南北两块。</p><p><b>全球</b>：在图上勾想铺的位置，每处选做什么，拼成一张图。</p>',
  extra: '<p><b>开</b>：有的工序多放几台，产量更稳。</p><p><b>关</b>：台数和量产计算器一样，产量可能不够。</p><p>太大、要分成几块的图一直开着。</p>',
  beacon: '<p>在产线旁边放一块牌子，写着产量、原料和用电。成品只有一条带子时，产量够了亮绿，不够亮红。</p>',
  warper: '<p><b>每站</b>：每座星际物流站留一格放翘曲器。</p><p><b>共享</b>：仅限整条产线。几座星际站用带子分给其他站。</p><p><b>不放</b>：飞去别的星系运货才用得上，不飞就不放。</p>',
  full: '<p>开：填几座，每座物流站都塞满。</p><p>产量自动算好，写在顶上。</p>', // 同旧版「满载模式」的小注（旧版写在目标下面，新版在顶上那排读数里）
};

/**
 * 这条线很大（网站的规矩：1000 台以上，web/src/limits.js）：machines 要几台；check 一塔一物排不排得了（引擎的预告：error 是排不了的原因）。
 * cut：为什么不能切成块排（web/src/big-note.js 的 cutPlan，同旧版 askBig），写在最前面；用不了 Rust 引擎的不写。
 * onForce 照样排带子；onTower 改用一塔一物
 */
export function bigDialog({ machines, check, many, cut = '', onForce, onTower }) {
  const can = !many && check && !check.error;
  const why = many ? '一塔一物一次只做一样：只留一个目标才能改。把每分钟改小也会快很多。'
    : !check ? '一塔一物排不排得了还没算出来。'
    : check.error ? `一塔一物排不了：${check.error}。把每分钟改小会快很多。`
    : raw('带子要排很久。<br>改用一塔一物（科技换成高科技（黑雾）），一下就出图。');
  return openDialog({
    title: '这条线很大',
    width: 552,
    body: html`<div class="nx-dlg-big"><span class="num">${num(machines)}</span><span class="u">台工厂</span></div>${cut ? html`<p>${cut}</p>` : ''}<p>${why}</p>`,
    actions: [{ label: '照样排带子', act: 'force' }, ...(can ? [{ label: '改用一塔一物', act: 'tower', hot: true }] : [])],
    onAct: (act, close) => {
      close();
      if (act === 'force') onForce();
      else if (act === 'tower') onTower();
    },
  });
}

/**
 * 排有带的到了时限还没排完（同旧版 app.js 的 timeoutAsk，字照旧版）：why「有带的排了 x 秒还没排完。」；check、many 同 bigDialog。
 * 「强制继续」不管时限排到底（暂停着的那一份接着排），「改用一塔一物」排得了才有；关了不点就是都不要了（onDrop）
 * up：卡在带子、分拣器上的（{ why, label }，后台的 upgrade），橙色按钮换成升级它
 */
export function timeoutDialog({ why, check, many, up = null, onForce, onTower, onUpgrade, onDrop }) {
  const can = !many && check && !check.error && !check.partsFailed;
  const notes = many ? ['只留一个目标就能改用一塔一物。']
    : !check ? []
    : check.partsFailed ? ['请重试']
    : check.error ? [`一塔一物也排不了：${check.error}。`, '把每分钟产量调小会快很多。']
    : ['可以改用一塔一物（科技调到最高），一下就出图。'];
  let acted = false;
  return openDialog({
    title: '还没排完',
    width: 552,
    body: html`<p>${why}</p>${up ? html`<p>${up.why}</p>` : ''}${notes.map((n) => html`<p>${n}</p>`)}`,
    actions: [{ label: '强制继续', act: 'force' }, ...(can ? [{ label: '改用一塔一物', act: 'tower', hot: !up }] : []), ...(up ? [{ label: up.label, act: 'up', hot: true }] : [])],
    onAct: (act, close) => {
      acted = true;
      close();
      if (act === 'force') onForce();
      else if (act === 'tower') onTower();
      else if (act === 'up') onUpgrade();
    },
    onClose: () => { if (!acted) onDrop?.(); },
  });
}

// 无带蓝图怎么用：三张小图（带子、拆掉的虚线、分拣器连上）
const STEP = (belt, dots) => `<svg class="gn-step" width="136" height="104" viewBox="0 0 136 104" aria-hidden="true"><rect x="20" y="16" width="40" height="40"/><rect x="76" y="16" width="40" height="40"/><path d="M40 56v24M96 56v24"/>`
  + `<circle cx="40" cy="80" r="3" class="${dots}"/><circle cx="96" cy="80" r="3" class="${dots}"/><path class="b${belt}" d="M10 86H126"/></svg>`;
export function howtoDialog() {
  return openDialog({
    title: '无带蓝图怎么用',
    width: 576,
    body: html`<div class="gn-steps">${raw([[STEP('', 'o'), '1 贴下去', '等它全部建好'], [STEP(' cut', 'o'), '2 拆掉带子', '只拆带子，别的不动'], [STEP('', 'f'), '3 原地再贴', '分拣器就都连上了']]
      .map(([svg, t, s]) => `<div class="gn-step-c">${svg}<p><b>${t}</b><br>${s}</p></div>`).join(''))}</div>
<p class="gn-steps-n">接了物流站的，站和带子之间会断一小段，自己接上。</p>`,
    actions: [{ label: '知道了', act: 'ok', hot: true }],
    onAct: (act, close) => close(),
  });
}
