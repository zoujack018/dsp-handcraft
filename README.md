# DSP Blueprint Generator · 戴森球计划蓝图生成器

**English** · [中文](#中文)

Pick a product and a rate per minute, and get a complete production-line blueprint for [Dyson Sphere Program](https://store.steampowered.com/app/1366540/Dyson_Sphere_Program/) that you can paste into the game. It lays the line out the way players build by hand: one belt per item, machines in rows with belt aisles between them, every sorter directly adjacent.

**Use it now: https://dspbp.com/en/**

[![The generator with a Gravity Matrix 60/min line](img/screenshot-en.webp)](https://dspbp.com/en/)

- Comes with a production calculator: **https://dspbp.com/en/calc/**. Pick targets and rates, see how many of each building and how much raw material you need, then click Generate blueprint to send the line to the generator (or make a beltless blueprint). Its recipe data comes from [DSQ](https://github.com/122474363/DSQ).
- Runs entirely in your browser: no install, no account, works offline. To keep a copy, download the ZIP and open `en/index.html` (the calculator is `en/calc/index.html`).
- Choose belts, sorters, smelters, assemblers, labs, proliferator, power (Tesla Towers or Satellite Substations) and logistics (belts in and out, storage, or Interstellar / Planetary Logistics Stations).
- Every blueprint is checked independently before you copy it: collisions, belt connections, sorter reach, power coverage.
- Also generates fractionator arrays for deuterium.
- Game mechanics notes: **https://dspbp.com/en/tips/** (belt throughput and stacking, real Pile Sorter speeds, collision boxes, how latitude affects blueprints and more).

English is new in 3.3. If a name or sentence reads wrong, or a blueprint does not paste cleanly, please [open an issue](https://github.com/zoujack018/dsp-handcraft/issues).

## 中文

选好目标产物和每分钟产量，自动排出产线蓝图，复制后贴进游戏。按玩家手搓的风格排：每种物品走自己的带，工厂分行、行间夹传送带通道，分拣器都紧挨着。当前版本 3.5.1（2026/12/05）。

**直接用：https://dspbp.com/** 打不开时点右上角绿色的 Code → Download ZIP，解压后双击 `index.html`，不用联网、不用安装。

**量产计算器：https://dspbp.com/calc/** 选目标和每分钟产量，算出每种设备要几台、要多少原料，点「生成蓝图」把整条线带进生成器排，也能出无带流蓝图（下载的那份是 `calc/index.html`）。配方数据和界面来自[戴森球计划量产量化计算器（DSQ）](https://github.com/122474363/DSQ)。

**游戏机制小知识：https://dspbp.com/tips/** 传送带运力和叠层、集装分拣器各级实际速度、建筑碰撞框、纬度对蓝图的影响等，做生成器时整理的。

也嵌在[戴森球计划量产量化计算器](https://dsq.svlik.com/)里：在计算器里点「生成蓝图」打开。

![蓝图生成器：引力矩阵 60/分](img/screenshot-zh.webp)

## 3.3 更新

- 3.5.1：修了带上放自动集装机的产线贴下去会报红的一种情况：集装机下游那一格头顶正好有别的传送带在第 1 层横过时会和集装机相撞，现在放集装机会避开这样的位置。
- 3.5.0：喷增产剂又接物流站的产线，增产剂带短了两成多：哪座物流站近就从哪座出，喷涂机会挪到离增产剂带近的位置，以前有时接不上增产剂的大线也更容易排出来。蓝图里多了一座全息信标，写着这张蓝图的产出、原料、配方、建筑数和用电（左栏「全息信标」可以关，接物流站时才有）。换目标的弹窗多了「消耗」页，先能出电磁轨道弹射器阵列（垂直发射井还没做）。物流站「运输站集装物流」默认 3 级；左栏「高纬度间距展开」改叫赤道 / 兼容。
- 3.4.6：无带蓝图修了几处贴下去会撞或不干活的地方：叠得很高的研究站下沿多出来的、两头都没接的分拣器（这份料也少送了一根）；相邻两排机器之间挨得太近、贴图时会撞的分拣器；离叠层研究站太近、离开赤道会撞的卫星配电站。
- 3.4.5：蓝图生成器有了页头：左上角是名字，右上角依次是返回计算器、源代码、语言、深浅色、科技选项（点一下收起或打开设备那排选项）。深浅色默认跟系统，点一下就换、会记住，换的时候慢慢淡过去。从量产计算器带过来的产线，氢和重氢也默认外部供应。在顶上的下拉里新选集装分拣器、行星内或星际物流站时，集装科技自动调到最高。
- 3.4.4：建筑超过 333 台的产线，点「生成蓝图」直接出无带蓝图（这么大的线排传送带布局太慢，也排不紧凑），第一次会弹窗说明用法；想要传送带布局，把产量调低到 333 台以内。无带蓝图的用法重写了：贴下去建好后把传送带全部拆掉、在原地再贴一次，物流站和传送带之间断开的一小段自己拉带接上。一座物流站接不下的产线会拆成两座站来接（比如设备全最高时的增产剂 Mk.I 30000/分）。
- 3.4.3：蓝图生成器的外部供应除了珍奇矿，氢和重氢也默认打开（不想要可以在「调整」里点掉）；量产计算器不喷增产剂时每行照样显示「无 / 增产 / 加速」、停在「无」，合计的几块要指着停一下才换下面的明细。
- 3.4.2：量产计算器里喷涂用的增产剂改成外部供应，不在这条线里做、不列进清单（用量照算）；不喷增产剂时清单也分四栏，增产剂那栏写「无」。
- 3.4.1：量产计算器合计上不再标改动前后差多少；去掉左上角的 D / S，清单总是照整条线算，生成过的蓝图不再从清单里扣掉。
- 3.4：量产计算器的增产剂和清单重做。增产剂下拉里直接比几种喷法（全增产、全加速、设备最少、原料最少、用电最少）各要多少设备、用电和原料；每行「无 / 增产 / 加速」点一下就换，指着能看整条线多几台、少多少电；清单和上面的合计对齐分栏，数字带单位（/分、台 / 座），设备台数也能直接改；外部供应放进配方的下拉；生成蓝图时把增产剂设置一起带过去。
- 3.3.10：量产计算器清单里每样东西的每分钟可以直接改，目标按比例跟着变（比如填「铁块 150」，看这些铁块够做多少）。
- 3.3.9：物流站可以选行星内物流运输站（感谢 MartinAlfie）；喷增产剂可以选「加速」；蓝图长宽比可以自己填，会尽量往这个比例排、也不会更细长；无带蓝图的物流站能点开改供需和上限，充能功率等设置以前写错了，现在照游戏默认；无带蓝图选「不配电」时不再放电力塔。
- 3.3.8：量产计算器和生成器第一次打开时默认用上珍奇矿（光栅石、单极磁石、金伯利矿石、可燃冰等），星球上没有的点一下关掉；以前用过的设置照旧。
- 3.3.7：首页底下的游戏机制小知识改成一张卡片，按分组点进去。
- 3.3.6：游戏机制页改版（左边目录、每条标出关键数、页头直接去生成器），量产计算器左栏底下也能点进去。
- 3.3.5：多了一页[游戏机制实测](https://dspbp.com/tips/)（26 条，英文 dspbp.com/en/tips/）；量产计算器里硅石选「石矿炼」时生成器照做（以前报错）。
- 3.3.4：没生成之前图纸上多了三步说明；页面底下加了一段简介和常见问题（生成的蓝图怎么贴进游戏、能排哪些产线等）。
- 3.3.3：中文入口（dspbp.com、dspbp.com/calc/）固定显示中文，英文浏览器打开时页面底下有一条去英文入口的提示；网页标题带上「戴森球计划」。
- 3.3.2：站点带上量产计算器（dspbp.com/calc/，英文 dspbp.com/en/calc/），从计算器点「生成蓝图」接着排；英文模式下蓝图自带的名字和说明也是英文。
- 3.3.1：网址换成 dspbp.com，英文入口是 dspbp.com/en/；英文里的物品、建筑、科技名照游戏自带的英文核对过。
- 英文模式：英文入口 dspbp.com/en/，或右上角的 English / 中文 切换。英文下选目标可以搜英文名。
- 中文页面没有别的变化。

## 3.2 更新

- 无带流蓝图离开赤道也能贴：熔炉、制造台、研究站东西向留够间距，任何纬度都不撞（化工厂、精炼厂照旧看「高纬度间距」）。
- 无带流蓝图选集装分拣器（或二级分拣器、二级带）时，分拣器不再写坏：以前贴图会乱报碰撞，建好的分拣器不干活。
- 无带流接物流站：每个站口先接 4 节空带子。第二次贴之前留着物流站和它旁边那几节，拆掉别的带子再贴。
- 开搜前的「预计用时」重新标定，更准。
- 大产线里一条带要接很多台的（比如精炼油）不再卡死、报错。

## 3.1 更新

- 搜索力度只留「标准」「美观」两档，默认标准。
- 美观档的蓝图尽量排成横的 16:9，和屏幕一个形状；大产线不再排成又细又长的长条。
- 物流站、卫星配电站的间距按纬度算，离开赤道贴图不再撞；配电站让开头顶那圈的高架带。
- 宇宙矩阵：两叠研究站中间夹一条带出货。
- 自动集装机按「一台只叠一层」放够台数，带子不再堵。
- 传送带重走更常生效：多用半层的缓坡，少用原地升降。
- 重氢分馏阵列一律竖着出，任何纬度都能贴；物流站的增产剂格改成需求，运输机会往里送。新加「分馏阵列排法」选项，「站在上、方形（新）」还没在游戏里验完，默认仍是照原图裁剪。

## 重新打包（开发者）

需要 Node.js 20 以上：`npm install`，然后 `npm run build` 生成 `index.html`。

## 许可

GPL-3.0，见 `LICENSE`。游戏数据、计算器的配方数据和物品图标的来源见 `data/THIRD_PARTY.md`。
