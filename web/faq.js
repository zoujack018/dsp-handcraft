// 公开网站各入口页面（生成器、计算器、预览器、种子查找器）底下的简介和常见问题（给新访客和搜索引擎看）。web/site.js 打包时按入口的语言放进页面，同时出 FAQPage 结构化数据。
// 中文、英文各写各的（日文游戏资料 12/11 用户让删了，web/faq-ja.js 只剩简介和网站文字），同一页各语言的问题条数、顺序要一样（test/site.test.js 查）。
// 写法：lead、a 是一段一个字符串的纯文字；只认一种标记 [文字](网址)，网址写相对这一页的（calc/ 在两种语言的入口上都对）或 https:// 开头的。
// 游戏里的按钮、科技名照游戏自带的文字写（粘贴蓝图代码 / Paste Blueprint Code，批量建造 / Mass Construction），页面上的按钮名照页面写。

const DSQ = 'https://github.com/122474363/DSQ';

export const ABOUT = {
  // 蓝图生成器：/ 和 /en/
  gen: {
    zh: {
      title: '戴森球计划产线蓝图生成器',
      lead: [
        '选一个目标产物，填每分钟要多少，它就把整条产线排成一张蓝图：从矿到成品要几台熔炉、几台制造台都算好，传送带、分拣器、供电一起摆上，复制蓝图代码贴进游戏就能建。',
        '排法照玩家手搓的习惯：每种物品走自己的一条带，工厂一行一行排、行与行之间夹着传送带通道，分拣器都紧挨着工厂。免费，在浏览器里运行，不用安装也不用注册。',
      ],
      faqTitle: '常见问题',
      faq: [
        {
          q: '生成的蓝图怎么贴进游戏？',
          a: [
            '在生成器里点「复制蓝图」。游戏里研究「批量建造」后，按字母 O 或数字 0 打开蓝图库。点剪刀右边的纸张加号新建空蓝图，选中它，在「代码分享」一行点「粘贴」，再点「保存更改」。双击保存好的蓝图就能选位置建造。',
            '游戏内的蓝图剪贴板为空时，Ctrl+V 也能打开蓝图库。已有蓝图时，Ctrl+V 会进入蓝图粘贴模式，不会直接导入网页上复制的代码。',
          ],
        },
        {
          q: '能排哪些产线？',
          a: [
            '游戏里用工厂造的东西基本都能当目标：铁块、电路板、处理器，一直到六种矩阵（电磁矩阵、能量矩阵、结构矩阵、信息矩阵、引力矩阵、宇宙矩阵，也就是玩家说的蓝糖、红糖、黄糖、紫糖、绿糖、白糖）。一次可以加几个目标，排进同一张图。',
            '也能排重氢的分馏塔阵列。',
          ],
        },
        {
          q: '蓝图里用到的建筑我还没解锁，能换吗？',
          a: ['能。图纸上方那排按钮可以换传送带、分拣器、熔炉、制造台、化工厂、研究站的型号，选喷不喷增产剂，供电用电力感应塔还是卫星配电站，原料和成品走传送带还是物流站。照你存档里已经解锁的选就行。'],
        },
        {
          q: '能喷增产剂吗？',
          a: ['能。图纸上方最后一个按钮选增产剂的等级，蓝图里会带上喷涂机和给喷涂机送增产剂的传送带。'],
        },
        {
          q: '蓝图能贴在星球的什么位置？',
          a: ['左栏「建设纬度」默认「赤道」，间距只适合贴在赤道附近。要贴到别的纬度，选「高纬度」再生成：南北纬 64.8° 以内都能贴，极地不行。高纬度排出来太高（超过 50 行）的，会压扁一点；压不了就分成两块，跨 46.8° 线贴，贴的时候吸在线上。'],
        },
        {
          q: '贴的时候游戏说设施数量超了怎么办？',
          a: ['一张蓝图一次能建多少设施，由游戏里「批量建造」科技的级别决定，级别低时大蓝图贴不下。把这项科技升上去，或者把每分钟产量调小、分成几张排。'],
        },
        {
          q: '生成一张要等多久？',
          a: ['几十台的小产线几秒到几十秒，几百台的大产线要几分钟。点「生成蓝图」之前，按钮下面会写预计用时。「搜索力度」选「美观」会多花些时间，尽量把图排成和屏幕差不多的横向形状。'],
        },
        {
          q: '生成的蓝图靠得住吗？',
          a: ['每张蓝图出来以后都会另外检查一遍：建筑有没有相撞、传送带接没接上、分拣器够不够得着、电有没有供到，结果列在「检查」里。没通过的图页面会明说，不建议贴。'],
        },
        {
          q: '和从蓝图网站下载现成的蓝图有什么不同？',
          a: ['现成蓝图的产量和用的建筑是别人定的。这里按你要的每分钟产量、你已经解锁的建筑现排一张，不多不少。'],
        },
        {
          q: '我只想算配比，不要蓝图',
          a: ['用[量产计算器](calc/)：选目标和每分钟产量，列出每种设备要几台、要多少原料、大约用多少电。算好的产线点「生成蓝图」就带回这里排。'],
        },
        {
          q: '会收集我的数据吗？',
          a: ['不收个人信息，不记 IP。', '为了知道哪里要改，页面会发几样匿名记录：', '生成成功还是失败、用的设置、用了多久。', '复制、点赞、分享了哪张图。', '本地打开的不发。'],
        },
      ],
      tipsTitle: '已知游戏机制',
      tipsLead: '传送带运力、集装分拣器叠几层、物流站间距、建筑碰撞框……做这个生成器时整理的 {n} 条游戏机制。',
      tipsAll: '看全部 {n} 条',
    },
    en: {
      title: 'Dyson Sphere Program Blueprint Generator',
      lead: [
        'Pick a product and how many you want per minute, and this tool lays out the whole production line as one blueprint. It works out how many smelters and assemblers you need from ore to finished product, places the belts, sorters and power, and gives you a blueprint code to paste into the game.',
        'The layout follows the way players build by hand: one belt per item, machines in rows with belt aisles between the rows, every sorter right next to its machine. Free, runs in your browser, no install and no account.',
      ],
      faqTitle: 'Questions and answers',
      faq: [
        {
          q: 'How do I get the blueprint into the game?',
          a: [
            'Click Copy blueprint in the generator. After researching Mass Construction in the game, press the letter O or the number 0 to open the Blueprint Library. Click the paper with a plus sign beside the scissors to create an empty blueprint. Select it, click Paste in the Share Code row, then click Save Changes. Double-click the saved blueprint to place it.',
            'Ctrl+V opens the library if the in-game blueprint clipboard is empty. If it already holds a blueprint, Ctrl+V enters blueprint paste mode. The shortcut does not import a code copied from the web.',
          ],
        },
        {
          q: 'What can it lay out?',
          a: [
            'Almost anything made in a factory building: iron ingots, circuit boards, processors, all the way up to the six matrices (Electromagnetic, Energy, Structure, Information, Gravity and Universe Matrix, also known as blue to white science). You can add several targets and get them in one blueprint.',
            'It also makes fractionator arrays for deuterium.',
          ],
        },
        {
          q: 'I have not unlocked some of the buildings. Can I change them?',
          a: ['Yes. The buttons above the drawing let you pick the belt, sorter, smelter, assembler, chemical plant and lab, whether to use proliferator, Tesla Towers or Satellite Substations for power, and whether materials come and go by belt or logistics stations. Choose what your save has unlocked.'],
        },
        {
          q: 'Does it support proliferator?',
          a: ['Yes. The last button above the drawing sets the proliferator grade. The blueprint then includes the spray coaters and the belts that feed them.'],
        },
        {
          q: 'Where on the planet can I paste it?',
          a: ['"Build latitude" in the left panel defaults to "Equator", whose spacing only fits near the equator. To paste elsewhere, pick "High latitude" before you generate: it fits anywhere within 64.8° N/S, but not the polar caps. At high latitude, a layout taller than 50 rows is squeezed a little; if that does not work, it is split into two parts pasted across the 46.8° line, snapping to the line.'],
        },
        {
          q: 'The game says the blueprint has too many facilities. What now?',
          a: ['How many facilities one blueprint can place is set by your Mass Construction research level, so a large blueprint will not fit at low levels. Research it further, or lower the rate per minute and build the line as several smaller blueprints.'],
        },
        {
          q: 'How long does it take?',
          a: ['A small line of a few dozen buildings takes seconds to tens of seconds; a few hundred buildings take minutes. The estimate is shown under the Generate blueprint button before you start. The Polished search effort takes longer and aims for a wide layout close to the shape of your screen.'],
        },
        {
          q: 'Can I trust the result?',
          a: ['Every blueprint is checked independently after it is generated: building collisions, belt connections, sorter reach and power coverage. The outcome is listed under Checks. If a layout fails, the page says so and you should not paste it.'],
        },
        {
          q: 'How is this different from downloading a ready-made blueprint?',
          a: ['A ready-made blueprint comes with someone else\'s output rate and choice of buildings. This tool lays out a line for exactly the rate you ask for, with the buildings you have unlocked.'],
        },
        {
          q: 'I only want the ratios, not a blueprint',
          a: ['Use the [production calculator](calc/): pick targets and rates per minute and it lists how many of each building, how much raw material and roughly how much power you need. From there, Generate blueprint brings the line back here.'],
        },
        {
          q: 'Do you collect my data?',
          a: ['No personal information, and no IP addresses.', 'To learn what needs fixing, the page sends a few anonymous records:', 'Whether a generation worked or failed, the settings used, and how long it took.', 'Copies, likes, and which picture was shared.', 'Nothing is sent from a copy opened on your own computer.'],
        },
      ],
      tipsTitle: 'Known game mechanics',
      tipsLead: 'Belt throughput, Pile Sorter stacking, station spacing, collision boxes and more: {n} known game mechanics, collected while building this generator.',
      tipsAll: 'See all {n} notes',
    },
  },
  // 量产计算器：/calc/ 和 /en/calc/
  calc: {
    zh: {
      title: '戴森球计划量产计算器',
      lead: ['选目标物品和每分钟产量，算出整条线每种设备要几台、每种原料每分钟要多少、大约用多少电。算好的产线可以直接交给蓝图生成器，排成能贴进游戏的蓝图。免费，在浏览器里运行，不用安装也不用注册。'],
      faqTitle: '常见问题',
      faq: [
        {
          q: '怎么用？',
          a: ['左边加目标物品、填每分钟产量，右边就是生产清单：每样中间产物每分钟要多少、要几台设备。清单上方那排按钮换传送带、熔炉、制造台这些设备的型号和增产剂，数字跟着变。'],
        },
        {
          q: '「外部供应」是什么意思？',
          a: ['清单里不想自己造的东西，点那一行配方的下拉、选「外部供应」，它就改成从别处运来，不再算它上游的设备和原料。喷涂用的增产剂也当外部供应，不在这条线里做。'],
        },
        {
          q: '算好了怎么变成蓝图？',
          a: ['在清单里点选要做的物品（可以多选，它要用的东西一起做），点「生成蓝图」，[蓝图生成器](../)会在新标签页打开并填好这条线。点「生成无带蓝图」出的是无带流蓝图。'],
        },
        {
          q: '配方数据从哪来？',
          a: [`配方数据和界面来自[戴森球计划量产量化计算器（DSQ）](${DSQ})，开源（GPL-3.0）。`],
        },
        {
          q: '会收集我的数据吗？',
          a: ['不收个人信息，不记 IP。', '为了知道哪里要改，页面会发几样匿名记录：', '生成成功还是失败、用的设置、用了多久。', '复制、点赞、分享了哪张图。', '本地打开的不发。'],
        },
      ],
    },
    en: {
      title: 'Dyson Sphere Program Production Calculator',
      lead: ['Pick target items and a rate per minute to see how many of each building the whole line needs, how much of each raw material per minute, and roughly how much power. You can hand the line straight to the blueprint generator and get a blueprint to paste into the game. Free, runs in your browser, no install and no account.'],
      faqTitle: 'Questions and answers',
      faq: [
        {
          q: 'How do I use it?',
          a: ['Add target items on the left and set a rate per minute. The production list on the right shows how much of every intermediate product you need per minute and how many buildings make it. The buttons above the list change the belt, smelter, assembler and other building tiers and the proliferator, and the numbers follow.'],
        },
        {
          q: 'What does External supply mean?',
          a: ['If you would rather not make something in the list yourself, open the recipe dropdown on its row and pick External supply. It is then brought in from elsewhere, and the buildings and raw materials upstream of it are no longer counted. Proliferator for spraying is treated as external supply too and is not made in the line.'],
        },
        {
          q: 'How do I turn the result into a blueprint?',
          a: ['Click the items in the list that you want to build (you can pick several; what they use is built along with them), then click Generate blueprint. The [blueprint generator](../) opens in a new tab with the line filled in. Generate beltless blueprint makes a beltless layout instead.'],
        },
        {
          q: 'Where does the recipe data come from?',
          a: [`The recipe data and the interface come from [DSQ](${DSQ}), an open-source (GPL-3.0) Dyson Sphere Program calculator.`],
        },
        {
          q: 'Do you collect my data?',
          a: ['No personal information, and no IP addresses.', 'To learn what needs fixing, the page sends a few anonymous records:', 'Whether a generation worked or failed, the settings used, and how long it took.', 'Copies, likes, and which picture was shared.', 'Nothing is sent from a copy opened on your own computer.'],
        },
      ],
    },
  },
  // 蓝图预览器：/viewer/ 和 /en/viewer/
  view: {
    zh: {
      title: '戴森球计划蓝图预览器',
      lead: [
        '把游戏里复制的蓝图代码贴进来，马上画出平面图。',
        '看得到这张蓝图每分钟产什么、要送进来什么原料、要备哪些建筑、用多少电。',
        '熔炉、制造台、传送带这些能整张换等级，换完复制回游戏。',
        '免费，在浏览器里运行，不用安装也不用注册。',
      ],
      faqTitle: '常见问题',
      faq: [
        { q: '蓝图代码从哪来？', a: ['游戏里打开蓝图，点「复制蓝图代码」。别人发给你的蓝图代码也能直接贴。'] },
        { q: '能看出什么？', a: ['产出、原料、建筑清单、用电。', '点工厂看配方和每分钟产量，点物流站看每格放的是什么。'] },
        { q: '能改什么？', a: ['物流站、传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂，整张一起换等级。', '「科技」有四档：低科技、中科技、高科技、高科技（黑雾）。改完点「复制蓝图」。'] },
        { q: '产量是怎么算的？', a: ['按每台工厂满速算，不管带子运不运得过来。', '哪种东西供不上，会写「卡在」哪。'] },
        { q: '「检查」查什么？', a: ['只查贴进游戏会出错的：建筑相撞、物流站太近、供电设施太近、传送带没接上、分拣器太斜。', '跨纬度的大蓝图不查。'] },
        { q: '我的蓝图会上传吗？', a: ['不会，都在你自己的浏览器里算。'] },
        { q: '怎么发给别人看？', a: ['点图纸右上角的圆按钮，复制一张平面图图片。'] },
        { q: '我想要一张新蓝图', a: ['用[蓝图生成器](../)：选目标和产量，现排一张。'] },
      ],
    },
    en: {
      title: 'Dyson Sphere Program Blueprint Viewer',
      lead: [
        'Paste a blueprint code copied from the game and see it drawn as a floor plan.',
        'It shows what the blueprint makes per minute, what has to be brought in, which buildings to prepare and how much power it uses.',
        'Smelters, assemblers, belts and more can be swapped to another tier across the whole blueprint, then copied back into the game.',
        'Free, runs in your browser. No install, no account.',
      ],
      faqTitle: 'Questions and answers',
      faq: [
        { q: 'Where do I get a blueprint code?', a: ['Open a blueprint in the game and click "Copy Blueprint Code". A code someone sent you works too.'] },
        { q: 'What does it show?', a: ['Output, inputs, the building list and power.', 'Click a factory for its recipe and rate per minute. Click a logistics station to see what each slot holds.'] },
        { q: 'What can I change?', a: ['Logistics stations, belts, sorters, smelters, assemblers, chemical plants, labs and proliferator: the tier changes across the whole blueprint.', '"Tech" has four presets: Low tech, Mid tech, High tech, High tech (Dark Fog). Then click "Copy blueprint".'] },
        { q: 'How is the output worked out?', a: ['Every factory is assumed to run at full speed, whether or not the belts can keep up.', 'If something cannot be supplied, it says where the line is stuck.'] },
        { q: 'What does "Checks" look for?', a: ['Only what goes wrong when pasted into the game: buildings overlapping, logistics stations too close, power facilities too close, belts not connected, sorters at too steep an angle.', 'Large blueprints that span latitude bands are not checked.'] },
        { q: 'Is my blueprint uploaded?', a: ['No. Everything is worked out in your own browser.'] },
        { q: 'How do I show it to someone?', a: ['Click the round button at the top right of the drawing to copy a picture of the floor plan.'] },
        { q: 'I want a new blueprint', a: ['Use the [Blueprint Generator](../): pick a target and a rate, and it lays one out.'] },
      ],
    },
  },
  // 种子查找器：/seed/ 和 /en/seed/
  seed: {
    zh: {
      title: '戴森球计划种子查找器',
      lead: [
        '填一个星区种子，不进游戏就能看到整个星区。',
        '星图、母星系有哪些行星、最近的 O 型星和黑洞在哪，一眼看到。',
        '八种珍奇离母星多远，也列出来。',
        '也能反过来：勾上想要的条件，让它往后找符合的种子。',
        '免费，在浏览器里运行，不用安装也不用注册。',
      ],
      faqTitle: '常见问题',
      faq: [
        { q: '找到的种子怎么用？', a: ['开新游戏时，把种子改成这 8 位数字，恒星数和资源倍率填成和这里一样。'] },
        { q: '能看到什么？', a: ['每颗恒星的类型和距离，每颗行星的类型、有没有潮汐锁定。', '最近的 O 型星、蓝巨星、黑洞、中子星、白矮星。', '八种珍奇各自最近在哪颗星。'] },
        { q: '八种珍奇是哪些？', a: ['可燃冰、金伯利矿石、分形硅石、有机晶体、光栅石、刺笋结晶、单极磁石、硫酸。'] },
        {
          q: '为什么看 6 ly 和 12 ly？',
          a: [
            '6 ly：宇宙探索 3 级就能看到机甲 6 ly 内星系的储量和珍奇。离得近，运输船来回也快。',
            '12 ly：单极磁石只在中子星、黑洞的星系里，64 颗恒星的星区里最近的一般在 20 ly 左右。玩家挑好种子，常要它在 12 ly 内。',
          ],
        },
        { q: '怎么找想要的种子？', a: ['在「找种子」里勾条件，点「往后找」。', '它从现在这个种子往后一个个试，找到的列在下面，点一下就能看。', '一次最多列 10 个，再点接着找。'] },
        { q: '和游戏里一样吗？', a: ['恒星、行星、有没有珍奇，和游戏算出来的一样。', '矿有多少没算，黑雾没算。'] },
        { q: '怎么发给别人？', a: ['点「分享」复制链接，别人打开就是同一个星区。'] },
        { q: '数据会上传吗？', a: ['不会，都在你自己的浏览器里算。'] },
      ],
    },
    en: {
      title: 'Dyson Sphere Program Seed Finder',
      lead: [
        'Enter a cluster seed and see the whole cluster without starting the game.',
        'The star map, the planets of the starting system, and where the nearest O-type star and black hole are, at a glance.',
        'It also lists how far each of the eight rare resources is from your home star.',
        'Or go the other way: tick the conditions you want and let it search for seeds that match.',
        'Free, runs in your browser. No install, no account.',
      ],
      faqTitle: 'Questions and answers',
      faq: [
        { q: 'How do I use a seed I found?', a: ['When you start a new game, set the seed to these 8 digits and use the same star count and resource multiplier as here.'] },
        { q: 'What can I see?', a: ['The type and distance of every star, and for every planet its type and whether it is tidally locked.', 'The nearest O-type star, blue giant, black hole, neutron star and white dwarf.', 'Which star has the nearest source of each rare resource.'] },
        { q: 'Which are the eight rare resources?', a: ['Fire Ice, Kimberlite Ore, Fractal Silicon, Organic Crystal, Grating Crystal, Stalagmite Crystal, Unipolar Magnet and Sulfuric Acid.'] },
        {
          q: 'Why 6 ly and 12 ly?',
          a: [
            '6 ly: Universe Exploration level 3 shows the veins and rare resources of every system within 6 ly of your mecha. Close systems also mean short trips for logistics vessels.',
            '12 ly: Unipolar Magnet only appears in neutron star and black hole systems, and in a 64-star cluster the nearest one is usually about 20 ly away. Players picking a good seed often want it within 12 ly.',
          ],
        },
        { q: 'How do I find the seed I want?', a: ['Tick conditions under "Find seeds" and click "Find more".', 'It tries seeds one by one from the current one and lists the matches below. Click one to view it.', 'Each click lists up to 10. Click again to keep going.'] },
        { q: 'Is it the same as in the game?', a: ['Stars, planets and which rare resources exist match what the game generates.', 'Vein amounts and the Dark Fog are not worked out.'] },
        { q: 'How do I send it to someone?', a: ['Click "Share" to copy a link. Whoever opens it sees the same cluster.'] },
        { q: 'Is anything uploaded?', a: ['No. Everything is worked out in your own browser.'] },
      ],
    },
  },
};

// 已知游戏机制：网站上单独一页（中文 tips/、英文 en/tips/，web/site.js 的 tipsPage），生成器入口页面底下列出问题、链到这一页。
// 内容来自 docs/game-rules.md（实测或读游戏代码得出的；实测和代码对不上的不写），页面上不标出处，也不写「推断」「大概」「没实测」「照游戏代码读的」这类话：要么直接写，要么不写（用户 12/11）。
// id 是网址里的锚点（#id），中英文共用，加了就别改（外面可能链着）；key 是这条的关键数，页面上画成标注尺寸的样子（没有就不写）。
// 目录取每组前 4 题，先排常用操作和排错，再排进阶问题，蓝图格式放在最后。
// 两种语言的分组、条目、每条的段数要一样（test/site.test.js 查）。游戏规则改了记得回来改这里。
export const TIPS = {
  zh: {
    title: '戴森球计划已知游戏机制：配方速度、增产剂、传送带、物流站、种子、黑雾',
    name: '戴森球计划已知游戏机制',
    description: '戴森球计划的配方速度和各级机器倍率、增产剂怎么算、传送带运力和叠层、集装分拣器实际速度、物流站和供电、建筑碰撞和间距、纬度对蓝图的影响、种子和星区、恒星光度和戴森球大小、行星类型和风能光能、科技和黑雾掉落、蓝图代码的格式：排产线、手搓、做蓝图用得上的游戏机制。',
    lead: ['[导入蓝图](blueprint-code/#bp-library-import) · [排查停工](why-stopped/#factory-status) · [产线配平](scale-up/#balance)'],
    tocTitle: '目录',
    topicsTitle: '分组',
    ask: {
      title: '没找到你的问题？',
      lead: '写下来发给我们，查清楚后补进这一页。',
      open: '提个问题',
      placeholder: '比如：分馏塔怎么摆最省地方？',
      send: '提交',
      note: '只发你写的这段字，不带别的信息。',
      empty: '先写一下你的问题',
      sending: '发送中…',
      sent: '已收到，谢谢！',
      failed: '没发出去，请稍后再试',
    },
    groups: [
      {
        id: 'new-game',
        title: '开新档',
        pageTitle: '戴森球计划开新档：资源倍率、黑雾、出生星系和通关路线',
        pageDescription: '资源倍率怎么选，新手黑雾怎么设，出生星系里有什么，去哪里找矿。最后看普通通关路线和八种珍奇各能省掉哪些步骤。',
        items: [
          {
            id: 'seed-resource-multiplier',
            q: '资源倍率改了什么？',
            a: [
              '资源倍率只改矿有多少。恒星、行星、哪里有什么矿都不变。',
              '离出生恒星越远的星系，矿越多：16 光年外约是出生星系的 2.7 倍，32 光年外约 7 倍。',
              '选 0.1 倍（极少）时，气态巨星的产量另外再乘 0.8。',
            ],
          },
          {
            id: 'df-beginner',
            q: '新手黑雾怎么设？',
            a: [
              '不想打仗：关掉「敌对势力」。想自己去打、它不主动来：攻击性选「被动」。',
              '想打又怕难：攻击性「消极」，初始等级 0，初始占领 50%，生长速度 50%，三个系数都 50%，难度约 0.31（默认是 1）。',
              '难度越低，元数据倍率加得越少；难度拉满另加 100%。',
            ],
          },
          {
            id: 'seed-home',
            q: '出生星系里有什么？',
            a: [
              '出生恒星一定是 G 型。',
              '有一颗气态巨星或冰巨星，出生星球是它的卫星。',
              '出生星球上没有硅矿脉和钛矿脉。采集地上的碎石有机会拿到少量钛石。',
              '珍奇只可能有可燃冰（约六成的种子有）和刺笋结晶（约 1%），别的珍奇都没有。',
            ],
          },
          {
            id: 'df-settings',
            q: '黑雾设置各项是什么意思？',
            a: [
              '新游戏默认开着「敌对势力」，关掉就没有黑雾。开局定好以后整局不能再改，只有攻击性能用黑雾通讯器花元数据调。',
              '攻击性六档：活靶子永不攻击；被动只在你打它时还手；消极、正常、敏锐、狂暴会主动进攻，档位越高威胁满得越快、来得越勤。',
              '初始等级 0~10：巢穴和基地开局几级。初始生长、初始占领：开局巢穴长了多少、有多少星系已经有巢穴。最大黑雾密度：每个星系最多几个太空巢穴。',
              '黑雾生长速度：巢穴造东西和扩散有多快。电力威胁系数、战斗威胁系数：你用电、打它各涨多少威胁。战斗经验系数：它挨打涨经验有多快。',
            ],
          },
          {
            id: 'env-hazards',
            q: '「环境危害」开了会怎样？',
            a: [
              '开新档时选，默认关。开了以后机甲会受环境伤害：高速撞地面，泡在水、硫酸、岩浆里，沉进气态巨星的云层，钻进恒星，都会掉血。',
              '撞地面只算垂直地面的那部分速度，出生时的血量扛得住约 1267 m/s；硬着陆还会伤到 16 米内的建筑。',
              '护盾挡环境伤害要多耗 8 倍的能量。',
              '开了元数据倍率会变高，最多加 100%；1 倍资源、黑雾默认设置时，从 200% 变成 260%。',
            ],
          },
          {
            id: 'vege-destruction',
            q: '「植被破坏」管什么？',
            a: [
              '默认开：机甲走路、飞行时撞到树，会把树撞倒。',
              '关掉以后机甲不再撞坏植被，武器打到植被的伤害只剩一成。它不影响元数据倍率。',
            ],
          },
          {
            id: 'df-hardest',
            key: '1 ~ 10',
            q: '黑雾调哪项最难？',
            a: [
              '难度默认 1，全拉满是 10。',
              '只拉满一项：初始等级 10 或战斗经验 1000% 最难，都是 1.5；其次是狂暴、电力威胁 1000%、战斗威胁 1000%，都是 1.375；密度 3 倍 1.36，占领 200% 1.27。',
              '攻击性和两个威胁系数是相乘的，一起拉高时攻击性最要命：全满时只把狂暴退回正常，难度从 10 掉到 7。',
              '难度超过 6 会弹提示。',
            ],
          },
          {
            id: 'solid-vs-orbital-ice',
            q: '星图上有可燃冰，为什么找不到矿脉？',
            a: [
              '冰巨星也出可燃冰。把「宇宙探索」升到 2 级，在星图里看母星系哪颗行星有可燃冰。',
              '如果星图列的是可燃冰矿脉，就在矿脉上放采矿机。如果可燃冰列在冰巨星的产物里，采矿机就用不上了。',
              '只想先带一批回来，飞近冰巨星，等机甲从航行转为飞行，点「手动开采气态巨星物质」。可燃冰和氢都会进背包。',
              '要自动采，研究「气态行星开采」，在冰巨星赤道上放轨道采集器。造一台就要用掉一座星际物流运输站。',
              '母星另放一座星际物流运输站，接上电，放入运输船。把可燃冰设为「星际需求」，勾选轨道采集器。',
              '做石墨烯时，2 个可燃冰能出 2 个石墨烯和 1 个氢，记得把氢运走。没有可燃冰，用 3 个高能石墨和 1 个硫酸也能做 2 个石墨烯。',
            ],
          },
          {
            id: 'seed-monopole',
            key: '约 20 光年',
            q: '单极磁石在哪？',
            a: [
              '只在中子星和黑洞的星系里：它们的岩石行星上一定有。',
              '64 颗恒星的星区里中子星、黑洞各 1 颗，最近的单极磁石一般在 20 光年左右，九成在 10~32 光年。',
              '32 颗恒星的星区近一些，一般 14 光年左右。',
              '用[种子查找器](../seed/)能直接看到最近的在哪。',
              '中子星、黑洞的星系只有 1 颗岩质行星。',
            ],
          },
          {
            id: 'seed-special-stars',
            key: '19 / 25 光年',
            q: 'O 型星、黑洞一般多远？',
            a: [
              '64 颗恒星的星区：黑洞 1 颗，中子星 1 颗，白矮星 2 颗，巨星 1~3 颗；O 型星至少 1 颗，多数 1~2 颗；蓝巨星约一半的星区有。',
              '离出生恒星：最近的 O 型星一般 19 光年左右，白矮星差不多，黑洞、中子星一般 25 光年左右。',
              '离出生恒星最近的那颗星，总在 2~3.2 光年。',
              '距离是 3000 个种子统计出来的，个别种子会近得多或远得多。',
            ],
          },
          {
            id: 'seed-rare-stars',
            q: '哪类恒星珍奇多？',
            a: [
              '珍奇出现的机会看恒星类型：红矮星（M 型）、巨星、白矮星、中子星、黑洞最高，O 型次之，G、F、B 型最低。',
              '白矮星的岩石行星一定有金伯利矿石、分形硅石和光栅石。',
              '有机晶体只出在海洋类的星球上，要去普通恒星找。白矮星、中子星、黑洞附近没有。',
            ],
          },
          {
            id: 'home-only-finish',
            q: '不出母星系、不采珍奇，怎么做白糖通关？',
            a: [
              '普通矿够用就能通关。先用磁线圈和电路板做蓝糖。炼油出的氢配高能石墨做红糖，精炼油接储液罐，留给塑料、有机晶体和硫酸。两种产物哪种堆满了，炼油都会停。',
              '把「宇宙探索」升到 2 级，打开星图，在母星系找钛矿脉和硅矿脉。先去有钛的行星。前期只缺一点硅，可以用 10 个石矿炼 1 个硅石。',
              '做黄糖，先[自己运回钛块](upgrades/#yellow-before-stations)。研究「高分子化工」，在化工厂用塑料、精炼油和水做有机晶体。研究「高强度晶体」后，加钛块做钛晶石，配上高能石墨炼出的金刚石就能做黄糖。',
              '做紫糖，用精炼油、石矿和水做硫酸，再加高能石墨做石墨烯。石墨烯配钛块做碳纳米管，高纯硅块再炼成晶格硅。把这两样和塑料做成[粒子宽带](recipes/#purple-no-rare)，配上处理器就能出紫糖。',
              '做绿糖要引力透镜和量子芯片。用电磁涡轮、铜块和石墨烯做粒子容器。把粒子容器、铁块和重氢送进微型粒子对撞机，产出的奇异物质加金刚石做引力透镜。',
              '炼油出的氢，一部分用对撞机做重氢，另一部分配钛晶石、石墨烯做卡西米尔晶体。加钛化玻璃做位面过滤器，再和处理器做成量子芯片。',
              '做白糖，用棱镜和电路板做光子合并器，加石墨烯做太阳帆。在母星系[发射太阳帆、收临界光子](upgrades/#swarm-finish)，用对撞机做反物质，配齐五色矩阵做白糖。最后研究「任务完成 !」。',
              '临界光子出得慢，先查[戴森云够不够电](dyson/#home-star-white)。普通矿快采完了，可以[去附近星系补矿](upgrades/#early-rare-warp)，原来的产线还能接着用。',
              '手上有珍奇，可以对照[每种珍奇能省掉哪些步骤](new-game/#beginner-seed)，挑一条产线先改。',
            ],
          },
          {
            id: 'beginner-seed',
            q: '和普通通关比，八种珍奇分别能省掉哪些步骤？',
            a: [
              '蓝糖、红糖和第一批黄糖先照[普通路线](new-game/#home-only-finish)做。母星系如果有可燃冰或刺笋结晶，做紫糖时就能用。其他珍奇可以在紫糖阶段[从别的星系运回来](upgrades/#early-rare-warp)，再换掉最缺料的那一步。',
              '按通关顺序对比普通配方和珍奇配方，都不喷增产剂。',
              {
                head: ['珍奇', '普通做法', '换用珍奇'],
                rows: [
                  ['黄糖 · 钛晶石和金刚石'],
                  ['有机晶体', '先做塑料，再用塑料、精炼油和水合成有机晶体', '直接采有机晶体。每个黄糖省 5 个精炼油和 2 个高能石墨。做钛晶石仍要 3 个钛块'],
                  ['金伯利矿石', '把煤矿炼成高能石墨，再炼成金刚石', '1 个金伯利矿石直接炼出 2 个金刚石，够做 2 个黄糖。做引力透镜也能这样省煤'],
                  ['紫糖 · 粒子宽带和处理器'],
                  ['硫酸海', '用精炼油、石矿和水做硫酸，再用硫酸做石墨烯', '在硫酸海边放抽水站，省去做硫酸的化工厂。抽来的硫酸也能供给钛合金产线'],
                  ['可燃冰', '用 3 个高能石墨和 1 个硫酸做 2 个石墨烯', '改用 2 个可燃冰，省掉高能石墨和硫酸，还多出 1 个氢，记得运走'],
                  ['刺笋结晶', '每个紫糖要 2 个碳纳米管，用 3 个石墨烯和 1 个钛块做', '用 6 个刺笋结晶直接做这 2 个碳纳米管，连做石墨烯这一步也省了'],
                  ['分形硅石', '每个紫糖要 2 个晶格硅，得把 2 个高纯硅块再炼一次', '制造台用 1 个分形硅石做出 2 个晶格硅。省下 2 个高纯硅块，处理器那份还得炼'],
                  ['绿糖 · 每 2 个要 1 个引力透镜和 1 个量子芯片'],
                  ['单极磁石', '做引力透镜，先用电磁涡轮、铜块和石墨烯做 2 个粒子容器', '改用 20 个单极磁石和 4 个铜块，省下 4 个电磁涡轮和 4 个石墨烯'],
                  ['光栅石', '做量子芯片，要用 2 个钛晶石做 2 个卡西米尔晶体', '用 16 个光栅石替掉钛晶石，省下 2 个有机晶体和 6 个钛块。石墨烯和氢照用'],
                  ['白糖 · 发射太阳帆收临界光子'],
                  ['光栅石', '做 2 张太阳帆，先把 3 个玻璃做成 2 个棱镜，再配电路板做光子合并器', '用 1 个光栅石替掉 2 个棱镜，省去熔玻璃和做棱镜两步。电路板和石墨烯照用'],
                ],
              },
              '只换缺料的那一步。比如紫糖缺碳纳米管，有刺笋结晶就能直接做，无需再为这批碳纳米管找可燃冰或硫酸海。',
              '最后做白糖的配方不变，仍要蓝、红、黄、紫、绿五种矩阵和反物质。',
            ],
          },
        ],
      },
      {
        id: 'basics',
        title: '新手常问',
        pageTitle: '戴森球计划新手常问：前期发电、地基、背包满了、机甲燃料、飞星球',
        pageDescription: '前期用什么发电，建筑为什么放不下，背包满了怎么办，机甲烧什么燃料，怎么飞到别的星球和星系。',
        items: [
          {
            id: 'early-power',
            key: '2.16 MW',
            q: '前期发电用什么？',
            a: [
              '风力涡轮机：不烧燃料，白天晚上一样，每台 300 kW 乘风能利用率。',
              '太阳能板：不烧燃料，晒足太阳时每块 360 kW 乘光能利用率。日落后还能发一阵，多的电可以存进蓄电器。',
              '火力发电厂：每台 2.16 MW，要一直喂燃料，煤、原油、可燃冰、精炼油、氢都能烧。',
              '建议：开局先摆风机，有煤就加火电，有了硅再铺太阳能板配蓄电器。',
              '后期火电不够用：一台粒子对撞机 12 MW，顶 5.6 台火电；100 台负熵熔炉要 288 MW，约 134 台火电。后期换微型聚变发电站（15 MW）、人造恒星（72 MW），或者造戴森球、用射线接收站收电。',
            ],
          },
          {
            id: 'build-red',
            q: '建筑为什么是红的，放不下？',
            a: [
              '「与其他物体碰撞」：和别的建筑、带子撞了，最常见。',
              '「超出建造范围」：离机甲太远，走近点。「需要地基支撑」：脚下是水或低洼地，先铺地基。',
              '「物品不足」：身上没有这个建筑。手放时只查背包，不查科技。',
              '几种建筑之间有最小间距：电力设施、风力涡轮机、物流站离得太近都会报。采矿机的范围里要有矿，只能圈进一种矿。抽水站要放在水上。',
              '「传送带不能直接输入」：带子不能直接接工厂，中间要用分拣器。',
            ],
          },
          {
            id: 'sorter-stuck',
            q: '分拣器为什么不拿东西？',
            a: [
              '点开分拣器看状态：「等待货物」是没东西可拿；「待机中」是对面的机器原料够了，暂时不要；「等待卸货」是放不进去，比如带子堵了、箱子满了。',
              '从工厂里只能拿做好的产物，拿不出放进去的原料。往工厂送时只拿它缺的那几种。',
              '设了过滤器就只拿那一种。方向在放下时定了：从哪头拖到哪头，就从哪头拿、往哪头放。',
              '供电不到 10% 就不动。',
            ],
          },
          {
            id: 'inventory-full',
            q: '背包满了怎么办？',
            a: [
              '背包装不下的先放进物流清单里同种物品的格子，还放不下就掉在地上。',
              '研究「机舱容量」能加背包格子。研究「配送物流系统」后才有物流清单。',
              '储物仓顶上放物流配送器、装上配送运输机、选一种物品，再在背包旁边的「物流」里给这种物品拉需求范围：身上少了它就送来，多了就收走。',
              '建议：在家附近放一组设成「回收所有类型」的仓，背包满了把上限拉低，让配送运输机来收。',
            ],
          },
          {
            id: 'dismantle-items',
            q: '拆掉的东西去哪了？',
            a: [
              '拆下的建筑和里面的东西都回背包，工厂里做到一半的那份原料也退回来。',
              '背包放不下的进物流清单里同种物品的格子，再放不下就掉在地上。掉在地上的不会消失（黑雾掉的会），靠近点它就能捡回来。',
              '储物仓、物流站里东西多，拆之前会弹窗问你。建议拆之前先腾出背包。',
            ],
          },
          {
            id: 'upgrade-in-place',
            q: '建筑能直接升级吗？',
            a: [
              '能，不用拆。建造菜单里打开「升级模式」，点一下就原地换成高一级，配方和连线都留着。',
              '能升级的有：传送带、分拣器、制造台、熔炉、化工厂、矩阵研究站。采矿机、储物仓、物流站不行。',
              '每升一个要从身上拿 1 个新建筑，换下来的旧建筑回到背包。',
              '能框选整片升级；传送带按住 Shift 能一次升整条。',
            ],
          },
          {
            id: 'foundation',
            q: '地基有什么用？',
            a: [
              '地基把地面整平。在水上或低洼地建东西要先铺地基；研究「钢材冶炼」后，风力涡轮机和全息信标不铺也能建在水上。',
              '陆地上不铺也能建，建筑会自己把高出来的地削平，削下来的沙土给你。',
              '地基还能刷颜色、带装饰；地形能还原，用掉的地基退回来。',
              '建议：往水上或低地扩建时才需要铺，想好看再铺。',
            ],
          },
          {
            id: 'mecha-fuel',
            key: '12 倍',
            q: '机甲烧什么燃料最好？',
            a: [
              '燃料越好，机甲回核心能量越快。按煤是 1 倍：',
              {
                head: ['燃料', '回能量（倍）'],
                rows: [
                  ['煤矿', '1'],
                  ['能量碎片', '1.2'],
                  ['可燃冰', '1.4'],
                  ['高能石墨', '1.5'],
                  ['氢', '2'],
                  ['满的蓄电器', '2'],
                  ['增产剂 Mk.III', '2.5'],
                  ['氢燃料棒', '3'],
                  ['晶石爆破单元', '3'],
                  ['氘核燃料棒', '4'],
                  ['反物质燃料棒', '6'],
                  ['奇异湮灭燃料棒', '12'],
                ],
              },
              '木材、植物燃料、有机晶体、金刚石、石墨烯、碳纳米管不到 1 倍，比煤还慢。',
              '满的蓄电器用完退回一个空蓄电器。烧能量碎片时手动制造还快 1.5 倍。燃料喷了增产剂再快一些。',
            ],
          },
          {
            id: 'darkfog-defense',
            q: '黑雾打来了先怎么防？',
            a: [
              '高斯机枪塔用子弹，能直接盖在传送带上，用带子串起一排塔供弹。高频激光塔不用弹药，但很耗电。',
              '战场分析基站会派战斗无人机守家；研究「自动标记重建」后，还会自动重建被毁的建筑。',
              '行星护盾发生器只挡从太空打来的伤害。打太空目标用导弹防御塔、磁化电浆炮。',
              '建议：开局在靠近黑雾基地的一侧摆几座高斯机枪塔、用带子送弹，早点放战场分析基站。信号塔会让附近黑雾造兵更快，想清楚再放。',
            ],
          },
          {
            id: 'mecha-destroyed',
            q: '机甲被打坏了怎么办？',
            a: [
              '可以读档，也可以花元数据二选一：「重新部署」回到初始星球，身上的东西都扔在原地；「原地重组」就地复活，东西都留着，花双倍。',
              '第一次复活要 6 个电磁矩阵的元数据（原地重组 12 个），之后越来越贵。',
              '元数据不够，可以「以沙盒模式继续」，但这个存档以后拿不到元数据和成就。',
            ],
          },
          {
            id: 'station-slot-modes',
            q: '供应、需求、仓储是什么意思？',
            a: [
              '「供应」：别的站可以从这里运走。「需求」：从别的站运进来，运到滑条设的上限。「仓储」：运输机、运输船都不碰，只当仓库。',
              '星际站每格有两套：本地一套管运输机，星际一套管运输船，互不影响。比如「星际需求 + 本地供应」，就是船运进来、运输机再分到本星球。',
              '传送带不管这三种设置：哪一格没满都能往里送，哪一格都能往外出。',
            ],
          },
          {
            id: 'fly-to-planet',
            q: '怎么飞到别的星球？',
            a: [
              '「驱动引擎」1 级能低空飞行，2 级能进太空。',
              '起飞后往上爬，到约 50 米高、有一定速度就进入航行。用准心对准一颗行星就会去降落。',
              '航行时加速、减速、转弯才耗核心能量，匀速不耗。燃料越好回能量越快：氢燃料棒 3 倍，氘核燃料棒 4 倍，反物质燃料棒 6 倍。',
              '建议：起飞前把燃料装满，打开「自动补充燃料」。',
            ],
          },
          {
            id: 'interstellar-flight',
            key: '1 个翘曲器 / 次',
            q: '机甲怎么去别的星系？',
            a: [
              '要「驱动引擎」4 级才能开曲速，5 级起曲速更快。',
              '在星图里选目标设「导航」，太空里会有箭头指路。游戏没有自动驾驶，要自己飞。',
              '先飞离星球，离地面远一点才能开曲速。每开一次用 1 个空间翘曲器，机甲的翘曲器格最多放 20 个，开「自动补充」会从背包补。',
              '开曲速和曲速飞行都很耗核心能量，核心快耗空时会自动退出，起飞前把燃料装满。',
              '离恒星太近、离行星太近时曲速会变慢；正对着行星飞到近处会自动退出曲速。',
              '星图上会显示到目标大约要飞多久。',
            ],
          },
          {
            id: 'mecha-warp-energy',
            key: '16 MJ × AU',
            q: '驱动引擎升级后，为什么开不了曲速？',
            a: [
              '开曲速时，核心能量要够：最高曲速每秒 1 AU，就要 16 MJ。不够就提示「机体能量不足，无法开启曲速」。',
              '每秒 12 AU 要 192 MJ。驱动引擎每升一级曲速加 3 AU，门槛就加 48 MJ；满级 300 AU 要 4.8 GJ。',
              '驱动引擎 4 级要先研究机甲核心 4 级（1.6 GJ），所以刚能开曲速时能量很够。',
              '只升驱动引擎、机甲核心没跟上，就会开不了：核心 4 级时，驱动引擎 34 级起充满也不够；核心 5 级时，67 级起不够。满级要核心 6 级。',
              '核心没充满也可能低于门槛。曲速中一直耗能：每秒 12 AU 约 38 MW，300 AU 约 960 MW。',
            ],
          },
          {
            id: 'sorter-disconnect-on-load',
            q: '读档后分拣器显示红色断开，怎么查是哪一头断了？',
            a: [
              '点开分拣器看状态。即使供电正常，分拣器也可能找不到取货或放货的目标。',
              '「输入端失效」看取货那头，「输出端失效」看放货那头。「连接失效」表示两头都断了。',
              '比如从传送带往制造台送料，输入端是传送带，输出端是制造台。从制造台往外取货时，正好反过来。',
              '读档时游戏会核对分拣器两端的连接记录。整排都断了，先看几台是否报同一端失效，再检查那一侧的传送带或建筑。',
            ],
          },
          {
            id: 'delivery-package-stack',
            key: '2 ~ 10 组',
            q: '物流清单一格能放多少个？',
            a: [
              '物流清单在背包旁边，研究「配送物流系统」后才有。它一格能放好几组，比背包一格多：刚有时一格 2 组，铁块一组 100 个，一格就是 200 个。',
              '「机舱容量」升到几级，一格放几组：',
              {
                head: ['机舱容量', '一格几组'],
                rows: [
                  ['开局到 2 级', '2'],
                  ['3 级', '4'],
                  ['4 级', '6'],
                  ['5 级', '8'],
                  ['6 级', '10'],
                ],
              },
              '机舱容量每级都加背包格子，3~6 级还让物流清单一格多放 2 组。升到 6 级一格 10 组，铁块 1000 个。',
              '格子数：「配送物流系统」给 1 列，机舱容量 4 级、7 级各多 1 列，最多 3 列；行数和背包一样多。',
            ],
          },
          {
            id: 'mecha-upgrades',
            key: '5 光年/秒',
            q: '机甲升级后能跑多快、存多少能量？',
            a: [
              '走路：开局每秒 6 米，「机械骨骼」8 级升满 16 米。',
              '航行：最高每秒 1000 米，「驱动引擎」3 级 2000 米。',
              '曲速：驱动引擎 4 级能开，最高每秒 12 AU；5 级起每级加 3 AU，最高 100 级，300 AU，也就是每秒 5 光年。',
              '核心能量看「机甲核心」：',
              {
                head: ['机甲核心', '核心能量（MJ）'],
                rows: [
                  ['开局', '120'],
                  ['1 级', '200'],
                  ['2 级', '400'],
                  ['3 级', '800'],
                  ['4 级', '1600'],
                  ['5 级', '3200'],
                ],
              },
              '6 级起每级再加 2.4 GJ。',
              '烧燃料回能量：开局每秒 800 kW（再乘燃料倍数），「能量回路」4 级 1.6 MW，5 级 2.4 MW，之后每级加 1 MW。',
            ],
          },
          {
            id: 'mecha-replace-fuel',
            q: '机甲提前换燃料，没烧完的能量去哪了？',
            a: [
              '点「清除残余进度」，正在烧的那根燃料棒剩下的能量就没了。已经充进机甲核心的能量会保留。',
              '只把新燃料放进燃料仓，当前这根会继续烧。空手时，如果下一份燃料和当前的种类或喷涂等级不同，才会显示清除按钮。',
              '如果正在用满的蓄电器，提前清除也会退回一个空蓄电器，剩余电量不会退。',
            ],
          },
          {
            id: 'foundation-sand',
            key: '10 万',
            q: '铺地基、填黑雾基地的坑要多少沙土？',
            a: [
              '看高度差：削高地退沙土，填低地花沙土。同样的高度差，退的是花的 2 倍。',
              '高度差越大，四周跟着整平的一圈越宽。所以在水上、深坑里铺地基特别费沙土。',
              '填黑雾地面基地留下的坑（地核钻井）：先要 10 万沙土，再加周围一圈整平的。要多少，「填补地核钻井」按钮的提示里写着。',
              '地基喷了增产剂能省沙土：全用喷 Mk.III 的，花的沙土只要 80%，填坑只要 8 万。',
              '还原地形不打折。用掉的地基会退回来，但不带增产剂。',
            ],
          },
        ],
      },
      {
        id: 'why-stopped',
        title: '为什么不工作',
        pageTitle: '戴森球计划为什么不工作：蓝图灰了、工厂停了、研究站不动',
        pageDescription: '蓝图是灰的，工厂停了，研究站不动，运输机、运输船不送货，弹射器不发射，一条条查原因。',
        items: [
          {
            id: 'factory-status',
            key: '100 / 10 / 20',
            q: '工厂为什么停了？',
            a: [
              '「缺少原材料」：有一种原料不够一次用。',
              '「产物堆积」：做好的没人拿走。熔炉存到 100 个就停，制造台存到 10 次的产量，化工厂、原油精炼厂、粒子对撞机存到 20 次。',
              '有几个产物的配方，任何一种存满整台就停。比如等离子精炼的氢没人拿，精炼厂就停了。',
              '「电力不足」时按比例变慢，供电不到 10% 就完全停。',
            ],
          },
          {
            id: 'lab-idle',
            q: '研究站为什么不动？',
            a: [
              '研究站要切到研究模式。所有研究站一起研究队列最前面那一项，不能各选各的。',
              '显示「等待科技」：队列空了、暂停了，或者队首科技的前置还没研究。',
              '显示「矩阵不足」：这项科技要的矩阵少了任何一种。每种矩阵一台最多存 10 个。',
              '供电不到 10% 就停。',
            ],
          },
          {
            id: 'bp-grey',
            q: '蓝图为什么是灰的？',
            a: [
              '建造栏里的蓝图按钮是灰的：还没研究「批量建造」。',
              '蓝图里的建筑或地基太多，超过「批量建造」的上限，整张标红贴不了。批量建造升级会放宽，最后两级不再限制。',
              '气态巨星上用不了蓝图。',
              '单个建筑标红：和别的东西撞了；研究站、储物仓叠得太高（要升「垂直建造」）；没研究「超级磁场发生器」时带子太陡；采矿机范围内没矿或混了两种矿；轨道采集器不在赤道。',
              '游戏不查蓝图里的建筑解没解锁。[缺少的建筑会先放成虚影](blueprint-code/#bp-without-items)。',
            ],
          },
          {
            id: 'drone-delivery',
            q: '物流运输机为什么不送货？',
            a: [
              '两座站要在同一颗星上，同一种东西一边设「本地供应」、一边设「本地需求」。「仓储」不配对。',
              '派机的站要有空闲运输机，还要有电：每趟 0.8 MJ，再加距离每米 40 kJ。',
              '供应方的存货要超过「（运输机载量 − 1）× 起送量」，运输机起送量默认 10%；需求方这一格要还有空位。',
              '距离要在「运输机最远路程」以内，默认是整颗星。',
            ],
          },
          {
            id: 'ship-not-leaving',
            q: '运输船为什么不起飞？',
            a: [
              '两边都要是星际站、在不同星球上，同一种东西一边设「星际供应」、一边设「星际需求」。',
              '供应站可用的货要达到起送量。默认 100%，通常要够装满一船。如果这一格的储存上限更低，达到上限就够了。',
              '站里要有空闲的船和足够的电，距离要在「运输船最远路程」以内。',
              '默认设置下，航程达到 12 AU 时，要先解锁运输船曲速，派船的站里还得有至少 2 个翘曲器。',
              '配对模式设成「自检配对」或「专属配对」时，没设配对的任务不派船。',
            ],
          },
          {
            id: 'construction-drones',
            q: '建设无人机为什么建得慢？',
            a: [
              '同时飞几架看「通讯控制」科技，飞多快看「无人机引擎」科技。',
              '无人机飞行要耗机甲核心的能量，能量不够就慢，用完就停。',
              '机甲在飞行时（速度超过 20 m/s）不派新的无人机；离开这颗星球，没建完的无人机会收回来。',
            ],
          },
          {
            id: 'launch-not-firing',
            key: '5° ~ 60°',
            q: '弹射器、发射井为什么不发射？',
            a: [
              '电磁轨道弹射器：没选轨道、没有太阳帆、电不够、恒星仰角不在 5°~60° 之间，或者路线被别的行星挡住。',
              '垂直发射井：戴森球上没有还缺结构的节点或框架时，显示「待机 无需求」。只剩壳面没铺时也不打，壳面要的是太阳帆。',
            ],
          },
          {
            id: 'input-buffer',
            key: '3 秒',
            q: '工厂进料口会囤多少原料？',
            a: [
              '每种原料囤够大约 3 秒用的：3 秒能做几次，再多 1 次，最少 2 次。',
              '例子：炼铁块，电弧熔炉囤 4 个铁矿，负熵熔炉囤 10 个。',
              '喷了增产剂选加速，按加快后的速度算，多囤一点；选增产不变。',
              '分拣器一次放下手里一整叠，所以实际会多一点。',
              '研究站研究时，每种矩阵囤 10 个；做矩阵时，每种原料大多囤 6 个。',
            ],
          },
        ],
      },
      {
        id: 'upgrades',
        title: '科技和升级',
        pageTitle: '戴森球计划科技和升级：新手升级、第一批黄糖、只发太阳帆通关',
        pageDescription: '新手先点哪些升级，机甲和工厂各项升级有什么用，科技为什么点不了。再看黄糖运钛、紫糖阶段的曲速运输和只发太阳帆通关。',
        items: [
          {
            id: 'upgrades-first',
            q: '新手先点哪几个升级？',
            a: [
              '批量建造 1 级：有它才能用蓝图。',
              '通讯控制、无人机引擎：建得快，贴蓝图也快。',
              '驱动引擎：2 级才能去别的星球，4 级才能自己跳星系。能量回路、机甲核心：飞行和无人机都耗核心能量。',
              '物流铺开以后再升运输船引擎、运输机舱扩容；矿物利用长期升。',
            ],
          },
          {
            id: 'upgrades-mecha',
            q: '机甲和建造的升级管什么？',
            a: [
              '驱动引擎：1 级低空飞行，2 级去太空，3 级航速更快，4 级曲速，5 级曲速更快。',
              '机甲核心：核心能量上限和耐久。能量回路：回能量更快。机械骨骼：走得更快。机舱容量：背包更大。',
              '通讯控制：建设无人机更多，有几级一趟建更多。无人机引擎：无人机飞得更快。',
              '批量建造：1 级才能用蓝图，后面放宽一张蓝图的建筑数。垂直建造：研究站、储物仓、储液罐叠更高。',
            ],
          },
          {
            id: 'upgrades-factory',
            q: '生产和物流的升级管什么？',
            a: [
              '研究速度：研究站研究更快。矿物利用：采矿扣得更少、采得更快，战斗模式下掉落更多。',
              '运输船引擎：运输机、配送运输机、运输船都变快，4 级运输船能开曲速。运输机舱扩容：一趟运更多，9 级起站每格能存更多。',
              '运输站集装物流：站出货叠几层。集装分拣器那几项：集装分拣器一次拿几个、叠几层。',
              '太阳帆寿命、射线传输效率、太阳帆吸附速度管戴森球；宇宙探索管看矿的范围。',
            ],
          },
          {
            id: 'tech-implicit-prereq',
            q: '升级科技上一级研究完了，下一级为什么还是点不了？',
            a: [
              '是缺「机甲核心」。机甲那几项升级的后几级，都要机甲核心先到某一级。科技树上不画这条连线，但选中这项科技时会有一行「需要 [ … ]」，里面是机甲核心的图标和等级。',
              '机甲核心不用先研究完：先把它排进研究队列，再排这项升级，就能加进去。',
              '各项升级要机甲核心几级：',
              {
                head: ['升级', '要机甲核心几级'],
                rows: [
                  ['机械骨骼', '1~2 级要 1，3~4 级要 2，5 级要 3，6~7 级要 4，8 级要 5'],
                  ['机舱容量', '1~2 级要 1，3~4 级要 2，5 级要 3，6 级要 5'],
                  ['通讯控制', '1~2 级要 1，3 级要 2，4 级要 3，5 级要 4，6 级起要 5'],
                  ['能量回路', '1~5 级各要同级，6 级起要 5'],
                  ['无人机引擎', '1~5 级各要同级，6 级起要 5'],
                  ['批量建造', '1~2 级要 1，3 级要 2，4 级要 3，5 级要 4，6 级要 5'],
                  ['能量护盾', '1 级要「电磁学」，2、3 级各要同级，4 级不要，5 级要 4，6 级起要 5'],
                  ['驱动引擎', '1~4 级各要同级，4 级还要「引力波折射」'],
                ],
              },
              '别的升级也有隐藏前置，比如「研究速度」1 级要先研究「信息矩阵」，「运输船引擎」4 级要驱动引擎 4 级。矩阵不够不挡排队，只是研究不动。',
            ],
          },
          {
            id: 'mecha-research',
            key: '300 kW',
            q: '机甲自己研究科技时，材料从哪扣、多快、耗多少能量？',
            a: [
              '机甲和研究站一起研究队列里当前那项，材料从背包里拿。开关是「手动研究（伊卡洛斯）」里的「消耗背包中的物品」，新档默认开。',
              '研究站正在做矩阵科技时，机甲也会把背包里的矩阵拿去一起研究。它一次拿够这项剩下要的全部；换到别的科技时不退，关掉开关或队列空了才退回背包，背包满了退不下的掉在地上。',
              '速度：开局每秒 60 hash，和一台满电、不喷增产剂的研究站一样；「研究速度」每级也让它多 60。矩阵喷了增产剂，在机甲这里不多出研究量。',
              '耗能：研究时耗核心能量 300 kW。核心能量不够时整个停下，不像研究站那样按比例变慢。',
              '有几项研究站不做，只能靠机甲：开局的电磁学、电磁矩阵、基础制造、自动化冶金、基础物流系统，机甲核心、机械骨骼、机舱容量、能量回路、批量建造、驱动引擎的 1 级，还有黑雾 5 项。这些排在队首时研究站全停，等机甲研究完。',
            ],
          },
          {
            id: 'cosmic-exploration',
            key: '6 光年',
            q: '宇宙探索各级能看到什么？',
            a: [
              '1 级：所在星球的矿；建过工厂的星球也能看。',
              '2 级：所在星系的全部储量。',
              '3 级：机甲所在位置 6 光年内的星系，不是从出生点算。',
              '4 级：全星区。哪一级能看到储量的星系，珍奇也一起显示。',
            ],
          },
          {
            id: 'yellow-before-stations',
            q: '还没解锁星际物流站，做黄糖的钛怎么运回来？',
            a: [
              '第一趟自己飞，用背包装钛块。建议带回 8 格，共 800 个，连造站和造船的钛也够了。',
              '先把「机甲核心」和「驱动引擎」都升到 2 级，就能[飞到别的行星](basics/#fly-to-planet)。把「宇宙探索」升到 2 级，打开星图，在母星系找一颗有钛矿脉的行星。',
              '研究「钛矿冶炼」，带上燃料、发电设备、采矿机和电弧熔炉。在矿星把钛石炼成钛块再装包。2 个钛石出 1 个钛块，两种每格都装 100 个，就地炼能省一半格子。',
              '回家先留出 200 个钛块。用其余 600 个钛块和有机晶体做钛晶石，再把钛晶石和金刚石送进矩阵研究站，做 200 个结构矩阵（黄糖）。',
              '不喷增产剂，「高强度钛合金」要 80 个黄糖，「星际物流系统」要 120 个。把黄糖留给这两项，其他前置科技都不用黄糖。',
              '预留的钛块里，用 80 个造两座行星内物流运输站。另外 120 个炼成钛合金，够把这两座站做成星际物流运输站，再造两艘运输船。',
              '两颗星球各放一站一船。把钛块送进矿星的站，设为「星际供应」。母星的站把钛块设为「星际需求」。',
            ],
          },
          {
            id: 'early-rare-warp',
            q: '还没做出绿糖，怎么从别的星系运回硫酸和有机晶体？',
            a: [
              '黄糖阶段就能研究「引力波折射」，用 1 个引力透镜做 1 个空间翘曲器。到了紫糖阶段，机甲和运输船都能解锁曲速。',
              '把「机甲核心」和「驱动引擎」都升到 4 级，就能[自己开曲速](basics/#interstellar-flight)。每开一次用 1 个翘曲器，记得留够回程的。',
              '在硫酸海边放抽水站，在有机晶体矿脉上放采矿机。就地供电，用传送带把产物送进当地的星际物流运输站，设成「星际供应」。',
              '把「运输船引擎」升到 4 级。在母星的星际物流运输站把需要的货物设成「星际需求」，接电，放入运输船和翘曲器。默认设置下，派船的站每趟要备好 2 个翘曲器。',
              '运回来的硫酸能直接做石墨烯和钛合金，有机晶体能直接做钛晶石。等绿糖量产了，再换成 1 个绿糖做 8 个翘曲器。',
            ],
          },
          {
            id: 'swarm-finish',
            q: '只发太阳帆，不造火箭，怎么通关？',
            a: [
              '研究完「任务完成 !」就通关。戴森云能给射线接收站供能，发电量没有通关门槛。「垂直发射井」和「戴森球应力系统」都可以跳过。',
              '蓝糖、红糖阶段，先研究「光子变频」和「超级磁场发生器」，再点「太阳帆轨道系统」。给电磁轨道弹射器选好轨道，持续发射太阳帆，补上到期消失的那批。',
              '在发射太阳帆的星系建射线接收站。做出绿糖后，依次研究「行星电离层利用」和「狄拉克逆变机制」，就能把接收站切到「光子生成」。不装引力透镜也能出临界光子。',
              '别跳过「高强度轻质结构」。它解锁的框架材料，造一台微型粒子对撞机就要 20 个。',
              '给对撞机选「质能储存」，送入临界光子。反物质和氢都要运走，氢堆满了也会停产。',
              '研究「宇宙矩阵」后，把反物质和蓝、红、黄、紫、绿五种矩阵送进矩阵研究站，做成白糖。用白糖研究「任务完成 !」，不喷增产剂要 4000 个。',
            ],
          },
          {
            id: 'mecha-shield-full-energy',
            q: '机甲护盾完全充满需要多少能量？',
            a: [
              '护盾充能会把核心能量转进护盾。从空充满，累计消耗的核心能量等于该级的护盾容量。',
              '不同等级护盾从空充满的耗能：',
              {
                show: 'table',
                head: ['能量护盾等级', '充满耗能（MJ）'],
                rows: [
                  ['1 级', '100'],
                  ['2 级', '300'],
                  ['3 级', '500'],
                  ['4 级', '700'],
                  ['5 级', '1000'],
                  [],
                  ['6 级', '1500'],
                  ['10 级', '3500'],
                  ['20 级', '8500'],
                  ['25 级', '11000'],
                  ['26 级', '11500'],
                ],
              },
              '6 级起，每升一级，充满需要的能量增加 500 MJ；26 级以后也一样。',
            ],
          },
          {
            id: 'infinite-tech-matrix-cost',
            key: '研究速度 +8000/级',
            q: '无限级的升级科技，越往后要多少宇宙矩阵？',
            a: [
              '无限级的升级只要宇宙矩阵，最高 10000 级。升到第 10 级、第 20 级那一级要几个：',
              {
                head: ['科技', '10 级（万个）', '20 级（万个）'],
                rows: [
                  ['每级多一样多'],
                  ['射线传输效率', '0.6', '2.6'],
                  ['矿物利用', '2', '6'],
                  ['研究速度', '5.6', '13.6'],
                  ['越往后涨得越快'],
                  ['机甲核心', '1.5', '12'],
                  ['结构强化', '2', '13.5'],
                  ['运输船引擎', '3.2', '39.2'],
                  ['动能武器伤害', '6', '48'],
                  ['爆破武器伤害', '6', '48'],
                  ['能量回路', '6', '48'],
                  ['能量武器伤害', '15', '135'],
                  ['战斗无人机伤害', '21.4', '153.4'],
                ],
              },
              '射线传输效率、矿物利用、研究速度每级多 2000、4000、8000 个；别的按级数的平方涨。能量护盾 26 级起才无限，26 级就要 46.2 万。矩阵喷了增产剂会少用一些。',
            ],
          },
          {
            id: 'tech-buyout-cost',
            q: '用元数据买一项科技要花多少？研究了一半再买会便宜吗？',
            a: [
              '按矩阵一个换一个：这项还差多少个矩阵，就花多少个同种矩阵的元数据，研究了一半再买只付剩下的一半。比如「高效电浆控制」要 50 个电磁矩阵，买它花 50 个电磁矩阵的元数据，研究到一半再买是 25 个。',
              '开局那几项交物品的科技是定价，只收电磁矩阵的元数据：',
              {
                head: ['科技', '电磁矩阵元数据'],
                rows: [
                  ['开局科技'],
                  ['电磁学', '10'],
                  ['电磁矩阵', '40'],
                  ['基础制造', '40'],
                  ['自动化冶金', '40'],
                  ['基础物流系统', '40'],
                  ['升级 1 级'],
                  ['机甲核心', '20'],
                  ['机械骨骼', '100'],
                  ['机舱容量', '100'],
                  ['批量建造', '100'],
                  ['能量回路', '200'],
                  ['驱动引擎', '200'],
                ],
              },
              '定价的这几项研究了一部分再买，按比例少付，但差一点也至少要 1 个。',
              '正在研究的那一项没有买断按钮，要先从队列里取消（已研究的进度还在）；研究队列排满时也不显示。前置科技要先研究完，排在队列里不算。黑雾那 5 项不能买。',
              '只能用别的星区地址攒的元数据，本星区产的不能用。买过一次，这个存档有 7 个成就拿不到（见[「元数据和成就」一组](achievements/)）。',
            ],
          },
        ],
      },
      {
        id: 'power',
        title: '供电',
        pageTitle: '戴森球计划供电：电力感应塔供多远、发电量、燃料能量、工厂耗电',
        pageDescription: '电力感应塔和配电站供多远，各种发电建筑发多少电，各种燃料一个能发多少，各种工厂耗多少电。',
        items: [
          {
            id: 'power-range',
            key: '8 / 21 格',
            q: '电力感应塔、配电站供多远？',
            a: [
              '看建筑的中心点在不在供电范围里，不是看建筑边上碰没碰到。电力感应塔供到中心离它约 8 格的建筑，卫星配电站约 21 格（官方写的是 10 米、26 米）。两座电力感应塔中心隔 17 格还连得上，隔 18 格就断了（官方 22 米）。',
              '电力感应塔能塞进同一排两台制造台中间 1 格宽的缝里，Mk.I 到重组式制造台都行。',
            ],
          },
          {
            id: 'wireless-power-use',
            q: '无线输电塔怎么用？能给工厂供电吗？',
            a: [
              '无线输电塔主要用来远距离输电和给机甲充电。它也能给工厂供电，但范围很小，面板上标的供电半径只有 6 米。',
              '面板上的「连接长度」45 米，指的是两座无线输电塔之间能隔多远。塔本身不发电，建在能连上已有电网的地方就会自动接线。',
              '比如矿区离基地很远，沿途用无线输电塔把电送过去，到了矿区再用电力感应塔给采矿机供电。电线从工厂上面经过，工厂也得在某座塔的供电范围内才能用电。',
              '机甲缺电时，站到通电的塔旁就会自动充电。几座塔可以一起充。站得太靠边、电网供电不足，或核心能量超过 90% 时，充电都会变慢。',
            ],
          },
          {
            id: 'generator-output',
            key: '72 MW',
            q: '各种发电建筑发多少电？',
            a: [
              '满功率时每台发多少：',
              {
                head: ['发电建筑', '每台（MW）'],
                rows: [
                  ['风力涡轮机', '0.3'],
                  ['太阳能板', '0.36'],
                  ['火力发电厂', '2.16'],
                  ['微型聚变发电站', '15'],
                  ['人造恒星', '72'],
                  ['人造恒星烧奇异湮灭燃料棒', '144'],
                ],
              },
              '风力涡轮机还要乘星球的「风能利用率」，太阳能板乘「光能利用率」。',
              '燃料喷了增产剂还能再多发，见[增产剂那组](spray/)。',
              '[地热发电站的发电量](power/#geothermal-placement)取决于位置。熔岩上 0.1~1.3 倍，黑雾基地的坑上 3~6 倍。',
            ],
          },
          {
            id: 'geothermal-placement',
            key: '1.3 / 6 倍',
            q: '地热发电站能放哪？放哪发电最多？',
            a: [
              '只有两种地方能放：熔岩星球的岩浆上，和黑雾地面基地被打掉后留下的坑（地核钻井）上。别处会提示「需要建在熔岩上」。',
              '熔岩上：发电是基础的 0.1~1.3 倍。周围越低洼越多；旁边有高地、铺了地基会变少。附近有黑雾建筑也会变少，贴着它就不发电。',
              '坑上：3~6 倍，基地等级越高越多，30 级的坑是 6 倍。哪种星球都能放，一个坑只放一座。',
              '放坑上之前，这个基地剩下的黑雾建筑和单位要清光。放上去就算填了坑，基地不会再长回来。',
              '摆的时候看鼠标旁的「地热：xx%」，就是这个倍数，挑数大的地方放。两座之间至少隔 12 米。',
            ],
          },
          {
            id: 'building-power',
            key: '12 MW',
            q: '各种工厂耗多少电？',
            a: [
              '干活时每台耗电：',
              {
                head: ['建筑', '耗电（MW）'],
                rows: [
                  ['制造台'],
                  ['制造台 Mk.I', '0.27'],
                  ['制造台 Mk.II', '0.54'],
                  ['制造台 Mk.III', '1.08'],
                  ['重组式制造台', '2.7'],
                  ['熔炉'],
                  ['电弧熔炉', '0.36'],
                  ['位面熔炉', '1.44'],
                  ['负熵熔炉', '2.88'],
                  ['化工、炼油'],
                  ['化工厂', '0.72'],
                  ['量子化工厂', '2.16'],
                  ['原油精炼厂', '0.96'],
                  ['分馏塔', '0.72'],
                  ['采矿、抽水'],
                  ['采矿机', '0.42'],
                  ['大型采矿机', '2.94'],
                  ['原油萃取站', '0.84'],
                  ['抽水站', '0.3'],
                  ['研究站、对撞机'],
                  ['矩阵研究站', '0.48'],
                  ['自演化研究站', '1.92'],
                  ['微型粒子对撞机', '12'],
                ],
              },
              '大型采矿机是开采速度 100% 时的数，分馏塔是基础工作功率。分馏塔处理集装氢时耗电更高。闲着时耗电少得多；喷了增产剂还要多耗电。',
            ],
          },
          {
            id: 'thermal-power',
            key: '2.16 MW',
            q: '好燃料能多发电吗？',
            a: ['不能。一台火力发电厂的功率是固定的，燃料只决定能烧多久；物品说明里的「发电加成」只对机甲有用。只有燃料本身喷了增产剂，发电功率才会提高（Mk.III 加 25%）。'],
          },
          {
            id: 'thermal-fuel-chain',
            q: '火电厂串联喂燃料，为什么前面有煤，后面却拿不到？',
            a: [
              '分拣器可以从前一台火力发电厂取燃料，送给后一台，但前一台会留住最后 5 个燃料，不给分拣器取走。',
              '前一台存着 5 个或更少时，即使看起来还有煤，后一台也拿不到；补到超过 5 个，才能继续往后传。',
              '前一台自己发电仍会烧掉这些燃料。保留 5 个只是限制分拣器取货，不是留着永远不烧。',
              '所以一长串火电厂刚启动时，后面的会晚拿到煤。想让各台直接得到补给，可以用传送带经过每一台，各自用分拣器取燃料。',
            ],
          },
          {
            id: 'fuel-burns-with-surplus',
            key: '按比例',
            q: '风、光的电够用时，火电还烧燃料吗？',
            a: [
              '风、光和火电一起供电时会烧。它们按同一个比例出力，不会先用风、光，不够了才用火电。',
              '这些发电建筑此刻能发的电用掉一半，就都出一半力：风力涡轮机、太阳能板、火力发电厂都一样。',
              '例：风机加太阳能板此刻能发 3 MW，一台火力发电厂 2.16 MW，用电约 2.6 MW。火电出一半力，烧的燃料是满功率时的一半，不是 0。',
              '燃料按实际发出的电扣，出力低就烧得慢。微型聚变发电站、人造恒星也一样。',
              '蓄电器没充满时，多出来的电先去充电，火电这时也跟着多烧。',
              '这些发电建筑之间没有优先开关。但放电模式的能量枢纽会先供电，满足全网需求时火电就不再烧；同网蓄电器充电也算需求。',
            ],
          },
          {
            id: 'fuel-values',
            key: '2.7 MJ',
            q: '各种燃料一个能发多少电？',
            a: [
              '每一个燃料的能量：',
              {
                head: ['燃料', '一个的能量（MJ）'],
                rows: [
                  ['化学燃料'],
                  ['植物燃料', '0.5'],
                  ['木材', '1.5'],
                  ['有机晶体', '1.8'],
                  ['煤矿', '2.7'],
                  ['能量碎片', '3.6'],
                  ['原油', '4.05'],
                  ['精炼油', '4.5'],
                  ['可燃冰', '4.8'],
                  ['高能石墨', '6.75'],
                  ['氢、重氢', '9'],
                  ['燃料棒'],
                  ['氢燃料棒', '54'],
                  ['氘核燃料棒', '600'],
                  ['反物质燃料棒', '7200'],
                  ['奇异湮灭燃料棒', '72000'],
                ],
              },
              '一台火力发电厂每分钟烧：煤 60 个，精炼油 36 个，可燃冰约 34 个，氢 18 个，氢燃料棒 3 个。',
              '火力发电厂能烧上面所有化学燃料（含氢燃料棒），微型聚变发电站只烧氘核燃料棒，人造恒星只烧反物质和奇异湮灭燃料棒。',
            ],
          },
          {
            id: 'wind-spacing',
            key: '10.5 m',
            q: '风机最近能挨多近？',
            a: [
              '两台风力涡轮机中心至少隔 10.5 米，约 8.4 格；贴蓝图、手放都查。',
              '两座地热发电站至少隔 12 米。别的电线杆、发电设施之间至少 3.5 米。',
              '每台风力涡轮机 300 kW，再乘星球的风能利用率。',
            ],
          },
          {
            id: 'wind-turbine-on-water',
            q: '风力涡轮机要研究什么才能建在水上？',
            a: [
              '研究「钢材冶炼」。之后风力涡轮机不用铺地基，能直接放在水面上，全息信标也一样。点开这项科技，说明里写着「风力涡轮机可建造在水上」。',
              '没研究时放到水上会报「需要地基支撑」，要先铺地基。',
              '钢材冶炼紧跟在「自动化冶金」后面，要 120 个电磁矩阵，开局不久就能点。',
              '科技树里另有一项叫「全息信标」的科技，它只给全息信标这件东西，不管上水。',
              '别的建筑没有科技能让它上水。',
            ],
          },
          {
            id: 'generators-as-poles',
            q: '发电建筑能当电线杆用吗？',
            a: [
              '能，它们自己连进电网。连多远、给多大范围供电：',
              {
                head: ['建筑', '连接（米）', '供电（米）'],
                rows: [
                  ['火力发电厂', '11.75', '4.5'],
                  ['微型聚变发电站', '11.75', '4.5'],
                  ['人造恒星', '15', '5'],
                  ['能量枢纽', '15.5', '7'],
                  ['风力涡轮机', '16.5', '7.7'],
                ],
              },
              '太阳能板、蓄电器也能连网，但不给别的建筑供电。',
            ],
          },
          {
            id: 'luminosity',
            key: '360 kW × %',
            q: '光度和光能利用率有什么区别？',
            a: [
              '「光能利用率」写在星球信息里，管太阳能板：每块 360 kW 乘它。离恒星越近越高。',
              '太阳能板在向阳面的大部分地方都能发满。靠近昼夜交界线时功率才开始下降，越过交界线后还能发一段。沿赤道铺满一圈，通常能发到满功率的 55% 左右。',
              '「光度」写在恒星信息里，管戴森球：太阳帆、节点、框架、壳面发的电都乘它。光度高的恒星适合造戴森球。',
              '光度高，同样多的太阳帆能供更多射线接收站。每座接收站的[光子产量上限](dyson/#home-star-white)一样。',
              '光度点开任何恒星都能看到，不用研究科技。黑雾巢穴里的光能接收站会吸走一点戴森球的电，没有接收站的巢穴不吸。',
            ],
          },
          {
            id: 'energy-exchanger',
            key: '54 MW',
            q: '能量枢纽一台能放多少电？',
            a: [
              '蓄电器没喷增产剂时，放电、充电都是每台 54 MW；喷过的还能更快。',
              '一个满的蓄电器存 540 MJ。按未喷涂的满功率放电，每台每分钟进 6 个满的、出 6 个空的。满的蓄电器能拆下来带走，换个地方再放电。',
              '四面各一个口，哪个进、哪个出都行。网上流传的 45 MW 是旧版的数。',
            ],
          },
          {
            id: 'artificial-star-fuel',
            q: '人造恒星用电少时省燃料吗？',
            a: [
              '省。烧燃料按实际发出的电算，不按满功率算。',
            ],
          },
          {
            "id": "fractionator-power",
            "q": "分馏塔为什么会比标的 0.72 MW 更耗电？",
            "a": [
              "0.72 MW 是基础工作功率。氢叠得越多、塔内进料越足，处理得越快，耗电也越高；增产剂还会进一步提高耗电。",
              "持续满负荷处理氢时，单台分馏塔的耗电：",
              {
                "head": [
                  "氢的集装层数",
                  "不喷（MW）",
                  "喷 Mk.III（MW）"
                ],
                "rows": [
                  [
                    "一层",
                    "0.72",
                    "1.8"
                  ],
                  [
                    "二层",
                    "1.8",
                    "4.5"
                  ],
                  [
                    "三层",
                    "2.88",
                    "7.2"
                  ],
                  [
                    "四层",
                    "3.96",
                    "9.9"
                  ]
                ]
              },
              "这些数要在进料充足、供电充足、出口畅通时才会达到。只把带上的氢叠高，进料却跟不上，耗电不会一直到表里的数。",
              "给四层氢喷 Mk.III 的产线配电，要按每台最高 9.9 MW 留足供电，别只照建筑说明里的 0.72 MW。"
            ]
          },
        ],
      },
      {
        id: 'belts',
        title: '传送带、分拣器和集装',
        pageTitle: '戴森球计划传送带和分拣器：运力、过建筑、集装分拣器叠几层',
        pageDescription: '一条传送带运多少，能不能从建筑头顶过，分拣器越长越慢吗，集装分拣器和集装机怎么叠、怎么拆，四向分流器怎么分、怎么过滤。',
        items: [
          {
            id: 'belt-pickup',
            q: '怎么把传送带上的东西拿进背包？能一直拿吗？',
            a: [
              '先把手里的东西放回背包。靠近传送带，鼠标指向有货的那一节，按住 Ctrl 再按住鼠标左键。货物经过这里就会进背包，松开就停。',
              '也可以左键点击传送带，打开面板。按住面板里显示货物的格子，就能连续拿。',
              '手里拿着东西时，同样的操作会把东西放到带上。',
              '用 Ctrl 快捷取货时，一叠货要能整个装进背包才会拿走。比如带上叠了 4 个，背包只装得下 3 个，这一叠就会留在带上。',
              '从面板拿货时，背包和物流清单都装不下的部分会掉在地上。',
            ],
          },
          {
            id: 'belt-throughput',
            key: '7200/分',
            q: '一条传送带最多能运多少？',
            a: [
              '满带时每分钟运多少个：',
              {
                head: ['传送带', '不叠（个/分）', '叠 4 层（个/分）'],
                rows: [
                  ['传送带', '360', '1440'],
                  ['高速传送带', '720', '2880'],
                  ['极速传送带', '1800', '7200'],
                ],
              },
              '货物最多叠 4 层。叠层要靠集装分拣器、自动集装机或物流站出货；分拣器、高速分拣器、极速分拣器放到带上的都不叠。',
            ],
          },
          {
            id: 'sorter-length',
            key: '360 / 180 / 120',
            q: '分拣器越长越慢吗？',
            a: [
              '是。分拣器能跨 1~3 格，越长来回一趟越久。每分钟来回几趟：',
              {
                show: 'table',
                head: ['分拣器', '长 1 格', '长 2 格', '长 3 格'],
                rows: [
                  ['分拣器', '90', '45', '30'],
                  ['高速分拣器', '180', '90', '60'],
                  ['极速分拣器', '360', '180', '120'],
                ],
              },
              '一趟送几个，看从哪取：从工厂取，一趟 1 个；从传送带取，一趟拿走整个货物，叠了 4 层就是 4 个。所以给工厂喂料的带子先叠好层，同一根分拣器能多送几倍。',
              '集装分拣器一趟能拿好几个，另算，见「集装分拣器每分钟送多少？」。',
            ],
          },
          {
            id: 'belt-over-buildings',
            key: '2 ~ 5.5 层',
            q: '传送带能从建筑头顶过吗？',
            a: [
              '能。蓝图里抬高的传送带可以从这些建筑头顶过，带子至少抬到第几层：',
              {
                head: ['建筑', '最低几层'],
                rows: [
                  ['小型储物仓', '2'],
                  ['自动集装机', '2'],
                  ['电弧熔炉', '3'],
                  ['单层矩阵研究站', '3'],
                  ['制造台 Mk.III', '约 3.6'],
                  ['电力感应塔', '4.5'],
                  ['化工厂', '5'],
                  ['卫星配电站', '5.5'],
                ],
              },
              '传送带也能从分拣器上方过。',
            ],
          },
          {
            id: 'belt-same-direction',
            q: '首尾相接的带子会自动连上吗？',
            a: [
              '不会。首尾相接、方向相同的两段带，贴下去还是两段，料不会从前一段流到后一段。要在蓝图里把它们写成连着的。',
            ],
          },
          {
            id: 'splitter-even',
            key: '轮流',
            q: '四向分流器每个口分到的一样多吗？',
            a: [
              '一样多。分流器把进来的货物一个一个轮流分给各个出口：一条满的极速传送带分成两条，每条每秒 15 个货物；分成三条，每条 10 个。一个货物叠了几层都算一个。',
              '哪个出口堵了就跳过它，别的出口照样轮流，它一有空先补给它。出口全堵了，进口那条带跟着停。',
              '分流器不会比带子慢，叠 4 层的满带也全过得去。',
            ],
          },
          {
            id: 'splitter-filter',
            q: '四向分流器的过滤怎么用？',
            a: [
              '过滤要先设优先。打开分流器，左键点一个接口的圈，它就成了优先进口或优先出口，右键取消。最多一个优先进口、一个优先出口。',
              '优先出口：货先给它，它收得下就全给它；它堵了，货才分给别的出口。优先进口：它的货先走，别的进口只能用剩下的空。',
              '过滤只能设在优先出口上：再点它的圈，选一种物品。设好以后，选中的那种只走过滤口；别的货只走其它出口，在其它出口之间轮流。',
              '过滤口满了不会溢出到别的口：选中的货停在进口那条带的末端，后面的货不管是什么都一起堵住。其它出口全满时也一样。所以混带分货时，每个出口的带子都要能一直流走。',
              '分流器顶上可以叠储物仓。出口都满时货进仓，出口有空再从仓里拿出来，等于一个缓冲；设了过滤时只有选中的那种会进仓。只接进口就是把带上的货装进仓，只接出口就是把仓里的东西卸到带上。从仓里出来的货都是一层的。',
            ],
          },
          {
            id: 'traffic-monitor',
            q: '怎么测一条产线每分钟能送出多少成品？',
            fig: {
              steps: [
                ['monitor-rate', '先测一分钟的出货量', '面板右上角的「每分钟流量」为 28.0。'],
                ['monitor-period', '需要提醒时，再设最低供货量', '监测周期为 60.00 秒，目标流量为 29.0 个。'],
                ['monitor-logic', '在供货不足时报警', '监测条件选了「≥」，满足为绿色，不满足为红色。'],
              ],
            },
            a: [
              '本站蓝图的建筑清单里有流速监测器，就已经装在成品带上了。自己搭产线时，把监测器装在成品带上，接通电源。比如一排熔炉共用一条出料带，就装在最后一台熔炉出料口之后、传送带分流之前。装在中间，会漏掉后面几台送出的铁块。',
              '点开监测器，把「监测周期」设为 60 秒，等满一分钟再看右上角的「每分钟流量」。假如下游每分钟要用 30 个铁块，测到 28.0 就说明这一分钟少送了 2 个。测流量不用设警报。',
              '「目标流量」填的是一个监测周期内要通过的数量。周期设为 60 秒时，可以直接填每分钟需要的数量。比如每分钟要 30 个，少送 1 个也能接受，就把目标设为 29 个。',
              '「监测条件」选「≥」，「满足」选绿色，「不满足」选红色。刚才测到的 28 个低于设定的 29 个，读数就会变红。想听到提示，再打开「声音警报」。',
              '如果把周期缩短到 10 秒，目标也要跟着换算。例如每分钟要 30 个，就填每 10 秒 5 个。右上角仍然显示每分钟的流量。',
              '一叠 4 个铁块经过，监测器会计入 4 个。带上混有别的物品时，在「货物过滤」里选铁块，就只统计铁块。',
              '想测这排熔炉满负荷能产多少，先保证铁矿供得上、成品运得走。下游仓库满了，铁块堵在带上，测到的流量也会变低。',
              '想在远处也看出哪条线断了货，可以让[全息信标跟着监测器变色](stations/#beacon-monitor)。',
            ],
          },
          {
            id: 'sorter-power',
            q: '很长的分拣器为什么有时没电？',
            a: ['分拣器的电源插头在它取料的那一头。从带子往工厂送料的分拣器，要带子那头落在电力感应塔或卫星配电站的范围里；从工厂往带子出货的，看工厂那头。长 3 格的分拣器两头差得远，供电要照取料那头放。'],
          },
          {
            id: 'belt-port-height',
            key: '≤ 4 m',
            q: '接物流站的传送带能抬多高？',
            a: ['传送带接建筑的那一节，离建筑中心不能超过 4 米。物流站的站口那一节离站心约 2.24 格，所以它放在 0.5、1、2 层都能接，2.5 层就太远了；站口往外 3 节以内的带子可以在站身范围里抬高。'],
          },
          {
            id: 'piler',
            key: '1 → 2 → 4',
            q: '集装机能叠到 4 层吗？',
            a: [
              '集装机有高、低两头。货从低的那头进、高的那头出，它把后一个货物叠到前一个上：两个一层合成一个两层，两个两层合成一个四层。最多 4 层，多的留在后一个上，比如 2 层加 3 层出来是 4 层加 1 层。',
              '后一个货物要紧跟着前一个到（首尾相接），满带才合得上。一次只合两个，所以一层的满带过一台只变成两层，而且货物之间空出一半；紧接着再放一台基本没用。放的时候前后各留一格直带，不能放在高架的带子上。',
              '集装机本身没有等级，最多叠 4 层是写死的，「运输站集装物流」科技管的只是物流站。没通电时货物原样通过、不叠；电不够时有一部分原样通过。',
            ],
          },
          {
            id: 'piler-split',
            key: '4 → 2 + 2',
            q: '叠好的货怎么拆回一层？',
            a: [
              '把自动集装机反过来用：货从高的那头进、低的那头出，它就从叠改成拆。两头都要接上带子，一进一出才干活。',
              '一台把一个货物拆成两个，层数对半分：4 层拆成 2 + 2，3 层拆成 2 + 1，2 层拆成 1 + 1，1 层的原样过去。增产剂的点数跟着分，不会丢。',
              '一台最多砍一半，所以 4 层要拆成全是 1 层，得串两台。',
              '和叠的时候一样要电：没电时货物整个原样过去、不拆；电不够时有一部分原样过去。满电时跟得上满带。',
            ],
          },
          {
            id: 'pile-sorter-stack',
            key: '4 层',
            q: '集装分拣器往带上能叠几层？',
            a: [
              '看「集装分拣器改良」科技：',
              {
                head: ['科技', '叠几层', '极速传送带每分钟'],
                rows: [
                  ['没研究', '1', '1800'],
                  ['1 级', '2', '3600'],
                  ['3 级', '3', '5400'],
                  ['5 级', '4', '7200'],
                ],
              },
              '它往带上放货时，还会把插入点前后已有的同种货物补到这么多层。',
              '物流站往带上出货叠几层是另一项科技「运输站集装物流」管的，和集装分拣器无关。',
            ],
          },
          {
            id: 'pile-sorter-speed',
            q: '集装分拣器每分钟送多少？',
            a: [
              '常见速度表上的 600、300、150 是按一趟一个算的，实际快得多，还看「集装分拣器改良」研究到几级。',
              '1~5 级还是一趟一趟来回跑，越长越慢。从工厂往极速传送带出货，每分钟约多少个：',
              {
                show: 'table',
                head: ['改良等级', '长 1 格', '长 2 格', '长 3 格'],
                rows: [
                  ['没研究', '800', '480', '343'],
                  ['1 级', '1029', '554', '379'],
                  ['3 级', '1350', '771', '540'],
                  ['5 级', '1600', '960', '686'],
                ],
              },
              '6 级（满级）以后不再来回跑：这头一拿起，那头马上放下，长短一样快，最快每秒 120 个、每分钟 7200 个，正好一条叠 4 层的满极速传送带。游戏里说的是「同时取货和卸货」。',
              '从带子上取料进工厂（带上的货物不叠时），长 1 格每分钟约 900~1000 个，长 3 格约 360~550 个；带上的货物叠几层，就再乘几。带上这种料稀稀拉拉时，取得慢得多。',
            ],
          },
          {
            id: 'pile-sorter-as-piler',
            key: '6 级',
            q: '一根集装分拣器能当集装机用吗？',
            a: [
              '能，要「集装分拣器改良」研究到 6 级。把集装分拣器两头接在同一条带子上，反着放：从下游取，往上游放。',
              '原理：它往带上放货时，会把落点旁边的同种货物补到 4 层。从下游拿走的货被送回上游，补到路过的货物上；手里攒够了它就不再拿，放过去的就都是 4 层了。',
              '6 级时不管哪种带、长 1~3 格，出来的全是 4 层，进多少出多少、不卡带；刚放好时会先吞掉十几个，下游空一小段。5 级还在来回跑，蓝带上只有一部分叠到 4 层。正着放（上游取、下游放）基本不叠。',
              '和自动集装机比：集装机一台只翻一倍，还要满带才合得上。6 级以后一根反着放的集装分拣器就能叠到 4 层，带子稀也行。',
            ],
          },
          {
            id: 'belt-max-height',
            key: '8 ~ 48 层',
            q: '传送带最高能抬到第几层？',
            a: [
              '看「垂直建造」科技，和储物仓、研究站叠几层是同一项。科技说明里只提了储物仓、储液罐和研究站，其实传送带能抬多高也归它管。',
              '各级传送带最高能抬到第几层（贴地那层算 0）：',
              {
                head: ['垂直建造', '最高第几层'],
                rows: [
                  ['开局', '8'],
                  ['1 级', '14'],
                  ['2 级', '20'],
                  ['3 级', '26'],
                  ['4 级', '32'],
                  ['5 级', '38'],
                  ['6 级（满）', '48'],
                ],
              },
              '科技树「垂直建造层数」里传送带那行显示 9~49，是把贴地那层也数上了。',
              '手拉带子抬超了，提示「超过垂直建造最大高度」，没升满时后面跟「（可升级）」。贴蓝图时太高的带子报的是「超出建造范围」。',
            ],
          },
          {
            id: 'belt-max-slope',
            key: '39°',
            q: '传送带最陡能多陡？怎样才能竖直往上走？',
            a: [
              '研究「超级磁场发生器」前有坡度上限，研究后就没有了，带子能竖直往上走。它的前置是「磁悬浮」，用电磁矩阵和能量矩阵。',
              '没研究时：手拉带子最陡约 39°，水平走 1 米最多升 0.8 米；贴蓝图更严，约 37°。按蓝图的格子算，手拉大约每格升 0.75 层，贴蓝图约 0.7 层，一格升一层就太陡了。',
              '太陡时提示「坡度太陡」，手拉时后面还跟一句「（需解锁超级磁场发生器）」。科技树里也写着坡度限制「未解除」还是「已解除」。',
              '还有一条和科技无关：手拉时，拐弯的地方不能同时升降，拐得比约 37° 急就提示「转弯不能升降」，研究了也一样。先拐好弯，再直着抬。贴蓝图不查这一条。',
            ],
          },
        ],
      },
      {
        id: 'recipes',
        title: '配方和产量',
        pageTitle: '戴森球计划配方和产量：机器每分钟出多少、要放几台、分馏塔',
        pageDescription: '一台机器每分钟出多少个，要每分钟多少个该放几台，采矿机采多少，分馏塔出多少重氢，研究怎么加快。',
        items: [
          {
            id: 'recipe-rate',
            key: '× 1.5',
            q: '怎么算一台机器每分钟出多少？',
            a: [
              '先看配方：几秒出几个，换成每分钟。配方上写的时间是 1 倍速的。',
              '再乘机器的倍率：制造台 Mk.I 0.75、Mk.II 1、Mk.III 1.5、重组式 3；熔炉电弧 1、位面 2、负熵 3；化工厂 1、量子化工厂 2；研究站 1、自演化研究站 3。',
              '例：电路板 1 秒出 2 个，1 倍速每分钟 120 个。Mk.III 制造台每台每分钟 180 个，重组式 360 个。',
              '所有配方在各级机器上每台每分钟出多少，见[配方速度表](../recipes/)。',
            ],
          },
          {
            id: 'how-many-machines',
            q: '要每分钟多少个，该放几台？',
            a: [
              '用要的数量除以一台每分钟出的数，有余数就多放一台。',
              '例：要每分钟 360 个电路板，Mk.III 制造台每台 180 个，放 2 台。',
              '例：钢材 3 秒出 1 个，一台电弧熔炉每分钟 20 个、吃 60 个铁块，正好一台铁块熔炉供得上。',
              '整条线每一步要几台，用[量产计算器](../calc/)一次算完。',
            ],
          },
          {
            id: 'miner-rate',
            key: '30 / 60',
            q: '采矿机每分钟采多少？',
            a: [
              '采矿机每条矿脉每分钟 30 个，大型采矿机 60 个，再乘采矿速度科技的加成。盖住几条就乘几。',
              '范围里只能有一种矿。出口堵了会慢慢停下。',
              '每采一个扣一点储量，一条矿脉采光就消失，盖到的条数少了才变慢。开局选无限资源就采不完。',
              '油井的基础出油速度跟剩余储量成正比，最低每秒 0.1 个。',
              '大型采矿机能在窗口里调开采速度，从 100% 往上调。调高了耗电按速度的平方涨：2 倍速约 4 倍电。',
              '「矿物利用」每级采矿速度加 10%，每采一个扣的储量再乘 0.94，不限级数。',
            ],
          },
          {
            id: 'research-faster',
            q: '怎么让研究快一点？',
            a: [
              '多放研究站，并保证供电满：电不够研究就按比例变慢，不到 10% 就停。',
              '升「研究速度」：每台研究站都变快，不多耗电，但矩阵耗得更快，矩阵产量要跟上。',
              '矩阵喷增产剂：研究量多 12.5%~25%，多出来的部分不耗矩阵。',
              '一叠研究站的矩阵都从最底下那台进，最底下的分拣器要够快。',
              '机甲自己也能研究，相当于多一台研究站，耗核心能量。',
              '研究时自演化研究站不比矩阵研究站快，还耗 4 倍电。它的 3 倍速只在造矩阵时有用。',
              '也能花元数据直接买科技，只能用别的星区地址的存档攒的元数据。买了以后，这个存档有 7 个成就拿不到（见[「元数据和成就」一组](achievements/)）。',
              '「研究速度」每级让每台研究站每秒多 60 hash：开局 60，3 级 240，之后不限级数，每级再加 60。',
            ],
          },
          {
            id: 'matrix-labs',
            key: '20 / 10 / 7.5 / 6 / 5 / 4',
            q: '一台研究站每分钟出几个矩阵？',
            a: [
              '每台研究站每分钟出几个：',
              {
                head: ['矩阵', '矩阵研究站', '自演化研究站'],
                rows: [
                  ['电磁矩阵', '20', '60'],
                  ['能量矩阵', '10', '30'],
                  ['结构矩阵', '7.5', '22.5'],
                  ['信息矩阵', '6', '18'],
                  ['引力矩阵', '5', '15'],
                  ['宇宙矩阵', '4', '12'],
                ],
              },
              '原料喷 Mk.III 增产剂选加速，再翻一倍。',
            ],
          },
          {
            id: 'machine-tiers',
            key: '0.75 / 1 / 1.5 / 3',
            q: '所有设备制造速度如何计算？',
            a: [
              '速度按 1 倍算，耗电是满负荷工作时的：',
              {
                head: ['设备', '速度（倍）', '耗电（MW）'],
                rows: [
                  ['熔炉'],
                  ['电弧熔炉', '1', '0.36'],
                  ['位面熔炉', '2', '1.44'],
                  ['负熵熔炉', '3', '2.88'],
                  ['制造台'],
                  ['制造台 Mk.I', '0.75', '0.27'],
                  ['制造台 Mk.II', '1', '0.54'],
                  ['制造台 Mk.III', '1.5', '1.08'],
                  ['重组式制造台', '3', '2.7'],
                  ['化工厂'],
                  ['化工厂', '1', '0.72'],
                  ['量子化工厂', '2', '2.16'],
                  ['研究站'],
                  ['矩阵研究站', '1', '0.48'],
                  ['自演化研究站', '3', '1.92'],
                ],
              },
              '一台负熵熔炉顶 3 台电弧熔炉，耗电却是 8 台的量。',
              '喷了增产剂更费电，加速、增产都一样：Mk.I 是 1.3 倍，Mk.II 1.7 倍，Mk.III 2.5 倍。负熵熔炉喷 Mk.III 每台 7.2 MW。',
            ],
          },
          {
            id: 'ore-depleted',
            q: '矿挖光了怎么办？',
            a: [
              '一个矿点采到 0 就消失，采矿机盖住的其他矿点照样采，全没了才停。设置里能选什么时候弹矿脉枯竭的警告。',
              '研究「矿物利用」：每次采矿扣得更少，采得也更快；升得够高就不再扣。',
              '离出生星系越远，矿越多。也可以去别的星系开矿，用星际物流运回来。',
              '开新档时资源倍率选「无限」就永远采不完。抽水站、轨道采集器本来就采不完，原油萃取站也不会抽干。',
            ],
          },
          {
            id: 'reform-refining-hydrogen',
            q: '精炼油不够，氢却堵满了，怎么用重整精炼处理余氢？',
            a: [
              '一台原油精炼厂做「等离子精炼」，把精炼油和氢都送给另一台做「重整精炼」，再给第二台送煤矿。',
              '两台满速、不喷增产剂，每分钟用 30 个原油和 15 个煤矿，出 45 个精炼油，刚好用完这条线新产的氢。',
              '要清空储液罐里的氢，另开一台做重整精炼。先放入 2 个精炼油，持续送煤矿和存下的氢。用四向分流器把回到精炼厂的出口设为优先出口，别设过滤，让多出的精炼油从另一个出口送走。',
              '这样每用掉 1 个氢和 1 个煤矿，就净多 1 个精炼油。精炼油也要有人用，否则满了还会停。',
              '别用 X射线裂解消耗余氢。它每次用 2 个氢，却会产出 3 个。',
            ],
          },
          {
            id: 'graphene-hydrogen-sink',
            q: '用可燃冰做石墨烯，副产氢总堵线，送到哪儿用得快？',
            a: [
              '优先送去做卡西米尔晶体。不喷增产剂时，两种配方每做 1 个晶体，都要 2 个石墨烯和 12 个氢。',
              '用可燃冰做这 2 个石墨烯，只副产 1 个氢。每做 1 个晶体，还能消耗其他产线的 11 个氢。',
              '满速时，一台制造台 Mk.III 做晶体平均每分钟用 270 个氢，一台微型粒子对撞机做重氢用 240 个。',
              '把副产氢和外来的氢分两条带，接进同一个四向分流器。把副产氢那边设为优先进口，不够时再补外来的氢。',
              '晶体堆满了就不再耗氢。还有余氢时，先少从外面运氢，再看重氢产线能用掉多少。',
            ],
          },
          {
            id: 'purple-no-rare',
            q: '做紫糖时，刺笋结晶和分形硅石各能省掉哪一步？',
            a: [
              '刺笋结晶能替掉碳纳米管用的石墨烯和钛块。分形硅石能替掉晶格硅用的高纯硅块。只有一种珍奇也能单独换。',
              '做 1 个粒子宽带，碳纳米管和晶格硅各要 2 个。',
              {
                head: ['零件', '普通配方', '珍奇配方'],
                rows: [
                  ['碳纳米管', '化工厂用 3 个石墨烯和 1 个钛块', '化工厂用 6 个刺笋结晶'],
                  ['晶格硅', '熔炉用 2 个高纯硅块', '制造台用 1 个分形硅石'],
                ],
              },
              '研究「高强度材料」解锁两种碳纳米管配方。用分形硅石做晶格硅要研究「粒子可控」，设备也要从熔炉换成制造台。',
              '把这两种零件和 1 个塑料送进制造台，做成 1 个粒子宽带。再配 2 个处理器，做 1 个信息矩阵（紫糖）。处理器里的微晶元件仍要高纯硅块。',
            ],
          },
          {
            id: 'fractionator',
            key: '2%',
            q: '一座分馏塔能出多少重氢？',
            a: [
              '分馏的概率看喷的增产剂：',
              {
                head: ['增产剂', '分馏概率'],
                rows: [
                  ['不喷', '1%'],
                  ['喷 Mk.I', '1.25%'],
                  ['喷 Mk.II', '1.5%'],
                  ['喷 Mk.III', '2%'],
                ],
              },
              '一座塔流过的氢最多接近满叠的极速传送带，每分钟约 7200 个，所以喷 Mk.III 时一座塔每分钟约 144 个重氢。60 座塔的阵列约每分钟 8640 个，正好是 60 × 7200 × 2%。',
              '阵列里给喷涂机用的增产剂，物流站那一格要设成「需求」：设成「供应」的格子，物流运输机、星际物流运输船不往里送。',
              '分馏塔窗口最下面那行是这座塔建好以来累计的「产物数 / 处理总数」，就是它实际的转化率。',
            ],
          },
          {
            id: 'deuterium-cost',
            q: '做重氢，分馏塔和微型粒子对撞机哪个更省氢、更省电？',
            a: [
              '分馏塔更省氢。每做 1 个重氢，分馏塔只用掉 1 个氢，微型粒子对撞机要用 2 个。把分馏塔流出的氢接回入口，就能反复用。',
              '用黄带，分馏塔每做 1 个重氢更费电，因为同样开一分钟，产量更低。氢不集装、不喷增产剂时，黄带、绿带、蓝带跑满，塔的工作功率都是 0.72 MW，每分钟都用 43.2 MJ。',
              '每个氢通过一次有 1% 的机会变成重氢。黄带每秒送 6 个氢，绿带送 12 个，蓝带送 30 个。蓝带的平均产量是黄带的 5 倍，所以每个重氢只用五分之一的电。',
              '以下都按供电充足、满带进料、出口畅通、不喷增产剂计算。产量取长期平均，耗电只算机器本身。',
              '单层满带时，一座分馏塔的耗电和产量',
              {
                head: ['进料带', '每个重氢（MJ）', '重氢（个/分）'],
                rows: [
                  ['传送带（黄带）', '12', '3.6'],
                  ['高速传送带（绿带）', '6', '7.2'],
                  ['极速传送带（蓝带）', '2.4', '18'],
                ],
              },
              '一台微型粒子对撞机满速时每分钟做 120 个重氢，每个用 6 MJ。按同样的重氢产量算，黄带分馏用电是对撞机的两倍，绿带和它持平，蓝带省 60%。',
              '蓝带上把氢叠高，每个重氢又会更费电。分馏塔每秒处理超过 30 个氢后，功率就会随处理量增加。从一层叠到四层，产量变成 4 倍，功率却从 0.72 MW 升到 3.96 MW，变成 5.5 倍。',
              '极速传送带满带时，一座分馏塔的耗电和产量',
              {
                head: ['氢的集装层数', '每个重氢（MJ）', '重氢（个/分）'],
                rows: [
                  ['一层', '2.4', '18'],
                  ['二层', '3', '36'],
                  ['三层', '3.2', '54'],
                  ['四层', '3.3', '72'],
                ],
              },
              '想省电，先让单层蓝带跑满。地方紧、想让同一座塔多出重氢，再把氢叠到四层。',
            ],
          },
          {
            id: 'deuterium-orbit',
            q: '有了轨道采集器，还值得自己分馏重氢吗？',
            a: [
              '只缺重氢，先从气态巨星运。采集量够用，就不用再拿工厂里的氢做重氢。',
              '轨道采集器里的氢存满了，重氢照样采。只运重氢就行，不必把氢也运回来。',
              '看清星球的产物。冰巨星出的是可燃冰和氢，采不到重氢。',
              '运来的重氢不够，或者工厂有余氢、下游又用得掉重氢，再开分馏塔。重氢堆满了，分馏塔也会停。',
            ],
          },
          {
            id: 'oil-rate-over-time',
            q: '油井一直抽，多久产量减半？停抽会恢复吗？',
            a: [
              '资源倍率 1 倍、没升「矿物利用」、供电充足时，连续抽约 12 小时，出油速度就会减半。停抽后不再下降，也不会恢复。',
              '一口油井从每秒 1.6 个原油降到最低要多久',
              {
                head: ['累计开采时间', '出油速度（个/秒）'],
                rows: [
                  ['刚开始', '1.6'],
                  ['12 小时', '0.8'],
                  ['24 小时', '0.4'],
                  ['36 小时', '0.2'],
                  ['48 小时', '0.1'],
                ],
              },
              '基础出油速度降到每秒 0.1 个就不再降，油井不会抽干。资源倍率选「无限」时，从一开始就不减产。',
              '有限资源下，打开正在工作的原油萃取站。「持续采集」那一行显示的是当前条件下的预计减半时间。',
            ],
          },
          {
            id: 'vein-utilization-scope',
            key: '+10%',
            q: '「矿物利用」让哪些采集建筑变快？',
            a: [
              '它每级让采集速度加 10%，每采一个扣的储量还更少。不只是采矿机：大型采矿机、原油萃取站、抽水站也一样，每级快 10%。',
              '轨道采集器也吃这个加成，而且每级涨得比 10% 多：采集器要用掉一部分采到的气体给自己供电，这一份不跟着涨，多采的全归你。采得越少的气态巨星，涨得越多。',
              '机甲手动采矿不吃这个加成，一直是开局的速度。',
              '开了黑雾的存档，每级黑雾掉落也多 4%。',
            ],
          },
          {
            id: 'matrix-total-to-finish',
            key: '约 5 万',
            q: '通关一共要多少个矩阵？',
            a: [
              '只算「任务完成 !」和它在科技树上的所有前置科技，需要电磁矩阵 16650 个，能量 14050，结构 7750，信息 2750，引力 5500，宇宙 4000，一共约 5 万个。',
              '其中「任务完成 !」本身要 4000 个宇宙矩阵。自己生产矩阵和原料还要另点科技，比如「信息矩阵」和「高强度轻质结构」。',
              '路上最贵的三项：宇宙矩阵、狄拉克逆变机制、行星电离层利用，每项一共要 8000~10000 个矩阵。',
              '「科技」页签里研究站能研究的全点完（「戴森球应力系统」点满 6 级）：电磁 88810，能量 87850，结构 57120，信息 44350，引力 41100，宇宙 4000，一共约 32 万个。',
              '上面不算「升级」页签里的科技。',
              '矩阵喷了增产剂，多出来的研究量不耗矩阵：全喷 Mk.III 大约只要上面的八成。',
            ],
          },
          {
            "id": "vein-utilization-zero",
            "q": "「矿物利用」升到多少级，采矿才完全不扣储量？",
            "a": [
              "390 级。有限资源的存档里，升到这一级后，采矿机和大型采矿机采出矿石不再扣矿脉储量。",
              "不用为了继续开矿等到 390 级。此前每升一级，矿石消耗就比上一级少 6%，同一片矿能用得越来越久。",
              "消耗率显示为零，还不等于真的不扣矿；界面会先把很小的数显示成零。",
              "开新档时选「无限资源」，从一开始就不扣储量，不用等这项科技。已经挖没的矿点不会因为升级长回来。"
            ]
          },
        ],
      },
      {
        id: 'scale-up',
        title: '配平和量产',
        pageTitle: '戴森球计划配平和量产：配平怎么算、分析面板、怎么建得更快',
        pageDescription: '配平怎么算，分析面板怎么看哪种料不够，怎么从手搓走到量产，怎么建得更快。',
        items: [
          {
            id: 'scale-steps',
            q: '怎么从手搓走到量产？',
            a: [
              '1. 先手搓一小套能跑的线，把要的科技点出来。',
              '2. 用计算器配平，定好每分钟要多少。',
              '3. 做成蓝图批量贴：「批量建造」1 级就能用蓝图，[蓝图生成器](../)能直接排出一整条线。',
              '4. 原料和产物用物流站集中收发，别的星球的货用星际物流运输站和运输船运。',
              '5. 发电跟着扩：风电、火电换成太阳能、聚变，后期造戴森球。',
              '6. 升级[建造相关的科技](scale-up/#build-faster)，加快铺设产线。',
            ],
          },
          {
            id: 'balance',
            q: '配平是什么，怎么算？',
            a: [
              '配平就是上一步正好喂饱下一步：既不缺料停工，也不堆满堵住。',
              '先定最后每分钟要多少，倒着往上算每一步要几台，有余数就多放一台。',
              '例：要每分钟 60 个蓝糖，往上算出要几台制造台、几台熔炉、每分钟多少铁矿铜矿。整条线用[量产计算器](../calc/)一次算完。',
              '多放的那台会闲一点，不要紧。多出来的产物接到储物仓或物流站里存着。',
            ],
          },
          {
            id: 'stats-panel',
            key: 'P',
            q: '分析面板怎么看哪种料不够？',
            a: [
              '按 P 打开分析面板，看「生产统计」页。每种物品一行，有生产速率和消耗速率。',
              '选「1分钟」到「100小时」，显示的都是这段时间里平均每分钟多少。选「总计」才是总数。',
              '生产加进口比消耗少，这种料就不够。排序选「消耗量从高到低」，从上往下比。',
              '每行有看上游原材料、下游产物的按钮。点上游，列表只剩它的直接原料，只往上看一层；有几种配方的，所有配方的原料都列出来。下游也一样。再点一次恢复。',
              '每行还写着这种东西现在一共存了多少：箱子、物流站、传送带上、机器里都算，你人在这个范围里时背包也算。鼠标停上去能看分在哪。',
              '「参考速率」按建好的机器满速算。没接电网的不算，缺电不会让它变低。',
              '增产剂：机器用过喷了的料，就一直按喷了算，倍率按你已解锁的最好那种；加速还是增产照现在选的。',
              '实际速率比参考速率低很多，就是机器在等料、出口堵了、缺电，或者参考速率把增产剂算多了。',
              '存量和参考速率在打开面板、换范围时算一次，之后不自己变。旁边的刷新按钮左键再算一次，右键改成实时。',
              '顶上能选范围：全星区、当前星球，或某个星系、某颗星球。',
              '「进口速率」「出口速率」是运输船在这里卸下、装走的量。选星系时只算跨星系的船，选全星区时这两列是 0。',
            ],
          },
          {
            id: 'build-faster',
            q: '怎么建得更快？',
            a: [
              '「通讯控制」：建设无人机更多；3 级起一架一趟能连着建最多 4 个。',
              '「无人机引擎」：无人机飞得更快。',
              '无人机每飞一段都耗核心能量，「能量回路」「机甲核心」升上去才飞得久；机甲在飞行时不派新的无人机。',
              '「批量建造」：1 级能用蓝图，越往后一张蓝图能放的建筑越多，5 级不限建筑数，6 级不限地基数。',
              '缺建筑也能先贴蓝图，背包里有了会自动补给机甲附近 80 米内的虚影。',
              '战场分析基站也会建：它用自己仓库里的建筑和自己的无人机，帮你建附近的虚影、修受损的建筑；研究「自动标记重建」后，还会重建被毁的。',
            ],
          },
          {
            id: 'drone-upgrades',
            key: '258 架',
            q: '建设无人机升级后有多少、多快？',
            a: [
              '建设无人机有几架看「通讯控制」：',
              {
                head: ['通讯控制', '无人机（架）'],
                rows: [
                  ['开局', '3'],
                  ['1 级', '4'],
                  ['2 级', '6'],
                  ['4 级', '9'],
                  ['5 级', '12'],
                ],
              },
              '3 级、6 级不加架数，加的是一趟建几个。7 级起每级加 3 架，最高 88 级，258 架。',
              '一架一趟建几个：开局 1 个，通讯控制 3 级 2 个，6 级 4 个。',
              '「无人机引擎」：开局每秒 6 米，5 级 18 米，之后每级加 3 米，最高 24 级，75 米。',
              '无人机每飞 1 米耗核心能量 9 kJ，起飞一次 60 kJ。',
              '一张蓝图最多放多少看「批量建造」：',
              {
                show: 'table',
                head: ['批量建造', '建筑（个）', '地基（个）'],
                rows: [
                  ['1 级', '150', '1200'],
                  ['2 级', '300', '2400'],
                  ['3 级', '900', '7200'],
                  ['4 级', '3600', '28800'],
                  ['5 级', '不限', '45000'],
                  ['6 级', '不限', '不限'],
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'buildings',
        title: '建筑、碰撞和纬度',
        pageTitle: '戴森球计划建筑、碰撞和纬度：换纬度就撞、最紧间距、无带流',
        pageDescription: '为什么换个纬度就撞，建筑之间最紧能挨多近，研究站叠几层，无带流蓝图没连上怎么办。',
        items: [
          {
            id: 'lab-stack',
            key: '3 ~ 15 层',
            q: '研究站能叠几层？',
            a: [
              '开局能叠 3 层，研究「垂直建造」后变多，最高 15 层。',
              '只有最下面那台能接分拣器。矩阵和原料从最底下喂，会自动往上传；产物往下传，从最底下取。',
              '整叠只能做同一个研究或同一个配方。',
            ],
          },
          {
            id: 'storage-stack',
            key: '2 ~ 8 层',
            q: '储物仓、储液罐最多能叠几层？',
            a: [
              '靠「垂直建造」科技加层。储物仓、储液罐开局能叠 2 层，每升 1 级多 1 层。四向分流器也按这个算。',
              '研究站也靠这项科技，但另算：开局 3 层，每级多 2 层。各级能叠几层：',
              {
                head: ['垂直建造', '储物仓、储液罐', '研究站'],
                rows: [
                  ['开局', '2', '3'],
                  ['1 级', '3', '5'],
                  ['2 级', '4', '7'],
                  ['3 级', '5', '9'],
                  ['4 级', '6', '11'],
                  ['5 级', '7', '13'],
                  ['6 级（满）', '8', '15'],
                ],
              },
              '叠超了会提示「超过垂直建造最大高度」；贴蓝图时，超出的那几层也放不下。',
              '现在能叠几层，看科技树里的「垂直建造层数」：三行分别是传送带、储物仓和四向分流器、研究站。',
            ],
          },
          {
            id: 'upgraded-same-size',
            q: '高级设备比基础款大吗？',
            a: [
              '一样大。位面熔炉、负熵熔炉和电弧熔炉一样；制造台 Mk.II、Mk.III、重组式和 Mk.I 一样；自演化研究站和矩阵研究站一样；量子化工厂和化工厂一样。',
              '所以换成高级的，间距照基础款就行。',
            ],
          },
          {
            id: 'latitude',
            key: '28.8°',
            q: '为什么换个纬度就撞？',
            fig: {
              id: 'latitude',
              caption: '同一张蓝图，两座化工厂东西隔 7 格：',
              alt: '同一张蓝图里东西隔 7 格的两座化工厂：赤道附近放得下；到了高纬度，东西方向的格子变窄，7 格变短了，建筑大小不变，就撞上了。',
              text: ['赤道附近', '高纬度：东西方向的格子变窄', '隔 7 格', '放得下', '撞上'],
            },
            a: [
              '星球上的格子南北方向一样宽，东西方向越往两极越窄：一圈的格数按纬度分段变少（半径 200 的星球赤道一圈 1000 格，28.8° 起 800 格，46.8° 起 600 格……），同一段里越往北格子也越窄。建筑大小不变，蓝图里东西方向隔几格，贴到高纬度就是隔几个窄格子，挨得紧的建筑就撞上了。化工厂并排隔 7 格只在赤道附近放得下，要隔 8 格才哪儿都能放。',
              '一张蓝图还得整张落在同一个纬度段里，所以南北越长的蓝图能贴的纬度越窄。蓝图南北有几行，最远能贴到南北纬几度：',
              {
                head: ['蓝图南北', '最远纬度（°）'],
                rows: [
                  ['10 行以内', '82.8'],
                  ['11~15 行', '75.6'],
                  ['16~25 行', '64.8'],
                  ['26~50 行', '46.8'],
                  ['超过 50 行', '28.8'],
                ],
              },
            ],
          },
          {
            id: 'building-spacing',
            key: '3 / 4 / 7 格',
            q: '建筑之间最紧能挨多近？',
            a: [
              '同种建筑并排，中心到中心最少隔几格（赤道上）：',
              {
                head: ['建筑', '隔几格'],
                rows: [
                  ['电弧熔炉', '3'],
                  ['原油精炼厂', '3'],
                  ['制造台 Mk.I', '4'],
                  ['矩阵研究站', '5'],
                  ['化工厂', '7'],
                  ['微型粒子对撞机', '9'],
                ],
              },
              '制造台挨着熔炉或卫星配电站时隔 3 就行。上下两行制造台之间只留 1 格宽的传送带通道也不撞。两座卫星配电站斜着靠近也会撞，因为上面的顶盘比底座宽。离开赤道，东西方向会变挤（见上面纬度那条）。',
              '矩阵研究站能叠几层看「垂直建造」科技：1~6 级分别是 5、7、9、11、13、15 层。',
            ],
          },
          {
            id: 'beltless-repaste',
            key: '√5 m',
            q: '无带流贴下去没连上怎么办？',
            a: [
              '分拣器隔空连传送带的无带流蓝图，贴下去建好一遍以后，把传送带全部拆掉、在原地再贴一次，分拣器才会全部连上。接了物流站的，重贴后物流站和传送带之间会断开一小段，自己拉条传送带接上。',
              '原因是：分拣器建好时，离它连着的传送带超过 √5 米（约 2.2 米）的连接会被断掉；整片重贴时，新建的传送带会把所有连接重新接一遍。',
            ],
          },
          {
            id: 'paste-collision',
            key: '3.5 m',
            q: '贴蓝图时游戏怎么判断撞没撞？',
            a: [
              '每个建筑有几个看不见的建造盒，贴蓝图时拿它和别的建筑的建造盒做精确的相交判断，没有余量，压进去一点也算撞。传送带只按节点上方 0.2 米处一个半径 0.23 米的小球查；分拣器只和分拣器互撞，不管传送带和它两头接的东西。',
              '另外还有两条按距离判的：供电设施（电力感应塔、卫星配电站、发电厂等）中心之间至少 3.5 米，物流站之间另有[最小间距](stations/#station-distance)。',
            ],
          },
          {
            id: 'collider-sizes',
            key: '3.04 格',
            q: '各种建筑的碰撞框到底多大？',
            a: ['游戏数据里建造盒的尺寸（单位：格），比画在地上的占地更准：制造台 3.04 见方，所以两台中心隔 3 会撞、要隔 4；电弧熔炉 2.31；化工厂 6.61 × 3.50，量子化工厂和它一样大；原油精炼厂 2.79 × 5.73；微型粒子对撞机 8.20 × 4.71；分馏塔 3.58 见方，比 3×3 的格子每边多出约 0.3 格；物流站是 6.37 格宽的十字形，四个角空着；卫星配电站底座只有 2.12 × 2.39，但离地 6~7 米有个 5.49 格见方的顶盘，所以两座配电站斜着靠近也会撞。'],
          },
        ],
      },
      {
        id: 'spray',
        title: '增产剂',
        pageTitle: '戴森球计划增产剂：怎么喷才有效、加速还是增产、一个能喷几个',
        pageDescription: '增产剂怎么喷才有效，喷涂机能不能叠，加速和增产各加多少，一个能喷几个，燃料、矩阵、翘曲器要不要喷。',
        items: [
          {
            id: 'proliferator',
            key: '12 / 24 / 60',
            q: '增产剂要怎么喷才有效？',
            a: [
              '一台工厂的原料要每一种都喷过才有效果；几种原料喷的等级不同，按最低的算；有一种原料全没喷就完全没效果，喷了的那些照样消耗。工厂产出的东西不带增产剂，每一道工序的原料都得重新喷。一个增产剂能喷的次数：Mk.I 12 次、Mk.II 24 次、Mk.III 60 次。',
              '喷涂机要骑在直的传送带上：它压着的 3 格不能转弯、不能升降，再往外各一格也要顺着同一方向，最近到第 2 格才能转弯或升降。',
            ],
          },
          {
            id: 'spray-choose',
            key: '1.5 倍',
            q: '加速还是增产，怎么选？',
            a: [
              'Mk.III 加速：这组工厂少一半。Mk.III 增产：产物多 25%，这组工厂少 20%，它上游的所有工厂也跟着少 20%。',
              '所以看上游有多大：上游所有工厂加起来，超过这组不喷时台数的几倍，增产省的工厂就多，不到就选加速：',
              {
                head: ['增产剂', '上游是这组的几倍就选增产'],
                rows: [
                  ['增产剂 Mk.I', '0.8'],
                  ['增产剂 Mk.II', '1'],
                  ['增产剂 Mk.III', '1.5'],
                ],
              },
              '靠近原矿的几组上游小，选加速；越往后的组上游越大，选增产。',
              '量产计算器的「设备最少」就是这么排的：从全增产出发，一组一组试着换成加速，总台数少了就留下，直到换哪组都不再少。采矿机不算，原矿当白给。',
              '「用电最少」也是一组一组试，比的是总用电，还多试一种「不喷」：喷了的工厂耗电更多（Mk.III 是 2.5 倍），省下的台数抵不过多耗的电，这组就不喷。',
            ],
          },
          {
            id: 'spray-usage',
            key: '75 次',
            q: '一个增产剂能喷几个？整条产线每分钟要用多少？',
            a: [
              '把每分钟要喷的原料个数加起来，再除以一个增产剂能喷的次数。一叠 4 个算 4 次。已经喷过同级或更高级的货，经过时不再计数。',
              '一个增产剂能喷多少个物品',
              {
                head: ['增产剂', '能喷（个）', '自己喷过同级的（个）'],
                rows: [
                  ['增产剂 Mk.I', '12', '13'],
                  ['增产剂 Mk.II', '24', '28'],
                  ['增产剂 Mk.III', '60', '75'],
                ],
              },
              '比如每分钟做 500 个电路板，用增产剂 Mk.III，喷过的工序都选「额外产出」。',
              '只喷最后一道，每分钟要喷 400 个铁块和 200 个铜块。合计 600 次，每个增产剂能喷 60 次，每分钟用 10 个。',
              '如果冶炼也开增产，每分钟还要喷 320 个铁矿和 160 个铜矿。矿石喷过，炼出来的铁块和铜块还得再喷。整条线合计 1080 次，每分钟用 18 个。',
              '如果送来的 Mk.III 已经喷过 Mk.III，每个能喷 75 次。上面两种情况平均每分钟分别用 8 个和 14.4 个。给增产剂本身喷涂的用量另算。',
              '按满带估算时，单层极速传送带每分钟送 1800 个物品，全喷要用 24 个已喷过的 Mk.III。叠满四层要用 96 个。',
            ],
          },
          {
            id: 'spray-effects',
            key: '+100% / +25%',
            q: '加速和增产各加多少？',
            a: [
              '喷了增产剂的原料进工厂，工厂可以选加速或增产，各加多少：',
              {
                show: 'table',
                head: ['增产剂', '加速（%）', '增产（%）', '耗电（倍）'],
                rows: [
                  ['Mk.I', '25', '12.5', '1.3'],
                  ['Mk.II', '50', '20', '1.7'],
                  ['Mk.III', '100', '25', '2.5'],
                ],
              },
              '加速：原料和产物一起变快。增产：原料不变，产物变多，速度不变。耗电是不喷时的几倍，选哪种都一样。',
            ],
          },
          {
            id: 'spray-speed-only',
            q: '哪些配方只能加速？',
            a: [
              '建筑升级的配方：制造台 Mk.II、Mk.III、重组式制造台、位面熔炉、负熵熔炉、量子化工厂、自演化研究站、高速和极速传送带、高速和极速分拣器、集装分拣器、星际物流运输站、轨道采集器、卫星配电站、无线输电塔、信号塔。',
              '反物质（质能储存）、反物质燃料棒、奇异湮灭燃料棒。',
              'X 射线裂解、重整精炼。',
              '重氢：微型粒子对撞机做的和分馏塔分的都是。',
            ],
          },
          {
            "id": "sprayer-low-power",
            "q": "喷涂机里有增产剂，为什么带上的货还是会漏喷？",
            "a": [
              "先看喷涂机所在电网的供电满足率。缺电会让喷涂变慢，传送带却照常走，有些货就来不及喷。",
              "供电满足率降到 10% 或更低时，喷涂机完全不喷；稍高于 10% 也只是开始工作，满带仍可能漏喷。",
              "没有增产剂时，货物也会直接经过，喷涂机不会把带子拦住等补货。",
              "先把供电补足，再检查增产剂是否持续送到。只加增产剂，解决不了缺电造成的漏喷。"
            ]
          },
          {
            id: 'spray-recoat',
            q: '喷过的还会再喷吗？',
            a: [
              '喷过同级或更高级的，不再喷，也不耗增产剂。',
              '喷过低级的，会重新喷成高级，照常耗。',
              '所以同一条带上串两台同级喷涂机，第二台基本闲着。',
            ],
          },
          {
            id: 'spray-mixed-input',
            q: '喷过和没喷的同种原料混进工厂，增产效果怎么算？',
            a: [
              '同种原料混在机器里，会把喷涂效果平均，不会先挑喷过的用。混入没喷的会降档，但不一定立刻失效。',
              '每轮开工时，按机器里这类原料的全部库存判断：',
              {
                head: [
                  '同种原料的库存',
                  '本轮喷涂效果',
                ],
                rows: [
                  [
                    '2 个喷 Mk.III，2 个没喷',
                    'Mk.II',
                  ],
                  [
                    '1 个喷 Mk.III，3 个没喷',
                    'Mk.I',
                  ],
                  [
                    '1 个喷 Mk.III，4 个没喷',
                    '无效果',
                  ],
                ],
              },
              '配方有几种原料时，还要取其中效果最低的一种。上表要生效，其他原料不能比这一档更低。',
              '这一轮开始后，新送进来的原料不会改变本轮效果；下一轮才重新判断。想保持最高档，就在进厂前把所有原料喷齐。',
            ],
          },
          {
            id: 'spray-coater-stack',
            q: '喷涂机能叠起来吗？',
            a: [
              '能。同一格里可以上下叠几台喷涂机，每台骑在自己那一层的传送带上，增产剂带在各自上方一层横穿；喷涂机不能悬空，下面得有带子或另一台喷涂机。高架的带子上也能骑喷涂机。',
              '增产剂带从喷涂机背后那格上方横穿过去就行；只从一侧伸到那格上方就断掉的（死胡同）也行，喷涂机照样取得到。',
            ],
          },
          {
            id: 'spray-fuel',
            q: '燃料喷增产剂有用吗？',
            a: [
              '能增产的燃料（煤、精炼油、氢、氘核燃料棒等）喷了，发电功率多 12.5%、20%、25%，烧得一样快。',
              '反物质燃料棒、奇异湮灭燃料棒只能加速：功率和烧燃料的速度一起乘 1.25、1.5、2。',
              '射线接收站的引力透镜喷 Mk.III，临界光子翻倍，一个透镜照样用 10 分钟。',
              '反物质燃料棒、奇异湮灭燃料棒喷了只是烧得更快、功率更高，每根的总电量不变。',
            ],
          },
          {
            id: 'research-spray',
            key: '+25%',
            q: '研究时喷矩阵有用吗？',
            a: [
              '有用。研究站拿喷过的矩阵做研究，矩阵照样消耗那么多，研究量多 12.5%、20%、25%（Mk.I、Mk.II、Mk.III）。',
              '耗电也跟着多，和工厂喷增产剂一样。',
            ],
          },
          {
            id: 'warper-spray',
            q: '翘曲器要喷增产剂吗？',
            a: [
              '不用。运输船和机甲用翘曲器时都不看增产，喷了白喷。',
            ],
          },
          {
            id: 'handcraft-proliferator',
            q: '手搓时用了喷过的原料，增产剂效果怎么算？',
            a: [
              '没有加成。手搓不会因为原料喷过增产剂而更快，也不会多出产品，仍按原配方消耗和产出。',
              '原料投入手搓队列时就不再保留喷涂。想利用这份增产剂，应把原料交给工厂加工。',
              '手搓出来的成品也没有喷涂。下一道工序需要增产剂时，还得重新喷。',
              '机甲烧能量碎片可以加快手搓，那是燃料的效果，和手搓原料喷没喷是两回事。',
            ],
          },
          {
            "id": "exchanger-proliferator",
            "q": "蓄电器喷增产剂后，能量枢纽充放电快多少？",
            "a": [
              "喷涂会让能量枢纽充放电更快，蓄电器能存的总电量不变。",
              "各级增产剂对充放电功率的提升：",
              {
                "head": [
                  "增产剂",
                  "功率提升"
                ],
                "rows": [
                  [
                    "增产剂 Mk.I",
                    "25%"
                  ],
                  [
                    "增产剂 Mk.II",
                    "50%"
                  ],
                  [
                    "增产剂 Mk.III",
                    "100%"
                  ]
                ]
              },
              "充电时看空蓄电器喷了什么，放电时看满蓄电器喷了什么。给空蓄电器先喷好，就能在充电、放电两边都用上。",
              "充满、放空都会保留喷涂效果。同一批蓄电器循环使用，不用每一轮再喷一次。",
              "充电端还要有足够的富余电力，放电端也要有足够的用电需求。喷涂提高的是功率上限。"
            ]
          },
        ],
      },
      {
        id: 'stations',
        title: '物流站和仓储',
        pageTitle: '戴森球计划物流站和仓储：全息信标、起送量和配对图解',
        pageDescription: '看图设置星际站的出货口、起送量和配对方式。用全息信标找工厂、看出货，再查站距、容量和运输速度。',
        items: [
          {
            id: 'station-no-sorters',
            key: '12 个站口',
            q: '物流站有货，为什么传送带不出货？需要分拣器吗？',
            fig: { shot: 'output-picker', alt: '物流站出站口的筛选菜单选中了 #2 硅石。最下方是「无」，#6 是翘曲器。' },
            a: [
              '物流站靠传送带直接出货，不用分拣器。先看带子方向是否从站里往外，再看这个出口选了哪一格。选「无」会停掉这个口的出货。',
              '把手里的建筑收起来，鼠标移到传送带与站相接的出口，点开筛选菜单。图中橙色的 #2 指站里第 2 格，装的是硅石。要出铁矿就选 #4。每个出口要单独选。',
              '选好仍不动，检查该格「当前」是否有货、出口的传送带是否堵住。只有「在途」还出不了货。本地或星际选「需求」「供应」「仓储」，都不妨碍传送带从有库存的格子取货。',
              '行星内物流运输站和星际物流运输站都有 12 个站口，每个口接一条传送带。图中星际站的 #6 单独接到翘曲器槽。',
            ],
          },
          {
            id: 'station-supply',
            q: '「供应」格为什么没人送货？',
            a: [
              '「供应」格只收带子送进来的和手放进去的。物流运输机、星际物流运输船不往里送，反而会把它运给别的需求站。',
              '要从别的站运进来的东西，设成「需求」。本地和星际都一样。',
            ],
          },
          {
            id: 'interstellar-transport',
            q: '怎么把货运到别的星球？',
            a: [
              '两颗星上各建一座星际物流运输站，放星际物流运输船；同一种货一边设「星际供应」、一边设「星际需求」。',
              '行星内物流运输站和物流运输机只在同一颗星上运，要自动跨星球运货，得用运输船。',
              '要研究推进器、行星物流系统、加力推进器、星际物流系统。先后看配方：运输船要加力推进器，星际站要用一座行星内站做原料。',
            ],
          },
          {
            id: 'ship-min-load',
            q: '没装满一船能发吗？',
            fig: { shot: 'min-load', alt: '运输机起送量和运输船起送量都设为 100%。' },
            a: [
              '能。在派船的物流站，把「运输船起送量」从默认的 100% 往下调，最低 1%。同一颗星球上送货，调「运输机起送量」。',
              '比如一船能装 1000 个，起送量设成 50%，供应站有 500 个可用就够了。如果这一格的储存上限只有 300 个，有 300 个就够了。',
            ],
          },
          {
            id: 'station-storage',
            key: '5 × 10000',
            q: '物流站每格能存多少？',
            a: [
              '星际物流运输站 5 格，开局每格最多 10000 个；「运输机舱扩容」9~13 级每级加 2000，满了 20000。',
              '行星内物流运输站 4 格，开局每格最多 5000 个；同样 9~13 级每级加 1000，满了 10000。',
            ],
          },
          {
            id: 'station-power',
            q: '物流站为什么这么耗电？',
            a: [
              '物流站要给自己的电池充电，运输机和运输船出发时从里面扣电。电池越空，充电越接近设定的功率，充满后只剩待机用电。',
              '以本站生成的一条引力矩阵产线为例，信标备注里写着满负荷用电 116 MW，待机约 4.1 MW。两种状态的用电不用相加。',
              '如果这条线有 3 座星际站，每座充电上限设为 30 MW，同时充电最多再用 90 MW。满负荷生产时，可以按 116 + 90 = 206 MW 预留电力。改过充电功率就按实际设置重算。',
              '充电功率在站的面板里调，最小是默认值的一半，最大是 5 倍。',
              '运输机每趟 0.8 MJ，再加距离每米 40 kJ。运输船每趟起步 6 MJ，越远越多，开曲速再加 100 MJ。',
            ],
          },
          {
            id: 'station-fleet',
            key: '100 / 10',
            q: '物流站能放几架运输机、几艘船？',
            a: [
              '星际物流运输站：100 台运输机、10 艘运输船。',
              '行星内物流运输站：50 台运输机，没有运输船。',
            ],
          },
          {
            id: 'transport-speed',
            q: '运输机、运输船运多少、飞多快？',
            a: [
              '载量和速度都靠科技升级，所有站一起变。',
              '飞多快，看「运输船引擎」：',
              {
                head: ['运输工具', '开局（米/秒）', '引擎 6 级（米/秒）'],
                rows: [
                  ['物流运输机', '8', '22.4'],
                  ['星际物流运输船', '600', '1800'],
                  ['配送运输机', '6', '10.8'],
                ],
              },
              '一趟装多少，看「运输机舱扩容」（满级 13）：',
              {
                head: ['运输工具', '开局（个）', '扩容满级（个）'],
                rows: [
                  ['物流运输机', '25', '200'],
                  ['星际物流运输船', '200', '2000'],
                  ['配送运输机', '8', '20'],
                ],
              },
              '运输船的曲速开局每秒 3 AU，引擎 6 级 9 AU。运输机一趟 8 级就有 100 个，运输船 8 级 1000 个。',
              '运输船引擎 7 级起不限级数，每级运输机、运输船、配送运输机都再快一截。',
              '「运输站集装物流」只管站往带子上出货叠几层，不改变运输机和运输船的载量。',
            ],
          },
          {
            id: 'control-panel',
            q: '物流控制面板怎么开？',
            a: [
              '默认按 I 键。面板列出全星区的物流站、轨道采集器、配送器，能筛选和排序。',
              '点一座站，不用飞过去就能看它的运输、改设置、分组、配对模式和点对点配对。',
            ],
          },
          {
            id: 'tank-and-distributor',
            q: '储液罐、物流配送器怎么接？',
            a: ['储液罐不用分拣器，传送带直接接在罐的四边；罐叠起来时，带子只接最下面那个。物流配送器放在储物仓顶上（叠了几层就放在最上面那个上），管的是下面那叠仓。'],
          },
          {
            id: 'stack-sizes',
            key: '100',
            q: '一格能放多少个？',
            a: [
              '原矿、冶炼出来的材料和大多数零件：100 个。',
              '齿轮、磁铁、电路板、处理器、各种矩阵、增产剂、太阳帆、分拣器、物流运输机：200 个。传送带 300 个。',
              '稀有矿（可燃冰、金伯利矿石、分形硅石、光栅石、刺笋结晶、单极磁石）和大多数建筑：50 个。',
              '液体（水、原油、精炼油、硫酸、氢、重氢）只有 20 个，燃料棒 30 个。',
              '地基 1000 个，能量碎片 2000 个，黑雾矩阵 1000 个，别的黑雾材料 500 个。',
              '这个数管背包和储物仓的格子。物流站按个数存，不看这个数。',
            ],
          },
          {
            id: 'dispenser-range',
            key: '40°',
            q: '物流配送器能送多远？',
            a: [
              '不按米算，按占星球多大一块算，星球大小不影响。',
              '开局能送到以配送器为中心、大约九分之一个星球。',
              '「配送范围」科技里写的是角度：',
              {
                head: ['配送范围', '角度（°）'],
                rows: [
                  ['开局', '40'],
                  ['1 级', '60'],
                  ['2 级', '80'],
                  ['3 级', '110'],
                  ['4 级', '140'],
                  ['5 级', '180'],
                ],
              },
              '换成星球：1 级四分之一个星球，2 级不到一半，3 级约三分之二，4 级约九成，5 级整个星球。',
              '给你身上送货、配送器之间互相送，都是这个范围。',
              '物流站的「运输机最远路程」是另一回事，别混。',
            ],
          },
          {
            "id": "storage-limit-delivery",
            "q": "储物仓设了储存上限，为什么配送器回收的货还能放进去？",
            "a": [
              "从机甲回收物品时，物流配送器不受储物仓储存上限的限制。只要仓里还有能放这件物品的空位，回收的货就能占用那些限用格。",
              "配送器之间正常调货则会检查接收仓的储存上限，不能把这两种情况混在一起。",
              "例如，只开放一格的仓库，从机甲收回的传送带仍能放进后面的空格；从另一座配送器订货时，则按开放的格子安排运输。",
              "想保留身上的物品，就调整机甲物流清单的回收上限，或关掉配送器对机甲的回收。缩小仓库的储存上限，挡不住这种回收。"
            ]
          },
          {
            id: 'tank-output',
            key: '1800/分',
            q: '储液罐往带上出货多快？',
            a: [
              '一个口一条带，出货就是这条带满带的速度，每分钟：',
              {
                head: ['传送带', '每分钟（个）'],
                rows: [
                  ['传送带', '360'],
                  ['高速传送带', '720'],
                  ['极速传送带', '1800'],
                ],
              },
              '出到带上的都是一层，科技也不管；要叠层就在后面接自动集装机。罐有四个口，带子朝外的是出、朝里的是进，四条极速带一起出就是每分钟 7200。',
              '往罐里进也一样，带子送多快就收多快，叠了层的整个收。面板上有「输入」「输出」两个开关，能单独关掉。',
              '叠起来的罐子只有最下面那个接带子。上面的罐每秒往下流 120 个；进的时候下面满了就往上装。',
            ],
          },
          {
            id: 'interstellar-warp',
            q: '去别的星系还要什么？',
            a: [
              '研究「引力波折射」才能造空间翘曲器：1 个引力透镜做 1 个。',
              '「运输船引擎」升到 4 级，运输船才能开曲速；站里放翘曲器，最多 50 个。',
              '机甲自己跳星系要「驱动引擎」4 级，每次用 1 个翘曲器；去别的星球要驱动引擎 2 级。',
            ],
          },
          {
            id: 'ship-warpers',
            key: '2 个',
            q: '运输船一趟用几个翘曲器？',
            a: [
              '去、回都开曲速，一共用 2 个，每程 1 个。',
              '星际物流运输站的翘曲器专用格最多放 50 个。',
              '机甲每开一次曲速用 1 个。',
            ],
          },
          {
            id: 'warp-distance',
            key: '12 AU',
            q: '多远才开曲速？',
            a: [
              '物流站的「曲速启用路程」默认是 12 AU，可以在站里调整。',
            ],
          },
          {
            id: 'station-warper-refill',
            q: '星际物流站设成「仓储」的翘曲器，为什么数量还会减少？',
            a: [
              '普通货物格里的空间翘曲器会自动补进本站的翘曲器专用格。货物格里的数量减少，不一定是运输船已经用掉了，先看看专用格。',
              '研究「运输船引擎」4 级后才有这项补货。专用格最多放 50 个，没满就会继续从货物格里拿，直到补满或货物格用完。',
              '货物格设成供应、需求或仓储，都能这样补；不用再接一圈传送带。',
              '「仓储」不会让其他站自动送货过来。需要其他站补货，仍要把对应的本地或星际模式设成「需求」。',
              '本站没放运输船、当前没电，也能在两个格子间补翘曲器；能不能派船，还要另看运输船、电量和航线条件。',
            ],
          },
          {
            id: 'holo-beacon',
            q: '全息信标怎么用？怎么给工厂做标记？',
            fig: {
              steps: [
                ['beacon-new', '给工厂起名', '新放置的信标名为「全息信标 #2」，「待办事项」为空。'],
                ['beacon-view', '让标记在星球另一面也看得见', '「可见性」选了「本地星球」，「信息常显」选了「常显标题」。'],
                ['beacon-title', '用蓝图保留厂名和备注', '本站生成器填写的信标标题为「引力矩阵 60/分」，下方列出配方。'],
              ],
            },
            a: [
              '全息信标可以给工厂做路标。比如你在星球另一面建了座引力矩阵厂，在厂旁放一座信标，选好产品图标。下次回来扩建，找引力矩阵的图标就能找到这座厂。',
              '给信标通电，点开面板。把顶部的默认名称改成「引力矩阵厂」，点右侧图标选引力矩阵。下面的「待办事项」起初是空的，可以写上「下次来补一条原料带」。',
              '把「可见性」设为「本地星球」。这样即使飞到星球背面，也能看到工厂的标记。附近有好几座同类工厂时，把「信息常显」设为「常显标题」，就能按厂名区分。',
              '新放的信标不会自动读取附近的配方。复制带信标的蓝图时，作者写好的标题和备注会一起带过来。比如本站蓝图生成器写的「引力矩阵 60/分」，记录的是生成时设定的目标。实际出货量变了，标题也会保持原样。',
              '用本站生成蓝图时，选行星内或星际物流站，再开启「全息信标」，生成器就会尝试加上信标，填好配方和用料。成品汇到一条带上且有地方安装时，生成器会把流速监测器一起配好。',
              '想在别的星球上也能找到这座厂，把「可见性」改为「本地星系」或「全星区」，就能在对应范围内看到星球名旁的图标。',
              '战斗模式下，给工厂做标记时保持「黑雾投放信标」关闭即可。普通标记不会主动招来中继站。',
            ],
          },
          {
            id: 'beacon-monitor',
            q: '怎么让全息信标在产线断货时变色？',
            fig: {
              steps: [
                ['beacon-linked', '把监测器和信标连起来', '全息信标面板的 IP 栏填了 199。'],
                ['beacon-green', '出货达标亮绿，不足亮红', '和监测器联动的信标在工厂上方投出绿色光环。'],
              ],
            },
            a: [
              '本站蓝图里的[流速监测器](belts/#traffic-monitor)已经和全息信标配好。两边通电后，看工厂上方的光环。刚开机时是浅灰色。',
              '手动设置时，在监测器和信标上填相同的 IP，比如 199。可用编号是 1～999，填 0 就断开联动。同一颗星球上再贴一份，要给新的一对换个编号。',
              '等满 60 秒。最近一分钟出货达标，光环就亮绿，少了就亮红。门槛比目标低一点，货一批一批到也不会误报。刚开工时可能先亮红。',
              '看到红灯，先看成品带末端的仓库或物流站是不是满了。成品堵住也会让带子停下来。如果出口畅通，再回头查机器是否缺料、缺电。',
              '只想看有没有断货，就把「目标流量」改为 0 个，「监测条件」选「大于」。这样一分钟内有一个通过就会亮绿。',
            ],
          },
          {
            id: 'station-output-stack',
            key: '1 ~ 4 层',
            q: '物流站往带上出货能叠几层？',
            fig: { shot: 'stack', alt: '「输出货物集装数量」设为 4，出站传送带上的货物最多叠 4 层。' },
            a: [
              '看「运输站集装物流」科技。开局只放 1 层，每研究一级多 1 层，最多 4 层。「输出货物集装数量」只管出站传送带。想让运输机、运输船一趟多装货，要研究「运输机舱扩容」。集装分拣器不影响物流站的出货层数。',
              '各级出货叠几层：',
              {
                head: ['运输站集装物流', '叠几层'],
                rows: [
                  ['没研究', '1'],
                  ['1 级', '2'],
                  ['2 级', '3'],
                  ['3 级', '4'],
                ],
              },
              '三级都只用宇宙矩阵，大约要 8000、16000、24000 个。还有隐藏前置：1 级要「运输机舱扩容」到 8 级，2 级要到 11 级，3 级要到满级 13 级。',
              '每座站能单独设：站的面板里有「输出货物集装数量」，默认勾着「使用科技上限」，跟着科技走；也能调低，不能超过科技。没研究时这一项不显示。贴蓝图时，蓝图里设的层数比你的科技高，就改成跟着科技走。',
              '那一格库存不够时叠不满。大型采矿机往带上出货也按这项科技叠。翘曲器出站一次只放 1 个，不叠。',
            ],
          },
          {
            id: 'station-same-item',
            q: '进货和副产能共用一座站吗？',
            fig: { shot: 'beacon-hydrogen', alt: '本站生成器写入的物料清单中，氢的输入量为 720/分，副产量为 60/分。' },
            a: [
              '同一种货最好分开。以本站生成的引力矩阵蓝图为例，每分钟需要输入 720 个氢，用可燃冰做石墨烯又会副产 60 个氢。',
              '如果都接到一座站的氢那一格，外来的氢占满库存，副产氢就送不进去，石墨烯也会停产。可以一座站设需求，另一座站设供应，把副产氢运给需要它的产线。',
              '也可以用四向分流器优先吃掉副产氢，缺多少再补外来的氢。只有每分钟 60 个副产氢都能稳定回用时，外部才只需补 720 − 60 = 660 个氢。',
            ],
          },
          {
            id: 'dedicated-route',
            q: '怎么让两座星际站只互相送货？四种配对怎么选？',
            fig: {
              steps: [
                ['pair', '先设置点对点', '点对点区域提示「需要命名物流站」，已匹配 0。'],
                ['route', '检查星际航路', '星际航路区域的「查看航路」按钮。'],
                ['groups', '检查分组', '分组区域的第一排组号。'],
                ['mode', '选择专属配对', '行为设置菜单中的「专属配对设置」选项。'],
              ],
            },
            a: [
              '同一种货，A 站选「星际供应」，B 站选「星际需求」。给两站添加点对点配对，两边都选「专属配对设置」。还要检查它们有没有通过别的配对、航路或分组连到 C 站，否则 C 站也能参与。',
              '先给两座站起名。打开「优先级设置」，点左上角的「点击设置」，搜索另一座站的名字并添加。图里红字提示还没命名，已匹配是 0。',
              '点「查看航路」，检查这种货还会经过哪些星际航路。星球航路在行星信息里设，行星系航路在恒星信息里设，都要选目标和物品。',
              '一座站可以加入多个组。两站只要有一个组号相同就算同组。要让 A、B 专线运货，也要检查有没有和 C 站共用的组号。',
              '在右下角「行为设置」选择「专属配对设置」，两站就不再接普通运输。默认先看点对点，再看星球航路、行星系航路、分组，最后才是普通运输。',
              '四种行为设置的区别',
              {
                show: 'table',
                head: ['行为设置', '本站派船', '别站能主动跑普通运输吗？'],
                rows: [
                  ['优先配对', '先匹配，后普通', '能'],
                  ['自检配对', '只跑匹配的任务', '能'],
                  ['专属配对', '只跑匹配的任务', '不能'],
                  ['忽略配对', '按普通任务派船', '能'],
                ],
              },
              '如果只想优先给一座站送货，保留默认的「优先配对设置」就行。选了自检或专属却没有任何匹配，本站就不会主动派船。',
            ],
          },
          {
            id: 'station-distance',
            key: '29 m',
            q: '两座物流站最近能挨多近？',
            a: ['量的是两座站中心的直线距离：有星际物流运输站的一对至少 29 米，赤道上约 23.1 格（24 格能建、23 格不行）；两座行星内物流运输站至少 15 米。东西方向的格子离赤道越远越窄，东西挨着的两座站要多留几格：东西隔 25 格的两座星际站贴到离赤道远些的地方就报太近，隔 27 格能放。'],
          },
          {
            id: 'carrier-engine-drones',
            q: '「运输船引擎」每升一级，物流运输机快多少？',
            a: [
              '它让运输机飞得更快、起降更快，一趟来回的时间变短，同样多的运输机每分钟能多跑几趟。一趟装多少不变，那要升「运输机舱扩容」。',
              '飞行速度：开局每秒 8 米，1~6 级分别是 9.6、11.2、13.6、16、19.2、22.4 米，6 级是开局的 2.8 倍。7 级起不限级数，每级再加 4 米。',
              '起飞、降落：开局各 1.5 秒，6 级各约 0.9 秒。',
              '6 级时每分钟跑的趟数：两站隔 100 米约是开局的 2.5 倍，隔大约半个星球约 2.7 倍。离得越远，越接近飞行速度的 2.8 倍。',
              '它同时也让配送运输机变快，3 级起也让星际物流运输船变快。',
            ],
          },
          {
            id: 'ship-dispatch',
            q: '运输船多久派一艘？',
            a: [
              '默认每秒最多派 1 艘。',
              '点对点配对的线路每秒最多 6 艘，星球航路、行星系航路每秒 2 艘。',
            ],
          },
          {
            id: 'drone-supplier-order',
            key: '轮流',
            q: '好几座站供应同一样东西，运输机先从哪座拿？',
            a: [
              '不挑最近的，也不看谁存货多。在「运输机最远路程」以内，远的站照样会被拿。',
              '每座站把配得上的站排成一张表，大致按建站先后排。派机时从上次停下的地方往后看，第一对能送的就派一架，下次从下一对接着看。',
              '所以几座供应站是轮流被拿的。存货不到起送量、需求已满、超出最远路程的会跳过。',
              '供应站和需求站都会派运输机：需求站的运输机飞去供应站取货。',
              '星际运输船也不按距离挑：配对从高到低分几层（点对点、星际航路、分组、其余），同一层里也是轮流。',
            ],
          },
          {
            id: 'drone-backhaul',
            q: '运输机来回会顺路带货吗？',
            a: [
              '会，能捎就捎。',
              '需求站派自己的运输机去供应站取货。去的路上，如果对方也要本站供应的东西、存货也过了起送量，就顺路捎过去；没有就空着飞。',
              '供应站的运输机送完货往回飞时，如果对方有本站要的东西，也会装上带回来。这一趟不看起送量，对方有货就装。',
              '所以两座站互相有供有需时，少跑空趟。',
            ],
          },
        ],
      },
      {
        id: 'stars-planets',
        title: '恒星和行星',
        pageTitle: '戴森球计划恒星和行星：光度、戴森球大小、风大的星球、光能',
        pageDescription: '恒星有哪几种，哪种光度最高，戴森球能造多大，缺硅、钛、原油去哪种星球，哪些星球风大，气态巨星放几台采集器。',
        items: [
          {
            id: 'where-silicon-titanium-oil',
            q: '缺硅、缺钛、缺原油，该去哪种星球找？',
            a: [
              '每种星球带哪些矿大体是固定的。出生星球地中海没有硅矿脉和钛矿脉。气态巨星、冰巨星上没有矿。',
              '原油只有海洋类星球有，别的星球都没有。三种矿去哪找：',
              {
                head: ['缺什么', '最多', '其次', '也不少'],
                rows: [
                  ['原油', '海洋丛林、樱林海', '潘多拉沼泽、草原', '—'],
                  ['硅石', '海洋丛林', '黑石盐滩', '戈壁、樱林海、潘多拉沼泽'],
                  ['钛石', '冰原冻土', '熔岩、猩红冰湖', '火山灰、飓风石林'],
                ],
              },
              '缺硅石也能用石矿炼：熔炉里 10 个石矿出 1 个硅石。上面说的是这类星球通常有的，具体一颗有多少，看星球详情。',
            ],
          },
          {
            id: 'distance-units',
            key: '1 光年 = 60 AU',
            q: '1 AU、1 光年有多远？',
            a: [
              '1 AU 是 4 万米，1 光年是 60 AU，也就是 240 万米。',
              '恒星之间至少隔 2 光年。整个星区是扁的，像一张盘子。',
              '岩质星球半径都是 200 米，大小一样。气态巨星、冰巨星半径 800 米，上面不能建东西，只能在轨道上放采集器。',
            ],
          },
          {
            id: 'wind-by-planet',
            key: '0 ~ 160%',
            q: '哪些星球风大？',
            a: [
              '风力涡轮机发电乘星球信息里的「风能利用率」。它只看星球类型，同一类星球都一样。',
              '风最大：飓风石林 160%，干旱荒漠、橙晶荒漠 150%，极寒冻土 130%。',
              '黑石盐滩 110%。海洋类里，草原、热带草原、水世界 110%，地中海和别的 100%。',
              '戈壁、火山灰 80%；熔岩、冰原冻土、猩红冰湖 70%；灰烬冻土 40%。',
              '贫瘠荒漠 0%，风机在那里不发电。',
            ],
          },
          {
            id: 'solar-by-planet',
            key: '最高 174%',
            q: '光能利用率最高多少？',
            a: [
              '离恒星越近越高，过了 100% 以后涨得越来越慢。',
              '巨星旁的星球最高，140%~174%；中子星那颗约 145%。',
              'O、B 型星最近的行星约 150%；出生星系最亮的一般 130% 左右。',
              '白矮星旁只有 20%~55%；黑洞那颗 85%~97%。',
              '卫星按它绕着的那颗巨星离恒星多远算。',
            ],
          },
          {
            id: 'planet-rotation',
            q: '「潮汐锁定」「横躺自转」是什么？',
            a: [
              '少数星球自转特殊，星球信息里会写出来。',
              '潮汐锁定永昼永夜：一面永远对着恒星。那一面太阳能板一直发电，射线接收站也不停。约 2% 的岩质星球有。',
              '潮汐锁定 1:2、1:4：昼夜比一般星球长得多。各约 1.5%。',
              '潮汐锁定只出在直接绕恒星、离恒星较近的岩质星球上，卫星没有。',
              '横躺自转：自转轴几乎躺平，两极轮流对着恒星，约 4%。反向自转：转的方向和别的星球相反，约 5%。',
            ],
          },
          {
            id: 'day-length',
            key: '约 10 分钟',
            q: '星球一天多长？',
            a: [
              '自转周期写在星球信息里，单位是秒。',
              '大多数星球一天 6~18 分钟，一半在 10 分钟上下。',
              '白矮星、中子星、黑洞旁的岩质星球转得更快。',
              '星球转得快，太阳能板每次晒到太阳和转到暗处的时间都变短，一天的平均功率不会因此提高。',
            ],
          },
          {
            id: 'planet-zones',
            q: '离恒星远近决定什么？',
            a: [
              '离恒星近的热：多是熔岩、火山灰，也有干旱荒漠、戈壁这类热沙漠。',
              '离得远的冷：多是冰原冻土、极寒冻土，也有灰烬冻土、猩红冰湖、贫瘠荒漠这类冷沙漠。',
              '不远不近的宜居带里会出海洋类星球：草原、热带草原、水世界、海洋丛林、樱林海、红石、潘多拉沼泽。',
              '64 颗恒星的星区一般有 20~24 颗海洋类星球，多在 G、K、M、F 型星旁边；巨星几乎没有，白矮星、中子星、黑洞没有。',
              '地中海只当出生星球。火山灰有硫酸海，出生星系里没有火山灰。',
            ],
          },
          {
            id: 'planet-count',
            q: '一个星系有几颗行星？',
            a: [
              '普通恒星越热，行星越多。各种恒星有几颗：',
              {
                head: ['恒星', '行星（颗）'],
                rows: [
                  ['普通恒星'],
                  ['M 型', '1~4'],
                  ['K 型', '1~5'],
                  ['G、F、A 型', '3~5'],
                  ['B 型', '4~6'],
                  ['O 型', '5~6'],
                  ['特殊恒星'],
                  ['中子星', '1'],
                  ['黑洞', '1'],
                  ['白矮星', '1~2'],
                  ['巨星', '1~3'],
                ],
              },
              '出生星系总是 4 颗。',
              '这里的颗数含卫星。卫星只绕着气态巨星、冰巨星转，都是岩质星球。',
              '有 2 颗以上卫星的，星球信息里写「多卫星」。',
            ],
          },
          {
            id: 'star-types',
            q: '恒星有哪几种？',
            a: [
              '普通恒星按温度从低到高分 7 型：M、K、G、F、A、B、O。',
              '巨星分红巨星、黄巨星、白巨星、蓝巨星。另外还有白矮星、中子星、黑洞。',
              '64 颗恒星的星区里大约有：B 型 20 颗，G 型 13 颗（含出生恒星），K 型 10 颗，F 型 5 颗，M 型 4 颗，A 型 3 颗，O 型 2 颗。',
              '巨星 2 颗左右，多是红巨星；蓝巨星约一半的星区有；黄巨星、白巨星极少。白矮星 2 颗，中子星、黑洞各 1 颗。',
              '离出生点越远，恒星越热：M 型一般在 6 光年左右，O 型一般在 24 光年左右。',
            ],
          },
          {
            id: 'deuterium-gas-giant',
            key: '4 倍',
            q: '哪颗气态巨星重氢多？',
            a: [
              '气态巨星有两种，名字一样：一种出氢和重氢大约 24 比 1，另一种大约 5 比 1，重氢是前一种的 4 倍。',
              '重氢多的那种只在出生星系外，约三分之一的气态巨星是它。看星球信息里重氢那行的数字就能分出来。',
              '冰巨星出可燃冰和氢，大约 7 比 3。',
            ],
          },
          {
            id: 'gas-giant-collectors',
            key: '40 台',
            q: '一颗气态巨星放几台采集器？',
            a: [
              '最多 40 台。游戏没有台数上限，是采集器之间的间距限制出来的。',
              '离出生恒星越远，气巨产量越高，32 光年外约是母星系的 1.8 倍。',
            ],
          },
          {
            id: 'star-luminosity',
            key: '0.2 ~ 2.7',
            q: '哪种恒星光度最高？',
            a: [
              '光度写在恒星信息里，戴森球发多少电就乘它。出生恒星约 1。',
              {
                head: ['恒星', '光度'],
                rows: [
                  ['蓝巨星', '1.6~2.7'],
                  ['O 型', '2.0~2.5'],
                  ['B 型', '1.4~2.0'],
                  ['A 型', '1.1~1.4'],
                  ['F 型', '约 1.1'],
                  ['G 型', '约 1'],
                  ['K 型', '约 0.9'],
                  ['M 型', '约 0.85'],
                  ['红巨星', '0.8~1.1'],
                  ['中子星', '0.6~0.8'],
                  ['白矮星', '0.3~0.5'],
                  ['黑洞', '约 0.2'],
                ],
              },
              '黑洞最暗：同样的戴森球，发电只有出生恒星的五分之一左右。',
            ],
          },
          {
            id: 'dyson-orbit',
            key: '4000 m',
            q: '戴森球能造多大？',
            a: [
              '建层、加轨道时，半径只能在这颗恒星的最小、最大值之间拖。最小一般是 4000 米；O、B 型星、黑洞、巨星本身大，最小要更远，巨星最多要 2.7 万米。',
              '各种恒星最大能拖到多大：',
              {
                head: ['恒星', '最大半径（万米）'],
                rows: [
                  ['普通恒星'],
                  ['M、K、G 型', '约 2'],
                  ['F 型', '2.6~3.5'],
                  ['A 型', '3.5~4.7'],
                  ['B 型', '4.7~6.4'],
                  ['O 型', '6.4~7.4'],
                  ['特殊恒星'],
                  ['白矮星', '2~4'],
                  ['黑洞', '5.5~6.5'],
                  ['红巨星', '6~9'],
                  ['中子星', '6.5~8.6'],
                  ['蓝巨星', '16~24'],
                ],
              },
              '壳面发电按面积算：同样铺满，半径大一倍，发电约是 4 倍。所以蓝巨星又亮、又能造最大的球。',
            ],
          },
        ],
      },
      {
        id: 'dark-fog',
        title: '黑雾和战斗',
        pageTitle: '戴森球计划黑雾和战斗：炮塔和弹药、怎么防、掉落、休战',
        pageDescription: '各种炮塔打什么，弹药伤害多少，怎么搭一套防御，黑雾等级和威胁度怎么涨，材料几级开始掉、有什么用，怎么用通讯器让它休战。',
        items: [
          {
            id: 'defense-plan',
            q: '怎么搭一套防御？',
            a: [
              '先看黑雾基地在哪个方向，在那一侧离工厂远一点摆炮塔。',
              '前期：一排高斯机枪塔盖在弹药带上，后面放战场分析基站修建筑、捡掉落。',
              '中期：加聚爆加农炮打成群的地面敌人，加导弹防御塔，再配信号塔放大导弹的打击范围。',
              '太空：行星护盾发生器挡太空伤害、不让中继站落地；磁化电浆炮、导弹防御塔打太空的敌人。',
              '炮塔默认不打中继站，打它等于跟黑雾全面开战。要打得在炮塔设置里打开。',
              '激光塔、电浆塔、护盾都很耗电，发电要留足。',
            ],
          },
          {
            id: 'turrets',
            q: '各种炮塔打什么？',
            a: [
              '高斯机枪塔：用子弹，打地面和空中，44 米，便宜省电。',
              '高频激光塔：不用弹药，打地面和空中，40 米，开火时 3 MW，很耗电。',
              '聚爆加农炮：用炮弹，12~58 米，太近打不到，伤害高。',
              '近程电浆塔：用等离子胶囊，打地面，8~55 米，开火时 4.2 MW。',
              '导弹防御塔：用导弹，地面 60 米、太空 4200 米都能打。',
              '磁化电浆炮：用等离子胶囊、反物质胶囊，只打太空，6500 米。',
            ],
          },
          {
            id: 'turret-ammo',
            q: '炮塔怎么上弹药？',
            a: [
              '分拣器放不进炮塔。炮塔要直接盖在传送带上，从脚下那节带子取弹药。',
              '用一条带子串起一排炮塔，带子上放弹药就行。',
              '弹药喷增产剂，一个弹药能多打 12.5%、20%、25%。',
              '战场分析基站不给炮塔补弹药。',
            ],
          },
          {
            id: 'df-threat',
            q: '威胁度怎么涨？',
            a: [
              '行星基地看这颗星球的用电和发电，离基地越近的电网算得越多；在基地附近打它也会涨。',
              '太空巢穴看本星系戴森球和戴森云的发电，打巢穴也会涨。',
              '威胁满了就进攻，然后清零。选「被动」的黑雾永远不会主动进攻。',
            ],
          },
          {
            id: 'defense-support',
            q: '干扰塔、信号塔、护盾有什么用？',
            a: [
              '干扰塔：用电磁干扰胶囊、电磁压制胶囊，让 40 米内的敌人变慢。',
              '信号塔：标出附近地面和太空的敌人，导弹防御塔能打到这些目标，不受自己射程限制。附近的地面敌人会先打它，它有 3000 耐久。',
              '信号塔也会让附近约 100 米内的黑雾基地发展得更快，别放得离基地太近。',
              '行星护盾发生器：只挡从太空打来的伤害，盖住的地方黑雾中继站落不下来。挡伤害要耗电，回护盾看电网多余的电。每颗星球最多 80 台。',
              '战场分析基站：派无人机修受损的建筑（研究「自动标记重建」后也重建被毁的），自动捡附近的掉落物，还会派战斗无人机。',
            ],
          },
          {
            id: 'auto-reconstruct',
            key: '1 ~ 30 个/秒',
            q: '被黑雾打掉的建筑，怎样才会自己重建？',
            a: [
              '要先研究「自动标记重建」。建筑被打掉后原地留下虚影，配方等设置都还在；研究了这项，机甲和战场分析基站才会把它标出来，让无人机照着建回去。没研究时无人机不管它。',
              '每秒标几个，看「自动标记重建」几级，先标近的：',
              {
                head: ['自动标记重建', '每秒（个）'],
                rows: [
                  ['1 级', '1'],
                  ['2 级', '3'],
                  ['3 级', '6'],
                  ['4 级', '15'],
                  ['5 级', '30'],
                ],
              },
              '6 级范围内一下全标。1 级只要电磁矩阵。',
              '建回去照样要 1 个建筑，从机甲背包或基站仓库里拿。基站没电就不干活。',
              '只管建造范围以内：机甲周围，或者基站周围。这个开关默认开着，机甲面板和基站窗口里能关。',
              '没研究时也能自己补：手拿同一种建筑盖在虚影上，或者贴蓝图。',
            ],
          },
          {
            id: 'destroyed-items',
            key: '50%',
            q: '建筑被黑雾打掉了，里面的东西能剩多少？',
            a: [
              '只剩一部分，掉在地上。被打掉不像拆除，东西不回背包。',
              '物流站：每格货掉 40%~60%。停在站里的运输机、运输船、翘曲器也这样掉。',
              '储物仓：每格一半机会整格掉出来，一半机会整格没了。战场分析基站的仓库也一样。',
              '传送带上的货全掉。制造台、熔炉、研究站、储液罐这些，里面的东西基本全没了。',
              '掉出来的不会自己消失，可以去捡。原地留下虚影；研究「自动标记重建」后，战场分析基站会照着重建。',
            ],
          },
          {
            id: 'df-base-regrow',
            key: '2 分钟',
            q: '打掉的黑雾地面基地，怎样才不会长回来？',
            a: [
              '要把坑填平才算除掉。打掉核心后原地留下一个坑（地核钻井），坑不会自己消失，基地其实还在。',
              '不填就会长回来：基地上方的中继站约 2 分钟后给坑灌物质，够了核心就升回地面。周围什么都没了也一样，以后飞来的中继站还会接管这个坑。',
              '填之前要清光：这个基地剩下的黑雾建筑全打掉，单位一个不剩。没清光时，地基铺不进坑周围约 11 米，按钮提示写「建筑未完全摧毁」「单位未完全消灭」。',
              '三种填法：用地基刷过去，或点「填补地核钻井」按钮，要 10 万沙土再加一圈；在坑上放地热发电站；贴开了「填补地核钻井」的蓝图。',
              '开局 1 小时内这样除掉一座，能拿成就「扼杀于摇篮」。',
            ],
          },
          {
            id: 'df-truce',
            q: '怎么让黑雾休战？',
            a: [
              '在通讯器里用元数据买休战。休战期间整个星区的黑雾都按「被动」算，正在进攻的会撤回去。',
              '每投 6 个元数据换的时间（「正常」档）：',
              {
                head: ['元数据', '分钟'],
                rows: [
                  ['电磁矩阵', '1'],
                  ['能量矩阵', '2'],
                  ['结构矩阵', '5'],
                  ['信息矩阵', '15'],
                  ['引力矩阵', '30'],
                  ['宇宙矩阵', '60'],
                ],
              },
              '消极档乘 2，敏锐档除以 1.5，狂暴档除以 2。',
              '一次最多投 600 个，时间可以累加。攻击性是活靶子、被动时不用买。',
              '时间到了就恢复原来的攻击性。点「撕毁协议」能提前结束，元数据不退。',
            ],
          },
          {
            id: 'df-communicator',
            q: '黑雾通讯器在哪？',
            a: [
              '开了黑雾的存档才有。它是母星系里绕恒星转的一个固定物体，比最外层的行星还远一些，不是物品。',
              '序章结束后，太空导航里会标出它。飞到 500 米内按 E 就能打开。',
            ],
          },
          {
            id: 'df-communicator-use',
            key: '15 ~ 180',
            q: '黑雾通讯器能做什么？',
            a: [
              '花宇宙矩阵的元数据调攻击性，一次一档，没有次数限制。',
              '每调一档要的元数据：',
              {
                head: ['两档之间', '调高', '调低'],
                rows: [
                  ['活靶子 ↔ 被动', '15', '60'],
                  ['被动 ↔ 消极', '15', '120'],
                  ['消极 ↔ 正常', '30', '180'],
                  ['正常 ↔ 敏锐', '60', '180'],
                  ['敏锐 ↔ 狂暴', '60', '180'],
                ],
              },
              '调低以后元数据倍率永久变低，再调高也补不回来。比如正常档、1 倍资源时，倍率从 200% 降到 175%。',
            ],
          },
          {
            id: 'df-level',
            key: '最高 30 级',
            q: '黑雾等级怎么涨？',
            a: [
              '黑雾挨打才涨经验，炮塔、机甲打它都算。',
              '经验会分给同一星球的其他基地和太空巢穴，也会传到别的星系，越远越少。',
              '最高 30 级。开新档时可以设开局等级 0~10。',
            ],
          },
          {
            id: 'mecha-fleets',
            key: '8 × 12',
            q: '机甲能带几队战斗机？每队几个位？',
            a: [
              '地面、太空各最多 8 队，每队 12 个位。开局一队都没有，全靠科技加。',
              '研究「原型机」给 1 队地面编队，研究「护卫舰」给 1 队太空编队，每队 4 个位。再升「地面编队扩容」「太空编队扩容」加位、加队，各 7 级升满。',
              '太空编队的位分大小：小位放护卫舰，算 1 个位；大位放驱逐舰，算 4 个位。超出位数的不装。',
              '「地面编队扩容」也加战场分析基站编队的位数。',
              '战斗模式里左键点地面，指挥中的地面编队就过去，要点在机甲 100 米以内。右键取消调遣。',
            ],
          },
          {
            id: 'turret-supernova',
            q: '炮塔的「超新星」模式能持续多久，结束后会怎样？',
            a: [
              '超新星先蓄能，再进入 5 秒爆发，短时间内大幅增强火力。爆发结束后恢复普通射击，还要等冷却结束才能再次开启。',
              '一次超新星的三个阶段：',
              {
                head: [
                  '阶段',
                  '持续时间（秒）',
                  '炮塔状态',
                ],
                rows: [
                  [
                    '蓄能',
                    '约 4',
                    '暂停射击',
                  ],
                  [
                    '爆发',
                    '5',
                    '增强火力',
                  ],
                  [
                    '冷却',
                    '约 10',
                    '正常射击，不能再次开启',
                  ],
                ],
              },
              '蓄能时耗电逐渐升高，爆发时工作耗电为平时的 6 倍。多座炮塔一起开之前，要给电网留足余量。',
              '供电率低于 30% 时，超新星会自动关闭。需要弹药的炮塔打光弹药也会中断，所以要先备好电和弹药。',
            ],
          },
          {
            id: 'ammo-damage',
            key: '1500',
            q: '各种弹药伤害多少？',
            a: [
              '没升级时，每发的伤害和一份能打几发：',
              {
                head: ['弹药', '每发伤害', '一份打几发'],
                rows: [
                  ['子弹'],
                  ['机枪弹箱', '7', '30'],
                  ['钛化弹箱', '16', '30'],
                  ['超合金弹箱', '36', '30'],
                  ['炮弹'],
                  ['炮弹组', '45', '12'],
                  ['高爆炮弹组', '100', '12'],
                  ['晶石炮弹组', '220', '12'],
                  ['导弹'],
                  ['导弹组', '21', '24'],
                  ['超音速导弹组', '54', '24'],
                  ['引力导弹组', '120', '24'],
                  ['胶囊'],
                  ['等离子胶囊', '300', '10'],
                  ['反物质胶囊', '1500', '10'],
                ],
              },
              '电磁干扰胶囊、电磁压制胶囊不打伤害，一个能干扰 180 次。',
              '升级「动能武器伤害」「爆破武器伤害」「能量武器伤害」加伤害；弹药喷增产剂能多打几发。',
              '三种伤害升级 1~5 级分别加 10%、10%、20%、30%、30%，合计翻一倍；6 级起不限级数，每级再加 20%。',
            ],
          },
          {
            id: 'df-drops',
            key: '3 / 12 / 15 / 18 / 21 / 24 级',
            q: '黑雾材料几级开始掉？',
            a: [
              '只有打死星球地面上会动的黑雾单位才掉物品。黑雾地面建筑被打掉只掉沙土，太空里的单位不掉。',
              '基地等级够了才掉。每杀一个单位抽 3 次，每次抽中的机会：',
              {
                head: ['材料', '基地几级起掉', '每次抽中'],
                rows: [
                  ['能量碎片', '3', '1.2%'],
                  ['黑雾矩阵', '12', '1%'],
                  ['物质重组器', '15', '0.8%'],
                  ['硅基神经元', '18', '0.9%'],
                  ['负熵奇点', '21', '0.6%'],
                  ['核心素', '24', '0.65%'],
                ],
              },
              '光栅石 15 级起掉；单极磁石、反物质燃料棒也是 24 级起，量子芯片 21 级。',
            ],
          },
          {
            id: 'df-drop-lifetime',
            key: '10 ~ 110 秒',
            q: '黑雾掉的东西多久消失？',
            a: [
              '黑雾掉的东西不捡会消失：最长 110 秒，地上的掉落物越多消失得越快，最短 10 秒。',
              '按掉下来那一刻整个星区地上有几堆算：一堆没有 110 秒，25 堆以内 90 秒，两三百堆只剩 30 秒。沙土都减半。',
              '已经飞向你的不会再消失。背包和物流清单都满时，放不下的重新掉出来，只留 30 秒。',
              '拆建筑、建筑被打掉倒出来的东西不会消失，但也算在堆数里。',
              '建议：地上别堆不要的东西，黑雾掉的才留得久。自动拾取只捡沙土和「拾取/掉落筛选」里设成自动拾取的东西。',
            ],
          },
          {
            id: 'df-more-drops',
            q: '怎么让黑雾多掉东西？',
            a: [
              '研究「矿物利用」，掉落量会提高。基地等级越高，一次掉得越多。',
              '还没解锁的东西掉率只有四成；黑雾材料在第一次掉之前也算没解锁。',
              '新游戏的资源倍率调高，普通物品掉得多（最多 2 倍），黑雾材料不受影响。',
            ],
          },
          {
            id: 'df-core-element',
            q: '核心素为什么一直不掉？',
            a: [
              '除了基地要 24 级，还要先解锁反物质燃料棒（可控湮灭反应科技）。',
              '掉过一次以后，就不再看这个条件。',
            ],
          },
          {
            id: 'df-hidden-tech',
            q: '黑雾科技怎么才显示？',
            a: [
              '数字模拟计算、物质重组、负熵递归、高密度可控湮灭、黑雾引力透镜是隐藏科技，要的黑雾材料到手才显示。',
              '材料掉过一次就算到手。掉下来没捡也算。',
            ],
          },
          {
            id: 'df-unlocks',
            q: '黑雾科技解锁什么？',
            a: [
              '数字模拟计算：自演化研究站，3 倍速。',
              '物质重组：重组式制造台，3 倍速。',
              '负熵递归：负熵熔炉，3 倍速。',
              '高密度可控湮灭：奇异湮灭燃料棒。',
              '黑雾引力透镜：黑雾引力透镜的配方。这 5 项不能用元数据买断，要机甲自己研究（见下一条）。',
            ],
          },
          {
            id: 'df-manual-research',
            key: '5600 个',
            q: '黑雾科技要多少黑雾矩阵，怎么研究？',
            a: [
              '黑雾的 5 项科技研究站不做，要机甲自己研究，科技说明结尾写着「请手动研究」。机甲直接从背包里拿黑雾矩阵。',
              '每项要几个黑雾矩阵：',
              {
                head: ['科技', '黑雾矩阵'],
                rows: [
                  ['物质重组', '600'],
                  ['数字模拟计算', '800'],
                  ['黑雾引力透镜', '1000'],
                  ['负熵递归', '1200'],
                  ['高密度可控湮灭', '2000'],
                ],
              },
              '5 项一共 5600 个。开局机甲每秒研究 60 hash：数字模拟计算约 7 分钟，高密度可控湮灭约 17 分钟。升「研究速度」会更快。',
              '「手动研究（伊卡洛斯）」里的「消耗背包中的物品」要开着（新档默认开），核心能量也要够。这几项排在队首时研究站全停，等机甲研究完才接着研究。',
            ],
          },
          {
            id: 'df-recipes',
            q: '黑雾建筑要什么材料？',
            a: [
              '重组式制造台：制造台 Mk.III 1 台，物质重组器 10，能量碎片 30，量子芯片 4。',
              '自演化研究站：矩阵研究站 1 台，硅基神经元 10，黑雾矩阵 20，量子芯片 4。',
              '负熵熔炉：位面熔炉 1 台，负熵奇点 10，能量碎片 30，量子芯片 4。',
              '奇异湮灭燃料棒：反物质燃料棒 8，核心素 1，奇异物质 2，框架材料 1。',
            ],
          },
          {
            id: 'df-materials-use',
            q: '黑雾材料有什么用？',
            a: [
              '主要做三种 3 倍速建筑：自演化研究站、重组式制造台、负熵熔炉（材料见上一条）。',
              '黑雾矩阵还能做黑雾引力透镜：射线接收站放它，临界光子是不放透镜的 4 倍。',
              '核心素做奇异湮灭燃料棒，一根 72 GJ，是反物质燃料棒的 10 倍。',
              '能量碎片能当燃料：放进机甲的燃料格，手动制造快 1.5 倍。',
              '弹药不用黑雾材料。',
              '也能用宇宙矩阵的元数据换：1 个元数据换黑雾矩阵 20 个，或能量碎片 60 个，或别的黑雾材料 10 个。这样算用了元数据，这个存档有 7 个成就拿不到。',
            ],
          },
          {
            id: 'dark-fog-lens',
            key: '× 4',
            q: '黑雾引力透镜有什么用？',
            a: [
              '用 1 个引力透镜加 12 个黑雾矩阵合成。',
              '放进射线接收站，临界光子是不放透镜的 4 倍；普通引力透镜是 2 倍。',
              '两种透镜每个都用 10 分钟。',
            ],
          },
          {
            id: 'df-tinder',
            key: '18000 hp',
            q: '火种有攻击力吗？',
            a: [
              '没有。火种是黑雾太空巢穴造的飞船，用来去别的星系建新巢穴，或者让被打掉的巢穴复活。',
              '它没有武器，不打你，也不会落到星球上。',
              '它有 18000 血（等级越高越多），机甲和太空舰队都能把它打下来。在路上被打掉，它就到不了。',
              '火种快到一个你有建筑的星系时，会弹出「火种将抵达星系」。',
            ],
          },
        ],
      },
      {
        id: 'dyson',
        title: '戴森球',
        pageTitle: '戴森球计划戴森球：弹射器速率、太阳帆寿命、射线接收站',
        pageDescription: '弹射器、发射井每分钟打多少，太阳帆为什么消失，射线接收站出多少光子，造了戴森球为什么卡。',
        items: [
          {
            id: 'sail-life',
            q: '太阳帆为什么会消失？',
            a: [
              '太阳帆有寿命，到时间就消失。寿命看「太阳帆寿命」科技，当前寿命写在太阳帆的物品说明里。',
              '戴森球的节点会把快到期的帆吸过去，4 分钟后变成壳面的一部分，就不会再消失。',
              '开局寿命 90 分钟，「太阳帆寿命」6 级升满是 150 分钟。',
            ],
          },
          {
            id: 'launch-rate',
            key: '20 / 5',
            q: '弹射器、发射井每分钟打多少？',
            a: [
              '电磁轨道弹射器每分钟 20 个太阳帆，喷增产剂选加速后是 25、30、40 个（Mk.I、Mk.II、Mk.III）。',
              '垂直发射井每分钟 5 枚小型运载火箭，喷了是 6.25、7.5、10 枚。',
            ],
          },
          {
            id: 'sail-absorb-rate',
            key: '10 张/分',
            q: '太阳帆为什么半天不往壳面上贴？',
            a: [
              '帆是节点一张一张吸过去的。节点要同时满足两条才吸：自己的结构点打满了，连着它的壳面上归它管的那片还没铺满。',
              '只放框架不放壳面，或者节点火箭没打满，轨道上帆再多也一张不吸。',
              '每个节点只铺自己那片，铺满就停，不帮别的节点铺。',
              '每个节点每分钟最多吸几张，看「太阳帆吸附速度」：',
              {
                head: ['太阳帆吸附速度', '每分钟（张）'],
                rows: [
                  ['开局', '10'],
                  ['1 级', '15'],
                  ['2 级', '30'],
                  ['3 级', '60'],
                  ['4 级', '120'],
                  ['5 级', '240'],
                  ['6 级', '360'],
                ],
              },
              '所以壳面铺得多快，看能吸帆的节点有几个、这项科技几级；多打帆快不起来。',
              '帆在哪条轨道上不影响被吸。吸走后 4 分钟贴到壳面上；先吸最早发射的那张。',
              '统计里显示的「太阳帆吸附速度」是能吸帆的节点数乘每个节点的速度，没算轨道上的帆够不够。',
            ],
          },
          {
            id: 'dyson-power-per-part',
            key: '36 / 96 / 15 kW',
            q: '一张太阳帆、一枚火箭、一格壳面各发多少电？',
            a: [
              '下面都是光度 1 的数，实际再乘恒星的光度。',
              '太阳帆：在轨道上每张 36 kW。',
              '火箭：一枚给节点加 1 个结构点，每个结构点 96 kW。节点满 30 点（2.88 MW）后，加到连着它的框架上，也是每点 96 kW。',
              '壳面：按细胞点算，每点 15 kW。节点每吸进一张帆，壳面多 1 个细胞点。',
              '所以帆进了壳面，从 36 kW 降到 15 kW，换来不会到期消失。',
              '星系里黑雾巢穴的「光能接收站」会吸电：每个让总发电少 0.03%~0.07%，戴森球（节点、框架、壳面）比戴森云扣得多。',
            ],
          },
          {
            id: 'node-latitude',
            q: '节点为什么放不到高纬度？',
            a: [
              '节点只能放在「节点纬度上限」以内。开局是 0°，靠「戴森球应力系统」科技往上加。',
              '放超了会提示「纬度过高」；框架两头的节点都要在上限以内。',
              '纬度按这一层自己的赤道算，把层倾斜也绕不过去。当前上限在科技树的升级信息里能看到。',
            ],
          },
          {
            id: 'ray-receiver',
            key: '6 / 12',
            q: '射线接收站出多少光子？',
            a: [
              '切到「光子生成」，满功率时每分钟 6 个临界光子，带引力透镜 12 个，透镜喷 Mk.III 再翻倍。',
              '刚建好只有四成速度，约 20 分钟才到满。',
              '恒星刚落下时，接收站还能工作一会儿。戴森云或戴森球供电不足，光子产量也会下降。',
              '盘面离地 4.5 米，地上的传送带、四向分流器能从盘底下钻过去。',
            ],
          },
          {
            id: 'photon-slow',
            q: '临界光子为什么出得慢？',
            a: [
              '刚建好只有四成速度，要一直满强度 20 分钟才到满速。',
              '看接收站面板上的「射线」。射线强度低于 75% 时，「持续接收」进度会下降。强度降到零时，光子停产。',
              '同一星系的接收站共用戴森云和戴森球的发电量。供电不足时，各站按比例少出光子。',
              '放引力透镜：光子翻倍，恒星落到地平线下一段还能照常收（贫瘠荒漠、气态巨星没有这个效果）。透镜喷 Mk.III 增产剂再翻倍；黑雾引力透镜是 4 倍。',
              '放透镜要先研究「行星电离层利用」。',
              '升「射线传输效率」能减少损耗。缺电时能多出光子，供电充足时产量不变。',
              '建议：放在潮汐锁定星球朝着恒星的那面，恒星永远不落，一直满速。',
            ],
          },
          {
            id: 'ray-receiver-eta',
            key: '9 级',
            q: '射线接收站效率多少？射线传输效率要升几级？',
            a: [
              '没升级时，刚建好 30%；一直满强度约 20 分钟预热满，到 58%。',
              '「射线传输效率」升到 9 级、预热满，才过 85%（约 86%）。这项科技不封顶，越升越高。',
              '输出一样时，效率越高，向戴森球要的电越少。每座接收站的发电和光子产量上限不变。',
              '成就「效率最大化」要 100 座效率 85% 以上的接收站，所以至少要 9 级。',
              '接收站面板上显示的是它现在的效率。',
            ],
          },
          {
            id: 'home-star-white',
            q: '附近没有 O 型星，留在母星系做白糖，慢在哪一步？',
            a: [
              '同样多的太阳帆，恒星光度低，戴森云发的电就少。电不够时，射线接收站出临界光子慢，做白糖就会缺反物质。',
              '1000 张在轨太阳帆的发电量。',
              {
                head: ['恒星', '发电量（MW）'],
                rows: [
                  ['光度 1', '36'],
                  ['光度 2', '72'],
                ],
              },
              '表里没扣黑雾吸走的电。光度 1 时，保持 2000 张太阳帆在轨，也能发 72 MW。',
              '看接收站面板的「戴森球状态」。左边的总请求大于右边的总发电量时，先多发太阳帆，或升「射线传输效率」减少损耗。加接收站只会让更多站来分这份电。',
              '供电充足、射线满强度、持续接收满了，不放引力透镜，两边每座接收站都是每分钟 6 个临界光子。这时想增产，再加接收站。',
            ],
          },
          {
            id: 'receiver-full-lens',
            q: '临界光子堆满了，引力透镜为什么还在消耗？',
            a: [
              '射线接收站存满 20 个临界光子就暂停生产，透镜的使用时间照常走。',
              '一个引力透镜用 10 分钟。时间一到，站里还有透镜就会接着用下一个。黑雾引力透镜也一样。',
              '如果准备停产一段时间，先停送透镜，再空手点击透镜格，取走备用的透镜。',
            ],
          },
          {
            id: 'shell-remove-sails',
            q: '拆掉一块铺满的戴森球壳面，能收回多少太阳帆？',
            a: [
              '单独拆掉一块铺满的壳面，铺上去的太阳帆有一半回到戴森云。背包里不会收到太阳帆。',
              '比如这块壳面有 1000 个已建成细胞点，拆掉后就有 500 张太阳帆回到戴森云。',
              '这些帆从拆除时重新计算寿命，按当前的「太阳帆寿命」科技算。',
            ],
          },
          {
            id: 'dyson-lag',
            q: '造了戴森球为什么卡？',
            a: [
              '所有星系的太阳帆每一帧都在显卡上算，人不在那个星系也一样，帆越多越吃力，主要看帆数。',
              '戴森球面板里每层、每条轨道都有「游戏内」显示开关：关掉某层就不画这层的壳面，壳面多时有用；轨道关掉只是不显示，帆照样在算。',
              '多铺壳面、少攒戴森云：帆被吸进壳面后就从戴森云里移走。帆到期留下的空位，可以点「优化太阳帆内存空间」整理。',
              '想确认是不是戴森球拖慢的，看分析面板的「性能测试」。画面设置里没有专门关戴森球的开关；也有 mod 能关掉它的渲染。',
            ],
          },
        ],
      },
      {
        id: 'achievements',
        title: '元数据和成就',
        pageTitle: '戴森球计划元数据和成就：元数据怎么得、什么情况拿不到成就',
        pageDescription: '元数据怎么得、哪些存档能拿成就，采矿和供电成就怎么做，哪些成就要先通关再采珍奇、铺地基，黑雾难度和通关计时怎么算。',
        items: [
          {
            id: 'ach-lost',
            q: '什么情况下整个存档拿不到成就？',
            a: [
              '变成沙盒模式：新建时选了沙盒、机甲被打坏后点「以沙盒模式继续」、读档时勾了「启用沙盒模式工具」。变了就回不去。',
              '不是自己建的档：玩别人的存档、换了账号、在不同平台之间拷存档。',
              '存档记了「异常」：来自改数据的 mod、改过的蓝图（比如采矿机速度超上限）或控制台命令。异常写进存档不会消失，只能读之前的存档。',
              '很老的存档（2021 年 9 月以前建的）和点过「清除所有成就数据」的存档，成就检测是关着的，在成就面板点「开启成就检测」就能恢复。',
            ],
          },
          {
            id: 'ach-metadata',
            key: '7 个',
            q: '用了元数据还能拿成就吗？',
            a: [
              '大部分能。只有 7 个不行：人类迈出的一大步、报告主脑任务已完成、0.5 倍资源通关、一点也不肝、不可能完成的任务、扼杀于摇篮、过于冒进。',
              '算「用了元数据」的：用元数据买科技，从元数据提取矩阵或黑雾材料。只看这一个存档。',
              '不算的：黑雾通讯器里调攻击性、买休战，用元数据复活机甲。',
            ],
          },
          {
            id: 'metadata',
            q: '元数据怎么得？',
            a: [
              '按最近一小时各种矩阵的平均每分钟产量，乘上这个星区的元数据倍率。',
              '同一个星区地址的几个存档，只按产得最多的算。',
              '本星区产的元数据，这一局只能用来重建伊卡洛斯；换个星区地址开新档，才能买断科技或提取成矩阵。',
              '用过沙盒模式的存档不产元数据。',
            ],
          },
          {
            id: 'df-achievements',
            q: '调攻击性会影响成就吗？',
            a: [
              '通讯器花的元数据不算「使用元数据」，不会因此拿不到成就。',
              '但有 6 个成就要有效难度不低于 1：爱惜财产、扼杀于摇篮、和平主义者、舞台中央、战斗机狂热、过于冒进。攻击性调低后难度低于 1，就拿不到了。',
            ],
          },
          {
            id: 'metadata-multiplier',
            key: '400% ~ 40%',
            q: '元数据倍率怎么算？',
            a: [
              '先看资源倍率：',
              {
                head: ['资源倍率', '元数据倍率'],
                rows: [
                  ['0.1 倍', '400%'],
                  ['0.5 倍', '200%'],
                  ['1 倍', '100%'],
                  ['2 倍', '80%'],
                  ['无限', '40%'],
                ],
              },
              '开黑雾时按难度再往上加，难度拉满另加 100%。',
              '存档按这一局到过的最低倍率记。用黑雾通讯器把攻击性调低，倍率会永久变低。',
            ],
          },
          {
            id: 'ach-same-save',
            q: '为什么成就进度读档就没了？',
            a: [
              '读档时，有些还没解锁的成就会先清掉进度，再从存档里取数。发射太阳帆、上传宇宙矩阵、累计耗电都接着存档里的数字算。两个存档的数字不能相加。',
              '有些要「同时」做到：20 个矿脉同时被埋、100 座射线接收站的效率同时达到 85% 以上（先把射线传输效率升上去）、40 座激光塔同时打一个目标。',
              '成就本身记在账号上，拿到就同步到 Steam，不跟存档走。',
            ],
          },
          {
            id: 'ach-dozen-veins',
            key: '12 x',
            q: '「一打矿物」去哪找密集的矿堆，怎么用一台采矿机圈住 12 个矿点？',
            fig: {
              id: 'miner-fan',
              caption: '已经圈够 12 个，机身却被矿点挡住时，才用地基腾位置。',
              alt: '普通采矿机的扇形里有 12 个蓝色矿点。只掩埋机身下方打叉的矿点，保留扇形里的 12 个。',
              text: ['保留这 12 个', '范围外的矿点', '只埋挡机身的这个'],
            },
            a: [
              '在母星先找煤矿和石矿，一堆能有二十多个矿点。出生点那两小堆铁矿、铜矿每堆最多 6 个。能飞到别的星球后，优先找「贫瘠荒漠」的石矿，单堆最多 29 个，原版里上限最高。',
              '[宇宙探索](upgrades/#cosmic-exploration)升到 1 级后，按 H 打开「详情显示」，点「矿脉分布」。看矿名前面的数量，比如「24 个石矿脉」。先挑二十多个点挤成一团的，储量高的矿堆也可能很分散。',
              '把普通采矿机的扇形朝向矿堆，绕着矿堆试摆一圈。比较预览第一行的数字，选数字最大的一边。「11 x」就是差 1 个矿点，下面的 /min 是产量。',
              '按住 Shift 慢慢挪鼠标，轻点 R 或右方向键微调角度，左方向键往回调。如果在边上怎么摆都只有「11 x」，把机身往矿堆里挪一点。即使虚影标红，也先看能不能圈到「12 x」。',
              '圈够 12 个且能放下，就直接建。只有机身被矿点挡住，才需要用地基腾位置。还想拿[环境保护大师](achievements/#ach-reform-sequence)的话，通关前别铺地基，先换个地方试。',
              '记住挡机身的那个点。拿出地基，按减号键把笔刷缩到 1 × 1，切到「矿物掩埋」，从矿堆外侧对准那个点刷一下。新放的采矿机只算露在地面的矿点。',
              '换回采矿机再看。要是从「12 x」掉到「11 x」，可能把旁边的矿点也埋了。趁还没盖建筑，把地基切到「矿物还原」，在误埋处刷一下，再调机身。',
              '按住 Shift 点左键，等无人机盖好，不用接电。要一台普通采矿机同时圈住至少 12 个点，大型采矿机和几台合起来都不算。已经圈够却提示「需要资源」，检查有没有混进第二种矿。',
            ],
          },
          {
            id: 'ach-wind',
            key: '60 MW',
            q: '「没有煤？放心，有风力涡轮机」要几台？',
            a: [
              '在母星建满 200 台风力涡轮机就够了。母星的风能利用率是 100%，每台 300 kW，合起来正好 60 MW。工厂用不完这些电也能拿成就。',
              '想一次铺好，打开[蓝图生成器的 60 MW 风电阵列](../?s=60r2wind)。链接已选好「消耗」里的「风力涡轮机」，把「风能利用率」改成这颗星球的数值，再点「生成蓝图」。',
              '按星球信息里的「风能利用率」查最少台数。',
              {
                head: ['星球条件', '风机（台）', '每台功率（kW）'],
                rows: [
                  ['风能 40%', '500', '120'],
                  ['风能 70%', '286', '210'],
                  ['风能 80%', '250', '240'],
                  ['风能 100%', '200', '300'],
                  ['风能 110%', '182', '330'],
                  ['风能 130%', '154', '390'],
                  ['风能 150%', '134', '450'],
                  ['风能 160%', '125', '480'],
                ],
              },
              '点开一台风机，如果「风力」是 80%，每台就只有 240 kW。200 台合计 48 MW，再补 50 台。风力不会随时间变，遇到 0% 就得[换颗星球](stars-planets/#wind-by-planet)。',
              '地方不够，研究「钢材冶炼」后可以[在水上建风机](power/#wind-turbine-on-water)。同一颗星球上的风机分在几个电网也算。电网里还有火电厂时，别拿整张网的「发电性能」当风电看。',
            ],
          },
          {
            id: 'ach-solar',
            key: '180 MW',
            q: '「太阳能板，真香！」怎么铺能少用板子？',
            a: [
              '把太阳能板集中铺在一片，让它们同时晒足太阳。同一颗星球上的太阳能板同时能发 180 MW 就够了，分在几个电网也算，工厂用多少电都行。',
              '先看星球信息，挑一颗「地轴倾角」接近 0° 的。如果「光能利用率」是 100%，在赤道附近铺 20 排，每排 25 块。等到当地正午，500 块就能一起发满。',
              '打开[蓝图生成器的 500 块太阳能板方阵](../?s=180r2solar_25x20grid)，已选好「消耗」里的「太阳能板」。保留 20 排、25 列，直接点「生成蓝图」。显示的约 98.3 MW 是全天平均，正午能发到 180 MW。',
              '同样的 500 块绕赤道铺一整圈，总有一部分在夜面。要是选了潮汐锁定的星球，直接铺在向阳面中央。',
              '整片同时发满时，达到 180 MW 最少要铺多少块？',
              {
                head: ['星球条件', '太阳能板（块）', '每块功率（kW）'],
                rows: [
                  ['光能 60%', '834', '216'],
                  ['光能 70%', '715', '252'],
                  ['光能 80%', '625', '288'],
                  ['光能 90%', '556', '324'],
                  ['光能 100%', '500', '360'],
                  ['光能 110%', '455', '396'],
                  ['光能 120%', '417', '432'],
                  ['光能 125%', '400', '450'],
                  ['光能 150%', '334', '540'],
                ],
              },
              '光能利用率在两行之间，按较低的那行备料就够。比如 105% 可以照 100% 那行铺 500 块。',
              '没跳成就，点开最外排几块板看「光照」。星球是 100%，板子却只有 80%，先等整片都晒到太阳。星球本身只有 80%，每块最多 288 kW。把生成器的「光能利用率」改成 80%，排数改成 25，列数仍填 25，一共 625 块。',
            ],
          },
          {
            id: 'ach-exchanger',
            key: '300 MW',
            q: '「南水北调，西电东输」要几台能量枢纽？',
            a: [
              '在同一颗星球上放 6 台。不喷增产剂时，每台能量枢纽的放电功率上限是 54 MW。5 台只有 270 MW，6 台就有 324 MW，够拿成就。',
              '先备好 6 个「蓄电器（满）」。手头只有空的，就在电力有富余的电网上把一台枢纽设为「充电」，放入空蓄电器，充满后取出。',
              '找块远离工厂电网的空地，手动往每台枢纽里放 1 个满蓄电器，全部切到「放电」，等几秒。这样设置第 6 台时，前几台的电还在。',
              '面板上实际放多少电取决于用电量。即使分在几个电网，只要 6 台同时有电可放就够了，不用特意开机器耗掉 300 MW。',
              '想长期给工厂供电，打开[蓝图生成器的 300 MW 放电阵列](../?s=300r2exchanger)。链接已选好「消耗」里的「能量枢纽」。点「生成蓝图」，6 台枢纽、物流站和传送带会一起排好。把满蓄电器送进物流站就行。',
              '接在工厂里却没拿到成就，先看哪台断了料。满功率时一个满蓄电器只够用 10 秒。用传送带从一个口送满的进去，从另一个口把空的运走。空的攒到 20 个，枢纽用完存电就换不了下一个。',
              '只想建 3 台，可以给满蓄电器[喷增产剂 Mk.III](spray/#exchanger-proliferator)。等 3 台都用上喷过的蓄电器，每台能放 108 MW，合起来也是 324 MW。',
            ],
          },
          {
            id: 'ach-difficulty',
            key: '6 个',
            q: '哪些成就要 1.0 难度？',
            a: [
              '6 个：爱惜财产、扼杀于摇篮、和平主义者、舞台中央、战斗机狂热、过于冒进。都要开着黑雾。',
              '黑雾全用默认设置，难度正好 1.0。建档时调低任何一项，这 6 个就永久拿不到。',
              '之后用黑雾通讯器调低攻击性也一样，再调回去也补不回来。',
              '「你先动的手」要在「被动」攻击性下被黑雾打坏，而被动会让难度低于 1，所以它和上面 6 个不能在同一个存档拿。',
            ],
          },
          {
            id: 'ach-at-finish',
            q: '哪些成就只在通关那一刻判？',
            a: [
              '研究完「任务完成 !」那一刻判一次：纪念碑、通关、0.5 倍资源通关、25 小时和 10 小时通关、太阳帆 ? 没有 !、环境保护大师、外星矿物保护法、爱惜财产、和平主义者、战斗机狂热。',
              '那一刻存档如果是沙盒、有异常或者成就检测关着，就再也拿不到。',
              '纪念碑：别手动拆飞行舱。环境保护大师：一个地基都不能用，贴蓝图铺的地基、填黑雾基地的坑用掉的地基都算。',
              '太阳帆 ? 没有 !：全程不能有太阳帆进轨道，戴森球只用火箭造。外星矿物保护法：机甲和采矿机都不能采稀有矿脉。',
              '战斗机狂热：高斯机枪塔、高频激光塔、聚爆加农炮、磁化电浆炮、导弹防御塔、干扰塔、近程电浆塔一座都不能造过；信号塔、护盾、战场分析基站可以。和平主义者：不打掉黑雾建筑，打黑雾单位没关系。',
            ],
          },
          {
            id: 'ach-rare-after-finish',
            key: '每种 10 个',
            q: '「外星矿物保护法」和「宇宙珍奇，收集完毕！」怎么在同一局拿？',
            a: [
              '先按[普通路线](new-game/#home-only-finish)通关。研究完「任务完成 !」，等「外星矿物保护法」亮了，再继续这局，用机甲去挖稀有矿脉。',
              '通关前，从稀有矿脉挖出哪怕 1 个，也会错过「外星矿物保护法」。手采、机器采都算，拆掉机器也没用。去[冰巨星采可燃冰](new-game/#solid-vs-orbital-ice)、从硫酸海抽硫酸、砍树拿有机晶体都安全。',
              '通关后，把[宇宙探索](upgrades/#cosmic-exploration)升到 4 级，就能在星图上查全星区的矿脉。落地后右键点矿脉，让机甲亲手采。',
              '这七种矿每种手采至少 10 个。出发前先在星图上确认矿脉。',
              {
                head: ['先去哪儿找', '手采的矿物'],
                rows: [
                  ['冰原冻土', '可燃冰'],
                  ['草原、海洋丛林', '有机晶体'],
                  ['水世界、草原或海洋丛林', '刺笋结晶'],
                  ['白矮星的岩质行星', '金伯利矿石、分形硅石、光栅石'],
                  ['中子星或黑洞的岩质行星', '单极磁石'],
                ],
              },
              '去白矮星可以一趟采三种。去水世界铺地基前，顺手采 10 个刺笋结晶。进度卡在 6/7，先查可燃冰和有机晶体。冰巨星采的、砍树掉的、采矿机挖的都不算手采矿脉。',
            ],
          },
          {
            id: 'ach-reform-sequence',
            key: '8 万格',
            q: '「环境保护大师」「精卫填海」「死星计划」怎么安排顺序才不白铺？',
            a: [
              '想一局拿齐，先在星图上找一颗类型写着「水世界」的行星。先不消耗地基通关，等「环境保护大师」亮了，再去这颗星球铺地基。没有水世界也能在其他岩质行星做「死星计划」，但拿不到「精卫填海」。',
              '通关前可以先生产地基。贴蓝图时取消勾选「粘贴蓝图中的地基」，也别点「自动补充地基支撑」。黑雾基地留下的坑可以直接盖[地热发电站](power/#geothermal-placement)，别用地基填。',
              '不记得用没用过，按 P 打开[生产统计](scale-up/#stats-panel)，选「统计全星区」和「总计」。如果地基这一行的「消耗总量」大于 0，还原地形也不会清零，想拿成就就得读第一次使用地基之前的存档。',
              '「精卫填海」要在一颗水世界铺满 80,000 个不同的格子。按 = 把笔刷调到 10 × 10，一边贴着赤道。按住 Shift，用左键沿东西方向拖出直线。每圈宽 10 格，朝同一极紧挨着铺 8 圈，正好够。',
              '接着做「死星计划」。整颗星球共 325,600 格，先前的 80,000 格都算。备足[沙土](basics/#foundation-sand)。用蓝图时重新勾选「粘贴蓝图中的地基」，取消「仅在洼地中放置地基」，手铺时注意在网格变宽的分界线两边分别补一遍。',
              '拉直线或贴蓝图铺完还没跳成就，先存档再读档，让游戏重新检查。还没拿到就沿分界线和两极找空隙。重复刷同一格或换颜色都不加进度。',
            ],
          },
          {
            id: 'ach-timed',
            q: '限时成就怎么计时？',
            a: [
              '按游戏里的时间算，存档、读档不重置，暂停时不走。',
              '开局 1 小时内：人类迈出的一大步（登陆另一颗岩质星球）、扼杀于摇篮（打掉一座黑雾地面基地，再把坑填平或在坑上放地热发电站）、过于冒进（让出生星系的黑雾巢穴打过来）。',
              '25 小时、10 小时通关：资源倍率要 1 倍或更低，选「无限」不算。',
              '这几个都不能用元数据，不能靠买科技赶进度。',
            ],
          },
          {
            id: 'ach-tricks',
            q: '几个冷门成就怎么拿？',
            a: [
              '啦啦啦，种太阳 !：出生星球南极、北极（离极点约 11° 以内）各一座，冰原冻土星球一座，潮汐锁定星球背着恒星那面一座，4 座人造恒星同时在烧。',
              '世代航行：驱动引擎 4 级以前，不开曲速飞到别的星系降落。最近的星也有 2~3 光年，要飞几十分钟，燃料带足。',
              '烧煤上天：从起飞到降落另一颗星球，燃料格里全程只烧煤。',
              '人是铁，饭是钢：在地面上让能量低于 5% 撑 3 分钟。发生了什么 ?我变成了太空垃圾 !：在太空里把燃料和能量都耗光，背包里也不能有燃料。',
              '跳跳乐：不进入飞行，站到 40 米高的建筑顶上。',
            ],
          },
        ],
      },
      {
        id: 'blueprint-code',
        title: '蓝图导入和使用',
        pageTitle: '戴森球计划蓝图：导入、放置、镜像和代码格式',
        pageDescription: '从网页复制蓝图后，怎么导入游戏、保存和建造。再看缺少建筑时怎么贴、能不能镜像、戴森球蓝图在哪用。',
        items: [
          {
            id: 'bp-library-import',
            q: '复制了蓝图代码，怎么导入游戏？',
            a: [
              '1. 打开蓝图库。研究「批量建造」后，复制完整的蓝图代码，回到游戏按字母 O 或数字 0。游戏内的蓝图剪贴板为空时，Ctrl+V 也能打开蓝图库。已有蓝图时，Ctrl+V 会进入蓝图粘贴模式。网页上复制的代码要在第 3 步粘贴。',
              '2. 新建空蓝图。点左上角剪刀右边的第一个按钮（纸张加号）。鼠标悬停会显示「新建空蓝图」。旁边的书本加号用来新建蓝图集。',
              '3. 粘贴代码。单击刚建的空蓝图，在右侧「代码分享」一行点「复制」右边的「粘贴」。图标和介绍也会一起导入。想保留原有图标和介绍，才选「仅粘贴设施」。',
              '4. 保存蓝图。核对右侧「包含设施」的数量（纯地基蓝图看「包含地基」），再点右下角「保存更改」。如果选中的是旧蓝图，保存后会覆盖它。',
              '5. 使用蓝图。双击保存好的蓝图，在星球上选位置建造。',
            ],
          },
          {
            id: 'bp-without-items',
            q: '身上没有的建筑，蓝图能先贴吗？',
            a: [
              '能。贴的时候身上有的直接用，没有的先放成绿色虚影。',
              '背包里有了这种建筑，机甲会自动塞给附近的虚影，再由建设无人机去建；机甲在太空飞行时不补。',
              '也可以长按左键点虚影，手动直接建。',
            ],
          },
          {
            id: 'blueprint-mirror',
            q: '蓝图能镜像吗？',
            a: [
              '不能。贴蓝图只能转 90°（跨纬度的大蓝图只能转 180°），游戏里没有镜像、翻转。',
              '想把整张蓝图的传送带、工厂换个等级，用[蓝图预览器](../viewer/)：把蓝图代码贴进去，物流站、传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂都能整张一起换等级。',
              '「科技」有四档：低科技、中科技、高科技、高科技（黑雾）。改完点「复制蓝图」，贴回游戏。',
              '预览器还会算出这张蓝图每分钟产什么、要送进什么原料、要备哪些建筑、用多少电。',
            ],
          },
          {
            id: 'dyson-blueprint',
            q: '戴森球蓝图在哪贴？',
            a: [
              '戴森球蓝图以 DYBP: 开头，工厂蓝图以 BLUEPRINT: 开头，两边不通用。',
              '在戴森球编辑器里贴：单层壳、全部壳层、戴森云轨道、整个戴森球各有自己的粘贴按钮。',
              '剪贴板里的蓝图类型不对时，那个粘贴按钮是灰的。',
            ],
          },
          {
            id: 'bp-parts',
            key: 'H4sI',
            subhead: '附录 · 蓝图代码格式',
            q: '蓝图代码由哪几段组成？',
            a: [
              '以 BLUEPRINT: 开头，后面一串逗号隔开的头：格式版本、图标排法、5 个图标、保存时间、游戏版本、名字等。0.10.35 存的格式版本是 1，后面还有作者和说明。',
              '一对双引号里是 Base64，内容是 gzip 压缩过的建筑数据，所以总以 H4sI 开头。',
              '最后一个双引号后面是 32 位十六进制的校验码。',
              '保存时间是 .NET 的 ticks：从公元 1 年起，每 100 纳秒加 1。',
            ],
          },
          {
            id: 'bp-checksum',
            q: '校验码怎么算？',
            a: [
              '对最后那个双引号之前的全部文字算哈希。',
              '用的是游戏自己改过的 MD5：初始值有两个和标准 MD5 不同，现成的 MD5 库算出来对不上。',
              '游戏先查校验，对不上直接报错。所以改了名字、说明或建筑数据，都要重算校验码。',
            ],
          },
          {
            id: 'bp-binary',
            q: '二进制数据怎么排？',
            a: [
              '小端字节序。',
              '开头 7 个 int32：版本、光标位置 x 和 y、光标所在区域、框选的宽和高、主区域编号。',
              '接 1 个字节的区域个数，每个区域 14 字节：编号、上级区域、纬度锚点、一圈格数除以 5、偏移、宽高。跨纬度的大蓝图靠多个区域拼起来。',
              '再接 int32 的建筑个数，然后一座一座排。',
            ],
          },
          {
            id: 'bp-building',
            q: '一座建筑的记录里存了什么？',
            a: [
              '开头一个 int32 分格式：-101、-102 是 0.10.31 起的新格式（-102 在参数后面多一段文字，全息信标用），-100 是 0.10.30 的，别的数是更老的格式。',
              '然后是编号、物品 ID、模型号、所在区域；位置 x、y 以格为单位（往东、往北），z 以层为单位（一层 4/3 米）；朝向是度数，0 朝北、90 朝东。新格式里只有分拣器存两头的位置。',
              '再是连线：输出、输入接的建筑编号（-1 是没接）和口号，配方 ID，筛选物品 ID。',
              '最后是参数：个数（int16）和那么多个 int32。物流站固定 2048 个。',
              '我们读写蓝图的代码在[源代码](https://github.com/zoujack018/dsp-handcraft)的 src/vendor/codec 里，GPL-3.0 开源。',
            ],
          },
        ],
      },
    ],
  },
  en: {
    title: 'Dyson Sphere Program Known Game Mechanics: Recipe Speeds, Proliferator, Belts, Stations, Seeds, Dark Fog',
    name: 'Dyson Sphere Program known game mechanics',
    description: 'Recipe speeds and machine tier multipliers, how proliferator works, belt throughput and stacking, real Pile Sorter speed, logistics stations and power, building collision boxes and spacing, how latitude affects blueprints, seeds and star clusters, star luminosity and Dyson sphere size, planet types, wind and solar, tech and Dark Fog drops, the blueprint code format: Dyson Sphere Program mechanics notes for laying out lines, building by hand and making blueprints.',
    lead: ['[Import a blueprint](blueprint-code/#bp-library-import) · [Fix a stopped line](why-stopped/#factory-status) · [Balance a line](scale-up/#balance)'],
    tocTitle: 'Contents',
    topicsTitle: 'Topics',
    ask: {
      title: 'Didn’t find your question?',
      lead: 'Send it to us. We’ll look into it and add it to this page.',
      open: 'Ask a question',
      placeholder: 'For example: what’s the most compact way to lay out fractionators?',
      send: 'Send',
      note: 'Only the text you write is sent, nothing else.',
      empty: 'Write your question first',
      sending: 'Sending…',
      sent: 'Got it, thank you!',
      failed: 'Couldn’t send it, please try again later',
    },
    groups: [
      {
        id: 'new-game',
        title: 'New game',
        pageTitle: 'Dyson Sphere Program: new game settings and your home system',
        pageDescription: 'Choose resource and Dark Fog settings, explore your home system and find ore. Then see how to finish with ordinary materials and which steps each rare resource can save.',
        items: [
          {
            id: 'seed-resource-multiplier',
            q: 'What does the resource multiplier change?',
            a: [
              'The resource multiplier only changes how much ore there is. Stars, planets and which ores appear stay the same.',
              'The farther a system is from the birth star, the more ore it has: beyond 16 ly about 2.7 times the birth system, beyond 32 ly about 7 times.',
              'At 0.1x (very scarce), Gas Giant output is multiplied by another 0.8.',
            ],
          },
          {
            id: 'df-beginner',
            q: 'How should a new player set Dark Fog?',
            a: [
              'Do not want a war: turn off Enemy Forces. Want to fight them yourself but not be attacked: set Aggressiveness to Passive.',
              'Want to fight but afraid of it being hard: Aggressiveness Torpid, Initial Level 0, Initial Occupation 50%, Growth Speed 50%, all three factors 50%. Difficulty is about 0.31 (the default is 1).',
              'The lower the difficulty, the less the Metadata multiplier gains. Maxing out the difficulty adds another 100%.',
            ],
          },
          {
            id: 'seed-home',
            q: 'What is in the birth system?',
            a: [
              'The birth star is always a G-type star.',
              'There is one Gas Giant or Ice Giant, and the birth planet is its moon.',
              'The starting planet has no silicon or titanium veins. You can sometimes pick up a little Titanium Ore by gathering rocks.',
              'The only rare resources possible are Fire Ice (about 60% of seeds) and Stalagmite Crystal (about 1%). No other rare resources.',
            ],
          },
          {
            id: 'df-settings',
            q: 'What do the Dark Fog settings mean?',
            a: [
              'Enemy Forces is on by default in a new game. Turn it off and there is no Dark Fog. Once the game starts you cannot change the settings, except Aggressiveness, which you can change with the Dark Fog Communicator by spending Metadata.',
              'Aggressiveness has six levels. Dummy never attacks. Passive only fights back when you hit it. Torpid, Normal, Sharp and Rampage attack on their own: the higher the level, the faster the threat fills and the more often they come.',
              'Initial Level 0 ~ 10: the level of nests and bases at the start. Initial Growth and Initial Occupation: how much the nests have grown at the start, and how many star systems already have nests. Max Density: the most space nests per star system.',
              'Growth Speed: how fast nests build and spread. Power Threat Factor and Combat Threat Factor: how much threat you add by using power and by fighting. Combat Experience Factor: how fast they gain experience when hit.',
            ],
          },
          {
            id: 'env-hazards',
            q: 'What happens with Environmental Hazards on?',
            a: [
              'Chosen when you start a new game. Off by default. When on, the mecha takes damage from the environment: hitting the ground fast, sitting in water, sulfuric acid or lava, sinking into a gas giant’s clouds, or flying into a star.',
              'Only the speed straight into the ground counts. The starting health survives about 1267 m/s. A hard landing also hurts buildings within 16 m.',
              'The Energy Shield uses 8 times as much energy to block environmental damage.',
              'The Metadata multiplier goes up, by at most 100%. With 1x resources and default Dark Fog settings, it goes from 200% to 260%.',
            ],
          },
          {
            id: 'vege-destruction',
            q: 'What does Vegetation Destruction do?',
            a: [
              'On by default: when the mecha walks or flies into trees, it knocks them down.',
              'When off, the mecha no longer breaks vegetation, and weapons do only one tenth of the damage to it. It does not change the Metadata multiplier.',
            ],
          },
          {
            id: 'df-hardest',
            key: '1 ~ 10',
            q: 'Which Dark Fog setting is hardest?',
            a: [
              'Difficulty is 1 by default and 10 with everything maxed.',
              'Max out just one setting: Initial Level 10 or Combat Experience Factor 1000% is hardest, both 1.5. Next are Rampage, Power Threat Factor 1000% and Combat Threat Factor 1000%, all 1.375. Max Density 3x is 1.36 and Initial Occupation 200% is 1.27.',
              'Aggressiveness and the two threat factors multiply with each other. When they are raised together, Aggressiveness matters most: with everything maxed, dropping only Rampage back to Normal takes difficulty from 10 to 7.',
              'A warning pops up when difficulty goes above 6.',
            ],
          },
          {
            id: 'solid-vs-orbital-ice',
            q: 'Why does the star map show Fire Ice when I can’t find a vein?',
            a: [
              'Ice Giants also supply Fire Ice. Upgrade Cosmic Exploration to level 2 and check the planets in your home system on the star map.',
              'If the star map lists Fire Ice veins, place a Mining Machine on a vein. If it lists Fire Ice as a product of an Ice Giant, use the mecha or an Orbital Collector.',
              'For a first batch, approach the Ice Giant and wait for the mecha to switch from sailing to flying. Click “Manual Collecting Resources on Gas Giant”. Both Fire Ice and Hydrogen go into your inventory.',
              'For automatic collection, research Gas Giants Exploitation and place an Orbital Collector on the Ice Giant’s equator. Each collector costs an entire Interstellar Logistics Station to build.',
              'Power another Interstellar Logistics Station at home and add a vessel. Set Fire Ice to Remote Receiver and make sure the station includes Orbital Collectors.',
              'With 2 Fire Ice you get 2 Graphene and 1 Hydrogen. Keep the Hydrogen moving out. Without Fire Ice, use 3 Energetic Graphite and 1 Sulfuric Acid to make the same 2 Graphene.',
            ],
          },
          {
            id: 'seed-monopole',
            key: '~20 ly',
            q: 'Where are Unipolar Magnets?',
            a: [
              'Only in systems with a Neutron Star or Black Hole: their rocky planets always have one.',
              'A 64-star cluster has 1 Neutron Star and 1 Black Hole. The nearest Unipolar Magnet is usually about 20 ly away, and 90% are within 10 to 32 ly.',
              'A 32-star cluster is closer, usually about 14 ly.',
              'The [Seed Finder](../seed/) shows the nearest one directly.',
              'Neutron Star and Black Hole systems have only 1 rocky planet.',
            ],
          },
          {
            id: 'seed-special-stars',
            key: '19 / 25 ly',
            q: 'How far are O-type stars and Black Holes?',
            a: [
              '64-star cluster: 1 Black Hole, 1 Neutron Star, 2 White Dwarfs, 1 to 3 Giants. At least 1 O-type star, mostly 1 to 2. About half of clusters have a Blue Giant.',
              'From the birth star: the nearest O-type star is usually about 19 ly away, White Dwarfs about the same, Black Holes and Neutron Stars usually about 25 ly.',
              'The nearest star to the birth star is always 2 to 3.2 ly away.',
              'The distances come from 3,000 seeds. Some seeds are much closer or much farther.',
            ],
          },
          {
            id: 'seed-rare-stars',
            q: 'Which stars have more rare resources?',
            a: [
              'The chance of rare resources depends on star type: highest at Red Dwarfs (M-type), Giants, White Dwarfs, Neutron Stars and Black Holes; O-type next; G, F and B lowest.',
              'The rocky planets of a White Dwarf always have Kimberlite Ore, Fractal Silicon and Grating Crystal.',
              'Organic Crystal only appears on ocean planets, so look at ordinary stars. There is none near White Dwarfs, Neutron Stars or Black Holes.',
            ],
          },
          {
            id: 'home-only-finish',
            q: 'How do I finish in my home system with no rare resources?',
            a: [
              'You can finish with enough ordinary ore. Make blue matrices from Magnetic Coils and Circuit Boards. Combine Hydrogen from oil refining with Energetic Graphite for red matrices. Store Refined Oil for Plastic, Organic Crystals and Sulfuric Acid. If either product backs up, the refinery stops.',
              'Upgrade Cosmic Exploration to level 2. Open the star map and look for Titanium Veins and Silicon Veins in your home system. Visit a planet with titanium first. For small amounts of silicon, smelt 10 Stone into 1 Silicon Ore.',
              'For yellow matrices, [bring back Titanium Ingots yourself](upgrades/#yellow-before-stations). Research Polymer Chemical Engineering. Make Organic Crystals from Plastic, Refined Oil and Water in a Chemical Plant. Research High-Strength Crystal, then add Titanium Ingots to make Titanium Crystals. Combine these with Diamonds smelted from Energetic Graphite.',
              'For purple matrices, make Sulfuric Acid from Refined Oil, Stone and Water. Add Energetic Graphite to make Graphene. Combine Graphene with Titanium Ingots for Carbon Nanotubes. Smelt High-purity Silicon into Crystal Silicon. Combine both parts with Plastic to make [Particle Broadband](recipes/#purple-no-rare), then add Processors.',
              'Green matrices take Graviton Lenses and Quantum Chips. Make Particle Containers from Electromagnetic Turbines, Copper Ingots and Graphene. Feed the containers, Iron Ingots and Deuterium into a Miniature Particle Collider. Combine the resulting Strange Matter with Diamonds to make Graviton Lenses.',
              'Turn some Hydrogen from oil refining into Deuterium in a collider. Use the rest with Titanium Crystals and Graphene to make Casimir Crystals. Add Titanium Glass to make Plane Filters, then combine those with Processors to make Quantum Chips.',
              'For white matrices, make Photon Combiners from Prisms and Circuit Boards, then add Graphene to make Solar Sails. [Launch the sails and collect Critical Photons](upgrades/#swarm-finish) in your home system. Use a collider to make Antimatter and combine it with all five colored matrices. Research “Mission Completed !” to finish.',
              'If Critical Photons come in slowly, [check the swarm’s power](dyson/#home-star-white). If ordinary ore runs low, [bring in more from nearby systems](upgrades/#early-rare-warp) to keep your existing lines running.',
              'If you have rare resources, check [which steps you can skip at each stage](new-game/#beginner-seed) and switch just the line that is short of materials.',
            ],
          },
          {
            id: 'beginner-seed',
            q: 'What does each rare resource save on the way to white science?',
            a: [
              'Follow the [ordinary route](new-game/#home-only-finish) for blue, red and your first yellow matrices. If your home system has Fire Ice or Stalagmite Crystal, you can use them for purple science. Once you reach purple science, [import other rare resources](upgrades/#early-rare-warp) to ease the shortage that is holding you up.',
              'Standard and rare recipes in research order, without Proliferator.',
              {
                head: ['Rare resource', 'Standard route', 'With this resource'],
                rows: [
                  ['Yellow matrices · Titanium Crystals and Diamonds'],
                  ['Organic Crystal', 'Make Plastic, then combine it with Refined Oil and Water to make Organic Crystals', 'Mine the crystals directly. Each yellow matrix saves 5 Refined Oil and 2 Energetic Graphite. The Titanium Crystal still needs 3 Titanium Ingots'],
                  ['Kimberlite Ore', 'Smelt Coal into Energetic Graphite, then smelt that into Diamonds', 'Smelt 1 Kimberlite Ore directly into 2 Diamonds, enough for 2 yellow matrices. This also saves Coal when making Graviton Lenses'],
                  ['Purple matrices · Particle Broadband and Processors'],
                  ['Sulfuric acid ocean', 'Make Sulfuric Acid from Refined Oil, Stone and Water, then use it for Graphene', 'Draw acid with a Water Pump and skip the Chemical Plants that make acid. The same pumps can supply your Titanium Alloy line'],
                  ['Fire Ice', 'Use 3 Energetic Graphite and 1 Sulfuric Acid to make 2 Graphene', 'Use 2 Fire Ice for the same 2 Graphene and skip Sulfuric Acid. You also get 1 Hydrogen. Keep it moving out'],
                  ['Stalagmite Crystal', 'Each purple matrix needs 2 Carbon Nanotubes made from 3 Graphene and 1 Titanium Ingot', 'Feed 6 Stalagmite Crystals directly into a Chemical Plant for those 2 Carbon Nanotubes. You can skip Graphene entirely on this line'],
                  ['Fractal Silicon', 'For each purple matrix, smelt 2 High-purity Silicon into 2 Crystal Silicon', 'Make 2 Crystal Silicon from 1 Fractal Silicon in an Assembling Machine. You save 2 High-purity Silicon, but still need some for Processors'],
                  ['2 green matrices need 1 Graviton Lens and 1 Quantum Chip'],
                  ['Unipolar Magnet', 'For the lens, make 2 Particle Containers from Electromagnetic Turbines, Copper Ingots and Graphene', 'Use 20 Unipolar Magnets and 4 Copper Ingots. This saves 4 Electromagnetic Turbines and 4 Graphene'],
                  ['Grating Crystal', 'For the chip, use 2 Titanium Crystals to make 2 Casimir Crystals', 'Substitute 16 Grating Crystals for the Titanium Crystals. This saves 2 Organic Crystals and 6 Titanium Ingots. Graphene and Hydrogen usage stays the same'],
                  ['White matrices · Solar Sails for Critical Photons'],
                  ['Grating Crystal', 'For 2 Solar Sails, make 2 Prisms from 3 Glass, then add a Circuit Board to make a Photon Combiner', 'Use 1 Grating Crystal in place of the 2 Prisms. Skip both Glass smelting and Prism assembly. You still need the Circuit Board and Graphene'],
                ],
              },
              'Change just the step that is holding you up. For instance, if you have Stalagmite Crystal for Carbon Nanotubes, you can skip the search for Fire Ice or a sulfuric acid ocean for that line.',
              'The final white matrix recipe still takes all five colored matrices and Antimatter.',
            ],
          },
        ],
      },
      {
        id: 'basics',
        title: 'Beginner questions',
        pageTitle: 'Dyson Sphere Program beginner questions: power, Foundation, fuel',
        pageDescription: 'Early power, why a building will not place, a full inventory, mecha fuel, and how to fly to other planets and star systems.',
        items: [
          {
            id: 'early-power',
            key: '2.16 MW',
            q: 'What should I use for early power?',
            a: [
              'Wind Turbine: burns no fuel and works the same day and night. Each one makes 300 kW times the wind energy utilization.',
              'Solar Panel: burns no fuel. In full sun each panel makes 360 kW times the Solar Energy Ratio. Panels keep generating for a while after sunset. Store extra power in Accumulators.',
              'Thermal Power Plant: 2.16 MW each. It needs fuel all the time. Coal, Crude Oil, Fire Ice, Refined Oil and Hydrogen all work.',
              'Tip: place Wind Turbines first. Add Thermal Power Plants once you have Coal. Once you have silicon, build Solar Panels with Accumulators.',
              'Thermal power runs short later on. One Miniature Particle Collider uses 12 MW, as much as 5.6 Thermal Power Plants. 100 Negentropy Smelters need 288 MW, about 134 Thermal Power Plants. Later, switch to Mini Fusion Power Plants (15 MW) and Artificial Stars (72 MW). Or build a Dyson sphere and collect power with Ray Receivers.',
            ],
          },
          {
            id: 'build-red',
            q: 'Why is the building red and cannot be placed?',
            a: [
              '"Collide with other object": it hits another building or belt. This is the most common one.',
              '"Out of building range": you are too far from the mecha. Move closer. "Foundation required": the ground is water or a low spot. Lay Foundation first.',
              '"Lack Item": you do not have this building. Placing by hand only checks your Inventory, not tech.',
              'Some buildings need a minimum gap. Power poles, Wind Turbines and Logistics Stations all report an error when too close. A Mining Machine needs veins of a single ore type in range. A Water Pump must sit on water.',
              '"Conveyor Belt can\'t be directly connected...": a belt cannot feed a factory directly. Put a Sorter between them.',
            ],
          },
          {
            id: 'sorter-stuck',
            q: 'Why does my Sorter not pick anything up?',
            a: [
              'Click the Sorter and read its status. "Waiting for cargo": there is nothing to pick up. "Idle": the machine on the other side has enough input for now. "Waiting to unload": it cannot put the item down. For example the belt is jammed or the box is full.',
              'From a factory, a Sorter only takes finished products. It cannot take out the inputs you put in. When feeding a factory, it only takes the items that factory is missing.',
              'With a filter set, it takes only that one item. The direction is fixed when you place it. Whichever end you drag from is where it takes, and the other end is where it puts.',
              'Below 10% power it does not move.',
            ],
          },
          {
            id: 'inventory-full',
            q: 'What if my Inventory is full?',
            a: [
              'What does not fit goes to the matching slot in the Logistics List first. If that is full too, it drops on the ground.',
              'Research "Inventory Capacity" for more slots. The Logistics List only exists after you research "Distribution Logistics System".',
              'Put a Logistics Distributor on top of a Depot, load Logistics Bots, and pick an item. Then, in "Logistics" next to your Inventory, set a request range for that item. If you have too little, it is sent to you. If you have too much, it is taken away.',
              'Tip: near home, set up a Depot on "Collect all types". When your Inventory is full, lower the limit and let the Logistics Bots collect it.',
            ],
          },
          {
            id: 'dismantle-items',
            q: 'Where do dismantled items go?',
            a: [
              'The building and everything inside it go back to your Inventory. Half-finished materials in a factory are returned too.',
              'What does not fit in your Inventory goes to the matching slot in the Logistics List. If that is full too, it drops on the ground. Items on the ground do not vanish (Dark Fog drops do). Walk close and you pick them up.',
              'Depots and Logistics Stations often hold a lot. A pop-up asks before you dismantle them. Tip: free up Inventory space before dismantling.',
            ],
          },
          {
            id: 'upgrade-in-place',
            q: 'Can I upgrade buildings in place?',
            a: [
              'Yes, no need to dismantle. Open "Upgrade Mode" in the build menu and click. The building is swapped for the next tier on the spot. Recipes and connections stay.',
              'These can be upgraded: Conveyor Belts, Sorters, Assembling Machines, Smelters, Chemical Plants, Matrix Labs. Mining Machines, Depots and Logistics Stations cannot.',
              'Each upgrade takes 1 new building from your Inventory. The old building goes back to your Inventory.',
              'You can box-select a whole area. For Conveyor Belts, hold Shift to upgrade a whole belt at once.',
            ],
          },
          {
            id: 'foundation',
            q: 'What is Foundation for?',
            a: [
              'Foundation levels the ground. To build on water or in a low spot, lay Foundation first. After “Steel Smelting”, Wind Turbines and Holo Beacons can go on water without it.',
              'On land you can build without it. The building flattens high ground by itself and gives you the Soil Pile it digs up.',
              'Foundation can also be painted and decorated. Terrain can be restored, and the Foundation you used is returned.',
              'Tip: only lay Foundation when you expand onto water or low ground, or when you want it to look nice.',
            ],
          },
          {
            id: 'mecha-fuel',
            key: '12×',
            q: 'What is the best fuel for the mecha?',
            a: [
              'Better fuel refills core energy faster. Counting Coal as 1x:',
              {
                head: ['Fuel', 'Refill (x)'],
                rows: [
                  ['Coal', '1'],
                  ['Energy Shard', '1.2'],
                  ['Fire Ice', '1.4'],
                  ['Energetic Graphite', '1.5'],
                  ['Hydrogen', '2'],
                  ['Full Accumulator', '2'],
                  ['Proliferator Mk.III', '2.5'],
                  ['Hydrogen Fuel Rod', '3'],
                  ['Crystal Explosive Unit', '3'],
                  ['Deuteron Fuel Rod', '4'],
                  ['Antimatter Fuel Rod', '6'],
                  ['Strange Annihilation Fuel Rod', '12'],
                ],
              },
              'Log, Plant Fuel, Organic Crystal, Diamond, Graphene and Carbon Nanotube are below 1x, slower than Coal.',
              'A used-up Accumulator comes back empty. While Energy Shard burns, hand-crafting is also 1.5x faster. Fuel sprayed with proliferator is a bit faster still.',
            ],
          },
          {
            id: 'darkfog-defense',
            q: 'How do I defend against Dark Fog first?',
            a: [
              'The Gauss Turret uses bullets. You can build it right on a Conveyor Belt, and one belt can feed a whole row of turrets. The Laser Turret needs no ammo, but it uses a lot of power.',
              'The Battlefield Analysis Base sends combat drones to guard your base. After you research Auto Reconstruction Marking, it also rebuilds destroyed buildings by itself.',
              'The Planetary Shield Generator only blocks damage coming from space. For targets in space, use Missile Turrets and Plasma Turrets.',
              'Tip: at the start, place a few Gauss Turrets on the side nearest a Dark Fog base and feed them bullets by belt. Place a Battlefield Analysis Base early. A Signal Tower makes nearby Dark Fog build units faster, so think before you place one.',
            ],
          },
          {
            id: 'mecha-destroyed',
            q: 'What if my mecha is destroyed?',
            a: [
              'You can load a save. Or spend Metadata and pick one of two options: "Redeploy" returns you to the starting planet and drops everything you carry where you died. "Reassemble" revives you on the spot and keeps your items. It costs double.',
              'The first revival costs Metadata worth 6 Electromagnetic Matrices (12 for Reassemble). Later ones cost more and more.',
              'If you do not have enough Metadata, you can choose "Continue in Sandbox Mode". But this save can no longer earn Metadata or achievements.',
            ],
          },
          {
            id: 'station-slot-modes',
            q: 'What do Provider, Receiver and Depot mean?',
            a: [
              '"Provider": other stations can take items from here. "Receiver": items are brought in from other stations, up to the limit set on the slider. "Depot": Logistics Drones and Interstellar Logistics Vessels both ignore it. It only stores items.',
              'Each slot of an interstellar station has two sets. The local set is for Logistics Drones. The interstellar set is for Interstellar Logistics Vessels. They do not affect each other. For example, "Remote Receiver + Local Provider" means vessels bring items in, then Logistics Drones spread them around the planet.',
              'Conveyor Belts ignore these three settings. You can feed any slot that is not full, and take from any slot.',
            ],
          },
          {
            id: 'fly-to-planet',
            q: 'How do I fly to another planet?',
            a: [
              '"Drive Engine" level 1 allows low flight. Level 2 allows going into space.',
              'After takeoff, climb. At about 50 m height with some speed, you enter Cruise Mode. Aim the crosshair at a planet and you will land on it.',
              'In Cruise Mode, only speeding up, slowing down and turning use core energy. Steady flight uses none. Better fuel refills energy faster: Hydrogen Fuel Rod 3 times, Deuteron Fuel Rod 4 times, Antimatter Fuel Rod 6 times.',
              'Tip: fill the fuel before takeoff and turn on "Auto Fuel Replenish".',
            ],
          },
          {
            id: 'interstellar-flight',
            key: '1 warper / jump',
            q: 'How do I fly to another star system?',
            a: [
              'You need “Drive Engine” level 4 to warp. Level 5 makes warp faster.',
              'Pick a target in the Starmap and set “Navigate”. Arrows then guide you in space. The game has no autopilot, so you fly yourself.',
              'First fly away from the planet, far enough above the ground to warp. Each warp uses 1 Space Warper. The mecha’s warper slot holds up to 20. Turn on auto-refill and it tops up from your inventory.',
              'Starting a warp and warping both use a lot of core energy. When the core is nearly empty, you drop out of warp. Fill the fuel before you go.',
              'Warp is slower close to a star or a planet. If you fly straight at a planet and get close, you drop out of warp.',
              'The Starmap shows about how long the trip takes.',
            ],
          },
          {
            id: 'mecha-warp-energy',
            key: '16 MJ × AU',
            q: 'Why can’t I warp after upgrading the Drive Engine?',
            a: [
              'To start a warp, you need 16 MJ of core energy for each 1 AU/s of max warp speed. If not, you get “Mecha energy too low. Can’t warp.”',
              '12 AU/s needs 192 MJ. Each Drive Engine level adds 3 AU/s, so the bar rises by 48 MJ. At max, 300 AU/s needs 4.8 GJ.',
              'Drive Engine level 4 needs Mecha Core level 4 (1.6 GJ) first, so when you first can warp, you have plenty.',
              'If you keep raising the Drive Engine but not the Mecha Core, warp stops working: with core level 4, from Drive Engine level 34 even a full core is not enough; with core level 5, from level 67. Max speed needs core level 6.',
              'A core that is not full can also fall below the bar. Warping drains energy the whole time: about 38 MW at 12 AU/s, about 960 MW at 300 AU/s.',
            ],
          },
          {
            id: 'sorter-disconnect-on-load',
            q: 'After loading a save, how do I tell which end of a Sorter has lost its connection?',
            a: [
              'Click the Sorter and read its status. Even with full power, it can lose its connection at either end.',
              '“Infeed port failed” means the pickup end is disconnected. “Outfeed port failed” means the delivery end is disconnected. “Connection failed” means both ends are disconnected.',
              'For a Sorter feeding an Assembling Machine from a belt, the belt is the infeed and the machine is the outfeed. The ends swap roles when the Sorter takes products out.',
              'The game checks both connections when it loads a save. If a whole row stops, check a few Sorters for the same error, then inspect the belt or buildings on that side.',
            ],
          },
          {
            id: 'delivery-package-stack',
            key: '2 ~ 10 stacks',
            q: 'How many items fit in one Logistics List slot?',
            a: [
              'The Logistics List sits next to your Inventory. It appears after you research “Distribution Logistics System”. One slot holds several stacks, more than an Inventory slot: 2 stacks at first. Iron Ingots stack to 100, so one slot holds 200.',
              'Stacks per slot by “Inventory Capacity” level:',
              {
                head: ['Inventory Capacity', 'Stacks per slot'],
                rows: [
                  ['Up to level 2', '2'],
                  ['Level 3', '4'],
                  ['Level 4', '6'],
                  ['Level 5', '8'],
                  ['Level 6', '10'],
                ],
              },
              'Every Inventory Capacity level adds Inventory slots, and levels 3–6 also add 2 stacks per Logistics List slot. At level 6 a slot holds 10 stacks, 1000 Iron Ingots.',
              'Slots: Distribution Logistics System gives 1 column, and Inventory Capacity levels 4 and 7 add 1 more each, up to 3 columns. It has as many rows as your Inventory.',
            ],
          },
          {
            id: 'mecha-upgrades',
            key: '5 ly/s',
            q: 'How fast can the mecha go, and how much energy can it store?',
            a: [
              'Walking: 6 m/s at the start, 16 m/s at “Mechanical Frame” level 8 (max).',
              'Flying: up to 1000 m/s, and 2000 m/s at “Drive Engine” level 3.',
              'Warp: Drive Engine level 4 allows it, up to 12 AU/s. From level 5 each level adds 3 AU/s, up to level 100 with 300 AU/s, which is 5 ly/s.',
              'Core energy depends on “Mecha Core”:',
              {
                head: ['Mecha Core', 'Core energy (MJ)'],
                rows: [
                  ['Start', '120'],
                  ['Level 1', '200'],
                  ['Level 2', '400'],
                  ['Level 3', '800'],
                  ['Level 4', '1,600'],
                  ['Level 5', '3,200'],
                ],
              },
              'From level 6 each level adds another 2.4 GJ.',
              'Energy from fuel: 800 kW at the start (times the fuel multiplier). “Energy Circuit” level 4 gives 1.6 MW, level 5 gives 2.4 MW, then each level adds 1 MW.',
            ],
          },
          {
            id: 'mecha-replace-fuel',
            q: 'What happens to the energy left in a fuel rod if I switch fuels early?',
            a: [
              'Clicking “Residual clearance progress” discards the energy left in the fuel rod currently in use. The mecha keeps the Core Energy it has already gained.',
              'Adding fuel to the chamber lets the current rod keep burning. The button appears when your hand is empty and the next fuel differs in type or spray level.',
              'If you clear an Accumulator (full) while it is in use, you get an empty Accumulator back. The remaining charge is lost.',
            ],
          },
          {
            id: 'foundation-sand',
            key: '100,000',
            q: 'How much Soil Pile do Foundation and filling a Dark Fog base pit cost?',
            a: [
              'It depends on the height difference. Cutting high ground gives Soil Pile back; filling low ground costs it. For the same height, cutting gives back 2 times what filling costs.',
              'The bigger the height difference, the wider the ring around it that gets leveled too. So laying Foundation on water or in a deep pit costs a lot of Soil Pile.',
              'Filling the pit left by a Dark Fog ground base (the Core Driller): 100,000 Soil Pile, plus the soil to level a ring around it. The “Refill Core Driller” button’s tooltip shows how much.',
              'Spraying Foundation with Proliferator saves Soil Pile: with all Mk.III Foundation, filling costs only 80%, and a pit only 80,000.',
              'Restore Terrain gets no discount. The Foundation used comes back, but without Proliferator.',
            ],
          },
        ],
      },
      {
        id: 'why-stopped',
        title: 'Why isn’t it working?',
        pageTitle: 'Dyson Sphere Program not working: grey blueprint, idle factory',
        pageDescription: 'Why a blueprint is grey, a factory stopped, a lab is idle, Drones and Vessels do not deliver, or Ejectors do not fire.',
        items: [
          {
            id: 'factory-status',
            key: '100 / 10 / 20',
            q: 'Why did my factory stop?',
            a: [
              '“Lack of material”: one of the inputs is not enough for one cycle.',
              '“Product overflow”: nobody takes the finished items away. A Smelter stops at 100 stored, an Assembler at 10 cycles of output, and a Chemical Plant, Oil Refinery or Particle Collider at 20 cycles.',
              'For a recipe with several products, any one product that is full stops the whole machine. For example, if nobody takes the Hydrogen from Plasma Refining, the refinery stops.',
              '“Insufficient power” slows it in proportion, and below 10% power it stops completely.',
            ],
          },
          {
            id: 'lab-idle',
            q: 'Why is my lab idle?',
            a: [
              'The Matrix Lab must be set to research mode. All labs work on the first item in the queue together; you cannot pick one each.',
              '“Waiting for technology” means the queue is empty, paused, or the first tech still needs another tech researched.',
              '“Lack of matrix” means the tech needs a matrix that is missing. A lab holds at most 10 of each matrix.',
              'Below 10% power it stops.',
            ],
          },
          {
            id: 'bp-grey',
            q: 'Why is my blueprint greyed out?',
            a: [
              'The blueprint button in the build bar is grey: you have not researched Mass Construction yet.',
              'The blueprint has more buildings or foundations than Mass Construction allows, so the whole paste turns red. Upgrading Mass Construction raises the limit, and the last two levels remove it.',
              'Blueprints do not work on gas giants.',
              'One building in red: it hits something else; Matrix Labs or Storage are stacked too high (upgrade Vertical Construction); a belt is too steep without Super Magnetic Field Generator; a miner covers no veins or more than one ore type; an Orbital Collector is not on the equator.',
              'The game does not check whether the buildings in a blueprint are unlocked. [Missing buildings appear as ghosts](blueprint-code/#bp-without-items).',
            ],
          },
          {
            id: 'drone-delivery',
            q: 'Why won’t my Logistics Drones deliver?',
            a: [
              'Both stations must be on the same planet. For the same item, one is set to “Local Provider” and the other to “Local Receiver”. “Depot” does not pair.',
              'The sending station needs a free drone and power: 0.8 MJ per trip, plus 40 kJ per meter.',
              'The provider’s stock must be above (drone capacity − 1) times “Min. Load of Drones”, which is 10% by default. The receiver must still have room in that slot.',
              'The distance must be within “Drone transport range”, which is the whole planet by default.',
            ],
          },
          {
            id: 'ship-not-leaving',
            q: 'Why won’t my Logistics Vessels leave?',
            a: [
              'Both must be Interstellar Logistics Stations on different planets. For the same item, one is set to “Remote Provider” and the other to “Remote Receiver”.',
              'The supplying station needs enough available stock to meet the minimum load. The default is 100%, usually a full vessel. If the slot has a lower storage limit, reaching that limit is enough.',
              'The station needs a free vessel and enough power, and the distance must be within “Vessel transport range”.',
              'With the default settings, trips of 12 AU or more require vessel warp to be unlocked and at least 2 Space Warpers at the dispatching station.',
              'With Self-check Pairing or Designated Pairing, tasks with no pairing set get no vessels.',
            ],
          },
          {
            id: 'construction-drones',
            q: 'Why are my Construction Drones slow?',
            a: [
              'How many fly at once depends on the Communication Control tech. How fast they fly depends on the Drone Engine tech.',
              'Flying drones use energy from the Mecha Core. If it runs low they slow down, and if it runs out they stop.',
              'No new drones are sent while the mecha is flying faster than 20 m/s. If you leave the planet, drones that have not finished are recalled.',
            ],
          },
          {
            id: 'launch-not-firing',
            key: '5° ~ 60°',
            q: 'Why won’t my ejectors and silos fire?',
            a: [
              'EM-Rail Ejector: no orbit chosen, no Solar Sails, not enough power, the star is not 5° to 60° above the horizon, or another planet blocks the path.',
              'Vertical Launching Silo: when the Dyson sphere has no node or frame that still needs structure, it shows “Idle, No demand”. It also holds fire when only shell surface is left, since shells need Solar Sails.',
            ],
          },
          {
            id: 'input-buffer',
            key: '3 s',
            q: 'How much input does a factory stock up?',
            a: [
              'It stocks each input for about 3 seconds: as many cycles as it can do in 3 seconds, plus 1, and at least 2.',
              'Examples: for Iron Ingot, an Arc Smelter stocks 4 Iron Ore, a Negentropy Smelter 10.',
              'With Proliferator on speedup it uses the faster speed and stocks a bit more; on extra products it does not change.',
              'A Sorter drops its whole stack in at once, so the real amount can be a bit more.',
              'A Matrix Lab doing research stocks 10 of each matrix. A lab making matrices mostly stocks 6 of each input.',
            ],
          },
        ],
      },
      {
        id: 'upgrades',
        title: 'Tech and upgrades',
        pageTitle: 'Dyson Sphere Program tech and upgrades: titanium to Solar Sails',
        pageDescription: 'What to upgrade first, what each upgrade does and why a tech may still be locked. Then bring home titanium, unlock warp with purple matrices and finish with Solar Sails.',
        items: [
          {
            id: 'upgrades-first',
            q: 'What should I upgrade first?',
            a: [
              'Mass Construction level 1: you need it to use blueprints.',
              'Communication Control and Drone Engine: you build faster, so pasting blueprints is faster too.',
              'Drive Engine: level 2 to go to other planets, level 4 to jump between star systems. Energy Circuit and Mecha Core: flying and drones both use core energy.',
              'Once logistics is spread out, upgrade Logistics Carrier Engine and Logistics Carrier Capacity. Keep upgrading Vein Utilization over the long run.',
            ],
          },
          {
            id: 'upgrades-mecha',
            q: 'What do the mecha and building upgrades do?',
            a: [
              'Drive Engine: level 1 low-altitude flight, 2 space, 3 faster flight, 4 warp, 5 faster warp.',
              'Mecha Core: core energy cap and durability. Energy Circuit: energy recovers faster. Mechanical Frame: walk faster. Inventory Capacity: bigger inventory.',
              'Communication Control: more Construction Drones, and at some levels each trip builds more. Drone Engine: drones fly faster.',
              'Mass Construction: level 1 unlocks blueprints, and later levels raise how many buildings one blueprint can hold. Vertical Construction: Matrix Labs, Storage and Storage Tanks stack higher.',
            ],
          },
          {
            id: 'upgrades-factory',
            q: 'What do the production and logistics upgrades do?',
            a: [
              'Research Speed: labs research faster. Vein Utilization: mining takes less and goes faster, and more drops in combat mode.',
              'Logistics Carrier Engine: Drones, Distributor drones and Vessels all fly faster, and level 4 lets vessels warp. Logistics Carrier Capacity: one trip carries more, and from level 9 each station slot holds more.',
              'Station Integrated Logistics: how many layers a station stacks when it outputs. The Pile Sorter ones: how many items a Pile Sorter takes at once and how many layers it stacks.',
              'Solar Sail Life, Ray Transmission Efficiency and Solar Sail Attaching Speed are for Dyson spheres. Cosmic Exploration sets how far you can see ore.',
            ],
          },
          {
            id: 'tech-implicit-prereq',
            q: 'Why can’t I queue the next upgrade level?',
            a: [
              'It needs a “Mecha Core” level. The later levels of the mecha upgrades each need Mecha Core at a certain level first. The tech tree draws no line for this, but when you select the tech it shows a “Require [ … ]” line with the Mecha Core icon and level.',
              'Mecha Core does not have to be finished: queue it first, then queue the upgrade, and it goes in.',
              'Mecha Core level each upgrade needs:',
              {
                head: ['Upgrade', 'Mecha Core level needed'],
                rows: [
                  ['Mechanical Frame', 'Levels 1–2 need 1, 3–4 need 2, 5 needs 3, 6–7 need 4, 8 needs 5'],
                  ['Inventory Capacity', 'Levels 1–2 need 1, 3–4 need 2, 5 needs 3, 6 needs 5'],
                  ['Communication Control', 'Levels 1–2 need 1, 3 needs 2, 4 needs 3, 5 needs 4, 6 and up need 5'],
                  ['Energy Circuit', 'Levels 1–5 each need the same level, 6 and up need 5'],
                  ['Drone Engine', 'Levels 1–5 each need the same level, 6 and up need 5'],
                  ['Mass Construction', 'Levels 1–2 need 1, 3 needs 2, 4 needs 3, 5 needs 4, 6 needs 5'],
                  ['Energy Shield', 'Level 1 needs “Electromagnetism”, 2 and 3 the same level, 4 none, 5 needs 4, 6 and up need 5'],
                  ['Drive Engine', 'Levels 1–4 each need the same level; level 4 also needs “Gravitational Wave Refraction”'],
                ],
              },
              'Other upgrades have hidden prerequisites too. For example, “Research Speed” level 1 needs “Information Matrix” first, and “Logistics Carrier Engine” level 4 needs Drive Engine level 4. Missing matrices never block queuing; research just cannot progress.',
            ],
          },
          {
            id: 'mecha-research',
            key: '300 kW',
            q: 'When the mecha researches by itself, where do the materials come from, how fast is it, and how much energy does it use?',
            a: [
              'The mecha researches the current tech in the queue alongside your labs, taking materials from your Inventory. The switch is “Consumable Inventory items” under “Manual Research (Icarus)”, on by default in a new game.',
              'When labs are on a matrix tech, the mecha also takes the matrices in your Inventory to research it. It takes everything the tech still needs in one go. Switching to another tech does not return them; they go back only when you turn the switch off or the queue is empty, and what does not fit in a full Inventory drops on the ground.',
              'Speed: 60 hash per second at the start, the same as one fully powered Lab without Proliferator. Each “Research Speed” level adds 60 for the mecha too. Sprayed matrices give the mecha no extra research.',
              'Energy: 300 kW of core energy while researching. If the core cannot pay, research stops completely, instead of slowing in proportion like a lab.',
              'Some techs only the mecha can research, not labs: the opening Electromagnetism, Electromagnetic Matrix, Basic Assembling, Automatic Metallurgy and Basic Logistics System; level 1 of Mecha Core, Mechanical Frame, Inventory Capacity, Energy Circuit, Mass Construction and Drive Engine; and the 5 Dark Fog techs. While one of these is first in the queue, all labs stop until the mecha finishes it.',
            ],
          },
          {
            id: 'cosmic-exploration',
            key: '6 ly',
            q: 'What does each Cosmic Exploration level show?',
            a: [
              'Level 1: the veins on your current planet, plus planets where you have built factories.',
              'Level 2: all reserves in your current system.',
              'Level 3: systems within 6 ly of the mecha, not of the birth star.',
              'Level 4: the whole cluster. Wherever a level shows reserves, it shows rare resources too.',
            ],
          },
          {
            id: 'yellow-before-stations',
            q: 'How do I get titanium for yellow science before I unlock interstellar shipping?',
            a: [
              'Fly there yourself and bring back 8 full stacks of Titanium Ingots (800 ingots). That covers the titanium for your first stations and vessels too.',
              'Upgrade Mecha Core and then Drive Engine to level 2 to [fly to another planet](basics/#fly-to-planet). With Cosmic Exploration at level 2, open the Starmap and look for titanium veins on another planet in your home system.',
              'Research Titanium Smelting. Pack fuel, power generators, Mining Machines and Arc Smelters. Smelt the ore on the mining planet. Each ingot takes 2 Titanium Ore. Both stack to 100, so carrying ingots saves half the space.',
              'Back home, set aside 200 ingots. Combine the other 600 with Organic Crystals to make Titanium Crystals. Feed those and Diamonds into Matrix Labs to make 200 Structure Matrices (yellow science).',
              'Without Proliferator, High-Strength Titanium Alloy takes 80 yellow matrices and Interstellar Logistics System takes 120. Save your first batch for those two. The other prerequisites need no yellow science.',
              'Use 80 of the ingots you saved to build two Planetary Logistics Stations. Smelt the remaining 120 into Titanium Alloy. Use the alloy to turn both stations into Interstellar Logistics Stations and build two Interstellar Logistics Vessels.',
              'Place one station and one vessel on each planet. Feed Titanium Ingots into the mining planet’s station and set them to Remote Provider. Set them to Remote Receiver at home.',
            ],
          },
          {
            id: 'early-rare-warp',
            q: 'How do I import Sulfuric Acid and Organic Crystals before green science?',
            a: [
              'With yellow matrices you can research Gravitational Wave Refraction and make 1 Space Warper from 1 Graviton Lens. Purple matrices let you unlock warp for both your mecha and your vessels.',
              'Raise Mecha Core and Drive Engine to level 4 to [warp there yourself](basics/#interstellar-flight). Each warp costs 1 Space Warper. Save enough for the return trip.',
              'Place Water Pumps on the shore of a sulfuric acid ocean and Mining Machines on Organic Crystal veins. Supply power and belt each product into an Interstellar Logistics Station on its planet. Set it to Remote Provider.',
              'Upgrade Logistics Carrier Engine to level 4. Set the goods to Remote Receiver at your home Interstellar Logistics Station. Supply power, vessels and Space Warpers. With default settings the dispatching station needs 2 warpers per round trip.',
              'Use the Sulfuric Acid directly for Graphene and Titanium Alloy, and the Organic Crystals for Titanium Crystals. Once you have green science running, switch to making 8 Space Warpers from 1 Gravity Matrix.',
            ],
          },
          {
            id: 'swarm-finish',
            q: 'How do I finish the game with Solar Sails and no rockets?',
            a: [
              'Finish researching “Mission Completed !” to win. A Dyson Swarm can power your Ray Receivers. There is no power target to meet, so you can skip Vertical Launching Silo and Dyson Sphere Stress System.',
              'With blue and red matrices, research Photon Frequency Conversion and Super Magnetic Field Generator, then Solar Sail Orbit System. Select an orbit on an EM-Rail Ejector and feed it Solar Sails. Keep launching replacements as the sails expire.',
              'Build a Ray Receiver in the same star system. Once you have green matrices, research Planetary Ionosphere Utilization, then Dirac Inversion Mechanism. Switch the receiver to Photon Generation. It can produce Critical Photons without a Graviton Lens.',
              'Research High-Strength Lightweight Structure even if you skip rockets. It unlocks Frame Material, and each Miniature Particle Collider needs 20 units.',
              'Select Mass-energy Storage on the collider and feed it Critical Photons. Take out both Antimatter and Hydrogen. If Hydrogen backs up, the collider stops.',
              'Research Universe Matrix. Feed Antimatter and all five colored matrices into Matrix Labs to make white matrices. Use them to research “Mission Completed !”, which takes 4,000 Universe Matrices without Proliferator.',
            ],
          },
          {
            id: 'mecha-shield-full-energy',
            q: 'How much energy does it take to fully charge the mecha\'s shield?',
            a: [
              'Charging transfers Core Energy into the shield. From empty to full, the total Core Energy used equals the shield capacity at that level.',
              'Energy needed to charge the shield from empty to full:',
              {
                show: 'table',
                head: ['Energy Shield level', 'Energy to fill (MJ)'],
                rows: [
                  ['Level 1', '100'],
                  ['Level 2', '300'],
                  ['Level 3', '500'],
                  ['Level 4', '700'],
                  ['Level 5', '1000'],
                  [],
                  ['Level 6', '1500'],
                  ['Level 10', '3500'],
                  ['Level 20', '8500'],
                  ['Level 25', '11000'],
                  ['Level 26', '11500'],
                ],
              },
              'Starting at level 6, each level adds 500 MJ to the energy needed for a full charge. This continues after level 26.',
            ],
          },
          {
            id: 'infinite-tech-matrix-cost',
            key: '+8,000/level',
            q: 'How many Universe Matrices do the endless upgrades take?',
            a: [
              'Endless upgrades only take Universe Matrix and go up to level 10,000. What level 10 and level 20 each cost:',
              {
                head: ['Tech', 'Level 10 (thousands)', 'Level 20 (thousands)'],
                rows: [
                  ['The same amount more each level'],
                  ['Ray Transmission Efficiency', '6', '26'],
                  ['Vein Utilization', '20', '60'],
                  ['Research Speed', '56', '136'],
                  ['Faster and faster'],
                  ['Mecha Core', '15', '120'],
                  ['Enhanced Structure', '20', '135'],
                  ['Logistics Carrier Engine', '32', '392'],
                  ['Kinetic Weapon Damage', '60', '480'],
                  ['Explosive Weapon Damage', '60', '480'],
                  ['Energy Circuit', '60', '480'],
                  ['Energy Weapon Damage', '150', '1,350'],
                  ['Combat Drone Damage', '214', '1,534'],
                ],
              },
              'Ray Transmission Efficiency, Vein Utilization and Research Speed go up by 2,000, 4,000 and 8,000 each level; the others grow with the square of the level. Energy Shield only becomes endless at level 26, which already takes 462,000. Sprayed matrices cut the cost somewhat.',
            ],
          },
          {
            id: 'tech-buyout-cost',
            q: 'How much Metadata does buying a tech cost? Is it cheaper when it is half researched?',
            a: [
              'It is one for one with matrices: for each matrix the tech still needs, you pay Metadata for one of the same matrix, so half researched costs half. For example, “High-Efficiency Plasma Control” needs 50 Electromagnetic Matrices, so buying it costs 50 Electromagnetic Matrix Metadata, or 25 if it is half done.',
              'The opening techs that take items have a fixed price, in Electromagnetic Matrix Metadata only:',
              {
                head: ['Tech', 'EM Matrix Metadata'],
                rows: [
                  ['Opening techs'],
                  ['Electromagnetism', '10'],
                  ['Electromagnetic Matrix', '40'],
                  ['Basic Assembling', '40'],
                  ['Automatic Metallurgy', '40'],
                  ['Basic Logistics System', '40'],
                  ['Upgrades, level 1'],
                  ['Mecha Core', '20'],
                  ['Mechanical Frame', '100'],
                  ['Inventory Capacity', '100'],
                  ['Mass Construction', '100'],
                  ['Energy Circuit', '200'],
                  ['Drive Engine', '200'],
                ],
              },
              'If one of these is partly researched, the price drops in proportion, but it is always at least 1.',
              'The tech being researched right now has no buy button: cancel it from the queue first (the progress made stays). The button also hides when the research queue is full. Prerequisites must be researched; being in the queue does not count. The 5 Dark Fog techs cannot be bought.',
              'Only Metadata from another cluster address can be spent, not what this cluster makes. After your first purchase, this save cannot earn 7 achievements (see the [Metadata and achievements group](achievements/)).',
            ],
          },
        ],
      },
      {
        id: 'power',
        title: 'Power',
        pageTitle: 'Dyson Sphere Program power: Tesla Tower range, output, fuel',
        pageDescription: 'How far Tesla Towers and Satellite Substations reach, how much each generator makes, how much energy each fuel gives, and how much each building uses.',
        items: [
          {
            id: 'power-range',
            key: '8 / 21 cells',
            q: 'How far do power towers reach?',
            a: [
              'What counts is whether the building\'s center is within range, not whether its edge touches it. A Tesla Tower powers buildings whose center is up to about 8 cells away, a Satellite Substation about 21 cells (the official figures are 10 m and 26 m). Two Tesla Towers 17 cells apart still connect; at 18 cells they do not (officially 22 m).',
              'A Tesla Tower fits into the 1-cell gap between two assemblers in the same row, from Assembling Machine Mk.I to the Re-composing Assembler.',
            ],
          },
          {
            id: 'wireless-power-use',
            q: 'How do I use a Wireless Power Tower? Can it power factories?',
            a: [
              'Wireless Power Towers are mainly for carrying power over long distances and charging your mecha. They can also power factories, but the listed coverage radius is just 6 m.',
              'The 45 m Connection Length tells you how far apart two Wireless Power Towers can be. A tower generates no electricity. Build it within reach of an existing grid and it connects automatically.',
              'For a distant mine, use Wireless Power Towers to extend the grid, then use Tesla Towers to cover the Mining Machines. A power line passing over a factory only helps if the factory is within a tower’s coverage.',
              'Stand near a powered tower to recharge your mecha. Several towers can charge it at once. Charging slows near the edge of charging range, when the grid is short of power or when core energy exceeds 90%.',
            ],
          },
          {
            id: 'generator-output',
            key: '72 MW',
            q: 'How much power does each generator make?',
            a: [
              'Full output per building:',
              {
                head: ['Generator', 'Each (MW)'],
                rows: [
                  ['Wind Turbine', '0.3'],
                  ['Solar Panel', '0.36'],
                  ['Thermal Power Plant', '2.16'],
                  ['Mini Fusion Power Plant', '15'],
                  ['Artificial Star', '72'],
                  ['Artificial Star on Strange Annihilation Fuel Rods', '144'],
                ],
              },
              'A Wind Turbine is also multiplied by the planet’s wind power ratio, and a Solar Panel by its Solar Energy Ratio.',
              'Spraying fuel with proliferator adds more, see the [Proliferator group](spray/).',
              '[Geothermal power output](power/#geothermal-placement) depends on placement. The multiplier is 0.1 to 1.3 on lava and 3 to 6 in a Dark Fog crater.',
            ],
          },
          {
            id: 'geothermal-placement',
            key: '1.3x / 6x',
            q: 'Where should I build a Geothermal Power Station?',
            a: [
              'Only two places: on the lava of a Lava planet, or on the crater (Core Driller) left when a Dark Fog Planetary Base is destroyed. Anywhere else says “Must be built on lava”.',
              'On lava: 0.1 to 1.3 times its base output. The lower the ground around it, the more; nearby high ground or Foundation lowers it. Dark Fog buildings nearby also lower it, and right next to one it makes nothing.',
              'On a crater: 3 to 6 times, more for higher-level bases; a level 30 crater gives 6 times. It works on any planet, one station per crater.',
              'Before you can build on a crater, clear the rest of that base: all its Dark Fog buildings and units. Building on it fills the crater, so the base will not grow back.',
              'While placing, the cursor shows “Geothermal: xx%”. That is the multiplier, so pick the spot with the biggest number. Keep two stations at least 12 m apart.',
            ],
          },
          {
            id: 'building-power',
            key: '12 MW',
            q: 'How much power does each building use?',
            a: [
              'Power each building uses while working:',
              {
                head: ['Building', 'Power (MW)'],
                rows: [
                  ['Assemblers'],
                  ['Assembling Machine Mk.I', '0.27'],
                  ['Assembling Machine Mk.II', '0.54'],
                  ['Assembling Machine Mk.III', '1.08'],
                  ['Re-composing Assembler', '2.7'],
                  ['Smelters'],
                  ['Arc Smelter', '0.36'],
                  ['Plane Smelter', '1.44'],
                  ['Negentropy Smelter', '2.88'],
                  ['Chemicals and refining'],
                  ['Chemical Plant', '0.72'],
                  ['Quantum Chemical Plant', '2.16'],
                  ['Oil Refinery', '0.96'],
                  ['Fractionator', '0.72'],
                  ['Mining and pumping'],
                  ['Mining Machine', '0.42'],
                  ['Advanced Mining Machine', '2.94'],
                  ['Oil Extractor', '0.84'],
                  ['Water Pump', '0.3'],
                  ['Labs and collider'],
                  ['Matrix Lab', '0.48'],
                  ['Self-evolution Lab', '1.92'],
                  ['Miniature Particle Collider', '12'],
                ],
              },
              'The Advanced Mining Machine figure is at 100% mining speed; the Fractionator figure is its base operating power. Processing stacked Hydrogen increases Fractionator demand. Idle buildings use much less. Proliferator adds more.',
            ],
          },
          {
            id: 'thermal-power',
            key: '2.16 MW',
            q: 'Does better fuel give more power?',
            a: ['No. A Thermal Power Plant has a fixed power output; the fuel only decides how long it burns. The energy bonus in the item description applies only to the mecha. Only fuel that has itself been sprayed with proliferator raises the plant\'s output (Mk.III adds 25%).'],
          },
          {
            id: 'thermal-fuel-chain',
            q: 'Why can a chained Thermal Power Plant have coal but pass none to the next plant?',
            a: [
              'A sorter can move fuel directly from one Thermal Power Plant to the next, but the source plant keeps its last 5 fuel items from being taken by sorters.',
              'With 5 or fewer fuel items stored, it cannot pass any onward even though coal is still visible inside. Its stock must rise above 5 before transfers resume.',
              'The source plant can still burn those items itself. The reserve limits sorter withdrawals; it is not fuel that can never be consumed.',
              'This delays fuel reaching the far end of a long chain during startup. For direct supply to each plant, run a belt past them and give each one its own fuel sorter.',
            ],
          },
          {
            id: 'fuel-burns-with-surplus',
            key: 'shared',
            q: 'Does a Thermal Power Plant burn fuel when wind and solar are enough?',
            a: [
              'Yes, when wind, solar and thermal supply the grid together. They run at the same share of their available output. Wind and solar do not go first with thermal only filling the gap.',
              'If half of their available output is used, they all run at half: Wind Turbines, Solar Panels and Thermal Power Plants alike.',
              'Example: wind and solar can make 3 MW, one Thermal Power Plant 2.16 MW, and the grid uses about 2.6 MW. The plant runs at half and burns fuel at half its full rate, not zero.',
              'Fuel is used by the power actually made, so low output burns slowly. Mini Fusion Power Plants and Artificial Stars work the same way.',
              'While accumulators are not full, spare power charges them first, and the Thermal Power Plant burns more to do it.',
              'There is no priority setting among these generators. A discharging Energy Exchanger does supply power first, though: if it meets all grid demand, thermal fuel stops burning. Charging Accumulators on the same grid also counts as demand.',
            ],
          },
          {
            id: 'fuel-values',
            key: '2.7 MJ',
            q: 'How much energy does each fuel give?',
            a: [
              'Energy in one of each fuel:',
              {
                head: ['Fuel', 'Energy each (MJ)'],
                rows: [
                  ['Chemical fuels'],
                  ['Plant Fuel', '0.5'],
                  ['Log', '1.5'],
                  ['Organic Crystal', '1.8'],
                  ['Coal', '2.7'],
                  ['Energy Shard', '3.6'],
                  ['Crude Oil', '4.05'],
                  ['Refined Oil', '4.5'],
                  ['Fire Ice', '4.8'],
                  ['Energetic Graphite', '6.75'],
                  ['Hydrogen, Deuterium', '9'],
                  ['Fuel rods'],
                  ['Hydrogen Fuel Rod', '54'],
                  ['Deuteron Fuel Rod', '600'],
                  ['Antimatter Fuel Rod', '7,200'],
                  ['Strange Annihilation Fuel Rod', '72,000'],
                ],
              },
              'One Thermal Power Plant burns per minute: 60 Coal, 36 Refined Oil, about 34 Fire Ice, 18 Hydrogen, 3 Hydrogen Fuel Rods.',
              'A Thermal Power Plant burns all the chemical fuels above (Hydrogen Fuel Rod included). A Mini Fusion Power Plant burns only Deuteron Fuel Rods. An Artificial Star burns only Antimatter and Strange Annihilation Fuel Rods.',
            ],
          },
          {
            id: 'wind-spacing',
            key: '10.5 m',
            q: 'How close can wind turbines be?',
            a: [
              'Two Wind Turbines need at least 10.5 m between centers, about 8.4 cells. Pasting and placing by hand both check it.',
              'Two Geothermal Power Stations need at least 12 m. Other poles and power buildings need at least 3.5 m apart.',
              'Each Wind Turbine makes 300 kW, times the planet\'s wind energy ratio.',
            ],
          },
          {
            id: 'wind-turbine-on-water',
            q: 'What do I research to build Wind Turbines on water?',
            a: [
              'Research “Steel Smelting”. After that, Wind Turbines go straight onto water without Foundation, and so do Holo Beacons. The tech’s description says “Can build Wind Turbine on water”.',
              'Before that, placing one on water gives “Foundation required”, and you have to lay Foundation first.',
              'Steel Smelting comes right after “Automatic Metallurgy” and costs 120 Electromagnetic Matrices, so you can get it early.',
              'The tech tree also has a tech called “Holo Beacon”. It only gives you the Holo Beacon item and does not allow building on water.',
              'No tech lets other buildings go on water.',
            ],
          },
          {
            id: 'generators-as-poles',
            q: 'Can power buildings work as poles?',
            a: [
              'Yes, they join the grid by themselves. How far they connect and power:',
              {
                head: ['Building', 'Connect (m)', 'Power (m)'],
                rows: [
                  ['Thermal Power Plant', '11.75', '4.5'],
                  ['Mini Fusion Power Plant', '11.75', '4.5'],
                  ['Artificial Star', '15', '5'],
                  ['Energy Exchanger', '15.5', '7'],
                  ['Wind Turbine', '16.5', '7.7'],
                ],
              },
              'Solar Panels and Accumulators join the grid too, but do not power other buildings.',
            ],
          },
          {
            id: 'luminosity',
            key: '360 kW × %',
            q: 'Luminosity or Solar Energy Ratio: what is the difference?',
            a: [
              'The Solar Energy Ratio is in the planet info and drives Solar Panels: each makes 360 kW times it. It is higher closer to the star.',
              'Solar Panels reach full power across most of the day side. Output falls near the boundary with the night side and continues a little way into the dark. A ring around the equator typically averages about 55% of full power.',
              'Luminosity is in the star info and drives the Dyson sphere: power from solar sails, nodes, frames and shells is multiplied by it. High-luminosity stars are good for Dyson spheres.',
              'At higher luminosity, the same number of sails can power more Ray Receivers. The [maximum photon output per receiver](dyson/#home-star-white) stays the same.',
              'Luminosity shows for any star you click, no tech needed. Photon Receivers in Dark Fog hives drain a little of the Dyson sphere’s power. A hive without them takes nothing.',
            ],
          },
          {
            id: 'energy-exchanger',
            key: '54 MW',
            q: 'How much power does one Energy Exchanger put out?',
            a: [
              'With unsprayed Accumulators, discharging and charging are both 54 MW per exchanger. Sprayed Accumulators allow higher power.',
              'A full Accumulator holds 540 MJ. At full discharge power with unsprayed Accumulators, each exchanger takes in 6 full ones and puts out 6 empty ones per minute. A full Accumulator can be picked up and discharged somewhere else.',
              'There is one port on each side, and any port can be in or out. The 45 MW you see online is from an old version.',
            ],
          },
          {
            id: 'artificial-star-fuel',
            q: 'Does an Artificial Star save fuel at low demand?',
            a: [
              'Yes. Fuel burns by the power actually delivered, not by full output.',
            ],
          },
          {
            "id": "fractionator-power",
            "q": "Why can a Fractionator use more than its listed 0.72 MW?",
            "a": [
              "0.72 MW is its base operating power. Taller Hydrogen stacks and a fuller input buffer allow faster processing and raise power demand. Proliferator raises demand further.",
              "Power demand per Fractionator while processing Hydrogen continuously at full load:",
              {
                "head": [
                  "Hydrogen stack height",
                  "Unsprayed (MW)",
                  "Mk.III (MW)"
                ],
                "rows": [
                  [
                    "One layer",
                    "0.72",
                    "1.8"
                  ],
                  [
                    "Two layers",
                    "1.8",
                    "4.5"
                  ],
                  [
                    "Three layers",
                    "2.88",
                    "7.2"
                  ],
                  [
                    "Four layers",
                    "3.96",
                    "9.9"
                  ]
                ]
              },
              "These values require enough input and power, with clear outputs. Taller stacks alone do not keep demand at these values if the incoming flow cannot keep up.",
              "For a line using four-high Hydrogen sprayed with Mk.III, allow up to 9.9 MW per Fractionator when sizing the power supply. The listed 0.72 MW is not its maximum."
            ]
          },
        ],
      },
      {
        id: 'belts',
        title: 'Belts, sorters and pilers',
        pageTitle: 'Dyson Sphere Program belts and sorters: throughput, stacking',
        pageDescription: 'How much one belt carries, whether a belt can pass over buildings, whether longer sorters are slower, how Pile Sorters and pilers stack and split, and how a Splitter shares and filters.',
        items: [
          {
            id: 'belt-pickup',
            q: 'How do I pick up items from a Conveyor Belt and keep collecting them?',
            a: [
              'Put down anything you are holding. Stand close to the belt, point at a section carrying items, then hold Ctrl and the left mouse button. Items passing that spot go into your inventory until you release the button.',
              'You can also left-click the belt to open its panel. Hold the left mouse button on the slot showing the passing items to keep collecting them.',
              'If you are holding an item, the same controls put it onto the belt.',
              'Ctrl-click pickup needs room for the whole stack. If the belt carries a stack of 4 and your inventory only has room for 3, the stack stays on the belt.',
              'When you use the belt panel, anything that fits in neither your inventory nor the Logistics List drops on the ground.',
            ],
          },
          {
            id: 'belt-throughput',
            key: '7,200/min',
            q: 'How much can one belt carry?',
            a: [
              'Items per minute on a full belt:',
              {
                head: ['Belt', 'Unstacked (/min)', 'Stacked 4 high (/min)'],
                rows: [
                  ['Conveyor Belt Mk.I', '360', '1,440'],
                  ['Conveyor Belt Mk.II', '720', '2,880'],
                  ['Conveyor Belt Mk.III', '1,800', '7,200'],
                ],
              },
              'Cargo stacks up to 4 high. Stacking comes from Pile Sorters, Automatic Pilers or logistics station output; Sorter Mk.I, Mk.II and Mk.III never stack.',
            ],
          },
          {
            id: 'sorter-length',
            key: '360 / 180 / 120',
            q: 'Are longer sorters slower?',
            a: [
              'Yes. A sorter can reach 1 to 3 cells, and the longer it is, the longer each round trip takes. Round trips per minute:',
              {
                show: 'table',
                head: ['Sorter', 'Length 1', 'Length 2', 'Length 3'],
                rows: [
                  ['Sorter Mk.I', '90', '45', '30'],
                  ['Sorter Mk.II', '180', '90', '60'],
                  ['Sorter Mk.III', '360', '180', '120'],
                ],
              },
              'How many items a trip moves depends on where it picks: from a machine, 1; from a belt, the whole piece of cargo, so 4 when it is stacked 4 high. Stack the input belt first and the same sorter feeds a machine several times faster.',
              'A Pile Sorter takes several items per trip and is counted separately; see “How much does a pile sorter move per minute?”.',
            ],
          },
          {
            id: 'belt-over-buildings',
            key: 'level 2–5.5',
            q: 'Can a belt pass over buildings?',
            a: [
              'Yes. A raised belt in a blueprint can pass over these buildings; the lowest level the belt needs:',
              {
                head: ['Building', 'Lowest level'],
                rows: [
                  ['Depot Mk.I', '2'],
                  ['Automatic Piler', '2'],
                  ['Arc Smelter', '3'],
                  ['Single Matrix Lab', '3'],
                  ['Assembling Machine Mk.III', 'about 3.6'],
                  ['Tesla Tower', '4.5'],
                  ['Chemical Plant', '5'],
                  ['Satellite Substation', '5.5'],
                ],
              },
              'Belts can also pass over sorters.',
            ],
          },
          {
            id: 'belt-same-direction',
            q: 'Do belts joined end to end connect?',
            a: ['No. Two pieces end to end in the same direction still paste as two pieces, and items do not flow from the first to the second. The blueprint has to say they are linked.'],
          },
          {
            id: 'splitter-even',
            key: 'in turn',
            q: 'Does each output of a Splitter get the same amount?',
            a: [
              'Yes. A Splitter hands incoming cargo to its outputs one piece at a time, in turn: a full Mk.III belt split two ways gives 15 pieces of cargo per second on each, three ways gives 10. A stacked piece counts as one.',
              'An output that is blocked is skipped and the others keep taking turns; it gets the next piece as soon as it has room. If every output is blocked, the input belt stops.',
              'A Splitter is never slower than the belt, even a full belt stacked 4 high.',
            ],
          },
          {
            id: 'splitter-filter',
            q: 'How does the Splitter filter work?',
            a: [
              'A filter needs a priority port first. Open the Splitter and left-click a port\'s circle to make it the priority input or priority output; right-click to undo. There can be one priority input and one priority output.',
              'Priority output: cargo goes to it first, all of it if it can take it; only when it is blocked does cargo go to the other outputs. Priority input: its cargo moves first, and the other inputs get whatever room is left.',
              'A filter can only be set on the priority output: click its circle again and pick an item. Then the chosen item goes only to the filter output, and everything else goes only to the other outputs, taking turns among them.',
              'A full filter output does not overflow to the others: the chosen item waits at the end of the input belt, and everything behind it stops too, whatever it is. The same happens when all the other outputs are full. So when sorting a mixed belt, every output belt must keep flowing.',
              'You can stack Depots on top of a Splitter. When all outputs are full, cargo goes into the depot, and comes back out when an output has room, so it works as a buffer; with a filter set, only the chosen item goes in. Connect only inputs and it loads a belt into the depot; connect only outputs and it unloads the depot onto belts. Cargo coming out of the depot is always single items.',
            ],
          },
          {
            id: 'traffic-monitor',
            q: 'How do I measure items per minute with a Traffic Monitor?',
            fig: {
              steps: [
                ['monitor-rate', 'Measure one minute of output', 'The top-right display reads 29.0 cargos / min.'],
                ['monitor-period', 'Choose a minimum delivery rate', 'Cycle is set to 60.00 seconds and Target flow to 29.0 cargos.'],
                ['monitor-logic', 'Get an alert when deliveries fall short', 'Condition is set to ≥, with green for Pass and red for Fail.'],
              ],
            },
            a: [
              'If the building list for a blueprint from this site includes a Traffic Monitor, it’s already on the output belt. Suppose a row of smelters feeds Iron Ingots onto one belt. To measure the whole row, place a Traffic Monitor after the last smelter and before the belt splits. Connect it to power. A monitor halfway along the row would miss the ingots added farther down.',
              'Open the monitor and set Cycle to 60 seconds. Wait a full minute and check the rate at the top right. If the next factory needs 30 ingots per minute, a reading of 29.0 cargos / min leaves you one ingot short that minute. You can measure flow without setting an alarm.',
              'Target flow is the number of items you expect during one cycle. With a 60-second cycle you can enter your per-minute requirement directly. If you need 30 per minute but can tolerate a shortfall of one, set the target to 29.',
              'Set Condition to ≥, choose green for Pass and red for Fail. In this example 29 items just meet the target, so the reading is green. A count of 28 would turn it red. To hear an alert, enable Speaker alarm.',
              'If you shorten the cycle to 10 seconds, adjust the target too. For 30 items per minute, set a target of 5 every 10 seconds. The top-right display still shows a rate per minute.',
              'A stack of four ingots counts as four. If other items share the belt, select Iron Ingot under Item filter to count only the ingots.',
              'To measure what the smelters can produce at full speed, keep them supplied with ore and make sure the output has somewhere to go. A full storage box can back up the belt and lower the reading.',
              'To spot a supply interruption from a distance, [link a Holo Beacon to the monitor](stations/#beacon-monitor).',
            ],
          },
          {
            id: 'sorter-power',
            q: 'Why does a long sorter sometimes have no power?',
            a: ['A sorter\'s power plug is at the end it picks from. A sorter that takes from a belt into a machine needs the belt end inside a Tesla Tower or Satellite Substation range; one that takes from a machine onto a belt needs the machine end covered. The two ends of a 3-cell sorter are far apart, so place power around the end it picks from.'],
          },
          {
            id: 'belt-port-height',
            key: '≤ 4 m',
            q: 'How high can the belt at a logistics station port be?',
            a: ['The belt piece that connects to a building may be at most 4 m from the building\'s center. A station\'s port piece is about 2.24 cells from the station center, so it can sit at level 0.5, 1 or 2, but level 2.5 is too far. Within 3 pieces out from the port, belts may rise inside the station\'s footprint.'],
          },
          {
            id: 'piler',
            key: '1 → 2 → 4',
            q: 'Can a piler stack to 4?',
            a: [
              'A piler has a high end and a low end. Cargo goes in at the low end and out at the high end, and it stacks each piece onto the one in front: two single items become one 2-high piece, two 2-high pieces become one 4-high piece. The cap is 4, and the rest stays on the second piece: 2 high plus 3 high comes out as 4 high plus 1.',
              'The second piece has to follow right behind the first, nose to tail, so only a full belt stacks. It merges two at a time, so a full belt of single items comes out 2 high, with gaps between pieces; a second piler right after it does almost nothing. Leave one straight belt cell before and after a piler, and do not put it on a raised belt.',
              'The piler itself has no tiers; the 4-high cap is fixed in the code, and the Station Integrated Logistics research only affects stations. Without power, cargo passes through unstacked; with too little power, some of it does.',
            ],
          },
          {
            id: 'piler-split',
            key: '4 → 2 + 2',
            q: 'How do I unstack cargo back to single items?',
            a: [
              'Run an Automatic Piler backwards: cargo goes in at the high end and out at the low end, and it splits instead of stacks. Both ends need a belt, one in and one out.',
              'One piler splits one piece of cargo into two, halving the stack: 4 high becomes 2 + 2, 3 high becomes 2 + 1, 2 high becomes 1 + 1, and single items pass through. Proliferator points are shared out too, none are lost.',
              'One piler halves at most, so to take 4-high cargo all the way down to single items, chain two.',
              'Like stacking, it needs power: without power, cargo passes through whole; with too little power, some of it does. With full power it keeps up with a full belt.',
            ],
          },
          {
            id: 'pile-sorter-stack',
            key: '4 high',
            q: 'How high does a Pile Sorter stack items on a belt?',
            a: [
              'That depends on the Pile Sorter Upgrade research:',
              {
                head: ['Research', 'Stack height', 'Mk.III belt per minute'],
                rows: [
                  ['None', '1', '1,800'],
                  ['Level 1', '2', '3,600'],
                  ['Level 3', '3', '5,400'],
                  ['Level 5', '4', '7,200'],
                ],
              },
              'When it drops an item, it also tops up nearby cargo of the same item to that height.',
              'How high a logistics station stacks its output is a different research, Station Integrated Logistics, and has nothing to do with Pile Sorters.',
            ],
          },
          {
            id: 'pile-sorter-speed',
            q: 'How much does a pile sorter move per minute?',
            a: [
              'The usual figures of 600, 300 and 150 count one item per trip. The real rates are much higher, and depend on your Pile Sorter Upgrade level.',
              'Up to level 5 it still makes round trips, so longer is slower. From a machine onto a Mk.III belt, about this many per minute:',
              {
                show: 'table',
                head: ['Upgrade', 'Length 1', 'Length 2', 'Length 3'],
                rows: [
                  ['None', '800', '480', '343'],
                  ['Level 1', '1,029', '554', '379'],
                  ['Level 3', '1,350', '771', '540'],
                  ['Level 5', '1,600', '960', '686'],
                ],
              },
              'From level 6 (the last) it stops making round trips: as soon as one end picks up, the other end puts down, so length no longer matters. The top speed is 120 per second, 7,200 per minute, exactly one full Mk.III belt stacked 4 high. The game calls it picking up and unloading at the same time.',
              'Taking from a belt into a machine (unstacked cargo): about 900 to 1,000 per minute at length 1 and 360 to 550 at length 3; multiply by the stack height when the cargo is stacked. When that item is sparse on the belt, picking is much slower.',
            ],
          },
          {
            id: 'pile-sorter-as-piler',
            key: 'level 6',
            q: 'Can one Pile Sorter work as a piler?',
            a: [
              'Yes, once Pile Sorter Upgrade reaches level 6. Put both ends of the Pile Sorter on the same belt, facing backwards: it takes from downstream and puts back upstream.',
              'Why it works: when it puts cargo on a belt, it tops up nearby cargo of the same item to 4 high. What it takes downstream goes back upstream onto passing cargo; once its hand is full it stops taking, and everything that passes is 4 high.',
              'At level 6, on any belt and at lengths 1 to 3, everything comes out 4 high, as much as goes in, without jamming; when first placed it swallows a dozen or so items, leaving a short gap downstream. At level 5 it still makes round trips, and on a Mk.III belt only part of the cargo reaches 4 high. Facing forwards (take upstream, put downstream) hardly stacks.',
              'Compared with an Automatic Piler, which only doubles and needs a full belt: from level 6 one backwards Pile Sorter reaches 4 high on its own, even on a sparse belt.',
            ],
          },
          {
            id: 'belt-max-height',
            key: 'level 8 ~ 48',
            q: 'How high can a conveyor belt be raised?',
            a: [
              'That is the Vertical Construction research, the same one that sets how high Depots and Labs stack. Its description only names Depots, Storage Tanks and Matrix Labs, but it also sets how high belts can go.',
              'The highest level a belt can reach at each tier (the ground level counts as 0):',
              {
                head: ['Vertical Construction', 'Highest level'],
                rows: [
                  ['Start', '8'],
                  ['Level 1', '14'],
                  ['Level 2', '20'],
                  ['Level 3', '26'],
                  ['Level 4', '32'],
                  ['Level 5', '38'],
                  ['Level 6 (max)', '48'],
                ],
              },
              'The Conveyor Belt row of “Vertical Layers” in the Technology Tree shows 9 to 49, because it counts the ground level too.',
              'Dragging a belt too high shows “Max vertical height reached”, followed by “(Upgradable)” until the tech is maxed. When pasting a blueprint, a belt that is too high shows “Out of building range” instead.',
            ],
          },
          {
            id: 'belt-max-slope',
            key: '39°',
            q: 'How steep can a conveyor belt be, and how do I make it go straight up?',
            a: [
              'Before you research Super Magnetic Field Generator there is a slope limit; after it there is none, and belts can go straight up. Its prerequisite is Magnetic Levitation, and it uses Electromagnetic Matrices and Energy Matrices.',
              'Without it: a belt dragged by hand can be at most about 39° steep, rising 0.8 m for every 1 m across; a pasted blueprint is stricter, about 37°. In blueprint cells, that is about 0.75 levels per cell by hand and about 0.7 levels per cell in a blueprint, so one level per cell is too steep.',
              'Too steep shows “Slope too steep”, and when dragging by hand it adds “(Need to unlock Super Magnetic Field Generator)”. The Technology Tree also shows the slope limit as “Locked” or “Unlocked”.',
              'One more rule has nothing to do with the tech: when dragging by hand, a belt cannot rise or fall where it turns. A turn sharper than about 37° shows “Can\'t rise or fall during turn”, even after the research. Make the turn first, then go up on a straight piece. Pasted blueprints do not check this.',
            ],
          },
        ],
      },
      {
        id: 'recipes',
        title: 'Recipes and output',
        pageTitle: 'Dyson Sphere Program recipes: output per minute, machine count',
        pageDescription: 'How much one machine makes per minute, how many machines you need, how much a Mining Machine mines, how much Deuterium a Fractionator makes, and how to research faster.',
        items: [
          {
            id: 'recipe-rate',
            key: '× 1.5',
            q: 'How do I work out what one machine makes per minute?',
            a: [
              'First read the recipe: how many items in how many seconds, converted to per minute. The time on the recipe is for a 1x machine.',
              'Then multiply by the machine speed: Assembling Machine Mk.I 0.75, Mk.II 1, Mk.III 1.5, Re-composing Assembler 3; Arc Smelter 1, Plane Smelter 2, Negentropy Smelter 3; Chemical Plant 1, Quantum Chemical Plant 2; Matrix Lab 1, Self-evolution Lab 3.',
              'Example: Circuit Board makes 2 in 1 second, so 120 per minute at 1x. An Assembling Machine Mk.III makes 180 per minute, a Re-composing Assembler 360.',
              'For what every recipe makes per minute on each machine, see the [Recipe speed table](../recipes/).',
            ],
          },
          {
            id: 'how-many-machines',
            q: 'How many machines do I need for a given rate per minute?',
            a: [
              'Divide the amount you want by what one machine makes per minute. If there is a remainder, add one more machine.',
              'Example: 360 Circuit Boards per minute, and one Assembling Machine Mk.III makes 180, so 2 machines.',
              'Example: Steel takes 3 seconds per item, so one Arc Smelter makes 20 per minute and uses 60 Iron Ingots. One Arc Smelter making Iron Ingots feeds it exactly.',
              'To get every step of a whole line at once, use the [Production Calculator](../calc/).',
            ],
          },
          {
            id: 'miner-rate',
            key: '30 / 60',
            q: 'How much does a miner mine per minute?',
            a: [
              'A Mining Machine mines 30 per minute from each ore vein it covers, an Advanced Mining Machine 60, then times the Mining Speed bonus. Cover 3 veins and it is 3 times.',
              'Only one kind of ore may be in range. If the output is blocked, it slows down and stops.',
              'Each item mined takes a little from the reserve. A vein that runs out disappears, and only then does the machine slow down, as it covers fewer veins. If you chose infinite resources at the start, it never runs out.',
              'The base oil flow rate is proportional to the remaining reserve, with a minimum of 0.1 per second.',
              'An Advanced Mining Machine lets you set its mining speed in its window, from 100% upward. Power use grows with the square of the speed: 2× speed uses about 4× the power.',
              '“Vein Utilization” adds 10% mining speed per level, and each item mined takes 0.94 times as much from the reserve. It has no level cap.',
            ],
          },
          {
            id: 'research-faster',
            q: 'How do I research faster?',
            a: [
              'Build more labs and keep them fully powered. With low power, research slows in proportion, and below 10% it stops.',
              'Upgrade “Research Speed”. Every lab gets faster with no extra power, but matrices are used up faster, so your matrix output must keep up.',
              'Spray the matrices with Proliferator: 12.5% to 25% more research, and the extra costs no matrices.',
              'In a stack of labs, all matrices enter through the bottom lab, so the bottom sorter must be fast enough.',
              'The mecha can research too. It counts as one more lab and uses core energy.',
              'For research, a Self-evolution Lab is no faster than a Matrix Lab and uses 4 times the power. Its 3x speed only helps when making matrices.',
              'You can also buy a tech directly with Metadata, but only with Metadata collected in saves on another cluster address. After you buy one, this save cannot earn 7 achievements (see the [Metadata and achievements group](achievements/)).',
              '“Research Speed” adds 60 hash per second to every lab per level: 60 at the start, 240 at level 3, then 60 more per level, with no level cap.',
            ],
          },
          {
            id: 'matrix-labs',
            key: '20 / 10 / 7.5 / 6 / 5 / 4',
            q: 'How many matrices does one lab make per minute?',
            a: [
              'Per lab per minute:',
              {
                head: ['Matrix', 'Matrix Lab', 'Self-evolution Lab'],
                rows: [
                  ['Electromagnetic Matrix', '20', '60'],
                  ['Energy Matrix', '10', '30'],
                  ['Structure Matrix', '7.5', '22.5'],
                  ['Information Matrix', '6', '18'],
                  ['Gravity Matrix', '5', '15'],
                  ['Universe Matrix', '4', '12'],
                ],
              },
              'Spray the inputs with Proliferator Mk.III in speed mode to double it again.',
            ],
          },
          {
            id: 'machine-tiers',
            key: '0.75 / 1 / 1.5 / 3',
            q: 'How fast is each machine?',
            a: [
              'Speed counts 1x as the base. Power is at full load:',
              {
                head: ['Machine', 'Speed (x)', 'Power (MW)'],
                rows: [
                  ['Smelters'],
                  ['Arc Smelter', '1', '0.36'],
                  ['Plane Smelter', '2', '1.44'],
                  ['Negentropy Smelter', '3', '2.88'],
                  ['Assemblers'],
                  ['Assembling Machine Mk.I', '0.75', '0.27'],
                  ['Assembling Machine Mk.II', '1', '0.54'],
                  ['Assembling Machine Mk.III', '1.5', '1.08'],
                  ['Re-composing Assembler', '3', '2.7'],
                  ['Chemical plants'],
                  ['Chemical Plant', '1', '0.72'],
                  ['Quantum Chemical Plant', '2', '2.16'],
                  ['Labs'],
                  ['Matrix Lab', '1', '0.48'],
                  ['Self-evolution Lab', '3', '1.92'],
                ],
              },
              'One Negentropy Smelter does the work of 3 Arc Smelters, but uses as much power as 8.',
              'Proliferator adds power use, for speedup and extra products alike: 1.3 times for Mk.I, 1.7 for Mk.II, 2.5 for Mk.III. A Negentropy Smelter on Mk.III uses 7.2 MW.',
            ],
          },
          {
            id: 'ore-depleted',
            q: 'What if the ore runs out?',
            a: [
              'A vein that reaches 0 disappears. A miner keeps mining the other veins it covers, and stops only when all are gone. In settings you can choose when the vein depletion warning appears.',
              'Research Vein Utilization: each mining takes less from the reserve, and mining is faster. At a high enough level it takes nothing.',
              'The farther from the birth system, the more ore. You can also mine in other systems and bring it back with interstellar logistics.',
              'Pick Infinite for the resource multiplier when you start a new game, and ore never runs out. Water Pumps and Orbital Collectors never run out anyway, and Oil Extractors never pump dry.',
            ],
          },
          {
            id: 'reform-refining-hydrogen',
            q: 'How do I use Reformed Refinement when Hydrogen backs up and I still need Refined Oil?',
            a: [
              'Set one Oil Refinery to Plasma Refining. Feed both its Refined Oil and its Hydrogen to a second refinery running Reformed Refinement. Supply the second refinery with Coal as well.',
              'At full speed without Proliferator, the pair uses 30 Crude Oil and 15 Coal per minute to make 45 Refined Oil. That uses up exactly the Hydrogen the first refinery produces.',
              'To drain stored Hydrogen, run a separate refinery on Reformed Refinement. Start it with 2 Refined Oil and keep feeding it Coal and stored Hydrogen. On a Splitter, set the outlet leading back to the refinery as the priority output. Leave the filter off so surplus oil can flow out the other way.',
              'Each cycle consumes 1 Hydrogen and 1 Coal for a net gain of 1 Refined Oil. Keep using the surplus or the refinery will stall.',
              'Avoid X-ray Cracking here. It takes 2 Hydrogen and returns 3.',
            ],
          },
          {
            id: 'graphene-hydrogen-sink',
            q: 'Where can I use the Hydrogen that backs up when I make Graphene from Fire Ice?',
            a: [
              'Feed it to a Casimir Crystal line first. Without Proliferator, both recipes use 2 Graphene and 12 Hydrogen per crystal.',
              'Making those 2 Graphene from Fire Ice gives you just 1 Hydrogen. Each crystal can therefore absorb another 11 Hydrogen from elsewhere.',
              'At full speed, one Assembling Machine Mk.III making crystals uses an average of 270 Hydrogen per minute. One Miniature Particle Collider making Deuterium uses 240.',
              'Run separate belts for by-product and imported Hydrogen into a Splitter. Set the by-product belt as the priority input so imports only make up the shortfall.',
              'If crystals back up, Hydrogen consumption stops. Cut imports first, then check how much surplus your Deuterium line can use.',
            ],
          },
          {
            id: 'purple-no-rare',
            q: 'What do Stalagmite Crystal and Fractal Silicon save on purple science?',
            a: [
              'Stalagmite Crystal replaces the Graphene and Titanium Ingot in Carbon Nanotubes. Fractal Silicon replaces the High-purity Silicon in Crystal Silicon. You can switch either recipe independently.',
              'Each Particle Broadband needs 2 Carbon Nanotubes and 2 Crystal Silicon.',
              {
                head: ['Component', 'Standard recipe', 'Rare resource recipe'],
                rows: [
                  ['Carbon Nanotube', '3 Graphene and 1 Titanium Ingot in a Chemical Plant', '6 Stalagmite Crystals in a Chemical Plant'],
                  ['Crystal Silicon', '2 High-purity Silicon in a smelter', '1 Fractal Silicon in an Assembling Machine'],
                ],
              },
              'High-Strength Material unlocks both Carbon Nanotube recipes. To make Crystal Silicon from Fractal Silicon, research Particle Control and switch from a smelter to an Assembling Machine.',
              'Feed both components and 1 Plastic into an Assembling Machine to make 1 Particle Broadband. Add 2 Processors to make 1 Information Matrix (purple). The Microcrystalline Components in the Processors still need High-purity Silicon.',
            ],
          },
          {
            id: 'fractionator',
            key: '2%',
            q: 'How much Deuterium does one Fractionator make?',
            a: [
              'The conversion chance depends on the proliferator:',
              {
                head: ['Proliferator', 'Chance'],
                rows: [
                  ['None', '1%'],
                  ['Mk.I', '1.25%'],
                  ['Mk.II', '1.5%'],
                  ['Mk.III', '2%'],
                ],
              },
              'Hydrogen flows through one Fractionator at up to about a fully stacked Mk.III belt, roughly 7,200 per minute, so with Mk.III one Fractionator makes about 144 Deuterium per minute. A 60-tower array makes about 8,640 per minute, exactly 60 × 7,200 × 2%.',
              'For the proliferator that feeds the coaters in an array, set that station slot to Demand: Logistics Drones and Interstellar Logistics Vessels do not deliver into a Supply slot.',
              'The bottom row of a Fractionator’s window is the running total of products over items processed since it was built, which is its actual conversion rate.',
            ],
          },
          {
            id: 'deuterium-cost',
            q: 'Which uses less Hydrogen and electricity for Deuterium, a Fractionator or a Miniature Particle Collider?',
            a: [
              'A Fractionator uses 1 Hydrogen per Deuterium. A Miniature Particle Collider uses 2. Loop the unconverted Hydrogen back to the Fractionator inlet to reuse it.',
              'Without Proliferator, a Fractionator fed by a full single-layer belt draws 0.72 MW on every belt tier. It uses 43.2 MJ each minute. What changes is how much Deuterium it makes in that minute.',
              'Each unit of Hydrogen has a 1% chance of turning into Deuterium on each pass. Conveyor Belts Mk.I, Mk.II and Mk.III carry 6, 12 and 30 Hydrogen per second. A Mk.III belt gives five times the average output of a Mk.I belt, so each Deuterium takes one fifth as much energy.',
              'These figures assume full power, full belts, clear outputs and no Proliferator. Output is a long-term average. Energy figures cover the machines alone.',
              'One Fractionator with a full single-layer belt',
              {
                head: ['Input belt', 'Energy per Deuterium (MJ)', 'Deuterium (items/min)'],
                rows: [
                  ['Conveyor Belt Mk.I', '12', '3.6'],
                  ['Conveyor Belt Mk.II', '6', '7.2'],
                  ['Conveyor Belt Mk.III', '2.4', '18'],
                ],
              },
              'At full speed a Miniature Particle Collider makes 120 Deuterium per minute at 6 MJ each. For the same amount of Deuterium, a Fractionator uses twice as much energy on a Mk.I belt, the same on Mk.II and 60% less on Mk.III.',
              'Why does stacking Hydrogen on a Mk.III belt raise the cost per Deuterium again? Above 30 Hydrogen per second, the Fractionator draws more power as throughput rises. Stacking four high gives four times the output, but power draw rises from 0.72 MW to 3.96 MW, a 5.5-fold increase.',
              'One Fractionator with a full Conveyor Belt Mk.III',
              {
                head: ['Stack height', 'Energy per Deuterium (MJ)', 'Deuterium (items/min)'],
                rows: [
                  ['One layer', '2.4', '18'],
                  ['Two layers', '3', '36'],
                  ['Three layers', '3.2', '54'],
                  ['Four layers', '3.3', '72'],
                ],
              },
              'For the lowest energy cost, keep a single layer flowing on a full Mk.III belt. If space is tight and you need more output per Fractionator, stack Hydrogen four high.',
            ],
          },
          {
            id: 'deuterium-orbit',
            q: 'Are Fractionators still worth running once I have Orbital Collectors?',
            a: [
              'If all you need is Deuterium, bring it in from a Gas Giant first. If that covers demand, save your factory’s Hydrogen for other uses.',
              'An Orbital Collector keeps collecting Deuterium even when its Hydrogen storage fills up. You can ship just the Deuterium.',
              'Check the planet’s resources. Ice Giants supply Fire Ice and Hydrogen, with no Deuterium.',
              'Run Fractionators to cover a shortfall or to use surplus Hydrogen when you have a use for the Deuterium. Once the Deuterium output fills up, conversion stops.',
            ],
          },
          {
            id: 'oil-rate-over-time',
            q: 'How long does it take for oil output to halve? Does a well recover when pumping stops?',
            a: [
              'At 1× resources and full power with no Vein Utilization upgrades, output halves about every 12 hours of continuous pumping. When pumping stops, output holds steady and does not recover.',
              'Time to reach minimum output from 1.6 Crude Oil per second',
              {
                head: ['Time pumping', 'Crude Oil (items/s)'],
                rows: [
                  ['Start', '1.6'],
                  ['12 hours', '0.8'],
                  ['24 hours', '0.4'],
                  ['36 hours', '0.2'],
                  ['48 hours', '0.1'],
                ],
              },
              'The base rate bottoms out at 0.1 per second. The well never runs dry. With infinite resources the rate never drops.',
              'With finite resources, open a running Oil Extractor and look for “Output drops by half” to see the estimate at your current settings.',
            ],
          },
          {
            id: 'vein-utilization-scope',
            key: '+10%',
            q: 'Which collectors does “Vein Utilization” speed up?',
            a: [
              'Each level adds 10% collection speed, and each item takes less from the reserve. It is not just Mining Machines: Advanced Mining Machines, Oil Extractors and Water Pumps are also 10% faster per level.',
              'Orbital Collectors get it too, and gain more than 10% per level. A collector uses part of the gas it collects to power itself, and that part does not grow, so all the extra is yours. The less a gas giant yields, the bigger the gain.',
              'Mining by hand with the mecha does not get the bonus; it stays at the starting speed.',
              'With Dark Fog on, each level also adds 4% to Dark Fog drops.',
            ],
          },
          {
            id: 'matrix-total-to-finish',
            key: 'about 50,000',
            q: 'How many matrices does it take to finish the game?',
            a: [
              'Counting only “Mission Completed !” and its direct and indirect prerequisites, you need 16,650 Electromagnetic Matrices, 14,050 Energy, 7,750 Structure, 2,750 Information, 5,500 Gravity and 4,000 Universe, about 50,000 in total.',
              'Of these, 4,000 Universe Matrices go to “Mission Completed !” itself. Making the matrices and materials yourself takes additional research, including Information Matrix and High-Strength Lightweight Structure.',
              'The three most expensive on the way: Universe Matrix, Dirac Inversion Mechanism and Planetary Ionosphere Utilization, 8,000 to 10,000 matrices each.',
              'Every lab tech in the Technologies tab, with Dyson Sphere Stress System at level 6: 88,810 Electromagnetic, 87,850 Energy, 57,120 Structure, 44,350 Information, 41,100 Gravity and 4,000 Universe, about 320,000 in total.',
              'These leave out the techs in the Upgrades tab.',
              'Extra research from sprayed matrices costs no matrices, so with everything sprayed with Mk.III you need about 80% of the above.',
            ],
          },
          {
            "id": "vein-utilization-zero",
            "q": "What level of Vein Utilization stops ore depletion completely?",
            "a": [
              "Level 390. In a game with finite resources, Mining Machines and Advanced Mining Machines no longer reduce vein reserves when extracting ore at this level.",
              "You do not need to wait until level 390 to keep mining. Each earlier level reduces ore consumption by another 6% compared with the previous level, so deposits last progressively longer.",
              "A consumption rate displayed as zero does not mean depletion has stopped. The display rounds very small values to zero before that happens.",
              "With Infinite Resources selected at game creation, ore reserves are not depleted from the start. Research does not restore deposits that have already disappeared."
            ]
          },
        ],
      },
      {
        id: 'scale-up',
        title: 'Balancing and scaling up',
        pageTitle: 'Dyson Sphere Program mass production: balancing, building fast',
        pageDescription: 'How to balance a line, how to read the Statistics Panel, how to go from hand-built to mass production, and how to build faster.',
        items: [
          {
            id: 'scale-steps',
            q: 'How do I go from hand-built to mass production?',
            a: [
              '1. Hand-build a small working line first, and unlock the techs you need.',
              '2. Balance it in the calculator and decide how much you want per minute.',
              '3. Turn it into a blueprint and paste it many times. Mass Construction level 1 unlocks blueprints, and the [blueprint generator](../) can lay out a whole line for you.',
              '4. Collect and send items through logistics stations. Move goods from other planets with Interstellar Logistics Stations and Logistics Vessels.',
              '5. Grow power with it: replace wind and thermal power with solar and fusion, and build a Dyson sphere later.',
              '6. Research [construction upgrades](scale-up/#build-faster) to build lines faster.',
            ],
          },
          {
            id: 'balance',
            q: 'What is balancing and how do I calculate it?',
            a: [
              'Balancing means each step feeds the next one exactly: nothing stalls for lack of input, and nothing backs up and blocks.',
              'First decide how much you want per minute at the end, then work backwards to see how many machines each step needs. If there is a remainder, add one more machine.',
              'Example: for 60 Electromagnetic Matrices per minute, work back to how many assemblers, how many smelters, and how much iron and copper ore per minute. The [production calculator](../calc/) does the whole line in one go.',
              'The extra machine will idle a bit. That is fine. Send any surplus to a storage or a logistics station to keep.',
            ],
          },
          {
            id: 'stats-panel',
            key: 'P',
            q: 'How do I use the Statistics Panel to see what is short?',
            a: [
              'Press P to open the Statistics Panel and go to the Production tab. Each item has a row with a Production Rate and a Consumption Rate.',
              'From 1 minute up to 100 hours, the numbers are the average per minute over that span. Only Total shows the overall count.',
              'If production plus imports is below consumption, that item is short. Sort by Consumption Descending and compare from the top down.',
              'Each row has buttons for Raw Material Statistics and Product Statistics. Raw materials keeps only its direct ingredients in the list, one step up; if it has several recipes, the ingredients of all of them are listed. Products works the same way downward. Click again to clear.',
              'Each row also shows how many of that item you have right now: in boxes, stations, on belts and inside machines, plus your inventory when you are inside the chosen area. Hover to see where.',
              'Reference Rate is worked out from the buildings you have at full speed. Machines not on a power grid are left out, and a power shortage does not lower it.',
              'Proliferator: once a machine has used sprayed input, it counts as sprayed from then on, at the best proliferator you have unlocked; speedup or extra products follows the current setting.',
              'If the real rate is far below the Reference Rate, machines are waiting for input, their output is blocked, power is short, or the Reference Rate counts more proliferator than you use.',
              'The stock count and Reference Rate are worked out when you open the panel or change the area, and then stay put. Left-click the refresh button next to them to work them out again, right-click to keep them live.',
              'At the top you can pick the area: the entire star cluster, the local planet, or any one star system or planet.',
              'Import Rate and Export Rate are what Logistics Vessels unload and load there. For a star system only ships from other systems count; for the entire star cluster both are 0.',
            ],
          },
          {
            id: 'build-faster',
            q: 'How do I build faster?',
            a: [
              '“Communication Control”: more Construction Drones. From level 3, one drone can build up to 4 things in one trip.',
              '“Drone Engine”: drones fly faster.',
              'Drones use core energy on every leg. Upgrade “Energy Circuit” and “Mecha Core” so they can fly longer. The mecha sends no new drones while it is flying.',
              '“Mass Construction”: level 1 unlocks blueprints. Later levels let one blueprint hold more buildings. Level 5 has no building limit, and level 6 has no foundation limit.',
              'You can paste a blueprint even if you lack some buildings. Once they are in your inventory, they are supplied to ghosts within 80 m of the mecha automatically.',
              'A Battlefield Analysis Base builds too. It uses the buildings in its own storage and its own drones to build nearby ghosts and repair damaged buildings. After you research Auto Reconstruction Marking, it also rebuilds destroyed ones.',
            ],
          },
          {
            id: 'drone-upgrades',
            key: '258 drones',
            q: 'How many Construction Drones can I have, and how fast are they?',
            a: [
              'How many Construction Drones you have depends on “Communication Control”:',
              {
                head: ['Communication Control', 'Drones'],
                rows: [
                  ['Start', '3'],
                  ['Level 1', '4'],
                  ['Level 2', '6'],
                  ['Level 4', '9'],
                  ['Level 5', '12'],
                ],
              },
              'Levels 3 and 6 add no drones; they add things built per trip. From level 7 each level adds 3, up to level 88 with 258 drones.',
              'Things built per trip: 1 at the start, 2 at Communication Control level 3, 4 at level 6.',
              '“Drone Engine”: 6 m/s at the start, 18 m/s at level 5, then each level adds 3 m/s, up to level 24 with 75 m/s.',
              'A drone uses 9 kJ of core energy per meter flown, and 60 kJ per takeoff.',
              'How much one blueprint can hold depends on “Mass Construction”:',
              {
                show: 'table',
                head: ['Mass Construction', 'Buildings', 'Foundations'],
                rows: [
                  ['Level 1', '150', '1,200'],
                  ['Level 2', '300', '2,400'],
                  ['Level 3', '900', '7,200'],
                  ['Level 4', '3,600', '28,800'],
                  ['Level 5', 'no limit', '45,000'],
                  ['Level 6', 'no limit', 'no limit'],
                ],
              },
            ],
          },
        ],
      },
      {
        id: 'buildings',
        title: 'Buildings, collisions and latitude',
        pageTitle: 'Dyson Sphere Program building spacing, collisions, latitude',
        pageDescription: 'Why a blueprint collides at another latitude, how tightly buildings pack, how big collision boxes are, how high Matrix Labs stack, and beltless blueprints.',
        items: [
          {
            id: 'lab-stack',
            key: '3 ~ 15 levels',
            q: 'How many Matrix Labs can I stack?',
            a: [
              'You can stack 3 at the start. Researching Vertical Construction allows more, up to 15.',
              'Only the lowest lab can take sorters. Feed matrices and inputs from the bottom, and they pass up on their own. Products pass down, and you take them from the bottom.',
              'The whole stack can only do one research or one recipe.',
            ],
          },
          {
            id: 'storage-stack',
            key: '2 ~ 8 levels',
            q: 'How many Depots or Storage Tanks can I stack?',
            a: [
              'Vertical Construction adds levels. Depots and Storage Tanks stack 2 high at the start, plus 1 per level of the tech. Splitters follow the same limit.',
              'Matrix Labs use the same tech but count separately: 3 at the start, plus 2 per level. How high each level lets you stack:',
              {
                head: ['Vertical Construction', 'Depot, Storage Tank', 'Matrix Lab'],
                rows: [
                  ['Start', '2', '3'],
                  ['Level 1', '3', '5'],
                  ['Level 2', '4', '7'],
                  ['Level 3', '5', '9'],
                  ['Level 4', '6', '11'],
                  ['Level 5', '7', '13'],
                  ['Level 6 (max)', '8', '15'],
                ],
              },
              'Going over shows “Max vertical height reached”. When pasting a blueprint, levels above the limit cannot be placed either.',
              'To see the current limit, look at “Vertical Layers” in the Technology Tree: its three rows are Conveyor Belt, Depot / Splitter, and Lab.',
            ],
          },
          {
            id: 'upgraded-same-size',
            q: 'Are upgraded buildings bigger?',
            a: [
              'No, they are the same size. Plane Smelter and Negentropy Smelter match the Arc Smelter; Assembling Machine Mk.II, Mk.III and Re-composing Assembler match Mk.I; Self-evolution Lab matches the Matrix Lab; Quantum Chemical Plant matches the Chemical Plant.',
              'So when you swap in higher tiers, spacing stays the same as for the basic ones.',
            ],
          },
          {
            id: 'latitude',
            key: '28.8°',
            q: 'Why does it collide at another latitude?',
            fig: {
              id: 'latitude',
              caption: 'The same blueprint, two Chemical Plants 7 cells apart east to west:',
              alt: 'Two Chemical Plants 7 cells apart east to west in the same blueprint: near the equator they fit; at high latitude the cells are narrower east to west, so 7 cells is a shorter distance, the buildings keep their size, and they collide.',
              text: ['Near the equator', 'High latitude: narrower cells east to west', '7 cells apart', 'fits', 'collides'],
            },
            a: [
              'Cells on a planet are equally tall north to south, but narrower east to west the farther you go from the equator. The number of cells around the planet drops in latitude bands (on a radius-200 planet: 1,000 at the equator, 800 from 28.8°, 600 from 46.8°, and so on), and cells also narrow within each band. Buildings keep their size, so buildings packed a given number of cells apart east to west end up closer together at high latitude and can collide. Chemical Plants side by side 7 cells apart only fit near the equator; 8 cells apart fit almost anywhere.',
              'A blueprint must also lie entirely within one latitude band, so the taller it is north to south, the fewer latitudes it can go to. How far from the equator a blueprint of each height can go:',
              {
                head: ['Blueprint height', 'Farthest latitude (°)'],
                rows: [
                  ['10 rows or fewer', '82.8'],
                  ['11 to 15 rows', '75.6'],
                  ['16 to 25 rows', '64.8'],
                  ['26 to 50 rows', '46.8'],
                  ['More than 50 rows', '28.8'],
                ],
              },
            ],
          },
          {
            id: 'building-spacing',
            key: '3 / 4 / 7 cells',
            q: 'How tightly can buildings be packed?',
            a: [
              'The same building side by side, lowest center-to-center distance in cells (at the equator):',
              {
                head: ['Building', 'Cells apart'],
                rows: [
                  ['Arc Smelter', '3'],
                  ['Oil Refinery', '3'],
                  ['Assembling Machine Mk.I', '4'],
                  ['Matrix Lab', '5'],
                  ['Chemical Plant', '7'],
                  ['Miniature Particle Collider', '9'],
                ],
              },
              'An assembler next to a smelter or a Satellite Substation needs only 3. Two rows of assemblers with only a 1-cell belt aisle between them do not collide. Two Satellite Substations collide even diagonally close, because the top disc is wider than the base. Away from the equator, east-west spacing gets tighter (see the latitude note above).',
              'How high Matrix Labs stack depends on Vertical Construction: levels 1 to 6 allow 5, 7, 9, 11, 13 and 15.',
            ],
          },
          {
            id: 'beltless-repaste',
            key: '√5 m',
            q: 'Beltless blueprint not connected?',
            a: [
              'In a beltless blueprint the sorters link to belts across a gap. Build it once, then dismantle all the belts and paste it again in the same spot; only then do all the sorters connect. If it uses logistics stations, the re-paste leaves a short gap between each station and its belts: fill it in with a belt by hand.',
              'The reason: when a sorter is built, its link to a belt more than √5 m (about 2.2 m) away is dropped; when the belts are pasted again, the new belts redo all their links.',
            ],
          },
          {
            id: 'paste-collision',
            key: '3.5 m',
            q: 'How does the game decide whether a pasted blueprint collides?',
            a: [
              'Every building has a few invisible build boxes. When you paste, the game tests them exactly against other buildings\' boxes with no margin, so even a slight overlap counts. Belts are checked only with a small sphere of radius 0.23 m, 0.2 m above each node. Sorters only collide with other sorters, not with belts or the things they connect.',
              'Two distance rules come on top: power facilities (Tesla Towers, Satellite Substations, power plants and so on) need at least 3.5 m between centers, and logistics stations have their own [minimum spacing](stations/#station-distance).',
            ],
          },
          {
            id: 'collider-sizes',
            key: '3.04 cells',
            q: 'How big are the buildings\' collision boxes?',
            a: ['Build box sizes from the game data, in cells, which are more exact than the footprint drawn on the ground: Assembling Machine 3.04 square, so two assemblers 3 cells apart collide and need 4; Arc Smelter 2.31; Chemical Plant 6.61 × 3.50, and the Quantum Chemical Plant is the same size; Oil Refinery 2.79 × 5.73; Miniature Particle Collider 8.20 × 4.71; Fractionator 3.58 square, about 0.3 cells wider than its 3×3 footprint on each side; logistics stations are a cross 6.37 cells across with empty corners; a Satellite Substation\'s base is only 2.12 × 2.39, but 6 to 7 m up it has a top disc 5.49 cells square, which is why two substations collide even diagonally close.'],
          },
        ],
      },
      {
        id: 'spray',
        title: 'Proliferator',
        pageTitle: 'Dyson Sphere Program proliferator: speedup, extra products, uses',
        pageDescription: 'How to spray proliferator so it works, whether spray coaters stack, what speedup and extra products add, how many items one spray covers, and whether fuel, matrices and Space Warpers need it.',
        items: [
          {
            id: 'proliferator',
            key: '12 / 24 / 60',
            q: 'How do I apply Proliferator?',
            a: [
              'Every ingredient needs a spray bonus for the machine to benefit. If ingredients have different spray levels, the lowest counts; if one ingredient is entirely unsprayed, there is no bonus, and the sprayed ingredients are still used up. Products come out unsprayed, so each stage\'s inputs need spraying again. One proliferator item sprays 12 times for Mk.I, 24 for Mk.II and 60 for Mk.III.',
              'A Spray Coater sits on a straight belt: the 3 cells it covers cannot turn or change height, and one more cell on each side must continue in the same direction, so the nearest turn or height change is 2 cells away.',
            ],
          },
          {
            id: 'spray-choose',
            key: '1.5×',
            q: 'Speed or extra products: which one?',
            a: [
              'Mk.III speed: this group needs half the machines. Mk.III extra products: 25% more output, so this group needs 20% fewer machines, and every machine upstream of it also drops 20%.',
              'So it depends on how big the upstream is: when all the machines upstream add up to more than this many times the group’s own unsprayed count, extra products saves more machines; otherwise pick speed:',
              {
                head: ['Proliferator', 'Pick extra products when upstream is × the group'],
                rows: [
                  ['Proliferator Mk.I', '0.8'],
                  ['Proliferator Mk.II', '1'],
                  ['Proliferator Mk.III', '1.5'],
                ],
              },
              'Groups near the raw ore have a small upstream, so they take speed; groups further down the line have a big upstream and take extra products.',
              'That is how the calculator’s “Fewest machines” works: start from all extra products, try switching one group at a time to speed, keep the switch if the total machine count drops, and stop when no switch helps. Miners are not counted; raw ore is free.',
              '“Least power” also tries one group at a time, but compares total power, and also tries not spraying: sprayed machines use more power (2.5× for Mk.III), so when the machines saved do not make up for it, that group goes unsprayed.',
            ],
          },
          {
            id: 'spray-usage',
            key: '75 sprays',
            q: 'How much Proliferator does a line need per minute?',
            a: [
              'Add up the items that need spraying each minute and divide by the number of sprays per Proliferator. A stack of 4 takes 4 sprays. Skip items already sprayed with the same or a higher grade.',
              'Sprays per Proliferator',
              {
                head: ['Proliferator', 'Sprays', 'If itself sprayed with the same grade'],
                rows: [
                  ['Proliferator Mk.I', '12', '13'],
                  ['Proliferator Mk.II', '24', '28'],
                  ['Proliferator Mk.III', '60', '75'],
                ],
              },
              'Take a line making 500 Circuit Boards per minute with Proliferator Mk.III. Select Extra products for every stage that uses sprayed inputs.',
              'If you only spray the final inputs, you need 400 Iron Ingots and 200 Copper Ingots per minute. That takes 600 sprays. At 60 sprays each, you use 10 Proliferators per minute.',
              'If you also use Extra products for smelting, spray another 320 Iron Ore and 160 Copper Ore per minute. The ingots still need spraying even if the ore was sprayed. The whole line takes 1,080 sprays, or 18 Proliferators per minute.',
              'If the Mk.III you supply has itself been sprayed with Mk.III, each one gives 75 sprays. The two setups then average 8 and 14.4 Proliferators per minute, respectively. Count the cost of spraying the Proliferator itself separately.',
              'A full single-layer Conveyor Belt Mk.III carries 1,800 items per minute. Spraying all of them takes 24 pre-sprayed Mk.III Proliferators per minute, or 96 with stacks of 4.',
            ],
          },
          {
            id: 'spray-effects',
            key: '+100% / +25%',
            q: 'What do speedup and extra products add?',
            a: [
              'When sprayed inputs go into a machine, it can use them for speed or for extra products. How much each adds:',
              {
                show: 'table',
                head: ['Proliferator', 'Speedup (%)', 'Extra products (%)', 'Power (×)'],
                rows: [
                  ['Mk.I', '25', '12.5', '1.3'],
                  ['Mk.II', '50', '20', '1.7'],
                  ['Mk.III', '100', '25', '2.5'],
                ],
              },
              'Speed: inputs and outputs both speed up. Extra products: inputs stay the same, outputs go up, speed stays the same. Power is that many times the unsprayed power either way.',
            ],
          },
          {
            id: 'spray-speed-only',
            q: 'Which recipes only take speedup?',
            a: [
              'Building upgrade recipes: Assembling Machine Mk.II, Mk.III, Re-composing Assembler, Plane Smelter, Negentropy Smelter, Quantum Chemical Plant, Self-evolution Lab, Conveyor Belt Mk.II and Mk.III, Sorter Mk.II and Mk.III, Pile Sorter, Interstellar Logistics Station, Orbital Collector, Satellite Substation, Wireless Power Tower, Signal Tower.',
              'Antimatter (Mass-energy Storage), Antimatter Fuel Rod, Strange Annihilation Fuel Rod.',
              'X-ray Cracking, Reformed Refinement.',
              'Deuterium: both the one from the Miniature Particle Collider and the one from the Fractionator.',
            ],
          },
          {
            "id": "sprayer-low-power",
            "q": "Why does a Spray Coater miss items even with Proliferator in stock?",
            "a": [
              "Check the power satisfaction of its grid first. A power shortage slows spraying, but the belt keeps moving at normal speed, so some cargo can pass before it is sprayed.",
              "At 10% power satisfaction or less, the Spray Coater does not spray at all. Slightly above 10% only lets it operate; it can still miss cargo on a full belt.",
              "Cargo also passes through when Proliferator runs out. The Spray Coater does not stop the belt to wait for a refill.",
              "Restore the power supply, then check that Proliferator arrives continuously. Adding more Proliferator will not fix missed spraying caused by insufficient power."
            ]
          },
          {
            id: 'spray-recoat',
            q: 'Does a coater spray an item twice?',
            a: [
              'Sprayed with the same or a higher grade: it is not sprayed again and no proliferator is used.',
              'Sprayed with a lower grade: it is sprayed again at the higher grade and uses proliferator as usual.',
              'So with two Spray Coaters of the same grade in a row on one belt, the second one mostly sits idle.',
            ],
          },
          {
            id: 'spray-mixed-input',
            q: 'What happens when sprayed and unsprayed items of the same ingredient mix in a factory?',
            a: [
              'The machine averages the spray effect across its stock of that ingredient. It does not pick sprayed items first. Mixing in unsprayed items can lower the bonus without removing it entirely.',
              'At the start of each production cycle, the machine checks all of that ingredient currently inside it:',
              {
                head: [
                  'Stock of one ingredient',
                  'Spray effect this cycle',
                ],
                rows: [
                  [
                    '2 sprayed with Mk.III, 2 unsprayed',
                    'Mk.II',
                  ],
                  [
                    '1 sprayed with Mk.III, 3 unsprayed',
                    'Mk.I',
                  ],
                  [
                    '1 sprayed with Mk.III, 4 unsprayed',
                    'None',
                  ],
                ],
              },
              'For a recipe with several ingredients, the lowest ingredient bonus wins. The examples above apply only if every other ingredient has at least that spray level.',
              'Items arriving after a cycle starts do not change its bonus. The next cycle checks again. To keep the highest bonus, spray every ingredient before it enters the machine.',
            ],
          },
          {
            id: 'spray-coater-stack',
            q: 'Can spray coaters be stacked?',
            a: [
              'Yes. Several Spray Coaters can stack in one cell, each riding the belt on its own level with the proliferator belt crossing one level above it. A coater cannot float: there must be a belt or another coater below it. Coaters can also ride raised belts.',
              'The proliferator belt just has to cross over the cell behind the coater. A dead end that reaches over that cell from one side and stops there also works.',
            ],
          },
          {
            id: 'spray-fuel',
            q: 'Does spraying fuel help?',
            a: [
              'Fuel that can take extra products (Coal, Refined Oil, Hydrogen, Deuteron Fuel Rod and so on): sprayed, it gives 12.5%, 20% or 25% more power and burns at the same speed.',
              'Antimatter Fuel Rod and Strange Annihilation Fuel Rod can only be sped up: power and burn speed both multiply by 1.25, 1.5 or 2.',
              'A Graviton Lens in a Ray Receiver, sprayed with Mk.III: Critical Photons double, and one lens still lasts 10 minutes.',
              'Antimatter and Strange Annihilation Fuel Rods only burn faster with more power when sprayed; each rod still holds the same total energy.',
            ],
          },
          {
            id: 'research-spray',
            key: '+25%',
            q: 'Does spraying matrices help research?',
            a: [
              'Yes. A lab researching with sprayed matrices uses the same number of matrices but gets 12.5%, 20% or 25% more research (Mk.I, Mk.II, Mk.III).',
              'Power use goes up too, as with any sprayed factory.',
            ],
          },
          {
            id: 'warper-spray',
            q: 'Should Space Warpers be sprayed?',
            a: [
              'No. Ships and the mecha ignore proliferator on warpers, so spraying them is wasted.',
            ],
          },
          {
            id: 'handcraft-proliferator',
            q: 'Do sprayed ingredients give bonuses when hand-crafting?',
            a: [
              'No. Sprayed ingredients do not speed up hand-crafting or produce extra items. Material use and output still follow the base recipe.',
              'Ingredients lose their spray coating when committed to the crafting queue. Process them in a factory to use their Proliferator bonus.',
              'Hand-crafted products are also unsprayed. Spray them again if the next production step needs a bonus.',
              'Burning Energy Shards in the mecha can speed up hand-crafting. That is a fuel effect, separate from spraying the crafting ingredients.',
            ],
          },
          {
            "id": "exchanger-proliferator",
            "q": "How much does Proliferator speed up Energy Exchanger charging and discharging?",
            "a": [
              "Spraying Accumulators lets an Energy Exchanger charge and discharge faster. It does not increase the total energy an Accumulator can store.",
              "Charging and discharging power increases by Proliferator tier:",
              {
                "head": [
                  "Proliferator",
                  "Power increase"
                ],
                "rows": [
                  [
                    "Proliferator Mk.I",
                    "25%"
                  ],
                  [
                    "Proliferator Mk.II",
                    "50%"
                  ],
                  [
                    "Proliferator Mk.III",
                    "100%"
                  ]
                ]
              },
              "Charging uses the coating on the empty Accumulator; discharging uses the coating on the full one. Spray empty Accumulators first to benefit at both ends.",
              "The coating survives both charging and discharging. The same Accumulators can circulate without being sprayed again each cycle.",
              "Charging still needs enough surplus grid power, and discharging needs enough demand. Spraying raises the power limit."
            ]
          },
        ],
      },
      {
        id: 'stations',
        title: 'Logistics stations and storage',
        pageTitle: 'Dyson Sphere Program stations, pairing and Holo Beacons',
        pageDescription: 'Set up station outputs, minimum loads and pairings. Use a Holo Beacon to find a factory and follow its output. Check storage, spacing and transport speeds.',
        items: [
          {
            id: 'station-no-sorters',
            key: '12 ports',
            q: 'Why is my station’s output belt empty?',
            fig: { shot: 'output-picker', alt: 'The output picker highlights Silicon Ore in slot #2. None is at the bottom and #6 is the Space Warper slot.' },
            a: [
              'Belts take items directly from a station without sorters. Check that the belt runs away from the station and that the output port has a slot selected. Choosing None stops output at that port.',
              'Empty your hand and hover where the belt leaves the station. Open the filter menu. The orange #2 selects the second storage slot, Silicon Ore here. For Iron Ore choose #4. Set each port separately.',
              'If the belt stays empty, check the selected slot for stock on hand and the belt for a backup. Items in transit cannot leave yet. Belts can draw from Provider, Receiver and Depot slots.',
              'Planetary and Interstellar Logistics Stations each have 12 ports, one belt per port. The #6 entry here draws from the Interstellar Logistics Station’s Space Warper slot.',
            ],
          },
          {
            id: 'station-supply',
            q: 'Why won’t Drones fill a Provider slot?',
            a: [
              'A Provider slot only takes what belts bring in or what you put in by hand. Logistics Drones and Interstellar Logistics Vessels do not deliver into it, and may even carry its items away to other stations that ask for them.',
              'For items delivered from other stations, choose Local Receiver for same-planet trips or Remote Receiver for trips between planets.',
            ],
          },
          {
            id: 'interstellar-transport',
            q: 'How do I ship between planets?',
            a: [
              'Build an Interstellar Logistics Station on each of the two planets and give them Logistics Vessels. For the same item, set one to Remote Provider and the other to Remote Receiver.',
              'Planetary Logistics Stations and Logistics Drones only move goods within one planet. For automated deliveries between planets, use vessels.',
              'Research Thruster, Planetary Logistics System, Reinforced Thruster and Interstellar Logistics System. The order follows the recipes: vessels need a Reinforced Thruster, and the Interstellar station needs a Planetary station as an ingredient.',
            ],
          },
          {
            id: 'ship-min-load',
            q: 'Can ships leave partly full?',
            fig: { shot: 'min-load', alt: 'Min. Load of Drones is 10%. Min. Load of Vessels is 100%.' },
            a: [
              'Yes. In Station Settings at the sending station, lower Min. Load of Vessels to as little as 1%. Here it is still 100%. The 10% setting above it is Min. Load of Drones and applies only to trips on the same planet.',
              'For example, a vessel that carries 1,000 items at a 50% minimum load needs 500 available at the supplying station. If the slot is limited to 300, then 300 is enough.',
            ],
          },
          {
            id: 'station-storage',
            key: '5 × 10,000',
            q: 'How much does a station slot hold?',
            a: [
              'Interstellar Logistics Station: 5 slots, up to 10,000 each at the start. “Logistics Carrier Capacity” levels 9 to 13 add 2000 per level, up to 20,000.',
              'Planetary Logistics Station: 4 slots, up to 5,000 each at the start. Levels 9 to 13 add 1000 per level, up to 10,000.',
            ],
          },
          {
            id: 'station-power',
            q: 'Why do logistics stations use so much power?',
            a: [
              'The station charges its battery to power Drone and Vessel trips. A nearly empty battery charges close to the set maximum. A full station draws only idle power between trips.',
              'For example, a station with a full 12.0 GJ battery can draw just 60.0 kW (0.06 MW) on standby.',
              'If you set Max. Charging Power to 60.0 MW, the station can draw up to that much while charging. The draw drops as the battery fills.',
              'Use the actual setting for each station when sizing your grid. For example, three stations limited to 30 MW each can add up to 90 MW of charging demand on top of production.',
              'A drone trip takes 0.8 MJ, plus 40 kJ per meter. A vessel trip takes 6 MJ to start, more the farther it goes, and 100 MJ extra when it warps.',
            ],
          },
          {
            id: 'station-fleet',
            key: '100 / 10',
            q: 'How many Drones and Vessels can a station hold?',
            a: [
              'Interstellar Logistics Station: 100 Drones and 10 Vessels.',
              'Planetary Logistics Station: 50 Drones and no Vessels.',
            ],
          },
          {
            id: 'transport-speed',
            q: 'How much do Drones and Vessels carry, and how fast do they fly?',
            a: [
              'Capacity and speed both come from tech upgrades, and they apply to all stations at once.',
              'Speed comes from “Logistics Carrier Engine”:',
              {
                head: ['Carrier', 'Start (m/s)', 'Engine level 6 (m/s)'],
                rows: [
                  ['Logistics Drone', '8', '22.4'],
                  ['Interstellar Logistics Vessel', '600', '1,800'],
                  ['Logistics Bot', '6', '10.8'],
                ],
              },
              'Load per trip comes from “Logistics Carrier Capacity” (max level 13):',
              {
                head: ['Carrier', 'Start', 'Max capacity'],
                rows: [
                  ['Logistics Drone', '25', '200'],
                  ['Interstellar Logistics Vessel', '200', '2,000'],
                  ['Logistics Bot', '8', '20'],
                ],
              },
              'A Vessel warps at 3 AU/s at the start and 9 AU/s at Engine level 6. At Capacity level 8 a Drone already carries 100 and a Vessel 1,000.',
              'Logistics Carrier Engine has no level cap from level 7 on. Each level makes Drones, Vessels and Logistics Bots a bit faster again.',
              'Station Integrated Logistics only sets how many layers a station stacks on the belt when it outputs. It does not change what Drones and Vessels carry.',
            ],
          },
          {
            id: 'control-panel',
            q: 'How do I open the Logistics Control Panel?',
            a: [
              'Press I by default. The panel lists every logistics station, Orbital Collector and Logistics Distributor in the star cluster, and you can filter and sort them.',
              'Click a station to see its transport, change its settings, set groups, pairing mode and P2P Pairing without flying there.',
            ],
          },
          {
            id: 'tank-and-distributor',
            q: 'How do Storage Tanks and Logistics Distributors connect?',
            a: ['A Storage Tank needs no sorters: belts connect straight to its four sides, and when tanks are stacked, belts connect only to the bottom one. A Logistics Distributor sits on top of a depot (on the topmost one when depots are stacked) and serves that stack.'],
          },
          {
            id: 'stack-sizes',
            key: '100',
            q: 'How many items fit in one slot?',
            a: [
              'Raw ore, smelted materials and most parts: 100.',
              'Gear, Magnet, Circuit Board, Processor, all matrices, Proliferator, Solar Sail, Sorter, Logistics Drone: 200. Conveyor Belt: 300.',
              'Rare ores (Fire Ice, Kimberlite Ore, Fractal Silicon, Grating Crystal, Stalagmite Crystal, Unipolar Magnet) and most buildings: 50.',
              'Liquids (Water, Crude Oil, Refined Oil, Sulfuric Acid, Hydrogen, Deuterium): only 20. Fuel rods: 30.',
              'Foundation 1000, Energy Shard 2000, Dark Fog Matrix 1000, other Dark Fog materials 500.',
              'This number is for inventory and Depot slots. Logistics Stations store by count and ignore it.',
            ],
          },
          {
            id: 'dispenser-range',
            key: '40°',
            q: 'How far does a Logistics Distributor deliver?',
            a: [
              'Not by meters but by how much of the planet it covers, so planet size does not matter.',
              'At the start it reaches about 1/9 of the planet, centered on the distributor.',
              'The “Distribution Range” tech shows angles:',
              {
                head: ['Distribution Range', 'Angle (°)'],
                rows: [
                  ['Start', '40'],
                  ['Level 1', '60'],
                  ['Level 2', '80'],
                  ['Level 3', '110'],
                  ['Level 4', '140'],
                  ['Level 5', '180'],
                ],
              },
              'As a share of the planet: level 1 covers a quarter, 2 a bit under half, 3 about two thirds, 4 about 90%, 5 the whole planet.',
              'The same range applies to deliveries to you and between distributors.',
              'A logistics station’s “Drone transport range” is a different setting.',
            ],
          },
          {
            "id": "storage-limit-delivery",
            "q": "Why can a Logistics Distributor return items past a Depot storage limit?",
            "a": [
              "When collecting items from Icarus, a Logistics Distributor ignores the Depot storage limit. Returned items can enter restricted slots if the Depot still has space that accepts them.",
              "Normal deliveries between Logistics Distributors check the receiving Depot storage limit. These are different cases.",
              "For example, with only one slot enabled, Conveyor Belts collected from Icarus can still fill later empty slots. Orders from another Distributor are scheduled against the enabled slots.",
              "To keep items on Icarus, adjust the collection threshold in the logistics list or disable collection from Icarus on the Distributor. Lowering the Depot storage limit does not block this collection."
            ]
          },
          {
            id: 'tank-output',
            key: '1,800/min',
            q: 'How fast does a Storage Tank put fluid on a belt?',
            a: [
              'Each port feeds one belt at that belt\'s full speed, per minute:',
              {
                head: ['Belt', 'Per minute'],
                rows: [
                  ['Conveyor Belt Mk.I', '360'],
                  ['Conveyor Belt Mk.II', '720'],
                  ['Conveyor Belt Mk.III', '1,800'],
                ],
              },
              'It never stacks, and no research changes that; put an Automatic Piler after it to stack. A tank has four ports: belts pointing away take fluid out, belts pointing in bring it in, so four Mk.III belts out give 7,200 per minute.',
              'Filling works the same way: it takes as fast as the belt brings, stacked cargo whole. The panel has separate Input and Output switches.',
              'In a stack of tanks only the bottom one connects to belts. Upper tanks flow down at 120 per second; when filling, the bottom one fills first and then the ones above.',
            ],
          },
          {
            id: 'interstellar-warp',
            q: 'What else do I need to go to another star system?',
            a: [
              'Research Gravitational Wave Refraction to make Space Warpers: 1 Graviton Lens makes 1.',
              'Upgrade Logistics Carrier Engine to level 4 so vessels can warp. Put warpers in the station, up to 50.',
              'The mecha needs Drive Engine level 4 to jump between star systems, using 1 warper each time. Going to another planet needs Drive Engine level 2.',
            ],
          },
          {
            id: 'ship-warpers',
            key: '2',
            q: 'How many warpers does a ship use per trip?',
            a: [
              'Warping both ways takes 2 Space Warpers, 1 for each leg.',
              'An Interstellar Logistics Station’s warper slot holds at most 50.',
              'The mecha uses 1 per warp.',
            ],
          },
          {
            id: 'warp-distance',
            key: '12 AU',
            q: 'How far before ships warp?',
            a: [
              'The default is 12 AU. You can adjust “Warp distance” at the station.',
            ],
          },
          {
            id: 'station-warper-refill',
            q: 'Why do Space Warpers decrease in an Interstellar Logistics Station slot set to Depot?',
            a: [
              'Space Warpers in a regular cargo slot automatically refill the station\'s dedicated warper slot. A decrease in the cargo slot does not necessarily mean vessels have used them; check the dedicated slot first.',
              'This becomes available after Logistics Carrier Engine level 4. The dedicated slot holds up to 50 warpers and refills until it is full or the cargo slot runs out.',
              'Refilling works whether the cargo slot is set to Provider, Receiver or Depot. No belt loop is needed.',
              'Depot does not request deliveries from other stations. To bring in warpers, choose Local Receiver or Remote Receiver.',
              'Refilling between the two slots works even with no vessels installed or no power. Dispatching a vessel still requires the appropriate vessel, energy, and route conditions.',
            ],
          },
          {
            id: 'holo-beacon',
            q: 'How do I mark a factory with a Holo Beacon?',
            fig: {
              steps: [
                ['beacon-new', 'Name the factory', 'A newly placed Holo Beacon has a default name and an empty memo.'],
                ['beacon-view', 'Make the marker visible across the planet', 'Visibility is set to Local Planet and Show Detail to Display Header.'],
                ['beacon-title', 'Carry the name and notes over in a blueprint', 'The recipe uses one Graviton Lens and one Quantum Chip to make two Gravity Matrices.'],
              ],
            },
            a: [
              'When you come back to expand a factory, it can be hard to remember which side of the planet you built it on. Place a Holo Beacon next to the factory so you can spot it by its name and product icon.',
              'Connect the beacon to power and open its panel. For a Gravity Matrix factory, change the name at the top to “Gravity Matrix Factory” and select the Gravity Matrix icon on the right. Use the memo to leave yourself a reminder for your next visit.',
              'Set Visibility to Local Planet so you can see the marker from the far side of the planet. If several nearby factories make the same item, choose Display Header under Show Detail to tell them apart by name.',
              'A new beacon starts with an empty memo and does not read nearby recipes. A blueprint can carry over the name and notes its author entered. For example, this site’s blueprint generator writes “Gravity Matrix 60/min” for a target of 60 per minute. The title stays the same when the actual output changes.',
              'To include a beacon, choose a Planetary or Interstellar Logistics Station in this site’s generator and enable Holo Beacon. The generator will try to place one and fill in the recipe and materials. If all the output runs along one belt and there’s room, the generator also installs and links a Traffic Monitor.',
              'To find the factory from another planet, choose Local Planetary System or Entire Cluster. The icon appears next to the planet name within that range.',
              'In combat mode, leave Dark Fog Beaconing off when marking a factory. A regular marker does not call in Relays.',
            ],
          },
          {
            id: 'beacon-monitor',
            q: 'How can a Holo Beacon warn me when a belt stops moving?',
            fig: {
              steps: [
                ['beacon-linked', 'Link the monitor and the beacon', 'The IP field on the Holo Beacon is set to 199.'],
                ['beacon-green', 'Green on target, red below target', 'The linked beacon projects a green ring above the factory.'],
              ],
            },
            a: [
              'The [Traffic Monitor](belts/#traffic-monitor) in a blueprint from this site is already linked to the Holo Beacon. Power both devices and look at the ring above the factory. It starts out light gray.',
              'For a manual setup, give both devices the same number, for example IP 199. Choose a number from 1 to 999. Set it to 0 to disconnect. If you paste another copy on the same planet, give the new pair a different IP.',
              'Wait 60 seconds. The ring turns green if deliveries over the last minute meet the threshold, red if they fall short. The threshold sits a little below the target, so items arriving in batches won’t trigger a false red. You may briefly see red at startup.',
              'If the beacon turns red, check whether the storage box or station at the end of the belt is full. A backed-up belt can stop moving too. If the output is clear, check the machines for missing inputs or power.',
              'To watch for a complete stop, set Target flow to 0 and Condition to “greater than”. One item in the last minute is enough to turn the ring green.',
            ],
          },
          {
            id: 'station-output-stack',
            key: '1 ~ 4 high',
            q: 'How high does a logistics station stack items it puts on a belt?',
            fig: { shot: 'stack', alt: 'Outgoing integration count is 1 and Up to tech limit is unchecked.' },
            a: [
              'This station outputs one item per belt slot. Outgoing integration count is set to 1 and Up to tech limit is off. Each level of Station Integrated Logistics adds one possible layer, up to four. This setting does not affect Drone or Vessel capacity.',
              'Stack height at each level:',
              {
                head: ['Station Integrated Logistics', 'Stack height'],
                rows: [
                  ['None', '1'],
                  ['Level 1', '2'],
                  ['Level 2', '3'],
                  ['Level 3', '4'],
                ],
              },
              'All three levels use only Universe Matrices, about 8,000, 16,000 and 24,000. There are hidden prerequisites too: level 1 needs Logistics Carrier Capacity at level 8, level 2 needs it at level 11, and level 3 needs it at its max, level 13.',
              'Each station can be set on its own: its panel has “Outgoing integration count”, with “Up to tech limit” ticked by default so it follows the tech. You can set it lower but not above the tech. Before the research this setting is hidden. When you paste a blueprint whose station is set higher than your tech, it switches to following the tech.',
              'If the slot runs low, the stacks come out short. The Advanced Mining Machine stacks its belt output by the same tech. Space Warpers leave the station one at a time, never stacked.',
            ],
          },
          {
            id: 'station-same-item',
            q: 'Can one station import and collect a byproduct?',
            fig: { shot: 'beacon-hydrogen', alt: 'The generator lists 60 Hydrogen/min as a byproduct.' },
            a: [
              'Use separate stations for the same item. This Gravity Matrix line from the blueprint generator needs 720 Hydrogen/min and also produces 60 Hydrogen/min from making Graphene with Fire Ice.',
              'Imported Hydrogen can fill the slot and block the byproduct, stopping Graphene production. Use a Receiver for imported Hydrogen and a separate Provider to send the byproduct to another line.',
              'Alternatively, prioritize the byproduct input on a Splitter and top up with imported Hydrogen. If you reliably reuse all 60 per minute, the external requirement falls to 720 − 60 = 660 Hydrogen/min.',
            ],
          },
          {
            id: 'dedicated-route',
            q: 'How do I keep two stations trading only with each other? Which pairing mode should I use?',
            fig: {
              steps: [
                ['pair', 'Set up Point-to-Point', 'The Point-to-Point panel shows Configure and 0 pairs.'],
                ['route', 'Check Interstellar Routes', 'The Interstellar Routes panel shows a Routes button and zero routes.'],
                ['groups', 'Check the Group panel', 'The Group panel shows group numbers 1 to 30 and 0 Stations.'],
                ['mode', 'Choose Designated Pairing', 'Behavior is below the Group panel in Priority Settings.'],
              ],
            },
            a: [
              'Set the same item to Remote Provider at one Interstellar Logistics Station and Remote Receiver at the other. Pair the two stations, select Designated Pairing at both ends and remove other matching routes, groups or point-to-point links. Designated Pairing alone can still let a third station trade with them.',
              'Name both stations. Open Priority Settings and click Configure under Point-to-Point. Search for the other station by name and add it. The counter here still reads 0 pairs.',
              'Click Routes under Interstellar Routes to see which routes carry this item. Set a planet route in the planet info panel or a planetary system route in the star info panel. Each needs a destination and an item.',
              'A station can join several groups. One shared number is enough to match. If only A and B should trade, check whether either shares a group with C.',
              'Open the Behavior menu at the bottom right and choose Designated Pairing to exclude ordinary trips. The default order is point-to-point, planet route, planetary system route, group, then ordinary trips.',
              'How the four modes work',
              {
                show: 'table',
                head: ['Mode', 'Dispatches', 'Ordinary trips from others'],
                rows: [
                  ['Priority Pairing', 'Matches first, then ordinary', 'Yes'],
                  ['Self-check Pairing', 'Matches only', 'Yes'],
                  ['Designated Pairing', 'Matches only', 'No'],
                  ['Ignore Pairing', 'Treat trips as ordinary', 'Yes'],
                ],
              },
              'To give one station first choice, keep Priority Pairing. With Self-check or Designated Pairing and no matches, the station will not send its own Vessels.',
            ],
          },
          {
            id: 'station-distance',
            key: '29 m',
            q: 'How close can two logistics stations be?',
            a: ['The game measures the straight-line distance between station centers: at least 29 m when either is an Interstellar Logistics Station, which is about 23.1 cells at the equator (24 cells works, 23 does not), and at least 15 m between two Planetary Logistics Stations. East-west cells narrow away from the equator, so stations side by side east to west need a few extra cells: two Interstellar Logistics Stations 25 cells apart east to west were too close when pasted farther from the equator, and 27 cells apart was fine.'],
          },
          {
            id: 'carrier-engine-drones',
            q: 'How much faster does each level of Logistics Carrier Engine make Logistics Drones?',
            a: [
              'It makes drones fly faster and take off and land faster, so each round trip is shorter and the same drones make more trips per minute. It does not change how much a drone carries; that is Logistics Carrier Capacity.',
              'Flight speed: 8 m/s at the start; levels 1–6 give 9.6, 11.2, 13.6, 16, 19.2 and 22.4 m/s, so level 6 is 2.8 times the start. From level 7 there is no cap, and each level adds 4 m/s.',
              'Take-off and landing: 1.5 s each at the start, about 0.9 s each at level 6.',
              'Trips per minute at level 6: about 2.5 times the start for stations 100 m apart, about 2.7 times for roughly half the planet. The farther apart, the closer it gets to the 2.8 times flight speed.',
              'It also speeds up Logistics Bots, and from level 3 Interstellar Logistics Vessels too.',
            ],
          },
          {
            id: 'ship-dispatch',
            q: 'How often are ships sent?',
            a: [
              'By default at most 1 ship per second.',
              'Point-to-point routes send up to 6 per second. Planet routes and planetary system routes send 2 per second.',
            ],
          },
          {
            id: 'drone-supplier-order',
            key: 'Take turns',
            q: 'Several stations supply the same item. Which one do drones take from first?',
            a: [
              'Not the nearest, and not the one with the most stock. Any station within “Drone transport range” can be picked, far ones included.',
              'Each station keeps a list of the stations it pairs with, roughly in build order. To send a drone, it goes down the list from where it stopped last time, sends one drone to the first pair that works, and next time starts from the pair after that.',
              'So several providers take turns. Pairs are skipped when stock is below “Min. Load of Drones”, the receiver is full, or the distance is out of range.',
              'Both providers and receivers send drones: a receiver’s drones fly to the provider to pick up the goods.',
              'Interstellar Logistics Vessels do not pick by distance either. Pairs are split into tiers, high to low: Point-to-Point, Interstellar Routes, Group, then the rest. Within a tier they also take turns.',
            ],
          },
          {
            id: 'drone-backhaul',
            q: 'Do drones carry cargo on the way back?',
            a: [
              'Yes, whenever they can.',
              'A receiver station sends its own drones to the provider to fetch. On the way out, if the other station also receives something this one provides, with stock above “Min. Load of Drones”, they carry it; otherwise they fly empty.',
              'A provider station’s drone, after unloading, loads anything the other station provides that its home station receives and brings it back. This leg ignores the minimum load: if the other station has stock, it loads.',
              'So when two stations each provide what the other needs, drones fly empty less often.',
            ],
          },
        ],
      },
      {
        id: 'stars-planets',
        title: 'Stars and planets',
        pageTitle: 'Dyson Sphere Program stars and planets: luminosity, wind',
        pageDescription: 'What kinds of stars there are, which are brightest, how big a Dyson sphere can be, where to find silicon, titanium and oil, which planets are windy, and how many collectors fit on a gas giant.',
        items: [
          {
            id: 'where-silicon-titanium-oil',
            q: 'Short on silicon, titanium or crude oil: which planets should I look on?',
            a: [
              'Each planet type has a mostly fixed set of ores. The birth planet, Mariterra, has no silicon or titanium veins. Gas giants and ice giants have no ore at all.',
              'Only ocean-type planets have crude oil; no other planet does. Where to look for each:',
              {
                head: ['Short on', 'Most', 'Next', 'Also a fair amount'],
                rows: [
                  ['Crude oil', 'Tropicana, Sakura Ocean', 'Pandora Swamp, Prairiea', '—'],
                  ['Silicon Ore', 'Tropicana', 'Halitum', 'Gobi, Sakura Ocean, Pandora Swamp'],
                  ['Titanium Ore', 'Glacieon', 'Lava, Maroonfrost', 'Sulfuria, Cyclonius'],
                ],
              },
              'Short on silicon? A smelter turns 10 Stone into 1 Silicon Ore. The lists above are what a planet type usually has; check the planet details for how much a given planet has.',
            ],
          },
          {
            id: 'distance-units',
            key: '1 ly = 60 AU',
            q: 'How far is 1 AU or 1 ly?',
            a: [
              '1 AU is 40,000 m. 1 ly is 60 AU, which is 2,400,000 m.',
              'Stars are at least 2 ly apart. The whole cluster is flat, like a plate.',
              'Rocky planets all have a radius of 200 m, so they are the same size. Gas Giants and Ice Giants have a radius of 800 m. You can’t build on them, only put Orbital Collectors in orbit.',
            ],
          },
          {
            id: 'wind-by-planet',
            key: '0 ~ 160%',
            q: 'Which planets are windy?',
            a: [
              'A Wind Turbine’s power is multiplied by the planet’s Wind Energy Ratio. It depends only on the planet type; all planets of one type are the same.',
              'Windiest: Cyclonius 160%, Scorchedia and Onyxtopia 150%, Icefrostia 130%.',
              'Halitum 110%. Among ocean-type planets, Prairiea, Savanna and Aquatica 110%; Mariterra and the rest 100%.',
              'Gobi and Sulfuria 80%; Lava, Glacieon and Maroonfrost 70%; Geloterra 40%.',
              'Desolus 0%: Wind Turbines make no power there.',
            ],
          },
          {
            id: 'solar-by-planet',
            key: 'up to 174%',
            q: 'How high can the Solar Energy Ratio go?',
            a: [
              'The closer to the star, the higher it is. Past 100% it grows more and more slowly.',
              'Planets next to Giants are highest, 140%–174%; the Neutron Star’s planet is about 145%.',
              'The closest planet of an O or B-type star is about 150%; the brightest in the birth system is usually around 130%.',
              'Next to a White Dwarf it is only 20%–55%; the Black Hole’s planet is 85%–97%.',
              'A moon counts by how far the Giant it orbits is from the star.',
            ],
          },
          {
            id: 'planet-rotation',
            q: 'What are “Tidal Locking” and “Horizontal Rotation”?',
            a: [
              'A few planets rotate in a special way, and the planet info says so.',
              'Tidal Locking Permaday and Permanight: one side always faces the star. On that side Solar Panels always make power, and Ray Receivers never stop. About 2% of rocky planets.',
              'Orbital Resonance 1:2 and 1:4: day and night are much longer than normal. About 1.5% each.',
              'Tidal locking only happens on rocky planets that orbit the star directly and fairly close. Moons never have it.',
              'Horizontal Rotation: the axis lies almost flat, so the two poles take turns facing the star. About 4%. Reverse Rotation: it spins the opposite way to other planets. About 5%.',
            ],
          },
          {
            id: 'day-length',
            key: 'about 10 min',
            q: 'How long is a day on a planet?',
            a: [
              'The Rotation Period is in the planet info, in seconds.',
              'On most planets a day is 6–18 minutes, and half are around 10 minutes.',
              'Rocky planets next to White Dwarfs, Neutron Stars and Black Holes spin faster.',
              'Faster rotation shortens both the time Solar Panels generate power and the time they sit idle. By itself it does not raise their average output.',
            ],
          },
          {
            id: 'planet-zones',
            q: 'What does distance from the star decide?',
            a: [
              'Close to the star it is hot: mostly Lava and Sulfuria, plus hot deserts like Scorchedia and Gobi.',
              'Far away it is cold: mostly Glacieon and Icefrostia, plus cold deserts like Geloterra, Maroonfrost and Desolus.',
              'In the habitable zone in between you find ocean-type planets: Prairiea, Savanna, Aquatica, Tropicana, Sakura Ocean, Crimsonis and Pandora Swamp.',
              'A 64-star cluster usually has 20–24 ocean-type planets, mostly next to G, K, M and F-type stars. Giants have almost none; White Dwarfs, Neutron Stars and Black Holes have none.',
              'Mariterra is only ever the birth planet. Sulfuria has a Sulfuric Acid ocean. There is no Sulfuria in the birth system.',
            ],
          },
          {
            id: 'planet-count',
            q: 'How many planets does a system have?',
            a: [
              'The hotter an ordinary star, the more planets. How many each kind of star has:',
              {
                head: ['Star', 'Planets'],
                rows: [
                  ['Ordinary stars'],
                  ['M-type', '1–4'],
                  ['K-type', '1–5'],
                  ['G, F and A-type', '3–5'],
                  ['B-type', '4–6'],
                  ['O-type', '5–6'],
                  ['Special stars'],
                  ['Neutron Star', '1'],
                  ['Black Hole', '1'],
                  ['White Dwarf', '1–2'],
                  ['Giant', '1–3'],
                ],
              },
              'The birth system always has 4.',
              'These counts include moons. Moons only orbit Gas Giants and Ice Giants, and are always rocky.',
              'A planet with 2 or more moons says “Plural Satellites” in its info.',
            ],
          },
          {
            id: 'star-types',
            q: 'What kinds of stars are there?',
            a: [
              'Ordinary stars come in 7 types, from cool to hot: M, K, G, F, A, B, O.',
              'Giants are Red Giant, Yellow Giant, White Giant and Blue Giant. There are also White Dwarfs, Neutron Stars and Black Holes.',
              'A 64-star cluster has about: 20 B-type, 13 G-type (including the birth star), 10 K-type, 5 F-type, 4 M-type, 3 A-type and 2 O-type.',
              'About 2 Giants, mostly Red Giants. About half of clusters have a Blue Giant; Yellow Giants and White Giants are very rare. There are 2 White Dwarfs, 1 Neutron Star and 1 Black Hole.',
              'The farther from the birth star, the hotter the stars: M-type is usually about 6 ly away, O-type usually about 24 ly.',
            ],
          },
          {
            id: 'deuterium-gas-giant',
            key: '4×',
            q: 'Which Gas Giant has more deuterium?',
            a: [
              'There are two kinds of Gas Giant with the same name. One gives Hydrogen and Deuterium at about 24:1, the other at about 5:1, so 4× as much Deuterium as the first.',
              'The Deuterium-rich kind is only outside the birth system, about a third of Gas Giants. Check the Deuterium line in the planet info to tell them apart.',
              'Ice Giants give Fire Ice and Hydrogen at about 7:3.',
            ],
          },
          {
            id: 'gas-giant-collectors',
            key: '40',
            q: 'How many collectors fit on a gas giant?',
            a: [
              'At most 40. There is no count limit; the spacing between collectors sets it.',
              'Gas giants farther from the birth star yield more: about 1.8 times the home system at 32 ly.',
            ],
          },
          {
            id: 'star-luminosity',
            key: '0.2 ~ 2.7',
            q: 'Which stars have the highest luminosity?',
            a: [
              'The luminosity is in the star info. A Dyson sphere’s power is multiplied by it. The birth star is about 1.',
              {
                head: ['Star', 'Luminosity'],
                rows: [
                  ['Blue Giant', '1.6–2.7'],
                  ['O-type', '2.0–2.5'],
                  ['B-type', '1.4–2.0'],
                  ['A-type', '1.1–1.4'],
                  ['F-type', 'about 1.1'],
                  ['G-type', 'about 1'],
                  ['K-type', 'about 0.9'],
                  ['M-type', 'about 0.85'],
                  ['Red Giant', '0.8–1.1'],
                  ['Neutron Star', '0.6–0.8'],
                  ['White Dwarf', '0.3–0.5'],
                  ['Black Hole', 'about 0.2'],
                ],
              },
              'A Black Hole is the dimmest: the same Dyson sphere makes only about one fifth of the birth star’s power.',
            ],
          },
          {
            id: 'dyson-orbit',
            key: '4000 m',
            q: 'How big can a Dyson sphere be?',
            a: [
              'When you add a layer or an orbit, the radius can only be dragged between the star’s minimum and maximum. The minimum is usually 4000 m; O-type, B-type, Black Holes and Giants are big themselves, so the minimum is larger, up to 27,000 m for Giants.',
              'The largest radius for each kind of star:',
              {
                head: ['Star', 'Max radius (km)'],
                rows: [
                  ['Ordinary stars'],
                  ['M, K and G-type', 'about 20'],
                  ['F-type', '26–35'],
                  ['A-type', '35–47'],
                  ['B-type', '47–64'],
                  ['O-type', '64–74'],
                  ['Special stars'],
                  ['White Dwarf', '20–40'],
                  ['Black Hole', '55–65'],
                  ['Red Giant', '60–90'],
                  ['Neutron Star', '65–86'],
                  ['Blue Giant', '160–240'],
                ],
              },
              'A shell’s power follows its area: fully covered, a radius twice as big makes about 4× the power. So a Blue Giant is both bright and allows the biggest sphere.',
            ],
          },
        ],
      },
      {
        id: 'dark-fog',
        title: 'Dark Fog and combat',
        pageTitle: 'Dyson Sphere Program Dark Fog and combat: turrets, ammo, truce',
        pageDescription: 'What each turret hits, how much damage ammo does, how to set up a defense, how the Dark Fog level and threat grow, when drops start and what they are for, and how to make a truce.',
        items: [
          {
            id: 'defense-plan',
            q: 'How do I set up a defense?',
            a: [
              'First find which direction the Dark Fog base is. Put turrets on that side, a bit away from your factory.',
              'Early: a row of Gauss Turrets on an ammo belt, with a Battlefield Analysis Base behind them to repair buildings and pick up drops.',
              'Mid game: add Implosion Cannons against groups on the ground and Missile Turrets, plus Signal Towers to widen the missiles’ reach.',
              'Space: Planetary Shield Generators block space damage and keep Relay Stations from landing. Plasma Turrets and Missile Turrets hit enemies in space.',
              'Turrets do not attack Relay Stations by default. Attacking one means open war with the Dark Fog. If you want that, turn it on in the turret settings.',
              'Laser Turrets, SR Plasma Turrets and shields use a lot of power, so keep enough generation.',
            ],
          },
          {
            id: 'turrets',
            q: 'What does each turret hit?',
            a: [
              'Gauss Turret: uses bullets, hits ground and air, 44 m, cheap and low power.',
              'Laser Turret: no ammo, hits ground and air, 40 m, 3 MW while firing, so it uses a lot of power.',
              'Implosion Cannon: uses shells, 12 to 58 m, cannot hit targets that are too close, high damage.',
              'SR Plasma Turret: uses Plasma Capsules, hits ground, 8 to 55 m, 4.2 MW while firing.',
              'Missile Turret: uses missiles, hits ground up to 60 m and space up to 4200 m.',
              'Plasma Turret: uses Plasma Capsules and Antimatter Capsules, hits space only, 6500 m.',
            ],
          },
          {
            id: 'turret-ammo',
            q: 'How do I load ammo into turrets?',
            a: [
              'Sorters cannot put items into a turret. Build the turret right on top of a belt, and it takes ammo from the belt piece under it.',
              'One belt can run through a whole row of turrets. Just put ammo on the belt.',
              'Spray the ammo with Proliferator: each ammo does 12.5%, 20% or 25% more.',
              'A Battlefield Analysis Base does not resupply turrets.',
            ],
          },
          {
            id: 'df-threat',
            q: 'How does threat build up?',
            a: [
              'A planetary base watches the planet’s power use and generation; grids nearer the base count more. Attacking near the base also raises it.',
              'A space hive watches the power from the system’s Dyson sphere and swarm; attacking the hive also raises it.',
              'When threat is full, it attacks and threat resets. Dark Fog set to Passive never attacks on its own.',
            ],
          },
          {
            id: 'defense-support',
            q: 'What do Jammer Towers, Signal Towers and shields do?',
            a: [
              'Jammer Tower: uses Jamming Capsules and Suppressing Capsules, and slows enemies within 40 m.',
              'Signal Tower: marks nearby ground and space enemies, so Missile Turrets can hit them beyond their own range. Nearby ground enemies attack it first. It has 3000 durability.',
              'A Signal Tower also makes Dark Fog bases within about 100 m grow faster, so do not put it too close to a base.',
              'Planetary Shield Generator: blocks only damage from space, and Relay Stations cannot land in the covered area. Blocking uses power, and it recharges from spare power on the grid. At most 80 per planet.',
              'Battlefield Analysis Base: sends drones to repair damaged buildings (and, after Auto Reconstruction Marking, rebuild destroyed ones), picks up nearby drops, and sends combat drones.',
            ],
          },
          {
            id: 'auto-reconstruct',
            key: '1–30/s',
            q: 'What does it take for buildings destroyed by the Dark Fog to rebuild themselves?',
            a: [
              'Research Auto Reconstruction Marking first. A destroyed building leaves a ghost in place that keeps its recipe and other settings. Once researched, the mecha and Battlefield Analysis Bases mark these ghosts so drones rebuild them. Without it, drones ignore them.',
              'How many it marks per second depends on the Auto Reconstruction Marking level, nearest first:',
              {
                head: ['Auto Reconstruction Marking', 'Per second'],
                rows: [
                  ['Level 1', '1'],
                  ['Level 2', '3'],
                  ['Level 3', '6'],
                  ['Level 4', '15'],
                  ['Level 5', '30'],
                ],
              },
              'Level 6 marks everything in range at once. Level 1 needs only Electromagnetic Matrix.',
              'Rebuilding still takes 1 of that building, from the mecha inventory or the base storage. A base without power does nothing.',
              'Only within build range: around the mecha, or around a base. The switch is on by default and can be turned off in the mecha panel and the base window.',
              'Without the tech you can fix it yourself: place the same building over the ghost by hand, or paste a blueprint over it.',
            ],
          },
          {
            id: 'destroyed-items',
            key: '50%',
            q: 'When Dark Fog destroys a building, how much of what is inside is left?',
            a: [
              'Only part of it, dropped on the ground. Unlike dismantling, nothing goes back to your Inventory.',
              'Logistics Stations: each slot drops 40%–60% of its items. Logistics Drones, Logistics Vessels and Space Warpers parked in the station drop the same way.',
              'Depots: each slot has a half chance to drop all of it and a half chance to lose all of it. The Battlefield Analysis Base’s storage works the same.',
              'Everything on a belt drops. What is inside Assemblers, Smelters, Matrix Labs, Storage Tanks and the like is almost all lost.',
              'Dropped items do not vanish, so you can go and pick them up. A ghost of the building is left in place; after you research Auto Reconstruction Marking, a Battlefield Analysis Base rebuilds it from that.',
            ],
          },
          {
            id: 'df-base-regrow',
            key: '2 min',
            q: 'What stops a destroyed Dark Fog ground base from growing back?',
            a: [
              'Only filling in its crater removes it. Destroying the core leaves a crater (Core Driller) that never goes away by itself, and the base is still there.',
              'Left alone, it grows back: after about 2 minutes, the Relay Station above the base pours matter into the crater until the core rises again. This happens even with nothing else left around it, and later Relay Stations can also take over the crater.',
              'Clear it out first: destroy every remaining Dark Fog building of that base and kill all its units. Until then, Foundation cannot cover about 11 m around the crater, and the button tooltip says “Buildings Not Fully Destroyed” or “Units Remain”.',
              'Three ways to fill it: brush Foundation over it or click “Refill Core Driller” (100,000 Soil Pile plus a ring around it); build a Geothermal Power Station on it; or paste a blueprint with “Refill Core Driller” turned on.',
              'Doing this within the first hour earns the achievement Strangle in the Cradle.',
            ],
          },
          {
            id: 'df-truce',
            q: 'How do I make Dark Fog stop attacking?',
            a: [
              'Buy a Truce with Metadata in the Communicator. During a Truce, all Dark Fog in the cluster counts as Passive, and attackers fall back.',
              'Time bought per 6 Metadata (on Normal):',
              {
                head: ['Metadata', 'Minutes'],
                rows: [
                  ['Electromagnetic Matrix', '1'],
                  ['Energy Matrix', '2'],
                  ['Structure Matrix', '5'],
                  ['Information Matrix', '15'],
                  ['Gravity Matrix', '30'],
                  ['Universe Matrix', '60'],
                ],
              },
              'Torpid doubles them, Sharp divides by 1.5, Rampage divides by 2.',
              'You can put in at most 600 at once, and the time adds up. On Dummy or Passive there is nothing to buy.',
              'When time runs out, the old Aggressiveness comes back. Click Tear Up to end it early. Metadata is not refunded.',
            ],
          },
          {
            id: 'df-communicator',
            q: 'Where is the Dark Fog Communicator?',
            a: [
              'Only saves with Dark Fog on have one. It is a fixed object orbiting the star of your home system, a bit farther out than the outermost planet. It is not an item.',
              'After the prologue, Space Navigation marks it. Fly within 500 m and press [E] Interact to open it.',
            ],
          },
          {
            id: 'df-communicator-use',
            key: '15 ~ 180',
            q: 'What can the Dark Fog Communicator do?',
            a: [
              'It spends Metadata from Universe Matrix to change Aggressiveness, one level at a time, with no limit on how often.',
              'Metadata for each step:',
              {
                head: ['Between', 'Raise', 'Lower'],
                rows: [
                  ['Dummy ↔ Passive', '15', '60'],
                  ['Passive ↔ Torpid', '15', '120'],
                  ['Torpid ↔ Normal', '30', '180'],
                  ['Normal ↔ Sharp', '60', '180'],
                  ['Sharp ↔ Rampage', '60', '180'],
                ],
              },
              'After lowering, the Metadata Output Multiplier stays lower for good. Raising it again does not bring it back. Example: on Normal with 1x resources, the multiplier drops from 200% to 175%.',
            ],
          },
          {
            id: 'df-level',
            key: 'Max 30',
            q: 'How does Dark Fog level up?',
            a: [
              'Dark Fog gains experience only when it is attacked, by turrets or by the mecha.',
              'Experience is shared with other bases on the planet and the space hive, and spreads to other systems, less the farther away.',
              'The cap is level 30. A new game can start Dark Fog at level 0 to 10.',
            ],
          },
          {
            id: 'mecha-fleets',
            key: '8 × 12',
            q: 'How many fighter squadrons can the mecha carry, and how many slots each?',
            a: [
              'Ground and space each go up to 8 squadrons of 12 slots. You start with none; it all comes from tech.',
              'Researching “Prototype” gives 1 ground squadron, and “Corvette” gives 1 space squadron, each with 4 slots. “Ground Squadron Expansion” and “Space Fleet Expansion” then add slots and squadrons, 7 levels each.',
              'Space squadron positions have sizes: a small one holds a Corvette and counts as 1 slot, a large one holds a Destroyer and counts as 4. Ships past the slot count are not loaded.',
              '“Ground Squadron Expansion” also adds slots to the Battlefield Analysis Base’s squadrons.',
              'In the Combat Interface, left-click the ground to send the ground squadrons in command there. It must be within 100 m of the mecha. Right-click cancels the dispatch.',
            ],
          },
          {
            id: 'turret-supernova',
            q: 'How long does turret Supernova last, and what happens afterward?',
            a: [
              'Supernova charges first, then boosts firepower for a 5-second burst. The turret returns to normal fire afterward, but must finish its cooldown before Supernova can be activated again.',
              'The three stages of Supernova:',
              {
                head: [
                  'Stage',
                  'Duration (s)',
                  'Turret state',
                ],
                rows: [
                  [
                    'Charging',
                    'About 4',
                    'Stops firing',
                  ],
                  [
                    'Burst',
                    '5',
                    'Boosted firepower',
                  ],
                  [
                    'Cooldown',
                    'About 10',
                    'Normal fire; cannot reactivate',
                  ],
                ],
              },
              'Power demand rises during charging. During the burst, working power demand is 6 times normal. Leave enough spare power before activating several turrets together.',
              'Supernova switches off if power satisfaction drops below 30%. Running out of ammunition also interrupts it on turrets that need ammo, so prepare both power and ammunition first.',
            ],
          },
          {
            id: 'ammo-damage',
            key: '1500',
            q: 'How much damage does each ammo do?',
            a: [
              'Damage per shot before upgrades, and shots per box or set:',
              {
                head: ['Ammo', 'Damage per shot', 'Shots'],
                rows: [
                  ['Bullets'],
                  ['Magnum Ammo Box', '7', '30'],
                  ['Titanium Ammo Box', '16', '30'],
                  ['Superalloy Ammo Box', '36', '30'],
                  ['Shells'],
                  ['Shell Set', '45', '12'],
                  ['High-Explosive Shell Set', '100', '12'],
                  ['Crystal Shell Set', '220', '12'],
                  ['Missiles'],
                  ['Missile Set', '21', '24'],
                  ['Supersonic Missile Set', '54', '24'],
                  ['Gravity Missile Set', '120', '24'],
                  ['Capsules'],
                  ['Plasma Capsule', '300', '10'],
                  ['Antimatter Capsule', '1500', '10'],
                ],
              },
              'Jamming Capsules and Suppressing Capsules do no damage. Each one can jam 180 times.',
              'Upgrades for Kinetic Weapon Damage, Explosive Weapon Damage and Energy Weapon Damage add damage. Spraying ammo with proliferator gives a few more shots.',
              'The three damage upgrades add 10%, 10%, 20%, 30% and 30% at levels 1 to 5, which doubles the damage in total. From level 6, with no level cap, each level adds another 20%.',
            ],
          },
          {
            id: 'df-drops',
            key: '3 / 12 / 15 / 18 / 21 / 24',
            q: 'When do Dark Fog materials start dropping?',
            a: [
              'Only moving Dark Fog ground units drop items when killed. Dark Fog ground buildings drop only Soil Pile, and space units drop nothing.',
              'The base must be high enough level. Each kill rolls 3 times. Chance per roll:',
              {
                head: ['Material', 'From base level', 'Chance per roll'],
                rows: [
                  ['Energy Shard', '3', '1.2%'],
                  ['Dark Fog Matrix', '12', '1%'],
                  ['Matter Recombinator', '15', '0.8%'],
                  ['Silicon-based Neuron', '18', '0.9%'],
                  ['Negentropy Singularity', '21', '0.6%'],
                  ['Core Element', '24', '0.65%'],
                ],
              },
              'Grating Crystal drops from level 15; Unipolar Magnets and Antimatter Fuel Rods also from level 24, Quantum Chips from level 21.',
            ],
          },
          {
            id: 'df-drop-lifetime',
            key: '10 ~ 110 s',
            q: 'How long until Dark Fog drops disappear?',
            a: [
              'Dark Fog drops vanish if you do not pick them up: at most 110 s, sooner the more drops lie around, at least 10 s.',
              'It counts the piles in the whole cluster at the moment of the drop: 110 s with none, 90 s with up to 25, only 30 s with two or three hundred. Soil Pile gets half.',
              'Drops already flying to you no longer vanish. If your Inventory and Logistics List are both full, what does not fit drops again and lasts only 30 s.',
              'Items spilled by dismantling or by a destroyed building do not vanish, but they do count as piles.',
              'Tip: do not leave unwanted items lying around, so Dark Fog drops last longer. Auto pickup only takes Soil Pile and items set to Auto Pickup in the “Pickup / Drop Filter”.',
            ],
          },
          {
            id: 'df-more-drops',
            q: 'How do I get more Dark Fog drops?',
            a: [
              'Research Vein Utilization to raise drop amounts. Higher-level bases drop more at once.',
              'Items you have not unlocked drop at only 40%; Dark Fog materials count as locked until their first drop.',
              'A higher resource multiplier in new game settings raises normal item drops (up to 2x), but not Dark Fog materials.',
            ],
          },
          {
            id: 'df-core-element',
            q: 'Why won’t Core Elements drop?',
            a: [
              'Besides a level 24 base, you first need the Antimatter Fuel Rod unlocked (Controlled Annihilation Reaction).',
              'After the first drop this check no longer applies.',
            ],
          },
          {
            id: 'df-hidden-tech',
            q: 'How do Dark Fog techs appear?',
            a: [
              'Digital Analog Computation, Matter Recombination, Negentropy Recursion, High-Density Controlled Annihilation and Dark Fog Lens are hidden techs. Each appears once you have its Dark Fog material.',
              'One drop is enough. A drop counts even if you never pick it up.',
            ],
          },
          {
            id: 'df-unlocks',
            q: 'What do Dark Fog techs unlock?',
            a: [
              'Digital Analog Computation: Self-evolution Lab, 3x speed.',
              'Matter Recombination: Re-composing Assembler, 3x speed.',
              'Negentropy Recursion: Negentropy Smelter, 3x speed.',
              'High-Density Controlled Annihilation: Strange Annihilation Fuel Rod.',
              'Dark Fog Lens: the Dark Fog Lens recipe. These 5 techs cannot be bought with Metadata; the mecha has to research them (see the next entry).',
            ],
          },
          {
            id: 'df-manual-research',
            key: '5,600',
            q: 'How many Dark Fog Matrices do the Dark Fog techs take, and how do I research them?',
            a: [
              'Labs do not research the 5 Dark Fog techs; the mecha has to. Their descriptions end with “Please initiate such research manually.” The mecha takes Dark Fog Matrices straight from your Inventory.',
              'Dark Fog Matrices per tech:',
              {
                head: ['Tech', 'Dark Fog Matrices'],
                rows: [
                  ['Matter Recombination', '600'],
                  ['Digital Analog Computation', '800'],
                  ['Dark Fog Lens', '1000'],
                  ['Negentropy Recursion', '1200'],
                  ['High-Density Controlled Annihilation', '2000'],
                ],
              },
              'All 5 take 5,600. At the start the mecha researches 60 hash per second: Digital Analog Computation takes about 7 minutes, High-Density Controlled Annihilation about 17. “Research Speed” makes it faster.',
              'Keep “Consumable Inventory items” on under “Manual Research (Icarus)” (on by default in a new game), and keep enough core energy. While one of these is first in the queue, all labs stop until the mecha finishes it.',
            ],
          },
          {
            id: 'df-recipes',
            q: 'What do Dark Fog buildings cost?',
            a: [
              'Re-composing Assembler: 1 Assembling Machine Mk.III, 10 Matter Recombinators, 30 Energy Shards, 4 Quantum Chips.',
              'Self-evolution Lab: 1 Matrix Lab, 10 Silicon-based Neurons, 20 Dark Fog Matrices, 4 Quantum Chips.',
              'Negentropy Smelter: 1 Plane Smelter, 10 Negentropy Singularities, 30 Energy Shards, 4 Quantum Chips.',
              'Strange Annihilation Fuel Rod: 8 Antimatter Fuel Rods, 1 Core Element, 2 Strange Matter, 1 Frame Material.',
            ],
          },
          {
            id: 'df-materials-use',
            q: 'What are Dark Fog materials used for?',
            a: [
              'Mostly for three 3x buildings: the Self-evolution Lab, Re-composing Assembler and Negentropy Smelter (materials in the previous entry).',
              'Dark Fog Matrices also make the Dark Fog Lens: in a Ray Receiver it makes 4 times the Critical Photons of no lens.',
              'Core Elements make Strange Annihilation Fuel Rods. One holds 72 GJ, 10 times an Antimatter Fuel Rod.',
              'Energy Shards work as fuel: put them in the mecha’s fuel slot. Hand-crafting is 1.5 times faster with them.',
              'Ammo does not use Dark Fog materials.',
              'You can also trade Universe Matrix Metadata for them: 1 Metadata gives 20 Dark Fog Matrices, or 60 Energy Shards, or 10 of any other Dark Fog material. This counts as using Metadata, so this save cannot earn 7 achievements.',
            ],
          },
          {
            id: 'dark-fog-lens',
            key: '× 4',
            q: 'What does the Dark Fog Lens do?',
            a: [
              'It is made from 1 Graviton Lens and 12 Dark Fog Matrices.',
              'In a Ray Receiver it makes 4 times the Critical Photons of no lens; a normal Graviton Lens makes 2 times.',
              'Both lenses last 10 minutes each.',
            ],
          },
          {
            id: 'df-tinder',
            key: '18000 hp',
            q: 'Does a Seed have an attack?',
            a: [
              'No. A Seed is a ship built by a Dark Fog space hive. It goes to other systems to build new hives, or to bring back hives that were destroyed.',
              'It has no weapons. It does not attack you and never lands on a planet.',
              'It has 18000 hp (more at higher levels). The mecha and your space fleet can shoot it down. If it is destroyed on the way, it never arrives.',
              'When a Seed is about to arrive at a system where you have buildings, “An Approaching Seed” pops up.',
            ],
          },
        ],
      },
      {
        id: 'dyson',
        title: 'Dyson sphere',
        pageTitle: 'Dyson Sphere Program Dyson sphere: launch rate, Solar Sails',
        pageDescription: 'How many an Ejector or Vertical Launching Silo fires per minute, why Solar Sails disappear, how much a Ray Receiver makes, and why the game lags.',
        items: [
          {
            id: 'sail-life',
            q: 'Why do Solar Sails disappear?',
            a: [
              'A Solar Sail has a lifespan and disappears when it runs out. The lifespan comes from the Solar Sail Life tech, and the current value is in the Solar Sail’s item description.',
              'Dyson sphere nodes pull in sails that are about to expire. After 4 minutes they become part of the shell, and no longer disappear.',
              'The lifespan is 90 minutes at the start, and 150 minutes at “Solar Sail Life” level 6 (max).',
            ],
          },
          {
            id: 'launch-rate',
            key: '20 / 5',
            q: 'How many does an ejector or silo launch per minute?',
            a: [
              'An EM-Rail Ejector launches 20 Solar Sails per minute. With Proliferator on speedup it is 25, 30 and 40 (Mk.I, Mk.II, Mk.III).',
              'A Vertical Launching Silo launches 5 Small Carrier Rockets per minute. Sprayed, it is 6.25, 7.5 and 10.',
            ],
          },
          {
            id: 'sail-absorb-rate',
            key: '10/min',
            q: 'Why do Solar Sails take so long to attach to the shell?',
            a: [
              'Nodes pull sails in one at a time. A node only pulls when both are true: its own structure points are full, and its part of a connected shell is not finished yet.',
              'With frames but no shell, or with nodes not filled by rockets, not a single sail attaches, however many are in orbit.',
              'Each node only fills its own part of the shell and stops when that is done. It does not help other nodes.',
              'How many sails each node pulls per minute at most depends on “Solar Sail Attaching Speed”:',
              {
                head: ['Solar Sail Attaching Speed', 'Per minute'],
                rows: [
                  ['Start', '10'],
                  ['Level 1', '15'],
                  ['Level 2', '30'],
                  ['Level 3', '60'],
                  ['Level 4', '120'],
                  ['Level 5', '240'],
                  ['Level 6', '360'],
                ],
              },
              'So how fast the shell fills depends on how many nodes can pull and on that tech’s level. Launching more sails does not speed it up.',
              'Which orbit a sail is on does not matter. A pulled sail lands on the shell 4 minutes later; the oldest launched sail goes first.',
              'The “Solar Sail Attaching Speed” shown in the stats is nodes that can pull times the speed per node. It does not check whether enough sails are in orbit.',
            ],
          },
          {
            id: 'dyson-power-per-part',
            key: '36 / 96 / 15 kW',
            q: 'How much power do sails, rockets and shell cells add?',
            a: [
              'All numbers below are at luminosity 1. Multiply by the star’s luminosity.',
              'Solar Sail: 36 kW each while in orbit.',
              'Rocket: one Small Carrier Rocket adds 1 Structure Point to a node, and each point makes 96 kW. Once the node is full at 30 points (2.88 MW), rockets go to its frames, also 96 kW per point.',
              'Shell: power counts by Cell Point, 15 kW each. Each sail a node pulls in adds 1 Cell Point to the shell.',
              'So a sail drops from 36 kW to 15 kW when it joins the shell, but it no longer expires.',
              'Dark Fog hives in the system have Photon Receivers that drain power: each one cuts the total by 0.03% to 0.07%. The sphere (nodes, frames, shells) loses more than the swarm.',
            ],
          },
          {
            id: 'node-latitude',
            q: 'Why can’t I place a node at a high latitude?',
            a: [
              'Nodes can only go within the Dyson sphere node latitude limit. It starts at 0°, and the Dyson Sphere Stress System tech raises it.',
              'Past the limit you get “Latitude too high”. Both nodes at the ends of a frame must be within the limit.',
              'Latitude is measured from the equator of that layer itself, so tilting the layer does not get around it. The current limit is in the upgrade info in the tech tree.',
            ],
          },
          {
            id: 'ray-receiver',
            key: '6 / 12',
            q: 'How many photons does a Ray Receiver make?',
            a: [
              'Set to “Photon Generation”, at full power it makes 6 Critical Photons per minute, 12 with a Graviton Lens, and double that if the lens is sprayed with Mk.III.',
              'A new one starts at only 40% speed and takes about 20 minutes to reach full.',
              'The receiver can keep working after sunset. If the Dyson Swarm or Dyson Sphere supplies too little power, photon production drops.',
              'The dish sits 4.5 meters above the ground. Belts and Splitters on the ground can pass under it.',
            ],
          },
          {
            id: 'photon-slow',
            q: 'Why are Critical Photons so slow?',
            a: [
              'A new receiver runs at only 40% speed. It needs 20 minutes at full strength to reach full speed.',
              'Check Strength on the receiver panel. Below 75%, the receiver starts losing warmup progress. At zero strength, photon production stops.',
              'All receivers in a star system share the power from its Dyson Swarm and Dyson Sphere. A shortfall reduces output at every receiver by the same proportion.',
              'Add a Graviton Lens: photons double, and the receiver keeps working for a while after the star sets (not on Desolus or gas giants). Spray the lens with Mk.III Proliferator to double it again. The Dark Fog Lens gives 4 times.',
              'To use a lens you must first research Planetary Ionosphere Utilization.',
              'Ray Transmission Efficiency cuts losses. It can raise photon output when power is short. With enough power, output stays the same.',
              'Tip: build on the side of a tidally locked planet that faces the star. The star never sets, so it runs at full speed all the time.',
            ],
          },
          {
            id: 'ray-receiver-eta',
            key: 'level 9',
            q: 'What is a Ray Receiver’s efficiency? What level of Ray Transmission Efficiency do I need?',
            a: [
              'With no upgrades: 30% when just built, and 58% once warmed up after about 20 minutes at full strength.',
              'It passes 85% (about 86%) only at “Ray Transmission Efficiency” level 9, fully warmed up. The tech has no cap, and each level raises it more.',
              'Higher efficiency draws less power from the Dyson sphere for the same output. Each receiver’s maximum power and photon output stay the same.',
              'The “Maximum efficiency” achievement needs 100 receivers at 85% or more, so you need at least level 9.',
              'The receiver’s panel shows its current efficiency.',
            ],
          },
          {
            id: 'home-star-white',
            q: 'What slows down white science without a nearby O-type star?',
            a: [
              'The same number of Solar Sails generates less power around a dimmer star. If power runs short, Ray Receivers produce fewer Critical Photons and your white science line runs short of Antimatter.',
              'Power from 1,000 Solar Sails in orbit.',
              {
                head: ['Star', 'Power (MW)'],
                rows: [
                  ['Luminosity 1', '36'],
                  ['Luminosity 2', '72'],
                ],
              },
              'These figures show power from sails alone, before any Dark Fog drain. To match 72 MW around a star with luminosity 1, keep 2,000 sails in orbit.',
              'Check “Dyson Sphere’s status” on a receiver. If total demand on the left exceeds generation on the right, launch more sails or upgrade Ray Transmission Efficiency to cut losses. Extra receivers would share the same power.',
              'With enough power, full ray strength and full warmup, a receiver without a Graviton Lens makes 6 Critical Photons per minute around either star. At that point, add receivers to increase output.',
            ],
          },
          {
            id: 'receiver-full-lens',
            q: 'Why does a Ray Receiver keep using Graviton Lenses when its Critical Photon output is full?',
            a: [
              'A Ray Receiver stops making Critical Photons when it has 20 in storage. The lens timer keeps running.',
              'Each Graviton Lens lasts 10 minutes. When it runs out, the receiver starts using the next lens in storage. The same applies to Dark Fog Lenses.',
              'For a long shutdown, stop feeding lenses, then click the lens slot with an empty hand to take out the spares.',
            ],
          },
          {
            id: 'shell-remove-sails',
            q: 'How many Solar Sails do I get back when I remove a completed Dyson Shell panel?',
            a: [
              'Removing a completed panel returns half of its Solar Sails to the Dyson Swarm. None go into your inventory.',
              'For example, a completed panel with 1,000 Cell Points releases 500 Solar Sails into the swarm.',
              'Their lifetime starts over when you remove the panel, using your current Solar Sail Life research.',
            ],
          },
          {
            id: 'dyson-lag',
            q: 'Why does the game lag after I build a Dyson sphere?',
            a: [
              'Solar sails in every system are calculated on the graphics card each frame, even when you are not in that system. The more sails, the heavier it gets; sail count matters most.',
              'In the Dyson sphere panel, each layer and each orbit has an “In Game” display toggle. Turning off a layer stops drawing its shell. That helps when there are many shells. Turning off an orbit only hides it, and its sails are still calculated.',
              'Build more shells and keep fewer sails in the Dyson cloud: once a sail is absorbed into a shell, it leaves the cloud. Gaps left by sails that expired can be tidied with “Optimize Solar Sails Memory”.',
              'To check whether the Dyson sphere is the cause, look at “Performance” in the statistics panel. There is no graphics setting that turns off the Dyson sphere. Some mods can turn off its rendering.',
            ],
          },
        ],
      },
      {
        id: 'achievements',
        title: 'Metadata and achievements',
        pageTitle: 'Dyson Sphere Program Metadata and achievements',
        pageDescription: 'How to earn Metadata, check achievement eligibility, unlock mining and power achievements, and plan when to mine rare veins and lay Foundations.',
        items: [
          {
            id: 'ach-lost',
            q: 'What disables achievements?',
            a: [
              'When it becomes a Sandbox Mode save: you chose Sandbox when creating it, you clicked “Continue in Sandbox Mode” after the mecha was destroyed, or you ticked “Activate Sandbox Tools” when loading. There is no way back.',
              'When you did not build the save yourself: playing someone else’s save, switching accounts, or copying a save between platforms.',
              'When the save has recorded an “abnormality”. It mostly comes from mods that change data, edited blueprints (for example a miner speed above the limit) or console commands. Once written into the save it does not go away. Load an earlier save.',
              'Very old saves (created before September 2021) and saves where you clicked “Remove all achievement data” have achievement detection turned off. Click “Enable detection” in the achievement panel to turn it back on.',
            ],
          },
          {
            id: 'ach-metadata',
            key: '7',
            q: 'Does using Metadata block achievements?',
            a: [
              'Only 7 achievements are blocked, namely One giant leap for mankind!, Mission accomplished, x0.5 Resource (or less) completion, Didn’t break a sweat!, Mission impossible!, Strangle in the Cradle and Won’t Lie Low.',
              'These count as using Metadata: buying a tech with Metadata, and extracting matrices or Dark Fog materials from Metadata. Only this one save is affected.',
              'These do not count: changing Aggressiveness or buying a Truce at the Dark Fog Communicator, and reviving the mecha with Metadata.',
            ],
          },
          {
            id: 'metadata',
            q: 'How is Metadata earned?',
            a: [
              'From the average matrix output per minute over the last hour, times the cluster’s Metadata multiplier.',
              'Several saves on the same cluster address only count the best one.',
              'Metadata made in a cluster can only rebuild Icarus in that game. Start a new game on another cluster address to spend it on techs or turn it into matrices.',
              'Saves that used sandbox mode make no Metadata.',
            ],
          },
          {
            id: 'df-achievements',
            q: 'Does changing Aggressiveness affect achievements?',
            a: [
              'Metadata spent at the Communicator does not count as using Metadata, so it does not block achievements.',
              'But 6 achievements need Valid Difficulty of at least 1: A Penny Saved, Strangle in the Cradle, Peace & Love, In the Spotlight, War has Changed and Won’t Lie Low. If lowering Aggressiveness puts difficulty below 1, you cannot get them.',
            ],
          },
          {
            id: 'metadata-multiplier',
            key: '400% ~ 40%',
            q: 'How is the Metadata multiplier set?',
            a: [
              'From the resource multiplier:',
              {
                head: ['Resources', 'Metadata multiplier'],
                rows: [
                  ['0.1x', '400%'],
                  ['0.5x', '200%'],
                  ['1x', '100%'],
                  ['2x', '80%'],
                  ['Infinite', '40%'],
                ],
              },
              'With Dark Fog on, difficulty adds more, and maximum difficulty adds another 100%.',
              'A save keeps the lowest multiplier it ever had. Lowering aggression with the Dark Fog Communicator lowers it for good.',
            ],
          },
          {
            id: 'ach-same-save',
            q: 'Why does achievement progress vanish when I load a save?',
            a: [
              'Loading a save clears some unfinished progress bars before the game reads the saved totals. Solar Sails launched, Universe Matrices uploaded and energy consumed all carry over in that save. You cannot combine totals from separate saves.',
              'Some need things to happen “at the same time”: 20 veins buried at once, 100 Ray Receivers at 85% efficiency or higher at once (raise “Ray Transmission Efficiency” first), 40 Laser Turrets firing at one target at once.',
              'The achievement itself is stored on your account and syncs to Steam once earned. It does not follow the save.',
            ],
          },
          {
            id: 'ach-dozen-veins',
            key: '12 x',
            q: 'Where can I find a dense patch for “Minerals by the dozen”, and how do I cover 12 veins with one miner?',
            fig: {
              id: 'miner-fan',
              caption: 'If you have 12 veins in range but one more blocks the machine, use Foundation to clear its spot.',
              alt: 'Keep the 12 blue veins in the fan of the Mining Machine. Bury only the vein marked with a cross under the body of the machine.',
              text: ['Keep these 12', 'Out of range', 'Bury this one'],
            },
            a: [
              'On your starting planet, look for Coal or Stone patches with 20 or more veins. The two small Iron and Copper patches by your landing site have at most 6 veins each. Once you can travel, look for Stone on Desolus. It has the highest limit per patch, up to 29 veins.',
              'Research [Cosmic Exploration](upgrades/#cosmic-exploration) level 1, press H for Detail Display and turn on Veins Distribution. Read the first number in a label like “24 Stone Veins”. Look for 20 or more veins packed into a tight cluster. Large reserves alone tell you little about spacing.',
              'Place a regular Mining Machine at the edge of the patch with the fan pointing in. Try several sides and compare the top line of the preview. “11 x” means you need one more vein. The /min line shows output.',
              'Return to the spot with the highest count. Hold Shift to slide the miner freely. Tap R or the right arrow to turn slightly, or the left arrow to turn back. Stuck at “11 x”? Move the body a little farther into the patch. Even if the preview turns red, check whether you can reach “12 x”.',
              'If the miner fits and covers 12 veins, build it. Use Foundation only if a vein blocks the body. Going for [Environmentalist](achievements/#ach-reform-sequence) in this save? Try another spot and save all paving until after you finish the game.',
              'If the body sits on a vein, note which one. Select Foundation, press the minus key until the brush is 1 × 1 and switch to Bury Veins. Approach from outside the patch and click once on the blocking vein. A newly placed miner cannot count buried veins.',
              'Switch back to the miner and check again. If “12 x” drops to “11 x”, you may have buried a neighbor too. Before building, select Restore Veins and brush over the missing vein. Adjust the miner again.',
              'At “12 x” or higher with a valid placement, hold Shift and left-click. Let the drone finish construction. No power is needed. One regular Mining Machine must cover all 12 at once. Multiple machines and the Advanced Mining Machine do not qualify. If you see “Resources required”, check for a second ore type in the fan.',
            ],
          },
          {
            id: 'ach-wind',
            key: '60 MW',
            q: 'How many Wind Turbines do I need for “No coal? No problem!”?',
            a: [
              'Build 200 Wind Turbines on your starting planet. Its Wind Energy Ratio is 100%, so each turbine supplies up to 300 kW. That gives you exactly 60 MW, even if your factory uses less.',
              'Open the [60 MW wind array in the blueprint generator](../?s=60r2wind). Wind Turbine is already selected from the Consume tab. Set Wind power ratio to the value on your planet and click Generate blueprint.',
              'Use the Wind Energy Ratio in the planet info to find the minimum count.',
              {
                head: ['Planet ratio', 'Turbines', 'Per turbine (kW)'],
                rows: [
                  ['Wind 40%', '500', '120'],
                  ['Wind 70%', '286', '210'],
                  ['Wind 80%', '250', '240'],
                  ['Wind 100%', '200', '300'],
                  ['Wind 110%', '182', '330'],
                  ['Wind 130%', '154', '390'],
                  ['Wind 150%', '134', '450'],
                  ['Wind 160%', '125', '480'],
                ],
              },
              'Click a turbine to check Strength. At 80%, each turbine gives you 240 kW and 200 give you only 48 MW. Add 50 more. Wind strength stays constant, so at 0% you need [another planet](stars-planets/#wind-by-planet).',
              'Short on space? Research Steel Smelting to [build on water](power/#wind-turbine-on-water). Separate grids on the same planet count together. On a mixed grid, Generation Capacity includes other sources that do not count toward the wind target.',
            ],
          },
          {
            id: 'ach-solar',
            key: '180 MW',
            q: 'How do I place Solar Panels to reach 180 MW for “Sunbather”?',
            a: [
              'Keep the panels together so they get full sun at the same time. The achievement counts the power all Solar Panels on one planet can supply at that moment, across grids and regardless of demand.',
              'Look for a Planet Obliquity close to 0° in the planet info. At a Solar Energy Ratio of 100%, build 20 rows of 25 panels near the equator. Around local noon, all 500 can reach full output together for 180 MW.',
              'Open the [500-panel block in the blueprint generator](../?s=180r2solar_25x20grid). Solar Panel is already selected from the Consume tab. Keep 20 rows and 25 columns and click Generate blueprint. The displayed 98.3 MW is the daily average. At noon the block can supply 180 MW.',
              'Spread those 500 panels around the equator and some will always be in the dark. On a tidally locked planet, build in the middle of the sunlit side.',
              'Minimum panel counts for 180 MW in full sun.',
              {
                head: ['Planet ratio', 'Panels', 'Per panel (kW)'],
                rows: [
                  ['Solar 60%', '834', '216'],
                  ['Solar 70%', '715', '252'],
                  ['Solar 80%', '625', '288'],
                  ['Solar 90%', '556', '324'],
                  ['Solar 100%', '500', '360'],
                  ['Solar 110%', '455', '396'],
                  ['Solar 120%', '417', '432'],
                  ['Solar 125%', '400', '450'],
                  ['Solar 150%', '334', '540'],
                ],
              },
              'Between two rows, use the lower ratio to be safe. At 105%, for example, the 500 panels listed for 100% will do.',
              'Still short? Click a few panels around the edges and check Intensity. If the planet has a 100% ratio but a panel reads 80%, wait for the whole block to get full sun. If the planet itself has an 80% ratio, each panel tops out at 288 kW. Set the Solar Energy Ratio to 80% in the generator and use 25 rows of 25 for 625 panels.',
            ],
          },
          {
            id: 'ach-exchanger',
            key: '300 MW',
            q: 'How do I reach 300 MW of discharge for “All systems are go!”?',
            a: [
              'Build 6 Energy Exchangers on one planet. With unsprayed Accumulators, each can discharge at 54 MW. Five give you only 270 MW. Six give you 324 MW.',
              'Prepare 6 full Accumulators. If yours are empty, set an exchanger to Charge on a grid with spare power. Load the empties and take out the full ones.',
              'Build the six exchangers away from your factory grid. Put one Accumulator (full) into each by hand, set them all to Discharge and wait a few seconds. This keeps the factory from draining the first ones while you set up the rest.',
              'Actual output on the panel follows demand. All six just need to be ready to discharge at the same time, even on separate grids. There is no need to run 300 MW of machinery.',
              'For continuous power, open the [300 MW discharge array in the blueprint generator](../?s=300r2exchanger). Energy Exchanger is already selected from the Consume tab. Click Generate blueprint to lay out six exchangers, a Logistics Station and belts. Supply the station with full Accumulators.',
              'On a working grid, check for an exchanger that ran dry. At full output an Accumulator lasts just 10 seconds. Belt full ones in through one port and empties out through another. With 20 empties backed up, the exchanger cannot start the next Accumulator once its stored charge runs out.',
              'To save three exchangers, [spray the full Accumulators](spray/#exchanger-proliferator) with Proliferator Mk.III. Once all three exchangers are drawing on sprayed Accumulators, each can supply 108 MW for the same 324 MW total.',
            ],
          },
          {
            id: 'ach-difficulty',
            key: '6',
            q: 'Which achievements need difficulty 1.0?',
            a: [
              '6 of them: A Penny Saved, Strangle in the Cradle, Peace & Love, In the Spotlight, War has Changed and Won’t Lie Low. All need Dark Fog on.',
              'With every Dark Fog setting at its default, difficulty is exactly 1.0. If you lower any setting when creating the save, these 6 are gone for good.',
              'Lowering Aggressiveness later at the Dark Fog Communicator does the same, and raising it back does not restore them.',
              '“You Started It” needs the Dark Fog to destroy you while Aggressiveness is Passive, and Passive puts difficulty below 1. So it cannot be earned in the same save as the 6 above.',
            ],
          },
          {
            id: 'ach-at-finish',
            q: 'Which achievements are only checked at the moment of finishing the game?',
            a: [
              'They are checked once, when you finish researching “Mission Completed !”: Memento!, Mission accomplished, x0.5 Resource (or less) completion, the 25-hour and 10-hour completions, Solar Sail? No thank you!, Environmentalist, Alien Mineral Protection Act, A Penny Saved, Peace & Love and War has Changed.',
              'If the save is in Sandbox Mode, has an abnormality or has detection turned off at that moment, you can never earn them.',
              'Memento!: do not dismantle the Mecha Capsule by hand. Environmentalist: you cannot use a single Foundation. Foundations used when pasting blueprints or filling a Dark Fog base crater count too.',
              'Solar Sail? No thank you!: no Solar Sail may ever enter orbit, so build the Dyson sphere with rockets only. Alien Mineral Protection Act: neither the mecha nor miners may mine rare veins.',
              'War has Changed: you must never have built a Gauss Turret, Laser Turret, Implosion Cannon, Plasma Turret, Missile Turret, Jammer Tower or SR Plasma Turret. Signal Towers, shields and Battlefield Analysis Bases are fine. Peace & Love: do not destroy Dark Fog buildings. Destroying Dark Fog units is fine.',
            ],
          },
          {
            id: 'ach-rare-after-finish',
            key: '10 each',
            q: 'How do I earn “Alien Mineral Protection Act” and “Magpie” in one save?',
            a: [
              'Finish the game using the [ordinary route](new-game/#home-only-finish). Research “Mission Completed !” and wait for Alien Mineral Protection Act to unlock. Keep playing that save and start mining rare veins by hand.',
              'Before you finish, extracting even one item from a rare vein on any planet with your mecha or a miner rules out the first achievement. Dismantling the miner cannot undo it. You can safely [collect Fire Ice from an Ice Giant](new-game/#solid-vs-orbital-ice), pump Sulfuric Acid from an ocean or gather Organic Crystals from trees.',
              'After finishing, upgrade [Cosmic Exploration](upgrades/#cosmic-exploration) to level 4 to see veins across the cluster on the star map. Land and right-click a vein to mine it with your mecha.',
              'Mine at least 10 of each of these seven resources by hand. Check for veins before you travel.',
              {
                head: ['Where to look', 'Ore'],
                rows: [
                  ['Glacieon', 'Fire Ice'],
                  ['Prairiea or Tropicana', 'Organic Crystal'],
                  ['Aquatica, Prairiea or Tropicana', 'Stalagmite Crystal'],
                  ['Rocky planets around a White Dwarf', 'Kimberlite Ore, Fractal Silicon, Grating Crystal'],
                  ['Rocky planets around a Neutron Star or Black Hole', 'Unipolar Magnet'],
                ],
              },
              'You can collect three types in one trip to a White Dwarf. On Aquatica, grab 10 Stalagmite Crystals before paving. Stuck at 6/7? Check Fire Ice and Organic Crystals first. Items from Ice Giants, trees or mining machines do not count toward Magpie.',
            ],
          },
          {
            id: 'ach-reform-sequence',
            key: '80,000 tiles',
            q: 'How do I earn “Environmentalist”, “Determination” and “I saw this in a movie once” without laying Foundations twice?',
            a: [
              'To earn all three in one save, first look for a planet labeled Aquatica on the star map. Finish the game without using Foundations. Once Environmentalist unlocks, start paving that planet. If your cluster has no Aquatica, you can still earn “I saw this in a movie once” on any rocky planet, but you will miss Determination.',
              'You can make Foundations in advance. When pasting blueprints, uncheck “Paste foundations” and avoid “Auto place foundation”. Build a [Geothermal Power Station](power/#geothermal-placement) directly over a Dark Fog base crater to avoid spending Foundations on it.',
              'Unsure if you used any? Press P, open [Production](scale-up/#stats-panel) and select Entire star cluster and Total. If the Foundation row shows Total consumption above zero, restoring terrain will not erase it. Load a save from before the first use.',
              'For Determination, cover 80,000 distinct tiles on one Aquatica. Press = until the brush is 10 × 10. Line up one edge with the equator. Hold Shift and drag with the left mouse button east or west. Lay eight adjacent rings, each 10 tiles wide, toward the same pole.',
              'Keep paving for “I saw this in a movie once”. Your first 80,000 tiles count toward the full 325,600. Stock up on [Soil Pile](basics/#foundation-sand). For blueprints, turn “Paste foundations” back on and uncheck “Foundations fill depressions only”. When paving by hand, fill in both sides of each boundary where the grid changes width.',
              'If the achievement stays locked after laying straight lines or pasting blueprints, save and reload to trigger a fresh check. Look for gaps at the grid boundaries and poles. Repainting a tile or changing its color adds nothing.',
            ],
          },
          {
            id: 'ach-timed',
            q: 'How are the timed achievements timed?',
            a: [
              'They use in-game time. Saving and loading do not reset it, and it does not run while paused.',
              'Within the first hour: One giant leap for mankind! (land on another rocky planet), Strangle in the Cradle (destroy a Dark Fog ground base, then fill in the crater or build a Geothermal Power Station on it), Won’t Lie Low (get the Dark Fog nest in your starting system to attack you).',
              '25-hour and 10-hour completions: the resource multiplier must be 1x or lower. Infinite does not count.',
              'None of these allow Metadata, so you cannot buy techs to speed up.',
            ],
          },
          {
            id: 'ach-tricks',
            q: 'How do I get a few of the obscure achievements?',
            a: [
              'Let there be light!: have 4 artificial stars burning at once. Build one at the south pole and one at the north pole of your home planet (within about 11° of the pole), one on a Glacieon planet, and one on the side of a tidally locked planet that faces away from the star.',
              'Before our time: fly to another star system without warping, and land there, before “Drive Engine” level 4. Even the nearest star is 2 to 3 light-years away and the trip takes dozens of minutes, so bring plenty of fuel.',
              'Where no coal has gone before: from takeoff until landing on another planet, burn only coal in the fuel slot.',
              'Low battery: stay on the ground with energy below 5% for 3 minutes. Space junk: run out of both fuel and energy in space, with no fuel in your inventory either.',
              'I can see my house from here!: without entering flight, stand on top of a building 40 m high.',
            ],
          },
        ],
      },
      {
        id: 'blueprint-code',
        title: 'Using blueprints',
        pageTitle: 'Dyson Sphere Program blueprints: import, placement and format',
        pageDescription: 'Import a blueprint code, save it and start building. Find out how to place a blueprint with missing buildings, whether you can mirror it and where to paste a Dyson sphere blueprint.',
        items: [
          {
            id: 'bp-library-import',
            q: 'How do I import a blueprint code into the game?',
            a: [
              '1. Open the Blueprint Library. After researching Mass Construction, copy the entire blueprint code, return to the game and press the letter O or the number 0. Ctrl+V also opens the library if the in-game blueprint clipboard is empty. If it already holds a blueprint, Ctrl+V enters blueprint paste mode. To import a code from the web, use Paste in step 3.',
              '2. Create an empty blueprint. Click the paper with a plus sign immediately to the right of the scissors at the top left. Its tooltip says New Empty Blueprint. The book with a plus sign creates a New Blueprint Book.',
              '3. Paste the code. Click the empty blueprint once. In the Share Code row on the right, click Paste, between Copy and Facility Only. Paste imports the icons and description too. Choose Facility Only to keep the existing ones.',
              '4. Save the blueprint. Check the Components count (or Foundations for a foundation-only blueprint), then click Save Changes at the bottom right. Saving over an existing blueprint replaces its contents.',
              '5. Use the blueprint. Double-click the saved blueprint and choose where to build it on the planet.',
            ],
          },
          {
            id: 'bp-without-items',
            q: 'Can I paste a blueprint with buildings I don’t have?',
            a: [
              'Yes. Buildings you have are used directly, and the ones you don’t are placed as green ghosts.',
              'Once you have that building in your inventory, the mecha fills nearby ghosts automatically, and Construction Drones build them. It does not refill while the mecha is flying in space.',
              'You can also hold the left mouse button on a ghost to build it by hand.',
            ],
          },
          {
            id: 'blueprint-mirror',
            q: 'Can a blueprint be mirrored?',
            a: [
              'No. A pasted blueprint can only turn by 90° (180° for large multi-latitude blueprints); the game has no mirror or flip.',
              'To change the belt or building tiers of a whole blueprint, use the [Blueprint Viewer](../viewer/): paste the blueprint code and swap tiers for logistics stations, belts, sorters, smelters, assemblers, chemical plants, labs and proliferator across the whole blueprint.',
              'One-click adjust has three settings: highest (Dark Fog), highest and lowest. Then click Copy blueprint and paste it back into the game.',
              'The viewer also shows what the blueprint makes per minute, what has to be brought in, which buildings to prepare and how much power it uses.',
            ],
          },
          {
            id: 'dyson-blueprint',
            q: 'Where do Dyson sphere blueprints go?',
            a: [
              'Dyson sphere blueprints start with DYBP:, factory blueprints with BLUEPRINT:. They are not interchangeable.',
              'Paste them in the Dyson sphere editor: single shell layer, all shell layers, Dyson swarm orbits and the whole sphere each have their own paste button.',
              'If the clipboard holds the wrong type, that paste button is greyed out.',
            ],
          },
          {
            id: 'bp-parts',
            key: 'H4sI',
            subhead: 'Appendix · Blueprint code format',
            q: 'What parts make up a blueprint code?',
            a: [
              'It starts with BLUEPRINT:, then a run of comma-separated header fields: format version, icon layout, 5 icons, save time, game version, name and more. Version 0.10.35 saves format version 1, followed by the author and a description.',
              'Inside one pair of double quotes is Base64 of gzip-compressed building data, so it always starts with H4sI.',
              'After the last double quote comes a 32-digit hexadecimal checksum.',
              'The save time is in .NET ticks: counted from year 1, adding 1 every 100 nanoseconds.',
            ],
          },
          {
            id: 'bp-checksum',
            q: 'How is the checksum computed?',
            a: [
              'It is a hash of all the text before the last double quote.',
              'It is the game\'s own modified MD5: two of the starting values differ from standard MD5, so an off-the-shelf MD5 library gives the wrong result.',
              'The game checks it first and errors out on a mismatch. So after you change the name, description or building data, recompute the checksum.',
            ],
          },
          {
            id: 'bp-binary',
            q: 'How is the binary data laid out?',
            a: [
              'Little-endian.',
              'It starts with 7 int32 values: version, cursor position x and y, cursor area, width and height of the selection, main area index.',
              'Then 1 byte for the number of areas, and 14 bytes per area: index, parent area, latitude anchor, cells around the planet divided by 5, offset, width and height. Large blueprints that span latitudes are put together from several areas.',
              'Then an int32 for the number of buildings, followed by the buildings one by one.',
            ],
          },
          {
            id: 'bp-building',
            q: 'What is stored in one building record?',
            a: [
              'It starts with an int32 that sets the format: -101 and -102 are the new formats from 0.10.31 (-102 adds a string after the parameters, used by Holographic Beacons), -100 is from 0.10.30, and other numbers are older formats.',
              'Then the index, item ID, model index and area. Position x and y are in cells (east, north), z is in levels (one level is 4/3 m). Rotation is in degrees: 0 is north, 90 is east. In the new formats only sorters store the positions of both ends.',
              'Then the links: the index and slot number of the building connected on the output and input side (-1 means not connected), the recipe ID and the filter item ID.',
              'Last the parameters: a count (int16) followed by that many int32. Logistics stations always have 2,048.',
              'The code we use to read and write blueprints is in src/vendor/codec of the [source code](https://github.com/zoujack018/dsp-handcraft), open source under GPL-3.0.',
            ],
          },
        ],
      },
    ],
  },
};

// 别的语言的（web/faq-<语言>.js：简介和常见问题 ABOUT_<语言>、游戏机制页 TIPS_<语言>、网站标题和简介 SITE_<语言>）接在这里；SITE_TEXT 给 web/site.js。
// 游戏机制页只有中文、英文、日文（用户 2026/12/06：后加的语言不翻这一页），后加的语言没有 TIPS，右上角的按钮去英文那页
import * as fr from './faq-fr.js';
import * as de from './faq-de.js';
import * as ja from './faq-ja.js';
import * as ko from './faq-ko.js';
import * as es from './faq-es.js';
import * as ru from './faq-ru.js';

const MORE = { fr: [fr.ABOUT_FR, null, fr.SITE_FR], de: [de.ABOUT_DE, null, de.SITE_DE], ja: [ja.ABOUT_JA, null, ja.SITE_JA], ko: [ko.ABOUT_KO, null, ko.SITE_KO], es: [es.ABOUT_ES, null, es.SITE_ES], ru: [ru.ABOUT_RU, null, ru.SITE_RU] };
export const SITE_TEXT = {};
for (const [lang, [about, tips, site]] of Object.entries(MORE)) {
  ABOUT.gen[lang] = about.gen;
  ABOUT.calc[lang] = about.calc;
  if (about.view) ABOUT.view[lang] = about.view; // 没写的语言这一页不放简介
  if (about.seed) ABOUT.seed[lang] = about.seed;
  if (tips) TIPS[lang] = tips;
  SITE_TEXT[lang] = site;
}
// 繁体中文：简介、常见问题、游戏机制页都照简体那份按字形转（web/src/i18n/zh-hant），不另写，简体改了繁体跟着变
import { toHant } from './src/i18n/zh-hant/index.js';
import { convertDeep } from './src/i18n/convert.js';

for (const kind of Object.keys(ABOUT)) if (ABOUT[kind].zh) ABOUT[kind]['zh-hant'] = convertDeep(ABOUT[kind].zh, toHant);
TIPS['zh-hant'] = convertDeep(TIPS.zh, toHant);
