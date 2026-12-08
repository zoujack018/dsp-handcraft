// 公开网站各入口页面（生成器、计算器、预览器、种子查找器）底下的简介和常见问题（给新访客和搜索引擎看）。web/site.js 打包时按入口的语言放进页面，同时出 FAQPage 结构化数据。
// 中文、英文各写各的（日文的在 web/faq-ja.js，接在本文件末尾），同一页各语言的问题条数、顺序要一样（test/site.test.js 查）。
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
            '排好以后点「复制蓝图」，蓝图代码就在剪贴板里了。进游戏按 Ctrl+V 进入蓝图粘贴模式，在蓝图面板上点「粘贴蓝图代码」，再选位置建造。',
            '也可以在蓝图库里新建一个蓝图，粘贴代码后保存，以后随时取用。游戏里要先研究「批量建造」科技才有蓝图功能。',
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
          a: ['能。图纸上方那排按钮可以换传送带、分拣器、熔炉、制造台、化工厂、研究站的型号，选喷不喷增产剂，供电用电力感应塔还是卫星配电站，原料和成品走传送带、箱子还是物流站。照你存档里已经解锁的选就行。'],
        },
        {
          q: '能喷增产剂吗？',
          a: ['能。图纸上方最后一个按钮选增产剂的等级，蓝图里会带上喷涂机和给喷涂机送增产剂的传送带。'],
        },
        {
          q: '蓝图能贴在星球的什么位置？',
          a: ['左栏「建设纬度」默认「赤道」，间距只适合贴在南北纬 23.4° 以内。要贴到别的纬度，选「高纬度」再生成：南北纬 64.8° 以内都能贴，极地不行。比纬度带高的蓝图跨不过格子数变化的分割线。'],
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
            'When the layout is done, click Copy blueprint; the blueprint code is now on your clipboard. In the game, press Ctrl+V to enter blueprint paste mode, click Paste Blueprint Code on the blueprint panel, then pick a spot and build.',
            'You can also create a new blueprint in the Blueprint Library, paste the code there and save it for later. Blueprints become available in the game once you have researched Mass Construction.',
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
          a: ['Yes. The buttons above the drawing let you pick the belt, sorter, smelter, assembler, chemical plant and lab, whether to use proliferator, Tesla Towers or Satellite Substations for power, and whether materials come and go by belt, storage or logistics stations. Choose what your save has unlocked.'],
        },
        {
          q: 'Does it support proliferator?',
          a: ['Yes. The last button above the drawing sets the proliferator grade. The blueprint then includes the spray coaters and the belts that feed them.'],
        },
        {
          q: 'Where on the planet can I paste it?',
          a: ['"Build latitude" in the left panel defaults to "Equator", whose spacing only fits within 23.4° N/S. To paste elsewhere, pick "High latitude" before you generate: it fits anywhere within 64.8° N/S, but not the polar caps. A blueprint taller than a latitude band cannot cross a line where the cell count changes.'],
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
        { q: '能改什么？', a: ['物流站、传送带、分拣器、熔炉、制造台、化工厂、研究站、增产剂，整张一起换等级。', '「一键调整」有三档：最高（黑雾）、最高、最低。改完点「复制蓝图」。'] },
        { q: '产量是怎么算的？', a: ['按每台工厂满速算，不管带子运不运得过来。', '哪种东西供不上，会写「卡在」哪。'] },
        { q: '「检查」查什么？', a: ['只查贴进游戏会出错的：建筑相撞、物流站太近、供电设施太近、传送带没接上、分拣器太斜。', '跨纬度的大蓝图不查。'] },
        { q: '我的蓝图会上传吗？', a: ['不会，都在你自己的浏览器里算。'] },
        { q: '怎么发给别人看？', a: ['点右上角「分享」，下载一张平面图图片。'] },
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
        { q: 'What can I change?', a: ['Logistics stations, belts, sorters, smelters, assemblers, chemical plants, labs and proliferator: the tier changes across the whole blueprint.', '"Quick set" has three presets: Highest (Dark Fog), Highest, Lowest. Then click "Copy blueprint".'] },
        { q: 'How is the output worked out?', a: ['Every factory is assumed to run at full speed, whether or not the belts can keep up.', 'If something cannot be supplied, it says where the line is stuck.'] },
        { q: 'What does "Checks" look for?', a: ['Only what goes wrong when pasted into the game: buildings overlapping, logistics stations too close, power facilities too close, belts not connected, sorters at too steep an angle.', 'Large blueprints that span latitude bands are not checked.'] },
        { q: 'Is my blueprint uploaded?', a: ['No. Everything is worked out in your own browser.'] },
        { q: 'How do I show it to someone?', a: ['Click "Share" at the top right to download a picture of the floor plan.'] },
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
        { q: '怎么找想要的种子？', a: ['在「找种子」里勾条件，点「往后找」。', '它从现在这个种子往后一个个试，找到的列在下面，点一下就能看。', '一次最多列 50 个，再点接着找。'] },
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
        { q: 'How do I find the seed I want?', a: ['Tick conditions under "Find seeds" and click "Find more".', 'It tries seeds one by one from the current one and lists the matches below. Click one to view it.', 'Each click lists up to 50. Click again to keep going.'] },
        { q: 'Is it the same as in the game?', a: ['Stars, planets and which rare resources exist match what the game generates.', 'Vein amounts and the Dark Fog are not worked out.'] },
        { q: 'How do I send it to someone?', a: ['Click "Share" to copy a link. Whoever opens it sees the same cluster.'] },
        { q: 'Is anything uploaded?', a: ['No. Everything is worked out in your own browser.'] },
      ],
    },
  },
};

// 别的语言的（web/faq-<语言>.js：简介和常见问题 ABOUT_<语言>、网站标题和简介 SITE_<语言>）接在这里；SITE_TEXT 给 web/site.js
import * as fr from './faq-fr.js';
import * as de from './faq-de.js';
import * as ja from './faq-ja.js';
import * as ko from './faq-ko.js';
import * as es from './faq-es.js';
import * as ru from './faq-ru.js';

const MORE = { fr: [fr.ABOUT_FR, fr.SITE_FR], de: [de.ABOUT_DE, de.SITE_DE], ja: [ja.ABOUT_JA, ja.SITE_JA], ko: [ko.ABOUT_KO, ko.SITE_KO], es: [es.ABOUT_ES, es.SITE_ES], ru: [ru.ABOUT_RU, ru.SITE_RU] };
export const SITE_TEXT = {};
for (const [lang, [about, site]] of Object.entries(MORE)) {
  ABOUT.gen[lang] = about.gen;
  ABOUT.calc[lang] = about.calc;
  if (about.view) ABOUT.view[lang] = about.view; // 没写的语言这一页不放简介
  if (about.seed) ABOUT.seed[lang] = about.seed;
  SITE_TEXT[lang] = site;
}
