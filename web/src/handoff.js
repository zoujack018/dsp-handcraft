// 从别的网页跳过来时带的方案：地址里的 #plan=（URI 编码的 JSON），字段都按游戏 ID。
// 用在「戴森球计划量产量化计算器」（DSQ，github.com/122474363/DSQ）的生成蓝图页：那边点「生成蓝图」时把需求、选的配方、设备、
// 排除的物品带过来，这边填好、自动排一次。
//   targets: [{ id: 物品 ID, rate: 每分钟 }]            必填
//   ext: [物品 ID]                                      外部供应
//   recipes: { 物品 ID: 配方 ID }                        指定配方
//   assembler / smelter / chemical / lab: 建筑 ID；belt: 1~3；sorter: 分拣器 ID；pile: 物流站出货叠几层 1~4；labstack: 1~15
//   spray: 喷增产剂，同页面的选项值（'0' 不喷，'1'~'3' 增产，'1|speed'~'3|speed' 加速）；默认每道能喷的都喷
//   sprayOf: { 游戏配方 ID: 'extra' 增产 | 'speed' 加速 | 'none' 不喷 }：逐道配方的喷法（量产计算器每行各选各的，2026/12/20 起带）；
//            等级照 spray，没列的配方照 spray 的模式。只管这次打开：不存；页面上的增产剂改了就不再照它（web/next/tools/generator/state.js 的 paramsOf）
//   auto: 到了就自动生成一次（默认是；false 时只填好，等用户改好数量自己点）
//   from: 来源网页的名字（页面上显示「从 xx 带过来的方案」）
//   via: 来源那一页的 session（只有自家计算器带）：页面不用它，entry.js 的 entryOf 拿来把两页接成一趟；别的网页不用写
//   beltless: true 时出无带蓝图（量产计算器「生成无带蓝图」）：这边照常填好目标等，先不出；点「生成蓝图」照这边的设置出无带蓝图
//             （worker.js 照自己的产线计算出 DSQ 无带流生成器的输入，src/beltless 出整张、重新摆放），能看数、拖带子区和物流站、复制，
//             复制了才发 dsphc-done（kind: 'beltless'）
//   tower: true 时按一塔一物填（量产计算器只选了目标以外的东西时「生成一塔一物蓝图」）：先不出，目标的几带 = rate ÷ 1 带每分钟多少（带速 × pile）
//   defs: { items: [{ ID, Name }], recipes: [{ ID, Type, Factories, Name, Items, ItemCounts, Results, ResultCounts, TimeSpend, Proliferator }] }
//         来源网页自己的物品和配方（写法同 data/Vanilla.json）。配方以那边为准：没有的加进来，数不一样的换成那边的；物品只加没有的（src/gamedata.js 的 addGameData）
// 下面几项是 4.0.1 的「复制分享链接」加的（蓝图生成器、量产计算器），现在不再生成，但发出去的老链接照旧读；别的网页不带也照旧；值不在列出的范围里的当没写（照页面现在的设置）：
//   targets 里每项还可以有 recipe: 目标自己的配方 ID（同 recipes 里那一条）、belts: 一塔一物几带（> 0，tower 时照它填，不再用 rate 折）、
//     stations: 满载模式几座（≥ 1 的整数）
//   power: 供电 '' 不放 / 'tesla' 电力感应塔 / 'substation' 卫星配电站
//   station: 物流站 '' 不接 / 'pls' 行星内 / 'ils' 星际（'' 是只用传送带）
//   supply: 箱子供货（删了）：老链接里不管写什么都不认，按不接物流站的普通物流（station 照它写的）
//   lat: 建设纬度 'equator' 赤道 / 'high' 高纬度
//   effort: 搜索力度 'normal' 标准 / 'fine' 美观
//   full: 一塔一物的满载模式 true 开 / false 关
//   rare: 珍奇矿默认用上 true / false；rareOff: [物品 ID] 关掉的（rare 写了才认，没写是 []）。不写 rare 的照旧（只把氢、重氢当外部供应）
//   autoSorter: true 按负荷与距离逐根判断，最多比 sorter 低一级，false 统一使用 sorter，未提供时沿用前期省料判断
//   rust: 「Rust 加速」'1' 开 / '0' 关（4.4.0 起；不写的不动打开的人自己的设置）
//   sprayMode: 喷法 'extra' 全增产 / 'speed' 全加速 / 'machines' 设备最少 / 'power' 用电最少 / 'last' 只喷最后一道（只有生成器有，12/21）（spray 照旧是老写法；新版生成器靠它认设备最少、用电最少，
//              readHandoff 认不出的给 null）
//   from: 'share' 是分享链接：只填好、不自动生成（不看 auto），页面上写「分享来的方案，点「生成蓝图」」，不当来源网页的名字
//   排列方案不另加字段：无带生成写 beltless: true，一塔一物写 tower: true，都不写是直接生成。
//   地址的 ?from=share 只给访问统计看来源，页面不看它
// 分享短码（量产计算器、蓝图生成器右上角「分享」，share-code.js）：https://dspbp.com/…/?s=<短码>。新分享出第 2 版；第 1 版只读（1 + 小写字母打头，先按它读，读不出来再按第 2 版）。
// 第 2 版（2026/12/09 起）：beltless_60blue-30red_tech-high_belt2_spray-speed3_fine_supply-refinedoil-hydrogen_alt-graphene2
//   只用小写字母、数字和 - _ .，结尾不是 - _ .；读的时候大小写不论，结尾粘着的 . - _ 和第一个不认识的字以后的去掉。
//   段之间用 _，按要紧程度排（链接从尾巴断，先丢不要紧的），每段最多一次；一项设置一个词，和默认一样的不写：
//     beltless / tower / fulltower  排列方案：无带生成、一塔一物、一塔一物满载。写在最前面（直接生成不写，以数字打头），
//                  截掉它就读不出来，不会把几带、几座读成每分钟
//     目标（必有）  数 + 目标自己的配方 + 短名（数最多三位小数，不写多余的 0；名字一直到下一个 - 或 _），几个用 - 连，照用户的先后
//                  60blue-7.5red-60belt2；一塔一物写几带、满载写几座：tower_2blue、fulltower_3blue；
//                  目标自己的配方（消耗页的阵列靠它定单位：MW、台、座……）写在名字前面：r + 第几个（从 1 数），表里没有的 r + 游戏配方 ID + x：
//                  30r4thermal（火电烧精炼油 30 MW）、20r3gauss（钛化弹箱的高斯炮 20 座）。名字在最后，截在哪里这一截都读不出来
//     5x4grid      消耗页的「每排几台 × 几排」（每边最多 999）
//     tech         科技档 tech-low / tech-mid / tech-high / tech-darkfog：生成器顶栏「科技」四档的整套（设备、传送带、供电、物流、分拣器、集装、
//                  集装科技、研究站叠层，表里冻结）。计算器只用其中的设备和带；两边读同一个词都是这一整套，各取自己用的
//     smelt asm chem lab  设备：冶炼、制作台、化工、研究站各是第几档（从 1 数）                            smelt2_asm3
//     belt         传送带 1 普通、2 高速、3 极速                                                                belt2
//     power-none / power-tesla / power-substation、station-none / station-pls / station-ils   供电、物流
//     sorter1~4（4 是集装分拣器）、pile1~4（集装几层）、pilertech0~6（集装科技）、labstack2~15（研究站叠几层，1 层写 labstack01；5.1.1 以前只有 3 起的单数，老页面碰到别的跳过）
//     spray        增产剂：spray + 喷法的词 + 等级 0~3（全增产不写词：spray3；speed 全加速、fewer 设备最少、lowpower 用电最少：spray-speed3；12/21 加 last 只喷最后一道，只在喷时写）
//     fine、highlat、2.5aspect、withwarper / sharedwarper、nobeacon、anneal、80pctsun、150pctwind、norare
//                  美观、高纬度、长宽比、翘曲器每站一格 / 共享一格、不放信标、分馏塔退火排、光能利用率 80%、风能利用率 150%、不用珍奇矿
//     autosorter / fixedsorter    自动使用低一级分拣器 / 统一使用所选档位
//     rust         「Rust 加速」开着（4.4.0 起加的词；关着不写，读出来没有这一项时打开的人照自己的设置，老链接也一样）
//     rareoff      关掉的珍奇矿：rareoff- 后面短名用 - 连，按游戏物品 ID 从小到大
//     supply       外部供应：supply- 后面短名用 - 连，按游戏物品 ID 从小到大                                       supply-refinedoil-hydrogen
//     alt          换过的配方（目标自己的不在这里）：alt- 后面「短名 + 第几个配方（从 1 数，一位数）」用 - 连，按物品 ID 从小到大  alt-graphene2
//   设备、传送带和科技档管的那几项：以默认（生成器的页面默认；设备和带同计算器）或某个科技档为底子，只写和底子不一样的几项；
//     挑段数最少的写法（科技档本身算一段），一样多时先不写科技档、再先低的档。方案里没有的设置不比（计算器的方案只比设备和带）。
//   读出来的是同 #plan= 的写法（from: 'share'），设备、带和生成器的设置写全：没写的照科技档或默认（share-code.js 的 SHARE_TABLES[2].gen）。
//   短名、每种物品的配方表、科技档、默认值在 share-code.js 的 SHARE_TABLES[2]，冻结（短名和配方表 tools/share-table.mjs 生成一次写死）。
//   表里没有的物品写 item + 游戏物品 ID + x（60item9001x、supply-item9001x）；表里没有的配方写 游戏配方 ID + 物品（alt-999diamond）。
//   短名小写字母打头、只含小写字母和数字，带等级的写数字（belt2、assembler3、proliferator3）；换配方的序号是名字后面最后一个数字。
//   上限（SHARE_LIMITS）：一塔一物最多 20 带、满载最多 10 座（照份数复制整张图，再多会把页面内存撑爆），超了整条读不出来、也不给短码
//     （分享时编不出就是页面的干净地址）。只挡链接：页面上自己填的照旧不设上限。
//   以后加新设置、新取值：读的时候不认识的段跳过、接着读后面的，老页面读新链接只是少这一项；目标那段读到坏的目标就停，后面都不读。
//   截断：数写在词前面（截在数字里的后面没有词）、名字写在一截的最后、换配方一律写序号、喷法在等级前面、一位数的档位放在一截的最后、
//     兜底的 ID 用 x 收尾，截掉尾巴基本都不合法（不合法的段跳过，等于丢掉）；外部供应这几串读到不合法的一项为止；一个完整的目标都没有当没有。
//     规范写法的前缀读出来是原方案的前一部分（排列方案、目标的数和单位都对；设置要么对、要么没读到照默认或科技档；外部供应、换配方是前几个）；
//     例外（用户 2026/12/09 接受，名字简单优先）：最后一个名字被截成另一个合法名字时读成那个，现在有 iron/ironore、copper/copperore、
//     silicon/siliconore、titanium/titaniumore、titanium/titaniumglass、titanium/titaniumcrystal、hydrogen/hydrogenrod、antimatter/antimatterrod 这几对。
//   编码只有一种写法（默认的不写、表里有的不写成 item、外部供应和配方按 ID 排）；读的时候不查是不是那一种。
//   编出来超过 MAX_LEN（4000 字）不给短码，页面分享不带方案的地址（计算器里真能出的写到头约 3000 字）。
//   页面读完 ?s= 马上从地址栏去掉（replaceState，别的查询参数照留）；生成器读进来的设置点了「生成蓝图」才存（用户 2026/12/09「点了生成才存」）。
//   以后要整个换写法：用别的字母打头（比如 v3_…；第 2 版只以数字或那三个排列方案的词打头），老版照读。
// 第 1 版（只读）：只用字母、数字和 . ~ -，第 1 个字是 1，后面一段一段接着写：每段一个小写字母打头，后面是数字和 . ~ -，所以下一个字母就是下一段；每种字母最多一段。
//     t 目标（必有）：物品 ID-每分钟（最多三位小数），几个目标用 ~ 隔开                   1t6001-60（蓝矩阵每分钟 60）
//     e 外部供应：物品 ID，用 ~ 隔开                                                     e1114~1106
//     r 换过的配方：物品 ID-配方 ID，用 ~ 隔开                                           r1112-61
//     m 设备：冶炼、制作台、化工、研究站四位数字，各是默认值表里的第几个（0 是默认）      m1201
//     b 传送带 1~3                                                                         b2
//     p 增产剂：等级 0~3 一位 + 喷法一位（0 全增产、1 全加速、2 设备最少、3 用电最少）       p31
//   只写和默认不一样的：设备、传送带、增产剂和默认值表一样的不写；配方、外部供应只写和计算器新页面默认不同的（计算器分享前去掉）。
//   默认值表在 share-code.js 的 SHARE_TABLES，按版本冻结：页面默认变了，老链接照老表读。读出来是同 #plan= 的方案（from: 'share'），
//   解不出来、字段不合法、版本不认识的当没有
// 每排好一张，页面发 dsphc-done 事件（detail: { targets: [{ id, rate }] 这一张的目标, ok: 检查都过了没有, kind: 无带蓝图是 'beltless',
//   made: { parts: [{ id, rate, factory, count, recipe, spray, group }] 每组工厂做了什么, supplied: [{ id, rate }] 从外面接的 }（worker/describe.js 的 madeOf，无带蓝图没有） }），
// 嵌在别的网页里时 bridge.js 转给那边
import { cleanSprayOf } from './line-tech.js';

export const OPTION_KEYS = ['assembler', 'smelter', 'chemical', 'lab', 'belt', 'sorter', 'pile', 'spray'];
/** 分享链接加的几项页面设置：名字 → 认的值（同页面单选的 value） */
export const SETTING_VALUES = { power: ['', 'tesla', 'substation'], station: ['', 'pls', 'ils'], lat: ['equator', 'high'], effort: ['normal', 'fine'], rust: ['0', '1'] };
export const SHARE = 'share';
const SPRAY_MODES = ['extra', 'speed', 'machines', 'power', 'last'];

const ids = (a) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];

/** 普通产线按物品合计每分钟产量，保留第一次出现的顺序。 */
export function mergeRates(targets, key = 'id') {
  if (targets.length < 2) return targets;
  const byItem = new Map();
  for (const t of targets) {
    const first = byItem.get(t[key]);
    byItem.set(t[key], first ? { ...first, rate: Number((first.rate + t.rate).toFixed(9)) } : t); // 0.1 + 0.2 不留一长串尾数
  }
  return byItem.size === targets.length ? targets : [...byItem.values()];
}

/** 方阵跟着唯一的阵列目标走。行列与座数不符时以座数为准。 */
export function handoffGrid(grid, targets) {
  const { rows, cols } = grid ?? {};
  if (targets.length !== 1 || ![rows, cols].every((v) => Number.isInteger(v) && v > 0 && v <= 999)) return null;
  return targets[0].n == null || targets[0].n === rows * cols ? { rows, cols } : null;
}

/** 解析地址里的 #plan=，没有或格式不对返回 null */
export function readHandoff(hash) {
  const m = /(?:^#|&)plan=([^&]*)/.exec(hash || '');
  if (!m) return null;
  let p;
  try {
    p = JSON.parse(decodeURIComponent(m[1]));
  } catch {
    return null;
  }
  if (!p || typeof p !== 'object') return null;
  const targets = (Array.isArray(p.targets) ? p.targets : [])
    .map((t) => {
      const out = { id: Number(t?.id), rate: Number(t?.rate) };
      // 新版计算器带过来的能源阵列另传座数，逐行喷涂设置不同时也能保留原数量。
      if (Number.isSafeInteger(t?.n) && t.n > 0) out.n = t.n;
      if (Number.isFinite(t?.belts) && t.belts > 0) out.belts = t.belts;
      if (Number.isInteger(t?.stations) && t.stations >= 1) out.stations = t.stations;
      return out;
    })
    .filter((t) => t.id > 0 && t.rate > 0);
  if (!targets.length) return null;
  const ext = [...new Set((Array.isArray(p.ext) ? p.ext : []).map(Number).filter((x) => x > 0))];
  const recipes = {};
  for (const [k, v] of Object.entries(p.recipes && typeof p.recipes === 'object' ? p.recipes : {})) if (Number(k) > 0 && Number(v) > 0) recipes[Number(k)] = Number(v);
  const options = {};
  for (const k of OPTION_KEYS) if (p[k] != null && p[k] !== '') options[k] = String(p[k]);
  const labstack = Number(p.labstack) > 0 ? Number(p.labstack) : null;
  const beltless = p.beltless === true;
  const tower = !beltless && p.tower === true;
  const settings = {};
  for (const [k, vs] of Object.entries(SETTING_VALUES)) if (typeof p[k] === 'string' && vs.includes(p[k])) settings[k] = p[k];
  if (typeof p.autoSorter === 'boolean') settings.autoSorter = p.autoSorter;
  if (typeof p.full === 'boolean') settings.full = p.full ? '1' : '0';
  const rare = typeof p.rare === 'boolean' ? p.rare : null;
  const share = p.from === SHARE;
  const sprayMode = SPRAY_MODES.includes(p.sprayMode) ? p.sprayMode : null;
  const grid = handoffGrid(p.grid, targets);
  return { targets, ext, recipes, ...(grid ? { grid } : {}), options, labstack, sprayMode, sprayOf: cleanSprayOf(p.sprayOf), ...(p.manualSpray === true ? { manualSpray: true } : {}), ...(p.shared ? { shared: true } : {}), defs: readDefs(p.defs), auto: p.auto !== false && !beltless && !tower && !share, from: typeof p.from === 'string' ? p.from.slice(0, 40) : null, beltless, tower, settings, rare, rareOff: rare == null ? null : ids(p.rareOff), share };
}

/**
 * 显示「复制分享链接」吗：只在公开网站（dspbp.com）和本机开发（localhost 这类）的网页上、自己是最外面一层时。
 * 本地文件（file://）、嵌在别的网页里（DSQ、计算器的弹层）、别的网站上的副本复制出来的地址别人打不开或者不是我们的站，不显示
 */
export function shareAllowed(loc, framed) {
  if (framed || !/^https?:$/.test(loc?.protocol ?? '')) return false;
  return /^(?:(?:www\.)?dspbp\.com|localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(loc?.hostname ?? '');
}

/** 带过来的物品和配方（defs）：只留字段齐全、类型对的，按 Vanilla.json 的写法整理；一条都没有返回 null。页面存下的那份读回来时也过一遍 */
export function readDefs(d) {
  if (!d || typeof d !== 'object') return null;
  const id = (x) => Number.isInteger(x) && x > 0;
  const name = (x) => (typeof x === 'string' ? x.trim().slice(0, 40) : '');
  const list = (ids, counts) => Array.isArray(ids) && Array.isArray(counts) && ids.length > 0 && ids.length === counts.length && ids.every(id) && counts.every((n) => Number.isFinite(n) && n > 0);
  const items = (Array.isArray(d.items) ? d.items : [])
    .filter((x) => id(x?.ID) && name(x.Name))
    .map((x) => ({ ID: x.ID, Name: name(x.Name) }));
  const recipes = (Array.isArray(d.recipes) ? d.recipes : [])
    .filter((r) => id(r?.ID) && list(r.Items, r.ItemCounts) && list(r.Results, r.ResultCounts) && Array.isArray(r.Factories) && r.Factories.length > 0 && r.Factories.every(id) && Number.isFinite(r.TimeSpend) && r.TimeSpend > 0)
    .map((r) => ({
      ID: r.ID,
      Type: Number.isInteger(r.Type) ? r.Type : 4,
      Factories: [...r.Factories],
      Name: name(r.Name),
      Items: [...r.Items],
      ItemCounts: [...r.ItemCounts],
      Results: [...r.Results],
      ResultCounts: [...r.ResultCounts],
      TimeSpend: r.TimeSpend,
      Proliferator: [0, 1, 3].includes(r.Proliferator) ? r.Proliferator : 0,
    }));
  return items.length || recipes.length ? { items, recipes } : null;
}

/** 生成 #plan= 地址片段（给别的网页用，也方便测试） */
export function handoffHash(plan) {
  return `#plan=${encodeURIComponent(JSON.stringify(plan))}`;
}
