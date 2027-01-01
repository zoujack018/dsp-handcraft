// 球体蓝图生成器的上报（格式见 server/report/README.md 的 sphere）：复制了哪颗、什么颜色、什么配置，顺便带上发上一条以后随机出过哪些球。
// 条数往少里压：打开一条、复制一颗一条、走的时候剩下没说的一条。能从图案编号和种子号重做出来的不另记
// 玩家打的字、放的图不发，只发几个字、几张图。只认这次打开（session），不做认人的编号（用户 2026/12/31）
import { catchErrors, tracker, trackOpen } from '../../../src/telemetry.js';
import { reportOn } from '../../../src/entry.js';

const FULL = 1200;
const hex = (c) => (c ? c.map((v) => v.toString(16).padStart(2, '0')).join('') : '');
/**
 * 复制的这颗记哪几样：ball 图案, seed 种子, color 哪套配色（画着原作颜色的写 art）, mine 自己挑的颜色（色号 1、2、3 和框架，照上到球上的位置写，不是底栏的次序）, tab 在哪一类里复制的, layers 几层, layer 只抄了哪一层, lum 恒星光度,
 * half、n、radius 滑杆（窄带上下几度、一圈几格、半径，太阳帆的最大半径，整球拖过半径的记最外一层）, rockets、sails、gw, chars 几个字, pics 几张图。用不上的不写
 */
export function noteOf(b, { tab, lum = 1, colors = [], only = null, form = null, chars = 0, pics = 0 }) {
  const at = [null, null, null, colors[3]];
  b.slots?.forEach((slot, i) => { at[slot] = colors[i]; });
  const cloud = !!b.rings, all = {
    ball: b.id, seed: b.seed, color: b.art ? 'art' : b.suit, mine: colors.some(Boolean) ? at.map(hex).join() : null, tab, layers: cloud ? null : b.layers.length, layer: only, lum: lum === 1 ? null : lum,
    half: b.band ? form?.half : null, n: b.n, radius: b.band ? b.layers[0].radius : cloud ? form?.radius : form?.size ? Math.max(...b.layers.map((l) => l.radius)) : null, rockets: b.rockets || null, sails: b.sails || null, gw: Math.round((cloud ? b.cloud : b.watts) / 1e8) / 10,
    chars: tab === 'own' && !b.way ? chars : null, pics: b.way ? pics : null,
  };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v != null));
}

const sent = new Set();
let seen = [], events = null;
function flush(detail, note) { const list = seen.join(' '); seen = []; events.send('sphere', { detail, result: { ...note, ...(list && { seen: list }) } }); }
/** 随机出来一颗（窄带、太阳帆、定制每次都是那几样，只记翻到过这一类，写「+类名」）。攒太长先发一条 */
export function saw(id) { if (!reportOn()) return; seen.push(id); if (seen.join(' ').length > FULL) flush('seen'); }
/** 复制成了。同一颗、同样的颜色和配置，一次打开只记一条；一层一层抄的，只记头一层。own 是定制的第几批：换了字、换了图记下来可能一样，靠它分开，不发出去 */
export function copied(note, own = null) { const key = JSON.stringify([{ ...note, layer: note.layer != null }, own]); if (!reportOn() || sent.has(key)) return; sent.add(key); flush('copy', note); }

/** 打开这一页时叫一次。version 是发布的版本 */
export function begin(version) {
  events = tracker('sphere', version); catchErrors('sphere', version); trackOpen('sphere', version);
  // 走了、切到别的标签页：还没说的发掉。手机上常常只有后一种
  const leave = () => { if (seen.length && reportOn()) flush('seen'); };
  addEventListener('pagehide', leave); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leave(); });
}
