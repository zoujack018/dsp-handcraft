// 网页后台（web/src/worker.js）几段共用、会变的量，都放在这一个对象里：谁改谁读一查 hub.名字 就知道。只有一个文件用的留在那个文件里。
import { engineMode } from '../../../src/plan/rust-engine.js';

export const hub = {
  // 别的网页带来的物品和配方（嵌在量产量化计算器里时，那边新出的物品随方案带过来，见 web/src/handoff.js 的 defs）。
  // 帮手线程各有一份游戏数据，开的时候也发一份过去（makePool）
  defs: null,
  // 这个线程是总调度；页面把打包好的脚本源码发过来（init），这里再开 threads 个帮手线程（同一份脚本），
  // 搜索的各轮退火、各个候选的后处理分给它们并行。浏览器不让后台线程再开线程时，退回单线程。
  helperUrl: null,
  partsBase: null, // 网站根目录（init 给）：开帮手线程时交过去，按需下载的那几块从这里取
  threads: 1,
  beaconPack: null, // 全息信标上外语的字和物品名：页面 init 时给（那种语言的语言包的 beacon），中文是 null
  // 搜索的 Rust 引擎（src/plan/engine.js 的开关）：页面左栏「Rust 加速」（app.js），init 带开页时要哪份和 wasm 的地址，之后每次改了发 useEngine。
  // 要 Rust 时这个线程取 wasm、编好一次（engineLoad：打开的那一下就取；开页时已经开着的等页面空下来（prefetch）或第一次生成时取），
  // 取不到、编不成回页面 engineFail（左栏关掉、灰掉、写一行原因）。
  // 换引擎只在开排一份之前（run、improve 里的 engineApply）：正在排的那份照旧用原来的。换时这个线程自己换，再发给每个开着的帮手线程
  // （WebAssembly.Module 能结构化克隆）；帮手线程按收到的先后处理消息，所以下一份活之前就换好了，后开的帮手线程开线程时交过去（makePool 的 spawn）。
  // 开排时 wasm 还没下载、编好的不等它：这一份照 JS 排（记成退回「loading」），编好以后的下一份才交给 Rust。
  // 用的人很多在网慢的地方，wasm 压缩后也有约 1.6 MB，刚打开就点「生成蓝图」不能比关着 Rust 慢。
  // Node 里（命令行、考卷；在 Node 里加载这个文件跑的测时间、网页口径考卷，init 不给 wasm 的地址）只换开关、不发模块：
  // 各线程照旧看环境变量 DSP_ENGINE（没有就是 engine.js 的默认），自己读 wasm 文件（rust-engine.js 的 nodeBytes）
  engineWant: engineMode(), // 页面要哪份：'js' | 'rust'
  engineWasm: null, // wasm 的地址（init 给；Node 里没有）
  engineReady: null, // 取、编 wasm 的 Promise（只做一次）：resolve 成 { module } 或 { error }
  engineGot: null, // engineReady 落定以后的 { module } 或 { error }；还在下载、编译时是 null
  engineMsg: null, // 帮手线程该用的 { type: 'engine', mode, module | error }：engineApply 定，开新的帮手线程时交过去
  bench: null, // { ms, threads }：测速的中位毫秒、几个线程同时跑；没测或测失败为 null（按参照机估）
  planning: 0, // 正在跑的规划份数：有就不测速
  warmed: false, // 每次打开页面只做一次；init 带 warm: false 的不做（tools/time-survey 量的是没热过身的用时）
  benchAsked: false, // 测速做过了（测没测成都算）：热身排在它后面，不然占着线程、测出来偏慢
  /** 这一次生成前面换过排法（run 的 instead）：已经用掉几秒，报给页面的预计都加上它 */
  carried: 0,
  activeId: 0,
  onFit: null, // 整条线排出头一张能用的时叫一声（beside.js：旁边的切块不用做了）
  running: null, // 最近开排的那一份 { id, params, asked 页面给的原样（喷法还没挑）}：超时问瓶颈、问怎么才排得出用（upgradeFor、cutNeed、extFor）
  pausedId: null, // 排有带的超时暂停着的那一份（页面的 beltTimeout）：页面「强制继续」时接着排，开别的排图、取消时停掉
  retry: null, // 正在再排的那一次 { id 页面的编号, rid 它自己的编号 }：它的进度、预览页面不认，免得盖掉「产量不够…」那句
  tablet: false, // iPad 的浏览器写自己是 Mac，页面照触屏认出来告诉这里（init）
  /** 大图一定用 Rust：没下完、没编好就等它（单张不等，先照 JS 排；一块照 JS 排要几分钟）。页面等满 60 秒会改回 JS（useEngine），那时也不等了 */
  engineQuit: null,
  lastLine: null, // 跨线图的是 { id, p, d, n, redraw 换种子重排要的（redraw.js） }；别的 { id, plan, calc, p, effort, d 页面上那张的结果, n 继续优化过几次, ready(helpers) 有的话 plan 还没重走、没裁，接着搜之前先做完 }
};
