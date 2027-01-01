// 失败报告的编号表：每种失败一个固定编号，写明归哪一类、我们下一步做什么。
// tools/triage.mjs 按它把 D1 里的报告分好、排出待办；老报告没有编号，按 match（报错原文的正则）认。
// 类别（cat）：
//   bug     排法有毛病：独立检查拦下的、后台崩了、页面脚本出错，玩家没做错，要修代码
//   guard   页面该拦：点生成之前就能知道排不了，页面应当先说、给个按钮
//   setting 玩家设置：设置本身排不出来（太慢的分拣器之类），页面应当先提示改哪一项
//   limit   算法排不了：设置合理、排法还做不到，看能不能改进搜索或布线
//   design  设计如此：按设计的去向（超时弹窗写为什么没排完、怎么才排得出，12/30），只看量
//   other   没认出来：要补编号

export const CATS = {
  bug: { name: '排法有毛病', weight: 3 },
  guard: { name: '页面该拦', weight: 2 },
  setting: { name: '玩家设置', weight: 1.5 },
  limit: { name: '算法排不了', weight: 1 },
  design: { name: '设计如此', weight: 0 },
  other: { name: '没认出来', weight: 2 },
};

// 顺序有用：先认具体的，最后按种类兜底
export const CODES = [
  { code: 'globe_join', cat: 'bug', title: '全球没拼成一张', match: /^全球拼成一张：/, next: '照 params.plots 重排那几块，跑 src/planet/check.js 看撞在哪' },
  { code: 'sorter_slow_max', cat: 'limit', title: '最快的集装分拣器也不够快', match: /的分拣器也不够快|预留 \d+% 后需 [\d.]+\/分。\d+ 根 \d+ 格长的分拣器合计/, when: (r) => Number(paramsOf(r).sorter) === 2014, next: '玩家换不了更快的了：排法上给这一路多放几根分拣器，或者把这组工厂拆开' },
  { code: 'sorter_slow', cat: 'setting', title: '分拣器不够快', match: /的分拣器也不够快|预留 \d+% 后需 [\d.]+\/分。\d+ 根 \d+ 格长的分拣器合计/, next: '生成前在预告里提示「换哪一档分拣器」，给一个一键换的按钮' },
  { code: 'tower_multi_target', cat: 'guard', title: '一塔一物填了多个目标', match: /一塔一物一张图只做一种东西/, next: '一塔一物下有一个目标时不显示「添加目标」，多个时在目标下写一行提示' },
  { code: 'tower_station_slots', cat: 'guard', title: '一塔一物物流站格数不够', match: /要 \d+ 种物品，(行星内物流站只有 4 格|星际物流站只有 5 格)/, next: '预告里先说格数不够，给「换星际物流站」按钮' },
  { code: 'tower_rate', cat: 'guard', title: '一塔一物几带、几座没填对', match: /要几带需要是正数|要几座需要是正整数/, next: '输入框当场标红，不等生成' },
  { code: 'rate_positive', cat: 'guard', title: '产量没填对', match: /每分钟产量需要是正数/, next: '输入框当场标红，不等生成' },
  { code: 'planet_full', cat: 'guard', title: '一个星球放不下', match: /一个星球放不下|高纬度放不下|^这里放不下/, next: '预告里已经标红、不让排；还有报上来的，是估着放得下、拼出来超了一圈，看估宽准不准（parts/big.js 的 guessWidth）' },
  { code: 'frac_only', cat: 'guard', title: '分馏阵列只能一个目标', match: /选了分馏塔阵列时，目标只能是/, next: '选分馏阵列时页面先提示只留一个目标' },
  { code: 'launch_only', cat: 'guard', title: '发射、接收类阵列只能一个目标', match: /时，目标只能是它一种/, next: '选这类阵列时页面先提示只留一个目标' },
  { code: 'station_in_out', cat: 'bug', title: '物流站同一物品既进又出', match: /既有带子进站又有带子出站/, next: '重跑；还在就查接站时副产物和原料同物品分站' },
  { code: 'lat_collide', cat: 'bug', title: '高纬度间距不够，建筑相撞', match: /东西向按高纬度最窄的格.*会撞/, next: '重跑；还在就查高纬度间距（物流站和喷涂机、电力感应塔）' },
  { code: 'coater_gap', cat: 'limit', title: '带子贴着站列，喷涂机没空当', match: /带子贴着站列，留不出喷涂机的直带空当/, next: '重跑；还在就看喷涂机直带的让位' },
  { code: 'supply_order', cat: 'limit', title: '带上供给顺序不足', match: /带上供给顺序不足/, next: '重跑；还在就看这条带的供给顺序' },
  { code: 'spray_missed', cat: 'limit', title: '有带没喷上增产剂', match: /条进工厂的带没喷上增产剂/, next: '重跑；还在就看喷涂机让位' },
  { code: 'power_uncovered', cat: 'limit', title: '有设备不在供电范围', match: /不在.{1,12}范围内/, next: '重跑；还在就看补供电' },
  { code: 'oversize', cat: 'limit', title: '接站、供电后超过大小上限', match: /超过上限 \d+ 格/, next: '重跑；还在就看大小上限和接站' },
  { code: 'belt_timeout', cat: 'design', title: '排有带超时', match: /排有带的超时/, next: '只看次数和台数分布；多了再看提速' },
  { code: 'cancelled', cat: 'design', title: '玩家取消', match: /已取消本轮生成/, next: '不用管' },
  { code: 'page_gone', cat: 'other', title: '整页崩溃（浏览器的崩溃页）', match: /^整页崩溃：/, next: '看崩在哪一步、什么浏览器（web/src/alive.js）；断电、强行结束浏览器也算进来' },
  // 兜底：认不出原文时按报告种类
  { code: 'check_other', cat: 'bug', title: '独立检查没过（其他）', kind: 'check', next: '看原文，补编号' },
  { code: 'crash', cat: 'bug', title: '后台崩了', kind: 'crash', next: '看原文，查崩在哪' },
  { code: 'jserror', cat: 'bug', title: '页面脚本出错', kind: 'jserror', next: '看原文和出错位置（details 第一行），修代码' },
  { code: 'beltless_fail', cat: 'bug', title: '无带蓝图没出来', kind: 'beltless', next: '看原文，补编号' },
  { code: 'infeasible_other', cat: 'limit', title: '不可行（其他）', kind: 'infeasible', next: '看原文，补编号' },
  { code: 'error_other', cat: 'other', title: '没排出来（其他）', kind: 'error', next: '看原文，补编号' },
];

const BY_CODE = new Map(CODES.map((c) => [c.code, c]));
/** 报告里的设置：D1 里是 JSON 字符串，内存里可能已经是对象 */
function paramsOf(r) {
  if (!r?.params) return {};
  if (typeof r.params === 'object') return r.params;
  try {
    return JSON.parse(r.params) ?? {};
  } catch {
    return {};
  }
}

/** 一条报告 → 编号表里那一项。新报告带了 code 就照它；老报告按原文认，认不出按种类兜底 */
export function classify(report) {
  if (report?.code && BY_CODE.has(report.code)) return BY_CODE.get(report.code);
  const msg = String(report?.msg ?? '');
  for (const c of CODES) if (c.match && c.match.test(msg) && (!c.when || c.when(report))) return c;
  return CODES.find((c) => c.kind === report?.kind) ?? { code: 'unknown', cat: 'other', title: '没认出来', next: '看原文，补编号' };
}

export const codeInfo = (code) => BY_CODE.get(code) ?? null;
