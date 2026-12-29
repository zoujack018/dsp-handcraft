// 整颗星的翘曲器怎么分（docs/globe.md「翘曲器」）。每座星际站排的时候都留了一格（全球固定照「每站」排），排出来那格是只从别的星球要；
// 拼成一张时改成：几座站当中转，从别的星球要、再给本星球；别的只跟中转要，运输机送过去。不另外放站，谁的货少就挑谁。
import { WARPER } from '../gamedata.js';

const ILS = 2104;
/** 几座站配一座中转 */
const PER_HUB = 15;
/** 中转存几个、别的站存几个：别的站一趟船用 2 个，运输机一趟最多带 200 个 */
const HUB_MAX = 2000;
const SITE_MAX = 200;

/** 排图时写的上限（src/emit 的站）。不是这个数就是玩家自己改过 */
const FRESH_MAX = 1000;

/** 翘曲器在第几格；玩家自己改过这一格（供需、上限）的不动 */
const slotOf = (b) => (b.itemId === ILS ? b.parameters?.storage?.findIndex((x) => x.itemId === WARPER && x.localRole === 0 && x.remoteRole === 2 && x.max === FRESH_MAX) ?? -1 : -1);
const goods = (b) => b.parameters.storage.filter((x) => x.itemId).length;

/**
 * buildings 是整颗星的建筑（换掉的那几座是新的对象，参数几份共用，不能就地改），owner 每座是哪一块的，lng、lat 每座的经纬度（弧度）。
 * keep 是玩家改过翘曲器格的建筑编号。每块单独选中转，多的照经度分开挑，够不着的保留星际需求。回 { hubs, sites } 各几座
 */
export function spreadWarpers(buildings, owner, lng, lat, keep) {
  const plots = new Map(), out = { hubs: 0, sites: 0 };
  // 供需两端都能派运输机（游戏规则第 71 条）。比球心角的余弦，跨过 0 号经线也一样。
  const range = (i) => buildings[i].parameters.tripRangeOfDrones ?? 180;
  const covered = (i, hubs) => {
    for (const j of hubs) {
      const limit = Math.max(range(i), range(j));
      if (limit >= 180) return true;
      const cos = Math.sin(lat[i]) * Math.sin(lat[j]) + Math.cos(lat[i]) * Math.cos(lat[j]) * Math.cos(lng[i] - lng[j]);
      if (cos >= Math.cos((limit * Math.PI) / 180) - 1e-12) return true;
    }
    return false;
  };
  buildings.forEach((b, i) => slotOf(b) >= 0 && !keep?.has(i) && (plots.get(owner[i]) ?? plots.set(owner[i], []).get(owner[i])).push(i));
  for (const list of plots.values()) {
    list.sort((a, b) => lng[a] - lng[b] || a - b);
    const n = Math.ceil(list.length / PER_HUB), hubs = new Set();
    for (let k = 0; k < n; k++) {
      const part = list.slice(Math.floor((k * list.length) / n), Math.floor(((k + 1) * list.length) / n)), mid = (part.length - 1) / 2;
      hubs.add(part.map((i, j) => [goods(buildings[i]), Math.abs(j - mid), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2]);
    }
    for (const i of list) {
      const hub = hubs.has(i);
      if (!hub && !covered(i, hubs)) continue;
      const b = buildings[i], at = slotOf(b), storage = b.parameters.storage.slice();
      storage[at] = { ...storage[at], ...(hub ? { localRole: 1, remoteRole: 2, max: HUB_MAX } : { localRole: 2, remoteRole: 0, max: SITE_MAX }) };
      buildings[i] = { ...b, parameters: { ...b.parameters, storage } };
      out[hub ? 'hubs' : 'sites'] += 1;
    }
  }
  return out;
}
