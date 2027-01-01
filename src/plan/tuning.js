// 蓝图生成 · 参数总表（ES 模块）
// 人和 LLM 都从这里查。每个声明后依次写单位、用途和影响。@field 解释对象内各项，* 表示所有档位。
// @inherit 目标 源… 供手册沿用字段解释，右侧优先，显式 @field 优先级最高。实际继承仍由下面的 JS 声明控制。
// 说明里的日期、提交号和样本数记录当时取值的依据。改默认值前需在当前版本复核。
// 调整实际默认值只改对应声明。命令行查「谁用了它」或导出完整表：node tools/tuning.mjs --find FOLD_OTHERS
// 标记 @mirror 表示 Rust 另有编译常量，改动要同步并重新编译。@rust / @external 是只读索引，实际值由工具从源码取。
// 各端共享此模块。保持无依赖、无 I/O、无运行时设置入口。不要把临时试验写进玩家的默认档位。

// @group 线程、热身和页面等待
// @source web/src/worker.js 的 init、web/src/worker/bench.js 的 runBench、web/src/worker/warm.js 的 warmUp、web/src/worker/line.js 的 lineRun。页面计时见 web/next/tools/generator/main.js 的 beltTimeLimit。
export const TEAM_MAX = 16; // 线程 | 后台收到 init 后允许的最大线程数 | 增大会允许更多帮手并占更多内存，实际数量仍受页面请求限制
export const ROUND_LANES = 8; // 路 | 整条产线每段按实际帮手数和此值中较小者补齐轮数 | 上限取 8，让线程更多的电脑沿用 8 路的搜索轮数，避免多补的轮落在能效核上拖慢整段。初始解和收尾仍可用其他帮手，无帮手时按一路算（063fabfa）
export const POOL_WAIT_MS = 3000; // 毫秒 | 第一次开帮手时等空任务回信的最长时间 | 越短越容易在繁忙时退为单线程，迟到的回信可供下一张使用
export const BENCH_STEPS = 1000; // 步 | 开页测速的固定搜索步数 | 增大会延长测速且改变整机速度换算，需要重标参照时间
export const WARM_MOST = 1500; // 毫秒 | 预热一张结束后是否继续下一张的时间界线 | 增大会让后台多预热，不会强制中断正在排的预热图
export const PREVIEW_EVERY = 12000; // 毫秒 | 首次预览之后，两次换图的最短间隔 | 缩短能更频繁看到改进，可能增加传图和绘制开销
export const PREVIEW_SNAPSHOT_MS = 500; // 毫秒 | 搜索时回报进度快照的间隔 | 缩短会增加消息频率，真正换图还受 PREVIEW_EVERY 限制
export const ROUTE_MACHINES = 1000; // 台 | 预计达到此台数时页面提示可改为一塔一物 | 调低会更早提示，也会影响大图预测和自选形状的处理
export const BELT_TIME_LIMIT_MS = { normal: 50000, fine: 100000 }; // 毫秒 | 页面直接生成有带图的基础计时 | 超时触发提示或尝试切块，后台搜索另有时限
// @field BELT_TIME_LIMIT_MS.normal 毫秒 | 标准档提示时间 | 增大让用户在提示前等更久，乘机器速度系数
// @field BELT_TIME_LIMIT_MS.fine 毫秒 | 美观档提示时间 | 增大给高投入搜索更多时间，乘机器速度系数
export const BELT_TIME_REF_BENCH_MS = 254; // 毫秒 | 参照机器的一轮测速耗时，用实测除以它得到机器系数 | 增大时同一台机器换算出的提示时限会缩短
export const BELT_TIME_FACTOR = [0.5, 4]; // 倍 | 机器系数的下限和上限 | 放宽允许更极端的等待时间，避免后台标签页测速异常拖太久
// @external ENGINE_DEFAULT src/plan/engine.js ENGINE_DEFAULT 引擎 | Node 未指定引擎时的选择 | DSP_ENGINE 和网页发送的选择可覆盖，Rust 还要通过加载和接口检查
// @external ABI src/plan/rust-engine.js ABI 接口号 | JS 侧要求的 WASM 接口版本 | 必须与 Rust 和实际加载的二进制一致，不能用来提速

// @group 搜索档位和大搜小搜交接
// @source web/src/worker/params.js 的 effortOf、web/src/worker/plan-one.js 的 planOne、web/src/worker/cross.js 的 crossRun。src/plan/index.js 的 planCore、src/plan/frame.js 的 planFrame、src/plan/frame-search.js 的 searchOpts。旧考卷 tools/exam/cells.js 单独固定历史轮数和段数。
// 大搜 = 排版内核 typeset，步数看 bigIters。小搜 = 主干内核 master，CPU 表记 main，基础步数看 iterations。
// 实际大搜步数先看纬度，实际小搜步数再看接力。轮数受 ROUND_LANES 补齐。时间上限和段数还可能提前截断。
// 选择依据见 docs/decisions.md「引擎和默认值」。原 worker.js 记录高纬砍步会使图变大、跨线可能重排。
// 12/25 大型采矿机 30/分且不用珍奇，RELAY.pile 先留几段，606、806 台各 4 个种子都成功，立即拆带为 6/9。
// @inherit HANDOFF.relay RELAY
// @inherit EFFORT.* FEASIBLE_FIRST HANDOFF
// @inherit NORMAL_EQUATOR EFFORT.normal
export const FEASIBLE_FIRST = { warmAll: true, sideFallback: false, lankyHard: true }; // 开关组 | 三档都应用的可行性策略 | 改动会影响大搜转小搜后的起点和可行判定
// @field FEASIBLE_FIRST.warmAll 开关 | 切换内核后每轮是否从已有排法继续 | 关闭可增加独立起点，也可能丢掉已经接近可行的结构
// @field FEASIBLE_FIRST.sideFallback 开关 | 接不上站时是否立即回退到站列 | 开启会换接站路径，可能改变占地和可用性
// @field FEASIBLE_FIRST.lankyHard 开关 | 无显式上限时是否拒绝过于细长的大图 | 关闭会放宽形状限制，影响成图比例和成功率
export const RELAY = { push: 2, after: 1, give: 1, first: 0.5, hard: 0.5, long: 4, steps: 0.25, wait: 8, lanes: 2, quit: 20, pile: 5, least: 0, raw: 0, tail: null, together: 1, again: null }; // 接力策略 | 普通线的大搜转小搜和后续搜索 | 跨线的块改用 CROSS_RELAY
// @field RELAY.push 倍 | 小搜卡在不可行状态时逐段加重剩余硬罚 | 增大更快迫使搜索修复问题，受 PUSH_MAX 限制
// @field RELAY.after 段 | 大搜已可用但没达标，搜满几段后交给小搜 | 增大会推迟交接
// @field RELAY.give 段 | 大搜仍不可行时，跑到第几段主动交给小搜 | 增大给大搜更多机会，其他交接条件仍可先触发
// @field RELAY.first 比例 | 接到大搜结果时首段小搜使用基础步数的几成 | 减小更快看到第一段，起点不佳时可能修不完
// @field RELAY.hard 比例 | 仍不可行且未长期停滞时后续小搜段长 | 降低可更快调整策略，但每段尝试更少
// @field RELAY.long 段 | 不可行时连续无改进多少段后恢复整段搜索 | 增大会更久地维持短段
// @field RELAY.steps 比例 | 已经可行后接力小搜的段长占基础步数的比例 | 增大可多试摆，也会延后每次检查
// @field RELAY.wait 段 | 不可行且没有进步时的默认耐心 | 增大延后放弃，patienceInfeasible 可覆盖
// @field RELAY.lanes 份 | 不可行时额外取几份不同尺寸的骨架接着搜 | 增大可保留更多起点，取决于已有候选
// @field RELAY.quit 处 | 大线剩余硬问题太多且无改善时触发放弃的门槛 | 降低更容易放弃，还受 QUIT_FROM 和观察段数限制
// @field RELAY.least 段 | 大搜达标以后小搜先再走几段，达标也不收（没长进照样停） | 要 after 是 1 才作数。零是达标就收手，头一段最值，后面几段省得很少
// @field RELAY.raw 开关 | 大搜排出能用的以后不收尾，骨架直接交给小搜 | 开启省一次收尾，小搜没排出来时手上就没有保底的图
// @field RELAY.tail 段 | 小搜排出能用的以后最多再接几段 | null 是搜到达标或没长进为止，给数会早收手、图大一点，配合 together 用
// @field RELAY.together 个 | 几个起点同时搜，后加的只用闲着的线程，候选合在一起挑 | 增大图更小，帮手线程更忙；线程不到 STARTS_THREADS 个时不开
// @field RELAY.again 设置 | 后加的几个起点怎么省：steps 步数打几折、finish 收尾几张、segments 大搜最多几段、小搜照样至少有两三段 | null 是步数和段数照头一个，小搜还是一能用就停
// @field RELAY.pile 段 | 大线有精炼厂、只差集装机未安置时延后拆带的段数 | 增大会先尝试多修几段，失败时可能白等
export const CROSS_RELAY = { push: 2, after: 1, give: 1, hard: 0.5, long: 4, steps: 0.5, lanes: 2, quit: 20 }; // 接力策略 | 跨线分区独立使用，不继承 RELAY 的缺省字段 | 第一段小搜不按 first 缩短，后续要兼顾两区宽度
// @field CROSS_RELAY.push 倍 | 分区小搜对剩余硬问题的逐段惩罚倍率 | 越高越早优先修复硬问题
// @field CROSS_RELAY.after 段 | 分区已经可行但没达标时，大搜主动交接的段数 | 调高给分区大搜更多时间
// @field CROSS_RELAY.give 段 | 分区仍不可行时，大搜主动交接的段数 | 调低更早靠小搜修复
// @field CROSS_RELAY.hard 比例 | 分区尚不可行时接力的短段步数比例 | 降低每段更快，但少试一部分排法
// @field CROSS_RELAY.long 段 | 分区卡住多少段后恢复全长 | 越大越晚恢复
// @field CROSS_RELAY.steps 比例 | 分区可行后接力小搜的步数比例 | 减少可能使两区都排得较宽
// @field CROSS_RELAY.lanes 份 | 分区不可行时可继续的不同尺寸起点上限 | 调高可能增加起点多样性
// @field CROSS_RELAY.quit 处 | 大分区无改善时的剩余问题门槛 | 降低会更容易中止一轮宽度尝试
export const HANDOFF = { handoffLeft: true, skeletons: 3, relay: RELAY }; // 交接策略 | 各档位共用的交接选项 | 规划器内部按剩余问题交接的具体阈值另见 PLAN_HANDOFF
// @field HANDOFF.handoffLeft 开关 | 是否依据剩余硬问题交接 | 关闭会改用其他交接条件
// @field HANDOFF.skeletons 张 | 大搜交给小搜的骨架数量 | 增大保留更多不同起点，受可用骨架数量限制
// @field HANDOFF.relay 策略 | 普通线的接力设置 | 调整源头 RELAY，跨线单独指定
export const EFFORT = {
  quick: { iterations: 3000, restarts: 2, timeLimit: 20000, targetSpace: 0.5, retries: 1, untilTarget: { maxMs: 15 * 60000 }, core: 'auto', ...FEASIBLE_FIRST, ...HANDOFF, bigIters: 2000, attachHeur: true },
  normal: { iterations: 3000, restarts: 4, timeLimit: 30000, targetSpace: 0.66, retries: 2, untilTarget: { maxMs: 60 * 60000 }, powerHoles: true, core: 'auto', aspectTarget: 1.7, ...FEASIBLE_FIRST, ...HANDOFF, bigIters: 2000, attachHeur: true },
  fine: { iterations: 8000, restarts: 6, timeLimit: null, targetSpace: 0.8, retries: 4, untilTarget: { maxMs: 200 * 60000 }, powerHoles: true, groundTax: true, core: 'auto', autoSegments: 4, aspectTarget: 1.78, holdHoles: 2, ...FEASIBLE_FIRST, ...HANDOFF, bigIters: 3000, attachHeur: true },
}; // 档位 | quick 是内部快档，normal 为标准，fine 为美观 | 新版页面只展示标准和美观。修改某一档还可能影响继承它的切块预算
// @field EFFORT.*.iterations 步/轮 | 小搜一轮的基础试摆步数 | 加大通常更费 CPU，接力会再按阶段打折
// @field EFFORT.*.restarts 轮/段 | 每段基础搜索轮数 | 增大会尝试更多起点，整线还要向上补成参与搜索的路数的倍数
// @field EFFORT.*.timeLimit 毫秒 | 一次搜索的时间保险，null 表示不设这一层上限 | 缩短可能截断搜索，整次时限和页面计时仍有效
// @field EFFORT.*.targetSpace 比例 | 含地面传送带的空间利用率目标 | 调高可能要搜更多段，喷涂另折算。和报告中的除带利用率有区别
// @field EFFORT.*.retries 次 | 未达标时增加面积权重再试的次数 | 调高会给紧凑排法更多尝试，整次还受 untilTarget 限制
// @field EFFORT.*.untilTarget.maxMs 毫秒 | 整次搜索未达标时的总时限 | 越大越容许长尾，页面提示和切块另有规则
// @field EFFORT.*.core 内核 | auto 先排版再视情况换主干 | 指定单内核会改变搜索路线，routeOptions.core 优先
// @field EFFORT.*.bigIters 步/轮 | 排版内核大搜每轮步数 | 加大探索更多结构，非高纬标准档由 NORMAL_EQUATOR 覆盖
// @field EFFORT.*.attachHeur 开关 | 接站寻路的启发式选择 | 改变找路次序，影响接站耗时和走线
// @field EFFORT.*.powerHoles 开关 | 是否在行内给卫星配电站留空位 | 改变供电可用性及排布紧凑度
// @field EFFORT.*.aspectTarget 宽高比 | 大搜希望得到的横向比例 | 调高偏宽，显式尺寸限制、玩家的比例会覆盖
// @field EFFORT.*.groundTax 开关 | 高架落地时抑制频繁变层 | 开启会改变落带后的走线选择
// @field EFFORT.*.autoSegments 段 | 自动换内核时大搜尝试段数 | 未启用接力时尤其重要，实际可能提前交接
// @field EFFORT.*.holdHoles 档 | 搜索中预估的物流站位置如何影响供电 | 提高预留强度会减少可用位置，也可能降低后处理冲突
export const NORMAL_EQUATOR = { ...EFFORT.normal, bigIters: 1000 }; // 档位 | 标准档且有带区不属于高纬时使用 | 只覆盖大搜步数，也供切块标准档复用
// @field NORMAL_EQUATOR.bigIters 步/轮 | 非高纬标准档的大搜步数 | 当时标准档在赤道减半到 1000 步，用时少约两成。高纬沿用原值，避免图变大或跨线多次重排（d13739d9）
export const EFFORT_ARRAY = { quick: { steps: 200, restarts: 1 }, normal: { steps: 300, restarts: 1 }, fine: { steps: 600, restarts: 2 } }; // 档位 | 只有分馏塔选择退火并允许搜索时才用 | 模板路径和普通产线不读这一表
// @field EFFORT_ARRAY.*.steps 步/轮 | 分馏塔退火长度 | 增加后每次排阵列可尝试更多移动
// @field EFFORT_ARRAY.*.restarts 轮 | 分馏塔退火重复次数 | 增加会多试几个起点，耗时也会上升

// @group 试跑 · 产量判定和慢线
// @source src/plan/flow-check.js 的 flowTasks、minutesFor、shareOk、flowVerdict。判定直接影响蓝图是否够产，调整前要复核 docs/game-rules.md 第 3 条。
export const FLOW_ENOUGH = 0.995; // 比例 | 产量达到目标的这一比例算单次合格 | 调低会放行更多欠产图，影响试跑和重排。属于质量判定
export const FLOW_SEEDS = [1, 2, 3, 4]; // 种子列表 | 同一张图以不同的工厂、分拣器开工顺序模拟 | 多加种子可能增加试跑次数，需要一起考虑 FLOW_NEED_OK
export const FLOW_NEED_OK = 3; // 次 | 不同开工顺序中至少有几次够产才通过 | 提高会更严格，不能超过种子数。已经能确定输赢时可提前返回
export const FLOW_FROM = [15, 45, 135]; // 游戏分钟 | 依次从这些时点开始观察，不够时再延后 | 缩短会更快出结果，但料仓未稳定时可能错判
export const FLOW_FROM_SLOW = [...FLOW_FROM, 300, 600]; // 游戏分钟 | 观察长度达到最长窗口的慢线额外延后两次 | 慢线可能要几个小时才存满料。旧样本 160 题中有 18 次判为不够，其中 5 次是量得太早。延长预热可减少误判，增加试跑成本（99fb5c5d）
export const FLOW_FEW = 10; // 件 | 整个窗口预计产量太少时跳过，切块单项检查会先尝试抬到界线 | 提高后更多低速目标无法准确评估
export const FLOW_MINUTES_MIN = 8; // 游戏分钟 | 单次观察窗口下限 | 越大越不受短时起伏影响，高速线试跑也更久
export const FLOW_MINUTES_MAX = 40; // 游戏分钟 | 单次观察窗口上限，同时决定慢线分支 | 改它也会改变哪些目标进入 FLOW_FROM_SLOW
export const FLOW_SAMPLE = 200; // 件 | 用这个件数除以最低目标速率后向上取整并限制在窗口内 | 提高会拉长部分观察窗口，达到上限后改用慢线时点
export const FLOW_WARM = 180; // 游戏分钟 | 都判不够的图要比、要报产量时，先跑这么久让料存满，几张一样久。观察窗口是 8 分钟的线（最慢的成品每分钟 25 个以上）用这个数，窗口长几倍就预热几倍，最多到 FLOW_FROM_SLOW 最后一项 | 和下面一项合起来，376 张图和一直量到八小时差不到 1 个点。普通大线也有到第 150 分钟才存满的，预热 90 分钟会把它少算 17 个点；调长大图多等几秒
export const FLOW_LONG = 70; // 游戏分钟 | 料存满以后至少连着量这么久，慢线量观察窗口的 5 倍，拿累计产量来比、来报 | 产量会一圈圈摆，见过 35 分钟一圈、四成多到一倍出头。这是两圈；只量一圈多一点会撞上高峰低谷，差五个点
export const FLOW_TIE = 0.01; // 比例 | 累计产量差这么多以内算产得一样多，留占地加带子小的那张 | 和量法自己的误差一样大。调低会为了误差换上布局更差的图，调高会真少产
export const FLOW_FINALISTS = 2; // 张 | 都不够的几张里最多带几张去公平地量：平时那次出得最多的，加上占地加带子最小的 | 千台图一张要四颗种子各跑十来秒，8 个线程两张正好一轮（6～7 秒），全带上要 11～18 秒，挑中的一样
export const EVEN_MOST = 0.2; // 比例 | 要多少出多少时，几种成品抢料，最多给全线补几成机器，要更多就一台都不补；出图选带档、分拣器档也按多这么多算 | 调高会去补一分钟只要一两个的成品，整条线能翻倍；调低会放着能救的不救。放到六成时，超过两成的那些机器多出三成到三倍，大多还是救不回（12/28，71 道多种成品真实题）
export const EVEN_SWAP_BELOW = 0.9; // 比例 | 要多少出多少、几种一起出的，有多少拿多少时最差的一种低于这么多，就从没挑中的里换一张 | 调高会为了几个百分点多等、换上大一点的图，八分钟的窗口也量不准这几个点
export const EVEN_SWAP_GAIN = 0.1; // 比例 | 换上的那张，最差的一种至少要多出这么多（全够了的不用） | 调低会为了一两个点换上大一点的图
export const EVEN_SWAP_UPTO = 100; // 台 | 工厂多过这么多就不量这一次 | 量一次小线几十毫秒，两百多台的要一两秒
export const CALM_MINUTES = 40; // 游戏分钟 | 看一张图稳不稳时从开工起连着跑多久 | 调短看不出慢慢摆的，调长更费时。要是 5 的倍数
export const CALM_FROM = 10; // 游戏分钟 | 从第几分钟起算产量、看灯 | 调早会把开工那一段也算成不稳。要是 5 的倍数
export const CALM_SOON = 8; // 游戏分钟 | 这么快满产的不算慢 | 调低会有更多图多排一次
export const CALM_ACT = 0.05; // 分 | 不稳降到这么多就算稳了，不再往下追（src/plan/calm.js 的 unrest，0 是稳） | 调低会多放机器、多等
export const CALM_START = 0.15; // 分 | 不稳到这么多才去追谁拖着、再排一张；轻的只调检测线。已经等了很久的照比例提高（CALM_WORTH_MS） | 调低会有更多图多等一次，产量多半没变
export const CALM_WORTH_MS = 1500; // 毫秒 | 到现在一共排了这么久以内的照 CALM_START，两倍久的要不稳两倍才再排 | 调高会让慢题更慢
export const CALM_GAIN = 0.04; // 分 | 至少要稳这么多才再排、才换上 | 调低会为一点点好处多排一次
export const CALM_PER_MACHINE = 0.004; // 分 | 多放一台顶多少不稳 | 调低会多放机器
export const CALM_STUCK = 0.6; // 比例 | 连着两回各还剩这么多不稳，就别一道一道追了，开满的几道一起加 | 调低加得多，调高长串追不到头
export const CALM_ONCE = 3; // 道 | 一回最多给几道各加一台 | 调低要多试几回，调高会多放
export const CALM_SHARE = 0.4; // 比例 | 拖得有最厉害那道的几成就一起加 | 同上
export const CALM_TIGHT = 0.9; // 比例 | 开到这么满的工序才多放 | 调低会给本来就有富余的加
export const CALM_PICK_MS = 1500; // 毫秒 | 追谁拖着最多用这么久 | 调高大线能追到底，也多等
export const LAMP_ROOM = 0.03; // 比例 | 流速监测器的检测线比这张图自己最少的那一阵再低这么多（至少 1 个） | 调低更灵，也更容易误红
export const LAMP_DIP = 0.5; // 比例 | 最少的那一阵比要的少多少，再低这么多成 | 调低起伏大的图更容易误红
export const LAMP_LEAST = 0.7; // 比例 | 检测线不低于最少那一阵的这么多 | 调低起伏大的图少出一半多还亮绿灯，调高换个开工先后会误红
export const CALM_UPTO = 700; // 台 | 工厂多过这么多就不看稳不稳 | 看一次、再排一次都太久
export const LOOK_KEPT = 48; // 份 | 试跑时顺带看过稳不稳的，最多记着这么多份（一张图 4 份） | 调小：一道题试跑过很多张的，交的那张要重看。调大：多占内存
export const CALM_AHEAD = [6005]; // 成品 | 头一张就多放几台的只有引力矩阵 | 加别的先量：火箭、宇宙矩阵和一批建筑试过，难排的会白排一张，前期也更晃
export const CALM_LONG = [14, 20]; // 道 | 中间工序开满这么多道的，头一张就给它们各多放一台 | 下限调低省时间，也会给本来就稳的多放；上限调高没量过
export const CALM_MOST = 0.1; // 比例 | 头一张最多多放这么多，再多的照原来的台数排，不稳再说 | 调高小线会大一截
export const CALM_DRAWS = 6; // 张 | 为了稳最多再排几张 | 调高更稳也更慢
export const CALM_SEEDS = 3; // 个 | 照同样的台数最多换几个种子排 | 调高多救回几张，救不回的多等
export const CALM_ROUGH = 1; // 分 | 加哪道都没用的，这么不稳才换个种子排 | 调低多等，多半没用
export const CALM_DARK = 0.5; // 分 | 该有流速监测器却放不下，当成这么不稳，换个种子排 | 调高慢题也会为监测器多排，调低多半不管
export const CALM_AGAIN = 40; // 次 | 换种子排的那张当成又点了几次「生成」（AGAIN_SEED 的倍数） | 小了会撞上玩家连点几次的种子
export const CALM_DRAW_MS = 6000; // 毫秒 | 手上这张自己排了这么久、或者再排过以后一共等了这么久，就不再为了稳多排 | 调高会让慢题更慢
export const CALM_LASTING = 0.99; // 比例 | 换上的那张，最差的开工先后末尾一刻钟至少出到这么多（原来就更少的照原来） | 调低会换上偶尔卡住的
export const CALM_BIGGER = 1.2; // 倍 | 再排的那张占地最多是原来的几倍 | 调高会为了稳换上大一截的图
export const FLOW_TOLERANCE_BELOW = 1000; // 件 | 目标在窗口内少于多少件时允许相差一件 | 调高会放宽更多目标，必须保持下单和判断欠产的一致性
// @rust FLOW_CYCLE_FIRST rust/crates/flow/src/cycle.rs FIRST 帧 | 第一次记录完整周期状态的时点 | 提前可能在未稳定时花费更多内存和比较
// @rust FLOW_CYCLE_STEP rust/crates/flow/src/cycle.rs STEP 倍 | 两次开始存状态的间距增长系数 | 调高会降低后期采样频率，可能更晚识别重复
// @rust FLOW_CYCLE_KEEP rust/crates/flow/src/cycle.rs KEEP 倍 | 记录保留时间的倍率 | 加大有利于找到长周期，增加状态比较与内存压力
// @rust FLOW_CYCLE_PROBES rust/crates/flow/src/cycle.rs PROBES 台 | 完整比对前挑几台工厂快速排除 | 加大会增加初筛成本，不能省略完整状态检查

// @group 试跑 · 不够产后换图和再排
// @source web/src/worker/runner.js 的 runnerUp、web/src/worker/judge.js 的 yieldGuard、web/src/worker/plan-one.js 的 planOne、web/src/worker/run.js 的 run。触发顺序见 docs/decisions.md 关于产量不够的处理。
export const RUNNERS = 4; // 张 | 从平铺搜索没选中的候选中最多再看几张 | 提高可多找替代图，也会增加后处理和试跑
export const RUNNERS_EVEN = 8; // 张 | 要多少出多少、有一种饿着时最多看几张（EVEN_SWAP_BELOW） | 候选多半一起饿或者只有一两张不饿，看少了找不着；几张一起派
export const RUNNER_MAX = 1.1; // 倍 | 换上的图相对原图允许的面积加带子上限 | 提高允许更大的图换取足够产量
export const RETRY_SPARE = 1.05; // 倍 | 换图仍欠产时，按目标产能的几倍重新计算 | 提高会预留更多设备，可能扩大面积，显示目标保持原值
export const RETRY_MIN_MS = 3000; // 毫秒 | 再排搜索至少分配多久 | 提高会给原本很快的小线更多时间
export const RETRY_MAX_MS = 10000; // 毫秒 | 再排搜索最多分配多久 | 提高会延长慢题，硬取消还要乘 RETRY_HARD
export const RETRY_FACTOR = 1.5; // 倍 | 首图用时乘此数得到再排预算，再夹到上下限内 | 调高只在未触顶时延长，和硬取消倍率相互独立
export const RETRY_HARD = 1.5; // 倍 | 含收尾和分块的取消时限相对再排搜索预算的倍数 | 越大越晚取消，已排好的试跑仍会完成
export const FRESH_TIMES = 2; // 回 | 整条产线没排成时，自己换随机数再排的最多回数，同玩家再点一次「生成蓝图」 | 7 道时成时不成的小线各 3 组随机数，21 次里成 19 次，原来成 10 次（2026/12/31）。调大让真排不成的多等。
export const FRESH_WITHIN_MS = 30000; // 毫秒 | 从点「生成」算起，花的时间不超过此值才再来一回 | 调大让本来就慢的线排不成时多等一遍
export const FRESH_STEP = 300; // 次 | 每回换随机数，当成又点了几次「生成」（同 CALM_AGAIN） | 太小会撞上玩家自己再点「生成蓝图」用的那几个
export const CHECK_RETRIES = 3; // 次 | 搜索达标但出图预检失败时，最多换几次种子 | 增加可能救回更多图，但只用整次搜索的剩余时间
export const CHECK_REMAIN_MS = 5000; // 毫秒 | 预检失败要严格剩余超过这个时间才重排 | 增大会减少快到时限时的最后尝试
export const CHECK_SEED_STEP = 4099; // 种子偏移 | 预检失败后第 k 次用原种子加 k 倍偏移 | 改变重排路径，做对照必须固定
export const SORTER_REMAIN_MS = 5000; // 毫秒 | 分拣器不够快时，剩余时间超过它才尝试多放工厂 | 增大减少重排机会，与出图预检的时间界线独立
export const FLOW_ENGINE_WAIT_MS = 1000; // 毫秒 | 试跑前等待正在加载的引擎 | 缩短可能让更多图跳过试跑，未测不能算达标

// @group 普通图 · 横向重排和进出口归边
// @source web/src/worker/plan-one.js 的 planOne
export const TURN_MOST = 3000; // 格 | 要求横图却排成竖图或方图时，允许换种子再排的最大面积 | 调高会让较大的图也多试几次，增加等待
export const TURNS = 3; // 次 | 对符合条件的竖图或方图最多换几次种子 | 调大有机会得到横图，仍受 TURN_MOST 和取消信号限制
export const TURN_ROOM = 2; // 倍 | 换种子再排的几回叠着排，要求时限至少是「各回都照头一回那么久」合计的这么多倍 | 调高会让时限短的更多退回一回接一回，调低则后面几回可能先到点
export const TURN_GUESS = 3; // 倍 | 头一回还没排完时，照已经用掉的时间乘这么多估它一共要多久（头一次报数多在九段里的第三段） | 只影响时限短时叠不叠着排，调高会更少叠
export const SIDES_MS = 15000; // 毫秒 | 进出口归边失败后，已用时间超过此值就不再换种子重排，直接照不归边的规矩排一次 | 降低会减少慢题等待，可能减少补救机会
export const SIDES_WAIT = 1; // 段 | 进出口归边还排不成时，几段没进展就认输 | 调大会多等一会儿才轮到下一种排法，慢题更慢
// @source src/plan/gather.js
export const GATHER_MORE = 8; // 列 | 将同侧进出口收在一起时，边缘第一列之外最多再向外扩几列 | 提高更容易绕开障碍，也可能扩大占地
export const GATHER_COLUMN = 2; // 倍图高 | 收口多让一列算多铺几节带：绕路省得回来才让 | 提高更少外扩，绕路的带子会长一点；降低省带但占地变大
export const GATHER_DEEP = 14; // 列 | 从接口固定点向图内预留的布线搜索深度 | 提高会扩大绕行空间和搜索量，受对侧边界限制
export const GATHER_SHIFTS = [0, 1, -1, 2, -2, 3, -3, 4, -4]; // 行偏移列表 | 以居中排列为起点，依次上下尝试这些偏移 | 越靠前越先试，扩展范围可能增加尝试数
export const GATHER_ROUNDS = 14; // 轮 | 每个进出口排列的布线轮数上限 | 提高可能解决更多冲突，仍受单侧工作量限制
export const GATHER_CLASHES = 2; // 次 | 同一宽度下布线冲突累计达到此数时再加一列 | 提高会多试紧凑方案，增加等待
export const GATHER_WORK = 100e6; // 工作量 | 单侧进出口收拢允许的工作量，用叠带计量器累计 | 提高会延后放弃，工作量和实际毫秒不等价
// @source src/plan/layout/ports.js
// @mirror PORT_APART rust/crates/plan/src/ports.rs APART
export const PORT_APART = 4; // 行 | 布局时同侧相邻接口允许的最大行距 | 增大更容易排开，进出口也可能更分散
// @source src/plan/fold/parse.js
export const FOLD_PORT_APART = 2; // 行 | 叠带收拢同侧接口时的目标间距上限 | 12 月 26 日对比 1 至 4 行，2 行叠成的最多、占地最小。值越小初排越紧，后续仍允许各口上下挪动
export const FOLD_PORT_REACH = 1; // 行 | 叠带收拢后每个接口允许上下挪动的距离 | 增大更容易布线，最远间距可到 FOLD_PORT_APART 加两倍本值

// @group 普通图 · 叠带的投入和收工
// @source web/src/worker/fold.js 的 foldRun、web/src/worker/judge.js 的 judged 与 web/src/worker/recheck.js 的 checkMore。这里传入的 grace 和 settle 优先于 fold/many.js 的缺省值。
export const FOLD_OTHERS = 7; // 张 | 主图外最多再取几张未选中的平铺图一起叠 | 主图加 7 张正好可让 8 个帮手各叠一张（55f7d884）。加大可能挑到更小的图，也会花更多 CPU。零只保留主图，有帮手和备选才生效
export const FOLD_SOON_FACTOR = 0.3; // 倍 | 普通生成按平铺用时的几倍给叠带 | 增大会延长未触及上下限的等待。慢电脑排平铺图本就花更久，预算会跟着变长，因此不再按测速额外放宽
export const FOLD_SOON_MIN_MS = 300; // 毫秒 | 普通生成叠带基本时限的下限 | 调小可能让小图更快返回，未必等得到赢家
export const FOLD_SOON_MAX_MS = 1500; // 毫秒 | 普通生成叠带基本时限的上限 | 增大会拉长部分慢图，另有候选和试跑宽限
export const FOLD_LATE_PER_CELL = 0.1; // 毫秒/格 | 尚无可用叠图时按平铺面积估算延长期限 | 提高对大图更宽松，只有高于基本时限才会延长
export const FOLD_LATE_MAX_MS = 1500; // 毫秒 | 按面积估算的延长期限上限 | 与基本时限取较大值，不是额外再加一段
export const FOLD_GRACE = 300; // 毫秒 | 普通生成到点时给在途试跑的宽限 | 增大会多等较小候选，覆盖 FOLD_MANY_GRACE
export const FOLD_AGAIN_FACTOR = 0.6; // 倍 | 已有合格叠图后，额外等待相对已用叠带时间的倍数 | 设零立即收工。12 月 26 日试验中，再等一倍比立即停省地约 1%，比等到底多占约 0.2%，耗时约为等到底的六成（55f7d884）。12 月 27 日 1 → 0.6：148 题 × 6 种子，用时每题少 1.3%，带子、占地、除带分不出差别
export const FOLD_BELT = 1; // 格/节 | 叠带挑图时，一节传送带折成几格占地 | 提高会更愿意交带子少的图，占地大一点。设零只比占地，可能为省几格地多铺一倍的带
export const FOLD_ROLL = 0.015; // 份活 | 喷涂的图叠好以后换着走法再走，一次派出去的一份走多少活，占地加带子加弯最少的留下。份同 FOLD_WORK_UNIT | 增大每份走得久，手上最省的那张换得慢。设零关掉
export const FOLD_ROLL_RUNS = 8; // 份 | 普通生成时一张图换着走法最多派几份，后派的接着手上最省的走 | 增大带子和弯更少，生成更慢。12 月 27 日试过 16、48、96，等的时间不变时省得差不多
export const FOLD_ROLL_MORE = 16; // 份 | 继续优化时一张图换着走法再走几份，在叠它的那个帮手里一份接一份 | 增大每张查得更久
export const FOLD_ROLL_AGAIN = 0.45; // 倍 | 喷涂的图用它顶替 FOLD_AGAIN_FACTOR | 省下的时间给换着走法用。调低更快，等到更小图的机会少
export const FOLD_ROLL_CELLS = 1500; // 格 | 占地加带子超过这么多的大图不换着走法 | 增大管到更大的图。大图走一遍要几十毫秒，只多省不到 1%
export const FOLD_ROLL_TOPS = 3; // 张 | 换着走法的几份活轮流分给前几名 | 增大多试几张底图，每张走得少
// @rust FOLD_ROLL_LANES rust/crates/fold/src/trial.rs ROLL_LANES 比例 | 换着走法时，每条通道有几成机会换一种排法 | 调高每遍和原图差得更远，可能找到更省的，也更常走不通
// @rust FOLD_ROLL_COATS rust/crates/fold/src/trial.rs ROLL_COATS 比例 | 换着走法时，每组喷涂机有几成机会换个地方起头 | 调高多试喷涂机的位置，每遍和原图差得更远
// @rust FOLD_ROLL_REACH rust/crates/fold/src/trial.rs ROLL_REACH 格 | 换着走法时，喷涂机最远离一段带的头几格起头 | 调高位置更多，近处的好位置分到的次数变少
// @rust FOLD_ROLL_SLACK rust/crates/fold/src/trial.rs ROLL_SLACK 倍 | 换着走法走出来的图，打磨前比起点大过几倍就不再打磨 | 调高多磨几张，花掉的工作量也多
export const FOLD_BEND = 1; // 格/弯 | 再走几遍时，传送带一个弯折成几格 | 提高图更直，占地和带子可能多一点
export const FOLD_LOOSER = 0.01; // 比例差 | 叠后空地还增加时允许利用率下降的幅度，0.01 即 1 个百分点 | 提高会放宽选图条件，影响空间和除带利用率，空地没增加时另判
export const FOLD_MS_MIN = 2500; // 毫秒 | 继续优化时单张候选叠带的预算下限 | 调高会给小图更多时间，还要服从剩余总预算
export const FOLD_MS_MAX = 6000; // 毫秒 | 继续优化时单张叠带的预算上限 | 调高可能让前几张占用更多总预算
export const FOLD_MS_FACTOR = 0.6; // 倍 | 继续优化时由首图用时折算单张叠带预算的倍率 | 只影响上下限之间的部分，不改变普通生成

// @group 跨线 · 叠带
// @source src/plan/fold/cross.js 的 foldCross、web/src/worker/cross-fold.js 的 tighten。两半各叠各的，时限同 FOLD_SOON、FOLD_LATE 那几项。
export const FOLD_CROSS_SEEDS = 4; // 份 | 每半最多换几个种子一起叠，再按帮手线程数的一半封顶 | 增大能挑到更小的，占用更多帮手
export const FOLD_CROSS_SEEN = 60; // 对 | 隔着线的建筑碰上的跳过去，连它们最多看几对 | 每对几毫秒，都碰上的线照旧交平铺的
export const FOLD_CROSS_PAIRS = 3; // 对 | 两半配成一张后最多查、试跑几对 | 增大更可能找到能用的，每对要查一百多毫秒再试跑

// @group 高纬 · 整张压矮还是跨线
// @source web/src/worker/line.js 的 tallHigh、tryCross 和 src/plan/height-search.js 的 preferCross。阈值改变会更换规划路径。
export const CROSS_ROWS = 50; // 行 | 高纬分界线以南单条可用高度 | 与几何边界相关，不可只为提速放宽。会同时影响压矮、叠带和跨线选择
export const SQUASH_ASPECT = 2; // 宽高比 | 玩家未限比例时，预估能否压矮和尝试压矮用的比例 | 增大允许先尝试更宽的单区图
export const SQUASH_KEEP = 3; // 长短边比 | 压矮成功后，未指定上限时允许保留的比例 | 放宽可减少再排跨线，可能留下更长的图
export const SQUASH_SPREAD = 1.3; // 倍 | 将原面积铺成指定高度后，给宽度估算乘的余量 | 提高后更容易跳过压矮，直接尝试跨线
export const CROSS_TIME = 2; // 倍 | 进度条把跨线耗时估成单张的几倍 | 影响显示预计时间，不直接改变搜索步数
export const STRIP_SLACK = 1.3; // 倍 | 预估分区高度相对于工厂排成行的理论高度 | 增大会更保守，也影响跨线两块的初始估宽
export const STRIP_SURE = 0.96; // 比例 | 预估高度超过可用高度的几成便优先跨线 | 降低会让更多线先试两区，失败仍可退回整张

// @group 大图 · 每块的搜索、拼接与退出
// @source web/src/worker/big.js 的 bigMake、bigForecast，web/src/worker/block.js 的 blockTask 和 web/src/parts/big.js 的 blockLimit。切块标准见 CUT_MACHINES 等。
// 原 worker.js 的 12/24 记录，1100 多张测试中，排成的 99.5% 在 9 段内完成。补产试验 13 张里多排 5% 救回 12 张，换种子救回 6 张。
// @inherit BLOCK_EFFORT.fine EFFORT.fine
// @inherit BLOCK_EFFORT.E EFFORT.fine
// @inherit BLOCK_EFFORT.normal NORMAL_EQUATOR
export const WHOLE_MACHINES = 1500; // 台 | 切块失败后，达到该规模不再回退整条搜索 | 调小会减少超大整线的重试，也可能放弃本来能出的图
export const BLOCK_ROUNDS = 6; // 轮 | 每种块固定的退火轮数，不按机器线程数补齐 | 增大多试几个起点，所有块都可能变慢
export const BLOCK_STOP = { maxMs: 1e9, maxSegments: 9 }; // 上限 | 每块覆盖原档位的 untilTarget，同时去掉单段时限 | 常规受段数约束，单个帮手的外层超时另算
// @field BLOCK_STOP.maxMs 毫秒 | 块搜索总时间保险 | 设得足够大时主要由段数收工，压低可能让结果依赖机器快慢
// @field BLOCK_STOP.maxSegments 段 | 块搜索最多跑几段 | 加大会给难块更多机会，也可能拖住整张
export const BLOCK_EFFORT = { fine: EFFORT.fine, E: { ...EFFORT.fine, iterations: 3000, bigIters: 1000 }, normal: NORMAL_EQUATOR }; // 档位 | 形状菜单选择整套美观、缩短版 E 或非高纬标准 | 轮数和停止另取 BLOCK_ROUNDS、BLOCK_STOP
// @field BLOCK_EFFORT.E.iterations 步/轮 | 缩短版每轮小搜的基础步数 | 增大单块局部搜索成本
// @field BLOCK_EFFORT.E.bigIters 步/轮 | 缩短版每轮大搜的步数 | 增大单块排版探索成本
export const BLOCK_SPARES = [1.05, 1.1]; // 倍 | 块的试跑产量不足时依次尝试的产能倍率 | 先加 5% 保持种子不变。旧样本中 13 张欠产图救回 12 张，只换种子救回 6 张。增加候选会多次重排，倍率过高会扩大块（df6aa671）
export const BLOCK_SHAPES_MIN = 2; // 种 | 初选后可用形状少于此数才继续补排 | 提高可让拼图选项更丰富，备选耗尽时仍使用现有形状
export const BLOCK_TIMEOUT_S = 120; // 秒 | 发送单块任务的超时下限 | 调小可能打断耗时的块并触发重做
export const BLOCK_TIMEOUT_FACTOR = 12; // 倍 | 单块超时相对预估耗时的倍数 | 越大越晚重做，实际还受秒数下限约束
export const PACK_LIMIT = 120000; // 毫秒 | 单次拼接或整张复查任务的超时 | 调小会更早中断或重做，和块内搜索上限独立
export const BIG_LANES = 8; // 路 | 同时排块的帮手数上限 | 增加会占用更多内存，实际不超过可用帮手数
export const SHARE_SIZE = 6; // 份 | 切块的一块把自己的搜索分给闲着的帮手时，最多拆成几份（web/src/worker/share-work.js） | 和 BLOCK_ROUNDS 一样多，一段的几轮正好一人一轮。不到 STARTS_THREADS，几个起点一起搜不会因此打开
export const BIG_PACKS = 8; // 种子/批 | 赤道每次拼接并试几种种子 | 提高可能拼得更窄，花更多 CPU。和 BIG_LANES 一样多，一轮做完
export const CROSS_PACKS = 8; // 种子/批 | 高纬拼接每批种子数 | 提高有更多机会找到接通电网的拼法
export const BIG_TRIES = 3; // 批 | 拼接未合格时最多换几批种子 | 提高会多试，达到可用位置要求或明显放不下会提前停
export const BIG_SPOTS = 3; // 位置 | 普通拼图希望保留多少个可贴位置，高纬另要求电网相连 | 提高普通图更容易触发重拼，设零会破坏判定
export const HALVES = 2; // 次 | 一种形状也没成功时最多将块对半切几次 | 提高可能救回难块，也会增加块数
export const HALVE_FROM = 40; // 台 | 块内机器数严格大于它才继续对半切 | 调低允许更小的块继续分份
export const RING_FIT = 950; // 格 | 判断赤道预估一圈能否放下的宽度界线 | 提高允许更接近满圈的请求，有估小风险
export const RING_SURE = 920; // 格 | 赤道给用户建议的最大产量按多宽算 | 调高建议更激进，可能实际排不下
export const RING_HOPELESS = 1030; // 格 | 赤道拼图超过此宽度便不再换种子 | 调大给超宽图更多尝试
export const HIGH_CELLS = 800; // 格 | 高纬线南一圈的几何基数 | 源自星球尺寸，不可单独更改以放宽上限
export const HIGH_FIT = 784; // 格 | 高纬容量预估能否放下的宽度界线 | 调大后更接近整圈，估算偏差可能导致失败
export const HIGH_FIT_LABS = 915; // 格 | 同 HIGH_FIT，切出来有宇宙矩阵那种块（料全从外面进）的用这个 | 这种块估宽差得多，784 到 900 之间 63 张里还有 14 张排得成，900 以上真排过的 21 张一张不成（2026/12/31）。调低会拦下排得成的
export const HIGH_SURE = 670; // 格 | 高纬建议上限按多宽算 | 调高会给出更大的建议产量
export const HIGH_HOPELESS = 1.07; // 倍 | 高纬拼接超出整圈多少倍就停止换种子 | 调低更早停止尝试超宽图
export const PLANET_FROM = 1000; // 台 | 赤道达到这个规模才估整星容量 | 调低会更常做预估，影响生成前提示
export const PLANET_FROM_HIGH = 300; // 台 | 高纬达到这个规模才估整星容量 | 提高会跳过更多临界情况的预估
export const PLANET_MOST = 1e6; // 台 | 极端大输入先按此规模估算，避免浮点份数失效 | 增大可能让极端计算不稳定，不能当作可排规模

// @group 继续优化 · 用户点一次后给多久
// @source web/src/worker/improve.js 的 improve 和 checkMore。规划器内部的 MORE_* 控制各段。
export const IMPROVE_MS = 10000; // 毫秒 | 首图很快时，继续优化重新起步的默认预算 | 增大还会提高重新起步门槛，调用者可另传时长
export const IMPROVE_RESTARTS = 5; // 次 | 用短预算除以此值得到首图能否重新起步的耗时界线 | 越大越倾向在当前解上接着优化，不保证实际重复此次数
export const MORE_LONG_MS = 28000; // 毫秒 | 首图不够快时，从现有图继续优化的默认预算 | 增大允许优化更久，未指定时长时也受停滞规则约束

// @group 规划器底值与候选
// @source src/plan/place.js prepare，src/plan/frame.js planFrame，src/plan/index.js runSearch、adoptTop
// @mirror SEARCH_ITERATIONS rust/crates/plan/src/place/io.rs iterations
export const SEARCH_ITERATIONS = 5000; // 步/轮 | 没给 iterations 时，一轮退火最多试摆多少步 | 增大会给搜索更多机会，也会多算。网页通常由档位指定步数
// @mirror SEARCH_RESTARTS rust/crates/plan/src/place/io.rs restarts
export const SEARCH_RESTARTS = 4; // 轮/段 | 没给 restarts 时，每段从几个起点分别搜索 | 增大会多试几条路线。超过帮手数就要分批跑，网页另有补轮规则
// @mirror SEARCH_SEED rust/crates/plan/src/place/io.rs seed
export const SEARCH_SEED = 7; // 种子 | 没给 seed 时的起始随机序列，也是重试和续搜计算种子的基数 | 换值会换搜索路径。比较两次实验时应固定
// @mirror ARCHIVE rust/crates/plan/src/place/io.rs candidate_limit
export const ARCHIVE = 12; // 种外形 | candidateLimit 未指定时，按宽高去重后存档的候选上限 | 增大可保留更多外形，增加内存与合并工作。真正进入后处理的数量还受 FINISH_COUNT 限制
export const FINISH_COUNT = 6; // 张/段 | 每段合并后取前几名做后处理，finishCount 优先。补救方案可额外加入 | 至少 1。增大能比较更多候选，也会增加接站、供电和重走工作
// @rust PLACE_NEAR_TRIES rust/crates/plan/src/place/near.rs TRIES 回 | 图挑定以后，在它旁边两种小改法各最多重走几回带 | 调高可能再省一点，收尾更慢
// @rust PLACE_NEAR_KEEP rust/crates/plan/src/place/near.rs KEEP 张 | 图挑定以后，换先后的那种小改法最多交几张 | 调高后面多几张可挑，每张都要收尾
export const TARGET_SPACE = 0.8; // 比例 | 未给 targetSpace 时的含地面带利用率目标。即使给了目标，裁剪后是否再试横移或别的候选也用这条界线 | 调高目标通常更难达标，喷涂的停止目标还会折算。与最终报告里的除带利用率分开
export const BELT_SLACK = 0.1; // 比例 | 挑图时允许比最低代价候选多用多少传送带，beltSlack 可覆盖 | 增大会让更多密实但带子较长的候选参与比较。0 表示不能多用
export const PLAN_RETRIES = 1; // 段 | 未指定 retries 时，初次搜索后按利用率或形状追加的重试上限 | 增大会多试种子或面积权重。adaptive 为 false 时禁用这轮重试，untilTarget 循环另算
export const ITER_RAMP_BASE = 3000; // 步/轮 | 仅当启用 iterRamp 且没有给出步数时，逐段加长的基础步数 | 增大会加长各段搜索。与普通搜索没有传步数时的底值分开
export const ITER_RAMP_MIN = 20; // 步/轮 | 开启 iterRamp 时，每轮按比例缩短后的最少步数 | 调高可避免初段太短，也会增加简单题的开销
export const ORIENT_MIN_MS = 1000; // 毫秒 | 横竖都试且宽高上限不对称时，每个方向平分 timeLimit 后的下限 | 调高会给每个方向更多时间，两个方向合计可超过原有时限
export const ROUND_MIN_MS = 500; // 毫秒 | 多线程且轮数多于帮手时，每轮分得 timeLimit 的下限 | 调高让每轮有更多时间，但排到后面的轮次可能推迟交图

// @group 内核交接与停止条件
// @source src/plan/index.js planCore，src/plan/frame.js planFrame，src/plan/frame-rounds.js。docs/decisions.md 的「接力」「没指望就早停」「自动集装机没地方放时」
export const AUTO_SEGMENTS = 2; // 段 | 选 auto 内核时，排版内核（大搜）仍不可行就交给主干内核（小搜）的默认段数 | 调高会延后固定交接。routeOptions.autoSegments 优先于档位 autoSegments，动态交接另看 relay 和 PLAN_HANDOFF
export const MASTER_RESERVE = 0.5; // 比例 | 切到主干内核时，至少留给它原 untilTarget 时长和段数的比例 | 增大能多给小搜机会。即使大搜已耗掉大半预算，仍优先保留该比例
export const PLAN_HANDOFF = { now: 3, hold: 7, max: 4, gain: 0.1 }; // 交接条件 | auto 且 handoffLeft 开启时，按未解决的硬性问题决定何时把大搜结果交给小搜 | 细长问题按常规段数交接，relay.give 可先触发。这里沿用规划器对外的 HANDOFF 名字
// @field PLAN_HANDOFF.now 条 | 剩余硬性问题不超过此数就立即交给小搜，计数时忽略分拣速度项 | 增大使更多布局提前交接
// @field PLAN_HANDOFF.hold 条 | 至少还有这么多处问题时，若硬罚合计仍显著下降就继续大搜 | 调高会让更多布局改按常规段数交接，宜大于 now
// @field PLAN_HANDOFF.max 段 | 动态交接段数上限，取此数和 giveUpAfter 中较大者 | 调高可能多跑大搜，较早交接的分支仍然有效
// @field PLAN_HANDOFF.gain 比例 | 硬罚合计降幅须超过此数才算仍有进步，也用于喷涂接力选择起点 | 调高使继续大搜的条件更严格，可能更早交接
export const PUSH_MAX = 16; // 倍 | 小搜接力时，卡住的硬性问题每段加重后可达到的最高倍率 | 增大会让搜索更偏向先解决不可行项，排成后恢复原权重
export const QUIT_FROM = 100; // 台 | 从多少台机器起允许 relay.quit 早停，含炼油厂时也影响 relay.pile 延后拆带 | 调低会让较小的产线也触发这些策略，可能过早放弃
export const QUIT_WINDOW = 4; // 段 | relay.long 未给时，评估大线硬性问题数是否减少的观察跨度 | 增大会多观察几段才恢复整段搜索或早停
export const QUIT_REMAIN = 0.8; // 比例 | 开启 relay.quit 后，剩余问题数仍高于门槛且超过观察起点的这个比例才算停滞 | 调高使停滞更难触发。此处看最少问题数，不看罚分总额
export const QUIT_FULL = 2; // 段 | 大线短段无进步后，再给几段完整搜索才允许早停 | 调低可少算，但可能错过刚恢复整段后才可行的布局
export const PLAN_HEADROOM_MS = 2000; // 毫秒 | 剩余时间必须多于此值才开启下一次重试、追目标或换种子重排，提前派活也遵守 | 调高会更早收手。已开始的任务仍可能跨过时限
export const PLAN_SPACE_GAIN = 0.01; // 比例差 | 可行时，含带利用率至少提高多少才重置停滞计数，也用于判断喷涂图距目标是否还远 | 0.01 等于 1 个百分点。调高会忽略小幅改善，也会缩小喷涂快速停机的范围
export const PLAN_PENALTY_REMAIN = 0.98; // 比例 | 前后均不可行时，罚分合计须低于先前的这个比例才算改善 | 调高使较小的降罚也能重置停滞计数，通常会多搜几段
export const PLAN_WAIT_HARD = 4; // 段 | 不可行时可容忍几段连续无进步。untilTarget.patienceInfeasible 和 relay.wait 依次优先 | 调高会多等几段再停，困难题可能多花较长时间
export const PLAN_WAIT_OK = 3; // 段 | 已可行但未达目标时可容忍几段无进步，untilTarget.patience 优先 | 增大可尝试排得更紧，但可能多跑相近方案
export const PLAN_WAIT_SPRAY = 1; // 段 | 喷涂图已可行、不细长、距目标仍超过一次 PLAN_SPACE_GAIN 时的等待段数，patience 优先 | 调低会更早停止追逐难以达到的目标
export const PILE_LADDER = [3, 1, 0]; // 台/带 | 仅因集装机放不下而不可行时，对受影响物品按顺序降低每条带可依赖的集装机数量 | 较早用小值会更快拆带、占更多轨道。0 表示按单条带运力，显式 pileModel 优先

// @group 规划器种子间隔
// @source src/plan/index.js planFresh、planMoreSteps，src/plan/frame-search.js retrySearch、untilSearch
export const RETRY_SEED = 7919; // 种子偏移 | 自适应重试从最佳布局接力或仍不可行时，每段更换种子的间距 | 换值会换退火路径，0 可能反复走同一条路
export const UNTIL_SEED = 1009; // 种子偏移 | untilTarget 追加各段时的种子间距 | 换值会影响追目标时试过的排法。比较预算时保持不变
export const STARTS_SEED = 300007; // 种子偏移 | 几个起点一起搜（relay.together）时，每个起点之间隔多少种子 | 换值会改变第二个起点起的初始排法，不能和别处的种子撞上
export const STARTS_THREADS = 8; // 个 | 至少有几个帮手线程才几个起点一起搜（relay.together） | 降低后线程少的电脑也开，等得更久
export const FRESH_SEED = 100003; // 种子偏移 | 开启 fresh 且连续无改善时，从头重排一次跳过多少种子 | 换值会改变初始排法，应与其他阶段的间隔错开
export const AGAIN_SEED = 1000003; // 种子偏移 | 网页再次生成时的种子间隔，同时界定继续优化可用的种子范围 | 必须大于 1，改变会影响复现，还需核对 MORE_SEED
export const MORE_SEED = 300007; // 种子偏移 | 继续优化在两次生成之间选种子的步长 | 应与 AGAIN_SEED 减 1 互质，否则较早重复已试过的种子

// @group JS 布线与双引擎精修
// @source src/plan/route.js earlyArm、ema，src/plan/place.js polish。Rust 自动模式查 rust/crates/plan/src/route.rs AUTO_EARLY
export const EARLY_WARMUP = 64; // 次 | JS 布线 earlySorters 为 auto 时，每条线先交替试多少次提前排分拣器和常规顺序 | 调高使估计更稳，但更晚开始偏向耗时较短的顺序
export const EARLY_EXPLORE = 16; // 次 | 交替试完后，每隔几次再走一次当前较慢的顺序 | 正整数。调小会更快发现优劣反转，也会多跑当前较慢的方案
export const EARLY_SPAN = 32; // 样本 | 每种顺序单独统计平均耗时，达到此样本数后，新样本按该数的倒数加权 | 正整数。增大能平滑抖动，切换顺序也更迟缓
// @mirror POLISH_BUDGET rust/crates/plan/src/place/search.rs POLISH_BUDGET
export const POLISH_BUDGET = 300; // 候选/遍 | 排版内核热启动的每轮退火结束后，定点精修每遍最多评估几个邻近排法 | 调高能多看候选，但仍受本轮截止时间约束
// @mirror POLISH_PASSES rust/crates/plan/src/place/search.rs POLISH_PASSES
export const POLISH_PASSES = 3; // 遍 | 定点精修每找到更好的排法就从它再试一遍，最多共几遍 | 调高只会增加仍有进步时的工作。0 关闭精修

// @group 接站、供电与喷涂
// @source src/plan/finish-one.js finishOne、powerRoom，src/plan/index.js finishOn、finishSplit，rust/crates/plan/src/finish/mod.rs finish_one
// @mirror ATTACH_KEEP rust/crates/plan/src/finish/mod.rs ATTACH_KEEP
export const ATTACH_KEEP = 3; // 层 | 站线堵住接口上方而接不上时，重接替每个接口留几层，routeOptions.attachKeep 优先 | 调高会留出更高的净空，也会限制其他站线。0 取消这次补救
// @mirror ROOM_TRIES rust/crates/plan/src/finish/mod.rs ROOM_TRIES
export const ROOM_TRIES = 8; // 次 | 供电不全且接线挡了设施位时，最多换几组设施位并挪动接线 | 调高可能补足供电，也会多跑寻路
export const SPRAY_PLAN = 12; // 次 | Rust 接站且喷涂时最多试几种增产剂带串接方案，routeOptions.sprayPlan 优先，跨线接口除外 | 调大有机会缩短带子，也会增加铺带次数。0 按原先的就近接法
// @rust SPRAY_HOP_TRIES rust/crates/plan/src/finish/coaters.rs HOP_TRIES 个 | 接一台喷涂机时，最多比最近的几个线头 | 调高增产剂带可能短一点，喷涂的图收尾更慢
// @rust SPRAY_EDGE_OPTIONS rust/crates/plan/src/finish/coaters.rs EDGE_OPTIONS 个 | 不接物流站时，一条带最多看几个能放喷涂机的位置 | 调高挑的余地大，喷涂的图收尾更慢
// @rust SPRAY_EDGE_KEEP rust/crates/plan/src/finish/coaters.rs EDGE_KEEP 个 | 一条带最后留几个喷涂机位置去试 | 调高多试几个，喷涂的图收尾更慢
export const ATTACH_TRIES = 4; // 次 | Rust 接边缘站时额外尝试的接站顺序数，routeOptions.attachTries 优先，跨线接口除外 | 调高可选到更省的排法，增加后处理。0 仅用原顺序，还受 TRY_AREA 限制
// @mirror TRY_AREA rust/crates/plan/src/finish/mod.rs TRY_AREA
export const TRY_AREA = 2300; // 格 | 第一次接站后达到该面积就不再比较其他接站顺序 | 调高使更多大图也会换顺序重试。JS 并行派活和 Rust 内部收手必须一致
export const SPLIT_AREA = 2000; // 格 | 接站前候选面积达到此值，先等头一个接站顺序做完，还要比时才把其余的拆给不同帮手 | 取 2000 格是因为当时量过的这类候选约 85% 接站后已达到 TRY_AREA 的 2300 格。调高会让帮手多做随后要取消的尝试（0e2440cb）
export const SPLIT_THREADS = 4; // 线程 | 允许把 Rust 接站顺序拆开并行所需的最少帮手数 | 调低会在小线程池中也拆分，可能挤占其他候选的执行时间
export const TWIN_SHARE = 1 / 3; // 比例 | 接站时预留供电位置的方案已有重试且重试占比达到此值，线程够时才同时派发不预留的方案 | 调低减少等第二次接站的机会，也增加未采用方案的 CPU 消耗

// @group 继续优化的每一段
// @source src/plan/index.js planMoreSteps、planMoreAsync，src/plan/frame-last.js more。docs/decisions.md 的「继续优化」
export const MORE_AW = 16; // 权重 | 继续优化从现有布局热启动时给面积的权重。可行优先且图仍不可行时用原权重 | 调高会偏向压小外框，可能多用带子。交付仍要通过原有检查
export const MORE_FOLDED = 1; // 开关 | 继续优化时重排的每一回都照首次出图那样整套叠完再和页面上那张比，不先按平铺的大小筛 | 开了每回多花叠带的时间，换来平铺稍大、叠完更小的图
export const MORE_RELAY = { least: 1, raw: 1, tail: 0, together: 1, again: null }; // 接力策略 | MORE_FOLDED 开了以后，重排的每一回改用的几项，没写的照出图时的 | 一回越省，同样的时间能多换几个起点
// @field MORE_RELAY.least 段 | 重排时大搜达标以后小搜至少再走几段 | 同 RELAY.least
// @field MORE_RELAY.raw 开关 | 重排时大搜能用的不收尾，直接交给小搜 | 同 RELAY.raw
// @field MORE_RELAY.tail 段 | 重排时小搜排出能用的以后最多再接几段 | 同 RELAY.tail
// @field MORE_RELAY.together 个 | 重排的一回里几个起点同时搜 | 同 RELAY.together
// @field MORE_RELAY.again 设置 | 重排时后加的起点怎么省 | 同 RELAY.again
export const MORE_REPEATS = 16; // 遍 | 按时间优化时，连续多少遍没有新排法就换搜法或结束当前阶段 | 调小能少算重复方案，也可能过早结束重排
export const MORE_TAIL_MS = 2000; // 毫秒 | 按时间先重排时，为接着当前最佳图继续搜索预留的时间，也影响极短预算下首遍能否跑完 | 增大会更早转向热启动，减少从头重排
export const MORE_MIN_MS = 2000; // 毫秒 | 按时长热启动时分给每一段搜索的最低时间预算，仍受 timeLimit 限制 | 调高可让尾段多走几步，也可能在预期停机点之后才返回
export const MORE_TRIAL_MS = 4000; // 毫秒 | 打开 until 且用完时长仍未进步时，热启动一段采用的时间预算 | 增大会让单次热启动搜得更久，受 MORE_MIN_MS 和 timeLimit 约束
export const MORE_SHAPES = [0, -1, 1, -2, 2, 3, -3, 4]; // 列 | 收框重排时，按顺序给当前宽度加上这些偏移，再算出面积更小的高度 | 顺序影响先试哪一种形状，正数变宽，负数变窄，0 优先少一行。列表不能空
export const MORE_MIN_WIDTH = 8; // 列 | 收框重排时尝试宽度的下限，玩家设置的更小上限仍优先 | 调高会少试窄框，对同一面积可用的高度也更小
export const MORE_BOOK = 400; // 条 | 超时后继续搜索期间，独立后处理缓存超过此数量就在下轮清空 | 调高可减少重复计算，也会保留更多布局在内存中
export const MORE_DRY_MS = 60000; // 毫秒 | 打开 until 时，用完时长后两种搜法都试过且持续没有新排法，超过多久才允许停 | 调高会继续等新排法，不能作为整次优化的硬时限
export const MORE_GAIN = 0.005; // 比例 | 当前图可行且面积没变时，面积加带数至少下降多少才算达到 until 的进步要求 | 调高会继续等待更明显的改善。面积变小可单独满足进步条件
export const MORE_CHECK_MS = 300; // 毫秒 | 按时间优化且已有进步后，剩余时间少于此值就不再交给 accept 检查新图 | 调高会少发临近结束的检查，也可能漏掉更好的候选
export const BREATHE_MS = 50; // 毫秒 | 可取消的异步继续优化中，主线程在检查点发现连续计算到此时长就让出事件循环 | 调小让停止消息更快得到处理，但会增加调度开销

// @group 多张叠带的等待策略
// @source src/plan/fold/many.js foldMany，docs/decisions.md「普通产线默认叠带」
export const FOLD_MANY_SETTLE = Infinity; // 毫秒 | 有一张试跑达标后，调度器还愿等其他叠图多久。Infinity 表示此项不主动截停 | 缩短可能错过更小的图。普通网页生成传入 foldAgain，覆盖此值
export const FOLD_MANY_GRACE = 600; // 毫秒 | 达到时限或已有合格图后，给已派出的试跑留的宽限 | 加大会等到更多结果，也可能推迟交图。普通网页生成用 FOLD_GRACE 覆盖
export const FOLD_MANY_AFTER = 800; // 毫秒 | 叠图试跑超时后与平铺图并行比产量，平铺达标或未能测量时再等多久 | 12 月 25 日的 24 份样本后来都达产。等 300 毫秒能收回 10 份，等 800 毫秒收回 20 份，平均多等不到半秒。平铺明确不达标时不按此项截停，单线程也不用（360403ae）
export const FOLD_MANY_LATE = 100; // 毫秒 | 允许延长叠带时，已有达标图后最多等到基本时限加这段余量 | 加大可等到正在写出的图，仍受首张达标后的等待策略约束
export const FOLD_MANY_SPARE = 30; // 毫秒 | 多张都叠完后，最小图还没试完，空闲帮手开始试后续图前的等待 | 缩短能更早拿到备选的产量，也会多做可能用不到的试跑
export const FOLD_MANY_MIN_MS = 10; // 毫秒 | 最后按面积逐张验收时，剩余时间低于此值就不新开试跑 | 加大能减少临近交图的派活，可能跳过能达标的候选

// @group 单张叠带的试跑与重试
// @source src/plan/fold/line.js foldLine、src/plan/fold/index.js foldChecked
export const FOLD_LINE_GRACE = 300; // 毫秒 | 单张图在帮手里逐次试跑，超过基本时限和这段宽限仍未完成时记为迟到 | 加大可以多等几次试跑。仅在每次返回后检查，不打断正在进行的模拟
export const FOLD_LINE_BACK = 3; // 张 | 第一遍从小到大保留的叠图数，含最小图本身。多图调度也从这里取备选 | 增大会让产量不足时有更多选择，也增加解码和试跑。必须是正整数，slice(-0) 会取全部
export const FOLD_LINE_RETRY_SEED = 1; // 种子偏移 | 普通产线第一遍没找到可用图且还有时间时，边叠边试跑的种子增量 | 改动会更换第二遍的搜索顺序，设为零会复用原种子
export const FOLD_AGAIN_SEED = 50; // 种子偏移 | 切块叠带的成品未过 foldFaults 时，换种子重叠一次的增量 | 改动会改变重试路径和结果，不增加重试次数

// @group 叠带工作量与搜索档位
// @source src/plan/fold/common.js Meter、src/plan/fold/index.js fold、src/plan/fold/whole.js pack
export const FOLD_SEED = 1; // 种子 | 普通、切块和直接调用叠带时，调用方没指定种子就从此值开始 | 改动会改变尝试顺序。比较性能时需要固定
export const FOLD_WORK = 1; // 倍 | 没有指定 work 时，单张叠带的工作量倍率。预算还要乘工作量基数和面积系数 | 加大会放宽工作量限制，耗时上限和提前停止条件仍有效
export const FOLD_WORK_UNIT = 4000 * 1e6; // 工作量 | work 为 1 且面积系数为 1 时的基数，也是已用工作量换算成份数的分母 | 加大允许做更多尝试，也会改变报告的份数。用计费权重估算，不能直接当成实际毫秒
export const FOLD_WORK_AREA = 4000; // 格 | 用原图宽乘高除以这个正数，得到未截断的面积系数 | 加大会降低相同面积的预算，达到上下限后不再变化
export const FOLD_WORK_MIN = 0.6; // 倍 | 小图的面积系数下限 | 加大会为小图留更多工作量，应大于零且不超过上限
export const FOLD_WORK_MAX = 1.6; // 倍 | 大图的面积系数上限 | 加大可让大图尝试更多走法，应不小于下限
export const FOLD_ROUNDS = 1; // 轮 | 备选的工厂与供电布局走完一遍后，还有预算才换随机序列重走。此值含首轮 | 加大只影响尚有预算和潜力的布局，调用方可用 rounds 覆盖
export const FOLD_REFUSALS = 4; // 张 | 调用方通过 accept 拒绝这么多张后停止继续找图，内部检查失败不计入 | 加大可能找到能通过试跑的布局，也可能反复试跑产量不足的图
export const FOLD_GATHER_TIME = 0.4; // 比例 | 有时限时，用剩余时间的一部分准备工厂和供电的候选布局 | 提高可增加备选，但会挤占后续真正走线的时间
export const FOLD_GATHER_LEAST = 250; // 毫秒 | 基本时限将到时，先用这段时间抬高准备阶段的分配基数，再乘 FOLD_GATHER_TIME | 加大能给迟派任务更多准备时间，抬高部分仍受延长时限约束
export const FOLD_FULL = { walk: 0.9, near: 0.995, tries: 1.5, afresh: true }; // 档位 | 切块等未开启 quick 的单张叠带采用的完整搜索设置 | 影响走线预算、候选筛选、重走次数和收窄。walk 同时限制快速档
// @field FOLD_FULL.walk 比例 | 完整档走线阶段相对整张工作量预算的上限，同时给快速档封顶 | 加大可让更多候选参与走线，仍受时间和提前停止限制
// @field FOLD_FULL.near 比例 | 候选估计面积要低于当前最佳面积乘此值才会继续走线 | 越接近 1 越愿意尝试小幅改进，也会做更多工作
// @field FOLD_FULL.tries 倍 | 对同一高度走线、压矮和收窄时，尝试次数所乘倍率的下限 | 加大主要增加大图试验次数，倍率最高为 3
// @field FOLD_FULL.afresh 开关 | 收窄时沿用旧走线失败后，是否从头再走一遍 | 开启可能收得更窄，也可能重复计算
export const FOLD_QUICK = { walk: 0.12, near: 0.99, tries: 1, afresh: false }; // 档位 | 普通产线的 foldLine 使用快速叠带，和页面的搜索档位分别控制 | 多张备选一起叠时，继续打磨单张能省的地有限，故采用快速档。候选张数另由 FOLD_OTHERS 控制
// @field FOLD_QUICK.walk 比例 | 快速档的基础走线预算，按小图和穿过设备的情况放宽 | 加大允许更多走线，放宽后也不能超过 FOLD_FULL.walk
// @field FOLD_QUICK.near 比例 | 快速档按现有最佳面积的这个比例筛掉改进太小的候选 | 提高会保留更多接近当前面积的布局，可能花更久找小幅改进
// @field FOLD_QUICK.tries 倍 | 快速档走线、压矮和收窄的尝试次数倍率下限 | 加大主要增加大图每个候选的计算量，小图可能已达到 3 倍上限
// @field FOLD_QUICK.afresh 开关 | 快速档收窄失败后，是否丢开上一轮的走线从头再走 | 开启能多一次收窄机会，多张并行时每张都会受影响

// @group 叠带候选与换边
// @source src/plan/fold/index.js gather、routeDrafts，rust/crates/fold/src/task.rs
// @mirror FOLD_AFTER rust/crates/fold/src/task.rs AFTER
export const FOLD_AFTER = 0.03; // 比例 | 找到更小且通过验收的图后，又花了整张预算的这部分仍无改进就停 | 加大允许继续找更小的图。这里按工作量计，和多图调度的 FOLD_MANY_AFTER 毫秒不同
// @mirror FOLD_SMALL rust/crates/fold/src/task.rs SMALL
export const FOLD_SMALL = 6000; // 格 | 原图面积小于此值时，按面积反比放宽走线投入，最多放宽 4 倍 | 提高会让更多图享受小图预算，仍不超过完整档的走线比例
// @mirror FOLD_SPARE rust/crates/fold/src/task.rs SPARE
export const FOLD_SPARE = [0, 1, 2, -1]; // 格列表 | 逐个尝试每行工厂向右多伸的上限。负值表示保持原有位置，撤去感应塔合缝时跳过负值 | 增加档位会尝试更多错位方式，也会消耗准备时间。顺序影响有限预算下能试到哪些布局
// @mirror FOLD_HOLE_SPARE rust/crates/fold/src/task.rs HOLE_SPARE
export const FOLD_HOLE_SPARE = [0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 26, 32, 38, 44, 50, 56, 62]; // 格列表 | 重新给配电站开空位时，各行可以向右多伸几格，按升序试 | 档位多可找到更多供电位置，也会占用准备预算。超出宽度限制会提前跳出
// @rust FOLD_TURNS rust/crates/fold/src/task.rs TURNS 比例 | 开启 turns 时，Rust 挑选哪些带子改到工厂另一侧所用的工作量占比 | 加大会多尝试换边。仅影响 Rust 路径，计量从开始挑选时算起
// @rust FOLD_FLIP_TOGETHER rust/crates/fold/src/flip.rs TOGETHER 段 | 换一段带子不能降低高度时，最多同时换几段 | 加大可尝试复杂组合，组合数随之增长
// @rust FOLD_FLIP_TALLEST rust/crates/fold/src/flip.rs TALLEST 行 | Rust 评估换边时单条通道试排的高度上限 | 加大会容许更高的通道，可能多做评估。和正式走线的高度上限分开

// @group 单张叠带的通道与供电
// @source src/plan/fold/search.js Trial.times、Trial.attempt、Trial.narrow，rust/crates/fold/src/trial.rs
// @mirror FOLD_TALLEST rust/crates/fold/src/trial.rs TALLEST
export const FOLD_TALLEST = 12; // 行 | 估算通道能排下的最小高度时，最多试到几行 | 调高可能使原本放不下的通道得到排法，也会增加试排次数
// @mirror FOLD_USUAL rust/crates/fold/src/trial.rs USUAL
export const FOLD_USUAL = 1500; // 格 | 此值除以原图面积，和档位的 tries 取较大者，再将尝试倍率限制在 3 以内 | 调高会给更多小图增加尝试，覆盖走线、压矮和收窄
// @mirror FOLD_TRIES rust/crates/fold/src/trial.rs TRIES
export const FOLD_TRIES = 4; // 次 | 每个候选在同一通道高度下反复走线的基础次数 | 加大会多试几种排法后再加高通道，实际次数还受面积与档位影响
// @mirror FOLD_LOWER_TRIES rust/crates/fold/src/trial.rs LOWER_TRIES
export const FOLD_LOWER_TRIES = 2; // 次 | 走通后尝试缩减通道行数的基础次数 | 调高可更充分地压矮布局，仍受面积、档位和工作量约束
// @mirror FOLD_NARROW_TRIES rust/crates/fold/src/trial.rs NARROW_TRIES
export const FOLD_NARROW_TRIES = 3; // 次 | 走通后尝试横向缩减一份布局的基础次数 | 调高会增加每个宽度下的走线次数，可能省列也可能拖慢交图
// @mirror FOLD_DARK rust/crates/fold/src/trial.rs DARK
export const FOLD_DARK = 3; // 次 | 走通后供电补不齐，预留供电位置重新走线的次数限制 | 加大可能救回缺电布局，仍占用这次通道走线的尝试次数
// @mirror FOLD_SLIM rust/crates/fold/src/trial.rs SLIM
export const FOLD_SLIM = 6; // 列 | 没有细排的候选，估计靠移动物流站还能缩减的宽度 | 加大会使面积估计更乐观，更多候选通过初筛，不保证实际能省这些列

// @group 叠带的工厂移位与站点安排
// @source src/plan/fold/rows.js、channels.js、vertical.js，rust/crates/fold/src/seat.rs、vertical.rs
// @mirror FOLD_SLIDE_STARTS rust/crates/fold/src/seat.rs STARTS
export const FOLD_SLIDE_STARTS = [0, -1, -2, -3]; // 格列表 | 整行工厂初始横移量，零为原位，负值为左移。卡住后另向右让位 | 增加起点能覆盖更多对齐方式，但每个起点都要尝试通道排法
// @mirror FOLD_SLIDE_LANES rust/crates/fold/src/seat.rs SLIDE_LANES
export const FOLD_SLIDE_LANES = 10; // 种 | 为了挪动一行工厂，先保留多少种候选带位 | 加大可选排法更多，也会增加逐种试移的工作
// @mirror FOLD_SLIDE_STEPS rust/crates/fold/src/seat.rs SLIDE_STEPS
export const FOLD_SLIDE_STEPS = 60; // 步 | 每个起点和带位组合从卡住的位置向右调整工厂的循环上限 | 调高允许更多次修正，超过宽度或碰到站仍提前结束
// @mirror FOLD_SLIDE_LIMIT rust/crates/fold/src/seat.rs SLIDE_LIMIT
export const FOLD_SLIDE_LIMIT = 600; // 步 | 每次试移工厂后，给分拣器选列的回溯步数限制 | 加大能多试几种选列组合，每次横移都可能增加工作量
// @mirror FOLD_SEAT_LIMIT rust/crates/fold/src/seat.rs SEAT_LIMIT
export const FOLD_SEAT_LIMIT = 3000; // 步 | 通道正常排布时，分拣器选列的默认回溯步数限制 | 加大可能使拥挤的通道排得下。工厂移位用单独的 FOLD_SLIDE_LIMIT
// @mirror FOLD_VERTICAL_STEPS rust/crates/fold/src/vertical.rs STEPS
export const FOLD_VERTICAL_STEPS = 20000; // 步 | 安排多座物流站纵坐标时的递归搜索上限 | 调高可以多找几组互不冲突的位置，拥挤布局的耗时可能增加
// @rust FOLD_VERTICAL_PROOF rust/crates/fold/src/vertical.rs PROOF 步 | Rust 开始排站前，先尝试证明这些站一定无法错开，超过步数就放弃预判 | 加大会在预判花更多时间，也有机会省掉后续无解搜索

// @group 叠带布线的尝试次数与提前停止
// @source src/plan/fold/build.js、router.js，rust/crates/fold/src/route.rs，docs/decisions.md「叠带里面再抠」
// @mirror FOLD_ROUTE_ROUNDS rust/crates/fold/src/build.rs ROUNDS
export const FOLD_ROUTE_ROUNDS = 60; // 轮 | 一次走线中，传送带争抢同一位置时重新布线的轮数上限 | 加大给难图更多化解冲突的机会。停滞、冲突过多或预算耗尽可提前结束
// @mirror FOLD_ROOM_TRIES rust/crates/fold/src/route.rs ROOM_TRIES
export const FOLD_ROOM_TRIES = 6; // 格 | 为流速监测器留位时，每种走法最多挑几个位置尝试 | 调高可能更容易腾出位置，也可能触发更多局部重走
// @mirror FOLD_ROOM_MOVES rust/crates/fold/src/route.rs ROOM_MOVES
export const FOLD_ROOM_MOVES = 4; // 条 | 为一格监测器位置改道时，允许牵动的其他传送带连接数上限 | 加大可接受更复杂的腾位方案，牵动的连接需要重新走线
// @mirror FOLD_ROUTE_FEW rust/crates/fold/src/route.rs FEW
export const FOLD_ROUTE_FEW = 24; // 条 | 需要连接的线数不超过此值时采用小图规则，不按最佳冲突数过多提前退出 | 提高会让更多图使用小图的停滞容忍值，通常会尝试更久
// @mirror FOLD_STALL rust/crates/fold/src/route.rs STALL
export const FOLD_STALL = 4; // 轮 | 非小图连续多少轮没有刷新最少冲突数仍可继续，超过才停止 | 调高允许卡住后再多走几轮，也可能把预算花在无解布局上
// @mirror FOLD_STALL_FEW rust/crates/fold/src/route.rs STALL_FEW
export const FOLD_STALL_FEW = 8; // 轮 | 小图连续没有刷新最少冲突数时允许继续的轮数 | 调低能更早停止，但小图也可能因此放弃本来能走通的更小布局
// @mirror FOLD_HOPE rust/crates/fold/src/route.rs HOPE
export const FOLD_HOPE = [1.8, 0.9, 0.5, 0.4, 0.3, 0.25, 0.22, 0.2, 0.2, 0.15]; // 每条线的冲突数 | 非小图从第 3 轮起逐轮检查最少冲突数，超过相应值乘以线数就停，末值沿用 | 调高会多试一部分冲突较多的图，调低可能错过可解的布线
// @mirror FOLD_NEARLY rust/crates/fold/src/build.rs NEARLY
export const FOLD_NEARLY = 8; // 处 | 叠带未走通且剩余冲突不超过此数时，下轮保留无冲突的线 | 提高可减少从头重走的次数，也可能使布局更难调整
// @rust FOLD_PULL_SHARP rust/crates/fold/src/route.rs PULL_SHARP 倍 | 要打磨的图走线时，往终点拉的劲，照绕开建筑还差几步来估 | 调高走得快、看的格少，可能不走最省的那条。不打磨的图用同文件的 PULL
// @rust FOLD_TRIM_PRESS rust/crates/fold/src/route.rs TRIM_PRESS 倍 | 打磨带子时，别的带子占着的格加几倍的价 | 调高少去挤别的带子，调低多挤几次、每次多花一点时间
// @rust FOLD_TRIM_MOVES rust/crates/fold/src/route.rs TRIM_MOVES 条 | 打磨一条带时，最多挤开几条挡路的让它们重走 | 调高可换到更短的走法，一次牵动的带子更多
// @rust FOLD_ORDER_MOST rust/crates/fold/src/order.rs MOST 段 | 走线前，挨着的同类取放段在几段以内才把先后全试一遍，再多只挑方向 | 加大可能省带子，要试的次数翻倍地涨
// @rust FOLD_MEND_TRIES rust/crates/fold/src/mend.rs TRIES 处 | 给一组喷涂机或一台集装机换地方时，最多真走几处 | 调高更可能找到省带子的地方，每组多走几遍
// @rust FOLD_MEND_SWEEPS rust/crates/fold/src/mend.rs SWEEPS 遍 | 全部喷涂机和集装机最多轮着换几遍地方 | 调高后面几遍能接着前面的省，没动静会提前停
// @rust FOLD_MEND_SPAN rust/crates/fold/src/mend.rs SPAN 组 | 一条带连着喂的喷涂机，一次最多倒着走或挪几组 | 只管很长的一串，调高多算几种挪法
// @rust FOLD_MEND_KICK rust/crates/fold/src/mend.rs KICK 条 | 喷涂机看中的地方被带子占着时，最多让几条让开重走 | 调高能去更挤的地方，牵动的带子更多
// @rust FOLD_SHARE_PIECE rust/crates/fold/src/mend/share.rs PIECE 组 | 几条增产剂带重新分着喂时，一截最多连着挪几组喷涂机 | 调高多算几种分法，喷涂机多的图才用得上
// @rust FOLD_SHARE_PASSES rust/crates/fold/src/mend/share.rs PASSES 遍 | 增产剂带重新分着喂，真走以前最多换几遍 | 换不出更短的会提前停，调高只影响还在变短的图
// @rust FOLD_SHARE_AGAIN rust/crates/fold/src/mend/share.rs AGAIN 回 | 重新分好以后真走，有几条走不通时最多重来几回 | 调高更可能走通，走不通的图多花时间

// @group 跨线 · 先估宽再排
// @source src/plan/crossaim.js aimCross、src/plan/crossplan.js planPasses。网页默认走这里，失败时可能回到按高度重分的路径。
export const CROSS_AIM_ROUNDS = 4; // 轮 | aimCross 实际规划的总轮数上限，含首轮 | 调大允许更多分法和宽度，已有好图或无候选时仍提前结束。planCross 的 rounds 只管按高度重分。
export const CROSS_REFINE = 6; // 种 | 每轮粗估后进入精细估宽的分法数 | 调大多比较一些分法，每轮预估也更慢。
export const CROSS_WIDER = [1, 1.08, 1.17, 1.27, 1.4, 1.6]; // 倍率列表 | 对每种入选分法，试最窄可行宽度的这些倍数 | 增加档位扩大选择范围，每档都要估高，实际只排其中入选的宽度。
export const CROSS_ROOM = { south: 0.92, north: 1 }; // 比例 | 估计能放下时，两条纬度带允许使用的行高比例 | 调小预留更多空间，可能把紧凑方案提前筛掉。
// @field CROSS_ROOM.south 比例 | 线南估高上限占该带行数的比例 | 调小会让线南优先选更宽的行，降低超高重排风险。
// @field CROSS_ROOM.north 比例 | 线北估高上限占该带行数的比例 | 线北本来就矮，调小更容易筛掉能放下的分法。
export const CROSS_SLACK_MAX = 1.55; // 倍率 | 用排出高度校正估高时，限制实测倍率过大 | 调大时一次偏松的排法更容易使后续宽度放大。未排成时另有保守放大。
export const CROSS_SLACK_MIN = 1.1; // 倍率 | 没有可试宽度时，改用更紧的估高倍率重新筛选 | 调小让更多临界大图进入真排，也可能增加失败轮。
export const CROSS_HINT = [1.05, 3]; // 倍率、格 | 从选中宽度换算建议宽度，先乘第一项再加第二项 | 调大提供断行余量，代价是两区都可能变宽。
export const CROSS_AIM_ROOM = 1.25; // 倍率 | 先估后排时按建议行宽乘此数向上取整，再加四列作为块宽上限 | 调小约束长条图，过紧时可能无解。定宽补排另有上限。
export const CROSS_AFTER = 1; // 段 | 跨线的一块头一次排出能用的以后，再多搜几段挑更好的 | 0 是一有能用的就停。加大图会小一点，每段多等一秒左右
export const CROSS_STRIP = { hold: 0.8, near: 0.5, first: 5000, next: 3000, south: 4, north: 1, wider: 8, scout: 12 }; // 长条块 | 跨线的一块有六百到八百格长，搜索和收尾只给它用的几样 | 普通图不受影响
// @field CROSS_STRIP.hold 比例 | 小搜插一块、抽一块以后，几成机会让右边没动过的块留在原地 | 0 是整行跟着平移，上下两行原来对好的全错开
// @field CROSS_STRIP.near 比例 | 小搜几成的动作在挑中那块附近做 | 0 是整张随便挑两块换，十有八九不相干
// @field CROSS_STRIP.first 步 | 小搜头一段每轮走几步 | 调高头一段更稳，也更慢
// @field CROSS_STRIP.next 步 | 小搜后面各段每轮走几步 | 短一点能多换几次起点
// @field CROSS_STRIP.south 行 | 线南的骨架少占几行，留给物流站、增产剂带 | 调小图矮一点，接站、喷涂更容易放不下
// @field CROSS_STRIP.north 行 | 线北的骨架少占几行 | 同 CROSS_STRIP.south
// @field CROSS_STRIP.wider 格 | 收尾时块宽上限放宽几格，给物流站、就地拉开留地方 | 整张图最多宽这么多
// @field CROSS_STRIP.scout 处 | 大搜头一段还剩这么多处以上毛病的，不接着排，换一种分法 | 调低换得勤，调高更多时间花在排不成的分法上
export const CROSS_DENSE = { from: 100, most: 1.3, foot: 80, south: 15000, north: 8200, cross: 0.04, waste: 2, splits: 12, grow: 1.25, rounds: 6, scouts: 6, near: 16, probe: 4, segs: 7, spare: 1.02, steps: 6, alts: 2, swaps: 2, thin: 2.2, wide: 1.6, small: 430, tight: 1.15 }; // 大图 | 跨线图照机器和带子估出来有多挤，挤的换一套做法：随便挑几组放线北、先探一段再定、有能用的就停 | 小图照原来的走
// @field CROSS_DENSE.from 格 | 整条线正好对半分时，照机器和带子估每块要排这么宽（线南的格）才算大图 | 100 时小高纬图也快六七成、图不变差；调高这些图走老办法，有口接不上就两块整个重排
// @field CROSS_DENSE.most 倍 | 照身子高估着放不下时，挤到一圈的几倍以内还去试 | 调高更多排不下的线白排一阵才说放不下
// @field CROSS_DENSE.foot 格 | 一条带沿一组工厂铺一段，折成多少格地 | 调高更看重少铺带子的分法
// @field CROSS_DENSE.south 格 | 线南（50 行 × 800 格）身子加带子到这么多就排不下了 | 过夜量的：12 道千台题
// @field CROSS_DENSE.north 格 | 线北（25 行 × 600 格）身子加带子到这么多就排不下了 | 同 CROSS_DENSE.south
// @field CROSS_DENSE.cross 比例 | 多过线一种物品，估的宽度加几成价 | 过线多接不上的机会也多
// @field CROSS_DENSE.waste 倍 | 一种料过线前先喷了、对面却不用喷，估的宽度加几倍价 | 喷过的接着送过去，对面白用增产剂；别的分法都不行才用它
// @field CROSS_DENSE.splits 种 | 随便挑几组放线北的分法留几种 | 都要估一遍宽，十几毫秒一种
// @field CROSS_DENSE.grow 倍 | 一块自己放不下时，只把这一块加宽几倍再排一次 | 另一块留着不重排
// @field CROSS_DENSE.rounds 轮 | 最多排几轮，先探一段就换掉的不算 | 排不成的图多花时间
// @field CROSS_DENSE.scouts 种 | 先探一段就不行的攒到几种，就挑剩得最少的那种认真排 | 每种一两秒
// @field CROSS_DENSE.spare 倍 | 大图一开始就多排这点产量 | 不留的话试跑常常只出到 98%，要整条重排
// @field CROSS_DENSE.steps 倍 | 比 CROSS_DENSE.from 宽的块，过线带子的寻路步数（CROSS_WEST_BUDGET）放宽几倍 | 不放宽时 750 格宽的块 10 秒找不到路，放宽后 0.6 秒找到
// @field CROSS_DENSE.alts 张 | 拼不上、产量不够时，每块最多拿几张没挑中的来换 | 换一张一秒左右，整块重排要十几秒
// @field CROSS_DENSE.swaps 张 | 产量不够时最多换几张 | 都不够才照老办法多留余量再排
// @field CROSS_DENSE.near 处 | 认真排过还不成的分法，剩几处乘上排过几回的平方，在这以内的换个种子再排 | 剩得多的、排过好几回的再排也多半不成
// @field CROSS_DENSE.probe 倍 | 只探了一段的，剩几处除以它再和认真排过的比 | 一段以后剩二三十处，接着排完多半只剩几处
// @field CROSS_DENSE.thin 倍 | 带子算进去的宽超过身子要的宽几倍，就算料多机器少（每组才几台，一段带子铺不到 foot 那么长，估高了） | 千台的线都在 2 倍以下，调低会把它们也压窄、排不下
// @field CROSS_DENSE.wide 倍 | 料多机器少的线，宽只给到身子要的几倍 | 给宽了排成又扁又长的几行，过道反而不够；给窄了挤
// @field CROSS_DENSE.small 格 | 照带子估的宽不到这么多的，先窄着排（CROSS_DENSE.tight） | 加宽重来只要一两秒；再宽的一回十几秒，要一次排成
// @field CROSS_DENSE.tight 倍 | 先窄着排时，宽给到身子要的几倍 | 1.6 时占地多 4%、除带少 0.7 点；放不下的照 CROSS_DENSE.grow 加宽再来
// @field CROSS_DENSE.segs 段 | 一块最多搜几段 | 调高慢，排得成的多半在头三段
export const CROSS_WAY_OUT = 8; // 格 | 跨线的块收尾之前，替每个过线的段头占住往外的头几格，接站、增产剂带、供电都让开 | 太小段头会被围死、两块都要重排，太大挡住别的带子
export const CROSS_MEND = { rounds: 3, many: 6, faults: 24 }; // 就地补 | 跨线的块收尾只差零星几处时，在那几处拉开几列再收尾一次 | 一次几毫秒加一批收尾，比再搜一段便宜
// @field CROSS_MEND.rounds 轮 | 一批图最多补几轮，后一轮照前一轮剩下的毛病补 | 调高多救几张，也多花几次收尾
// @field CROSS_MEND.many 张 | 每轮最多交回去收尾几张 | 不超过帮手线程数时一起做完
// @field CROSS_MEND.faults 处 | 差的地方超过这么多就不补 | 调高会去补本来就没指望的图
export const CROSS_FREE_STATIONS = 3; // 座 | 单块估高时，物流站数不超过此值就不为站额外加高 | 调大可降低估高，也增加实际超高的风险。
export const CROSS_EVEN = 1.25; // 宽度比 | 以同一纬度的格宽比较两区，超过此比开始加价。宽比达标且外框不过长可早停 | 调大更早接受宽度不齐的图。回退路径使用 CROSS_TOL。
export const CROSS_WORTH = 0.93; // 比例 | 已有可用图时，下一轮校正后的估分不能超过当前分数乘此值，分越低越好 | 调小要求预期改进更多才继续，通常少排几轮。
export const CROSS_HALVES_AT = 3.6; // 宽高比 | 按组分估计最优外框仍比此值更扁、或无解时，增加两区独立生产方案 | 调大时更少尝试独立生产，降低预估工作量。
export const CROSS_HALVES = [0.2, 0.23, 0.26, 0.29, 0.32, 0.35, 0.38]; // 比例列表 | 分开生产时线北承担的产量占比，线南做其余部分 | 增加比例会评估更多分法。与大图切块失败后对半切的 HALVES 无关。
export const CROSS_HALVES_GROUPS = 12; // 组 | 两区独立生产时，线北允许的配方组数上限 | 线北 25 行只能排三行工厂。调大让更多复杂方案参与估宽，但组太多时通道可能不够，曾有 19 组的线连排四轮都失败。
export const CROSS_STARVED_ROUNDS = 2; // 轮 | 已有成功图且过线带供料不足的轮数累计达到此值时，不再换宽度或分法 | 调大容许更多重排，同时作用于先估后排和按高度重分。

// @group 跨线 · 按高度重分与结果复用
// @source src/plan/crossline.js balanceCross、nextSplit、fitPair，src/plan/crossplan.js planPasses，src/plan/crossmemo.js memoBlocks、memoJoins。
export const CROSS_BAND = 0.08; // 比例 | 初次按高度分块时，线北预估面积占比在目标上下允许的偏差 | 调大可在更多切法里挑跨区物品较少的方案，两区也可能更不齐。
export const CROSS_BALANCE_ROUNDS = 2; // 轮 | 按高度重分时，首轮之外最多再换几次分法 | 调大允许多次重排。显式 rounds 覆盖此值，定宽补排单独计。
export const CROSS_TOL = 1.1; // 宽度比 | 两区折算后的宽度比不超过它就算对齐，用于挑轮、补排及接通后早停 | 调小要求更齐，可能多排。先估后排的好图判定另看 CROSS_EVEN。
export const CROSS_ITEM_SLACK = 1; // 种 | 重新分组时相对首轮允许多几种物品过线 | 调大扩大候选范围，也可能带来更多跨区接线。
export const CROSS_MIN_GAIN = 0.05; // 宽度比差值 | 换分法时，预测宽比相对已成功方案至少应下降多少 | 调大更容易停下。已试过一宽一窄两种分法时仍可优先试中间值。
export const CROSS_SHAPE_ROUNDS = 6; // 轮 | planCross 按高度重分后，限宽补排较窄那块的上限 | 调小减少补排机会。直接调用 balanceCross 时默认不补排，显式 shape 优先。
export const CROSS_MID_RETRIES = 3; // 次 | 中间接不上时，逐次把难接的物品改走西侧重排的上限 | 调小会更早改成全部走西侧，可能减少重排，也可能加宽外框。
export const CROSS_MAX_BLOCKS = 24; // 块 | 一次 planCross 调用中缓存的块结果上限，命中会刷新顺序 | 调大可能减少重复排块，但会保留更多图和布局副本。至少设为一块。
export const CROSS_MAX_JOINS = 2; // 次 | 一次跨线规划保留多少次不同拼接的结果，按写入顺序替换 | 调大能复用更早的相同输入，也要存更多副本。至少设为一次。

// @group 跨线 · 接线和接缝重试
// @source src/plan/crossline.js westPorts、routeMids、routeTrunk、assembleSeam。
export const CROSS_WEST_BUDGET = 240000; // 寻路步 | 西边出口和中间过线共用的单次寻路预算，还受搜索网格大小限制 | 调低会更快放弃绕路，可能触发其他过线方式或重排。
export const CROSS_WEST_PROBE = 3; // 行 | 单独试接西侧出口时，先探离段头最近的几行 | 调大会花更多时间查可达性，也可能少误判被围死的口。
export const CROSS_WEST_STATES = 2000; // 步 | 反向搜索可达状态时最多检查多少步，用于跳过接不到的行 | 12 月 24 日抽查高纬题，能筛掉行的最多走了 211 步，一行也筛不掉的都超过 1 万步。因此设在中间，避免在畅通的大图上搜完整块（ed07bcf2）。
export const CROSS_WEST_TRIES = 12; // 行 | 正式接西侧出口时先比较的近端行数，若都不通再向远处找 | 调大可能找到更短的带子，仍受可行路线数上限约束。
export const CROSS_WEST_FOUND = 4; // 条 | 为西侧同一接点找到这么多条可走路线就停止逐行试接 | 调小减少寻路，可能错过更短的接线。
export const CROSS_MID_TRIES = 40; // 个候选 | 每对中间过线的口最多检查多少个过线位置 | 调大能尝试更远的位置，找到足够短的路径时仍会提前停止。
export const CROSS_TRUNK_EXTRA = 12; // 列 | 西侧主干从刚好容得下出口的宽度起最多再加几列 | 调大给避障留出更多尝试，可能增加占地。调用时可传 extra。
export const CROSS_SEAM_SHIFT = 12; // 列 | 接缝检查不过时，线南或线北单侧向东尝试平移的上限 | 调大可补救更多碰撞，最坏情况下需要多次拼图和检查。

// @group 大图 · 何时切成小块
// @source src/plan/big/worth.js bigWorth、web/src/worker/big.js 的 wantsBig、bigRun。大线切块的样本和权衡见提交 64b3e431。
export const CUT_MACHINES = 1500; // 台 | 允许切块时，达到此台数就优先切块，不再等耗时估计 | 调低会更早拆分整线。切块失败后是否改回整排由 WHOLE_MACHINES 决定。
export const CUT_SECONDS_FROM = 500; // 台 | 台数达到此值，才按估计秒数或满带条数决定切块；整排过了限时、站又没接上只好退回站列的图，也从这个台数起先切开试 | 调低让更多中小图参与判断，可能因估时偏高而过早切块。
export const CUT_SECONDS = 20; // 秒 | 达到 CUT_SECONDS_FROM 后，整排的参照机预计用时达到此值就切块 | 调大倾向先整排。此值不限制真实运行时间。
export const CUT_BELTS = 70; // 条满带 | 达到台数门槛后，赤道上分拣器不能叠货时按总满带数决定是否切块 | 12 月 25 日测到 76 条以上的 22 条线切块全成，整排只成 5 条，64 条以下整排多半更快。70 条是折中，中间区间当时没量过。
export const HOPE_MS = 16000; // 毫秒 | 非高纬大线的整排限时，按机器测速折算，美观档加倍 | 调小更早转切块，通常仍要等当前搜索段完成。指定形状时可跳过。
export const RESCUE_FROM = 100; // 台 | 整排失败或过慢时开启切块补救的最低台数，仍需具备切块条件 | 调小让更多小图有补救机会，也可能延长失败后的等待。
export const BESIDE_MS = 9000; // 毫秒 | 整排过了这么久还没有一张能用的图，就用闲着的帮手在旁边先切块，按机器测速折算 | 玩家记录里能切块、整排排得成的 272 条线，头一张能用的图最晚 7.9 秒出来（12 月 30 日）。调小会拖慢这些线，调大让排不成的多等。
export const BESIDE_LANES = 2; // 个帮手 | 除去整排搜索用的 ROUND_LANES 路，至少多出这么多帮手才在旁边切块 | 调小会和整排抢线程。

// @group 大图 · 每块的大小与分份
// @source src/plan/big/cut.js cutLine、copiesOf，src/plan/big/menu.js，web/src/worker/big.js 的切块调用。
export const CUT_MAX = 250; // 台 | 一份的默认台数上限，研究站按叠计。cutLine 的 max 优先，高纬用 CUT_HIGH_MAX | 调小会分成更多份。每道配方只剩一台时即使超限也停止拆分。
export const CUT_HIGH_MAX = 100; // 台 | 网页高纬大图的一份台数上限，覆盖 CUT_MAX | 高纬的两条带较窄。12 月 24 日在 5 道 350 至 650 台的题上，从 250 改到 100 后图窄 11%，排块快约四成。再调小会增加分份和拼接（03c0fc19）。
export const CUT_ITEMS = 10; // 种 | 初次拆块时每块物品种类的基准上限，调用时可传 items | 调低通常得到更多、更简单的块，自炼矿物还会增加种类。
export const CUT_INFLOW = 10000; // 件/分钟 | 每份同一种外来原料的流量上限，用来计算最少分几份。调用时可传 inflow | 调低会增加高流量配方的份数，分摊单块物流压力。必须大于零。
export const CUT_MAX_EXT = 14; // 种 | 每块通过物流站进出的物品种类上限，切块和检查超限都用 | 调大可能减少块数，也提高单块物流站的压力。
export const CUT_ITEMS_SLACK = 2; // 种 | 每块恢复自炼后，允许物品种类比原上限多出的数量 | 调大让更多拆法免于超限标记，不改变单份台数上限。
export const CUT_ITEMS_STEPS = [0, 3, 6]; // 种数列表 | 按顺序从物品上限扣除的种数，与台数折扣逐一组合 | 加档会试更多切法。保留零作为原始档，同分先试的优先。
export const CUT_MACHINE_STEPS = [1, 0.75, 0.5]; // 倍率列表 | 预切块时依次尝试基准台数上限的这些倍数 | 更多档位会多算拆法，最后分份仍使用原始上限。至少保留一个正倍率。
export const CUT_MIN_ITEMS = 4; // 种 | 物品上限扣减后小于此值的收紧档跳过，原始档保留 | 调高减少过细的拆法，也可能漏掉更合适的切分。

// @group 大图 · 每块的形状和补排
// @source src/plan/big/menu.js shapeOptions、web/src/worker/big.js bigRun。改首轮名单时还应复核 web/src/parts/big.js 的用时估计。
// 名单里 key 是方案名，effort 取 f 美观、E 省时美观、空串标准，seed 是再排偏移前的种子。
// high 是限高行数，填 null 则不设建议行宽，改用 cap 限高。没有 cap 时用赤道的整图行数。
export const CUT_MENU = [{ key: 'f43', effort: 'f', high: 43, seed: 0 }, { key: 'E65', effort: 'E', high: 65, seed: 1 }, { key: 'E50', effort: 'E', high: 50, seed: 0 }]; // 方案列表 | 赤道块的首轮候选，名单中的每种形状都排一回 | 多设形状就有更多拼图选择，也会增加每块用时。名称要唯一，至少保留一种。
export const CUT_MENU_HIGH = [{ key: 'E50', effort: 'E', high: 50, seed: 1 }, { key: 'E33', effort: 'E', high: 33, seed: 0 }, { key: 'E25', effort: 'E', high: 25, seed: 1 }]; // 方案列表 | 高纬块的首轮候选，用不同高度适配南北两带 | 删除矮方案可能让线北难放，增加方案则要多排。至少保留一种。
export const CUT_EXTRA = [{ key: 'n', effort: '', high: null, seed: 0 }, { key: 'nb', effort: '', high: null, seed: 100 }, { key: 'f43b', effort: 'f', high: 43, seed: 100 }, { key: 'E65b', effort: 'E', high: 65, seed: 101 }, { key: 'nc', effort: '', high: null, seed: 200 }]; // 方案列表 | 赤道块的合格形状不足时，在产量补救后按顺序尝试 | 靠前的方案优先被试。增加后备方案只会拉长仍缺形状的分支。
export const CUT_EXTRA_HIGH = [{ key: 'n50', effort: '', high: null, seed: 0, cap: 50 }, { key: 'n25', effort: '', high: null, seed: 0, cap: 25 }, { key: 'f50b', effort: 'f', high: 50, seed: 100 }, { key: 'E25b', effort: 'E', high: 25, seed: 101 }]; // 方案列表 | 高纬块的后备用形状，包含只限制整块高度的排法和新种子 | 调整次序会改变先获得的可用形状，找到足够的不同蓝图后停止。
export const CUT_SLACK = 1.06; // 倍率 | 将块面积估计换成建议行宽前乘的余量系数，仅对有 high 的候选生效 | 调大可提高建议行宽和重排时的最大宽度，更易限高但可能变宽。
export const CUT_STRIP = 1.25; // 倍率 | 首次排出的块宽超过建议最大宽度乘此数时，改用硬限宽重排 | 调小会更常重排过长的块，可能得到较窄的外框。

// @group 全球 · 产线铺满一块地方
// @source web/src/worker/whole.js 的 wholeMake，web/src/worker/planet.js 的 bigCut、planetFull，web/src/worker/globe.js 的 linePlot，src/plan/big/cut.js 的 scaleBlocks。只在带 whole 的大图里用，平常的大图不看这一组。
// 名单的写法同 CUT_MENU。
export const WHOLE_MENU = [{ key: 'f43', effort: 'f', high: 43, seed: 0 }, { key: 'E53', effort: 'E', high: 53, seed: 0 }, { key: 'E50', effort: 'E', high: 50, seed: 0 }]; // 方案列表 | 赤道一侧 80 行时第一轮每种块都排的几种形状，拉满的只用来探底 | 80 行比过 6 组（宇宙矩阵、小型运载火箭、处理器，2026/12/27）：这组平均最窄，换成 50、40、33 这类矮一点的宇宙矩阵窄 4%、另两样宽 2% 至 5%。多一种就多花一份排块的时间。名称要唯一。
export const WHOLE_MORE = [{ key: 'E46', effort: 'E', high: 46, seed: 1 }, { key: 'E48', effort: 'E', high: 48, seed: 1 }, { key: 'E56', effort: 'E', high: 56, seed: 1 }, { key: 'E44', effort: 'E', high: 44, seed: 1 }, { key: 'E52', effort: 'E', high: 52, seed: 1 }, { key: 'E60', effort: 'E', high: 60, seed: 1 }]; // 方案列表 | 赤道一侧从第二轮起，每种块在 WHOLE_MENU 以外再排的几种 | 上下两份要凑满 80 行，多几种才挑得出合适的一对。叠带还要矮 5 至 7 行，所以限高写 44 至 60。一共排 9 种比 3 种窄 1.7%，18 种 2.1%，27 种 2.6%（宇宙矩阵、小型运载火箭、处理器、太阳帆，2026/12/28）。多一种就多花一份排块的时间。名称不能和 WHOLE_MENU 的重复。
export const WHOLE_MORE_GAIN = 1.03; // 倍率 | 拉满时，第二轮的产量照第一轮占的几成改，再乘这么多：多排了几种，会窄一点 | 实测窄 0 至 3%。写小了块多的题拼不满，写大了块少的题要多排一轮。
export const WHOLE_MENU_HIGH = [{ key: 'E50', effort: 'E', high: 50, seed: 1 }, { key: 'E33', effort: 'E', high: 33, seed: 0 }, { key: 'E25', effort: 'E', high: 25, seed: 1 }]; // 方案列表 | 高纬度三条带（50、25、25 行）时每种块都排的几种形状 | 25 行以内的才进得了北边两条带。
export const WHOLE_MENU_SIZES = [{ key: 'E33', effort: 'E', high: 33, seed: 0 }, { key: 'E25', effort: 'E', high: 25, seed: 1 }]; // 方案列表 | 高纬度拉满时，下面另切的几种大小各排哪几种形状 | 33 行的叠完带正好 25 行，最顶用：去掉它产量少 9%，去掉 25 行的少 4%，再加 50 行的只多 0.6%，张数多三成（16 题各 2 个种子，块不重排只比拼法，2026/12/31）。
export const WHOLE_SIZES_HIGH = [2, 1.4, 0.7]; // 倍 | 高纬度拉满时，每种块除了照平常切的，另切几种大小一起排，拼的时候挑：一份是平常的几倍大 | 切多大最省地排之前看不出来，练习题里有的翻倍多做七成，有的翻倍少做三成。大的都排，小的帮手排得开才排。
export const WHOLE_TIGHT = 2000; // 格 | 高纬度铺满时，六七样料全从外面进的那种块（宇宙矩阵）一份估出来最多占几格 | 照 7000 切的多半排不出来，要对半切小重排，拼出来也松。12 道题 1500、2000、2700、3600 比过，2000 做得最多（2026/12/31）。
export const WHOLE_AREA = 7000; // 格 | 一份估出来最多占几格，大了多分几份 | 研究站、对撞机、精炼厂台数不多、占地大，光看台数切出来一张要排十几到七十几秒。7000 比不限快四分之一、拼出来一样宽，3500 宽 2%（2026/12/27）。
export const WHOLE_ROUNDS = 3; // 轮 | 拉满时最多按几种产量各排一遍块、各拼一回 | 第一轮照估的量排，后面照拼出来的宽改。多一轮更满，多花一遍排块的时间。
export const WHOLE_AIM = 0.985; // 比例 | 拉满时下一轮瞄准一圈的几成 | 调高更满，拼不下、多跑一轮的机会也大。
export const WHOLE_ENOUGH = 0.97; // 比例 | 一圈用到几成就不再加一轮 | 调高更满、更慢。
export const WHOLE_CLOSE = 1.012; // 比例 | 占一圈超出不到这么多的，先换一批种子、步数翻倍再拼一回，不急着整轮重排 | 赤道重排一轮十几秒，多拼一回几秒。
export const WHOLE_PACKS = 8; // 种子 | 每回拼图并试几个种子 | 增加更可能拼得窄，超过帮手数就要排队。
export const WHOLE_STEPS = 40000; // 步 | 每个种子拼赤道那条带的步数 | 比 20000 步窄 1.2%、比 80000 步宽 0.7%，一个种子在 Mac mini 上约 4 秒（三题各 8 个种子，2026/12/27）。
export const WHOLE_STEPS_HIGH = 3000; // 步 | 每个种子每回拼高纬度一条带的步数，三条带、最多 6 种分法 | 调到 6000 窄 2%，用时翻倍。
export const WHOLE_SURE = 0.97; // 比例 | 估的「最多」按占一圈的几成算，赤道一侧 | 只影响拉杆上的数和第一轮从哪里排起，真做到多少看拼出来的。估法（parts/big.js 的 WHOLE_FIX）对准真做到的，这里再让 2%：写高了玩家照着填会放不下。
export const WHOLE_SURE_HIGH = 0.97; // 比例 | 估的「最多」按占一圈的几成算，高纬度 | 同 WHOLE_SURE。
export const WHOLE_FIT = 1.15; // 比例 | 照写的产量排时，估出来超过一圈的几成就不排 | 调高会让多半放不下的也先排一遍。

// @group 新版生成器 · 首访、存档和高科技预设
// @source web/next/tools/generator/state.js 的 load、clean、putTech、paramsOf，parts.js 的 useTune。首访目标与高科技预设按 12/25 决定。
// 新版存档优先。旧版后来改过时读取旧版。新旧都没有先取 FRESH，符合条件的全站科技再覆盖对应字段。
// 若已有不同的全站装备，或全站无科技记录但从链接进入或计算器用过，则保留首访目标，其他项从 PAGE_DEFAULTS 起步。
// @inherit FRESH PAGE_DEFAULTS TUNE_HIGH
export const PAGE_DEFAULTS = { targets: [{ id: 6005, rate: 60 }], sel: 0, layout: 'line', effort: 'normal', lat: 'equator', warper: '0', beacon: '1', rust: '1', fracengine: 'template', full: '0', piler: '1', fold: '1', extra: '1', lumino: 1, wind: 100, defs: null, ext: [], recipes: {}, rare: true, rareOff: [], stationPrefs: null, assembler: '2303', smelter: '2302', chemical: '2309', lab: '2901', labstack: 15, belt: '3', sorter: '2014', station: 'ils', pile: '4', pilertech: '0', power: 'substation', spray: '0', sprayWay: 'last', autoSorter: null, }; // 设置对象 | 新版生成器补存档缺项、校验无效选项和识别默认科技的基础设置 | 影响旧设置的补缺结果。clean 会单独清洗部分字段，完整首访设置看 FRESH。
// @field PAGE_DEFAULTS.targets 目标列表 | 每项 id 为物品编号、rate 为目标速率。无有效存档目标时回填引力矩阵，常规产线按件/分钟 | 增加目标或速率会改变整条生产链。全新首访用 FRESH.targets，消耗页与一塔一物另有单位。
// @field PAGE_DEFAULTS.sel 从零起的序号 | 多目标时当前编辑的是哪一项，读档会限制到有效下标 | 只切换编辑对象，后台仍接收全部目标。
// @field PAGE_DEFAULTS.layout 方案名 | line 直接生成，flat 无带，tower 一塔一物 | 决定规划路径、可设置项和目标单位。消耗阵列固定按直接生成处理。
// @field PAGE_DEFAULTS.effort 档位名 | normal 标准或 fine 美观，决定传给后台的搜索力度 | 影响搜索步数、重试和用时。消耗阵列固定为标准，一塔一物不按此项搜索。
// @field PAGE_DEFAULTS.lat 纬度档 | equator 赤道或 high 高纬度 | 改变可铺范围和格宽，高纬产线太高时可能触发跨纬度分区。
// @field PAGE_DEFAULTS.warper 模式码 | 0 不放翘曲器，1 每站准备，shared 共享 | 会改变星际站货格和站间接线，一塔一物强制不放。
// @field PAGE_DEFAULTS.beacon 开关码 | 1 在蓝图上放全息信标，0 关闭 | 增减蓝图文字标记，信标可能扩大蓝图外框。
// @field PAGE_DEFAULTS.rust 开关码 | 1 请求 Rust 加速，0 关闭。只有 rustPicked 为真才沿用玩家存下的选择 | 影响执行引擎和可用功能，仍取决于引擎是否成功加载。
// @field PAGE_DEFAULTS.fracengine 方案名 | 分馏塔阵列用 template 模板或 anneal 搜索 | 只有相应的重氢阵列生效。搜索会改变用时与排布。
// @field PAGE_DEFAULTS.full 开关码 | 一塔一物中 0 按带数，1 按满载站数 | 改变目标数值的含义和设备规模，其他方案忽略。
// @field PAGE_DEFAULTS.piler 开关码 | 1 按需放自动集装机或反着放的集装分拣器，0 都不放（传送带菜单里的「禁用自动集装机」） | 关掉后产物带只按单层或集装分拣器自己叠的层数算，带子变多，分馏塔阵列改用单层回路。
// @field PAGE_DEFAULTS.fold 开关码 | 1 排好以后把两条带叠进一格（地面一条、高半层一条），0 不叠（传送带菜单里的「禁用叠带」） | 关掉后图更大、排得更快。直接生成、切块拼的大图、一塔一物都认，无带和消耗页阵列本来就不叠。
// @field PAGE_DEFAULTS.extra 开关码 | 左栏「冗余设计」：1 有的工序比量产计算器多放几台，0 台数和量产计算器一样 | 关掉后台数少、产量可能不够或起伏大。只管整条产线，切块拼的大图、跨线图一直照 1 排。
// @field PAGE_DEFAULTS.lumino 倍率 | 太阳能环使用的光能利用率，存 1 表示页面显示 100% | 改变每排发电量。读档由 luminoOf 限在 0.1 到 5 倍，缺失回到 1。
// @field PAGE_DEFAULTS.wind 百分数 | 风电阵列使用的风能利用率，存 100 表示 100% | 改变单台出力和满足目标所需台数。windOf 将数值限在 1 到 1000，缺失回到 100。
// @field PAGE_DEFAULTS.defs 定义对象或空值 | 从计算器带来的自定义物品和配方，读档由 readDefs 校验 | 影响刷新后能否识别自定义目标和配方，空值表示没有附加定义。
// @field PAGE_DEFAULTS.ext 物品名称列表 | 改为从外部供应的物品，读档保留名称字符串 | 增加一项通常会省去其上游生产，同时增加外部输入。
// @field PAGE_DEFAULTS.recipes 编号映射 | 以物品编号指定配方编号，读档只接受正的配方号 | 可替换原料、改变生产步骤，也能选中特殊阵列。
// @field PAGE_DEFAULTS.rare 布尔值 | 是否启用珍奇资源等自动外供。新目标会重置，旧版存档经 fromOld 转换 | 影响上游工序与外部供应，计算器带来的气体方案可临时覆盖。
// @field PAGE_DEFAULTS.rareOff 物品编号列表 | 单独禁用的珍奇或其他自动外供项目，换主目标时清空 | 添加编号会要求相应物品不走这一自动外供路径。
// @field PAGE_DEFAULTS.stationPrefs 偏好对象或空值 | 物流站整站设置及翘曲器、增产剂货格的供需和上限，读档由 prefsOf 校验 | 改变生成后站点的物流行为。空值按规划器默认处理。
// @field PAGE_DEFAULTS.assembler 建筑编号 | 制造台型号。存档缺项用 2303 即 Mk.I，全站科技可覆盖 | 型号改变生产速度、用电和所需台数。
// @field PAGE_DEFAULTS.smelter 建筑编号 | 熔炉型号，2302 为电弧熔炉，全站科技可覆盖 | 影响冶炼台数、能耗与排布。
// @field PAGE_DEFAULTS.chemical 建筑编号 | 化工厂型号，2309 为普通化工厂，全站科技可覆盖 | 改变化工步骤所需设备和占地。
// @field PAGE_DEFAULTS.lab 建筑编号 | 研究站型号，2901 为矩阵研究站，全站科技可覆盖 | 改变生产速度与层数需求，叠层限制另看 labstack。
// @field PAGE_DEFAULTS.labstack 层 | 每叠研究站最多几层，读档取整并限制在 1 到 15，全站科技可覆盖 | 增大可减少地面站位，需要相应的垂直建造科技。
// @field PAGE_DEFAULTS.belt 等级码 | 传送带等级，1 普通、2 高速、3 极速，全站科技可覆盖 | 改变每条带子的吞吐能力和拆带需求。
// @field PAGE_DEFAULTS.sorter 建筑编号 | 分拣器型号，2014 为集装分拣器，全站科技可覆盖 | 影响取放速度与可支持的吞吐，配合 pilertech 和 autoSorter 使用。
// @field PAGE_DEFAULTS.station 站型码 | ils 星际站，pls 行星内站，空串不接站。此项不随全站科技同步 | 改变物流接口、接站搜索和占地，一塔一物必须接站。
// @field PAGE_DEFAULTS.pile 层数码 | 运输站输出带堆叠层数，1 到 4，加载时还会协调旧版和全站记录 | 影响出站带的运力，与分拣器集装科技分开。
// @field PAGE_DEFAULTS.pilertech 等级码 | 集装分拣器改良等级，0 到 6，全站科技可覆盖 | 决定集装分拣器叠货能力，可能改变自动集装机需求和试跑结果。
// @field PAGE_DEFAULTS.power 设施名 | substation 卫星配电站，tesla 电力感应塔，空串不放供电，全站科技可覆盖 | 改变供电覆盖、设施占位和走线空间。
// @field PAGE_DEFAULTS.spray 等级及喷法码 | 0 不喷，1 到 3 为增产剂等级。全站记录同步等级，喷法由本页单独管理 | 改变原料、机器、用电和增产剂输送需求，实际喷法另看 sprayWay。
// @field PAGE_DEFAULTS.sprayWay 模式名 | last 只喷最后一道，另有 extra 全增产、speed 全加速、machines 设备最少、power 用电最少 | 只有 wayPicked 为真且模式有效才沿用存档。不喷时记住选择，启用等级后生效。
// @field PAGE_DEFAULTS.autoSorter 布尔值或空值 | 是否自动用低一级分拣器。空值依科技判断，手动选择存布尔值 | 只在 canAutoSort 允许时传给后台，换科技预设会重新指定。
export const TUNE_HIGH = { power: 'substation', station: 'ils', belt: '3', sorter: '2014', smelter: '2315', assembler: '2305', chemical: '2317', lab: '2901', spray: '0', pilertech: '6', pile: '4', labstack: 9 }; // 科技预设 | 选择高科技时批量写入，也用作首访和黑雾科技预设的基础 | 调整会同时影响三个入口。已有全站科技在加载时可以覆盖，手动选择预设时整套生效。
// @field TUNE_HIGH.power 设施名 | 高科技预设使用卫星配电站 | 覆盖基础供电方式，改变占位与覆盖半径。
// @field TUNE_HIGH.station 站型码 | 高科技预设使用星际物流运输站 | 覆盖站型，影响物流输入和接站。
// @field TUNE_HIGH.belt 等级码 | 高科技预设使用三级极速传送带 | 覆盖带速，影响输送能力和每条生产线所需的带数。
// @field TUNE_HIGH.sorter 建筑编号 | 高科技预设使用集装分拣器 | 配合 pilertech 指定的科技等级决定取放与叠货能力。
// @field TUNE_HIGH.smelter 建筑编号 | 高科技预设使用位面熔炉 | 相比基础电弧熔炉改变速度和台数，黑雾预设另行覆盖。
// @field TUNE_HIGH.assembler 建筑编号 | 高科技预设使用制造台 Mk.III | 改变制造步骤的速度和台数，黑雾预设另行覆盖。
// @field TUNE_HIGH.chemical 建筑编号 | 高科技预设使用量子化工厂 | 改变化工设备数量和用电需求。
// @field TUNE_HIGH.lab 建筑编号 | 高科技预设使用矩阵研究站 | 改变研究站型号时还要核对叠层，黑雾预设另行覆盖。
// @field TUNE_HIGH.spray 等级及喷法码 | 高科技预设关闭增产剂 | 不另设 sprayWay。加载时全站记录可恢复其他等级。
// @field TUNE_HIGH.pilertech 等级码 | 高科技预设使用六级集装分拣器改良 | 相较于旧存档补缺使用的零级，改变集装能力。
// @field TUNE_HIGH.pile 层数码 | 高科技预设使物流站四层出货 | 影响单条带可以承担的产量，加载时叠层记录可覆盖。
// @field TUNE_HIGH.labstack 层 | 高科技预设每叠至多九层研究站 | 比旧设置补缺的十五层更早分叠，黑雾预设另行覆盖。
export const FRESH = { ...PAGE_DEFAULTS, targets: [{ id: 6005, rate: 60 }], ...TUNE_HIGH }; // 设置对象 | 首次打开时从 PAGE_DEFAULTS 继承，替换目标，再用 TUNE_HIGH 覆盖同名科技字段 | 已保存的新旧设置优先。若已有其他装备或特定链接、计算器记录，load 会先恢复基础科技再应用全站设置。
// @field FRESH.targets 目标列表 | 无生成器存档时的初始目标为引力矩阵 60 件/分钟，物品编号 6005 | 影响第一屏的生产链和试生成负载，链接或旧版切换带来的目标可能覆盖。
