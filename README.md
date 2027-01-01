# DSP Toolkit · 戴森球计划工具箱
**English** · [中文](#中文)

This free [blueprint generator](https://dspbp.com/en/) for *Dyson Sphere Program* runs in your browser.  
Plan a production line or [design a Dyson sphere](https://dspbp.com/en/sphere/), then paste the blueprint into the game. No installation or account required.

[![A full line for 60 Gravity Matrices per minute, with the output graph and building list on the right](img/readme/line-en.webp)](https://dspbp.com/en/)

## [Blueprint Generator](https://dspbp.com/en/)

- **Full line** — The generator calculates machine counts from ore to finished product and lays out rows with one belt per item.
- **Station** — One logistics station serves a single recipe. It supplies all the ingredients and takes back the finished product.
- **Beltless** — The first paste includes belts. After construction, remove only the belts and paste again in the same spot. Sorters then pass items directly between machines. See **Build steps**.

<table>
<tr><th width="50%">Station</th><th width="50%">Beltless</th></tr>
<tr>
<td><img src="img/readme/tower-en.webp" alt="One logistics station supplies every ingredient for the Gravity Matrix recipe and takes back one belt of Gravity Matrices"></td>
<td><img src="img/readme/beltless-en.webp" alt="Beltless line for 60 Gravity Matrices per minute. The first paste includes belts. Removing just the belts and pasting again in place lets sorters pass items directly between machines."></td>
</tr>
</table>

Enable **Proliferator** to include spray coaters and the belts that feed them.  
Under **Latitude**, choose **Equator**, **High** or **Planet**. **Equator** blueprints only fit near the equator.  
With **Planet**, tick the regions you want, including the poles, to combine them in one blueprint.  
You can also arrange ejectors, silos or artificial stars in arrays.  
After generating, it checks collisions, belt connections, sorter reach and power coverage. For **Beltless**, follow **Build steps** instead.

**Try a Gravity Matrix line**

1. Set **Target product** to **Gravity Matrix** and enter 60 per minute.
2. Choose **Full line** under **Layout**.
3. Above the plan, select equipment you've unlocked.
4. Click **Generate blueprint**.
5. Click **Copy blueprint**. If a note appears below the plan, read it first.

**In the game**

1. Research **Mass Construction**.
2. Press the letter `O` or the number `0` to open the **Blueprint Library**.
3. Click the paper icon marked **+** beside the scissors. Select the blank blueprint.
4. Click **Paste** in the **Share Code** row, then **Save Changes**.
5. Double-click the saved blueprint to place it.

![Planet settings before generation, with Gravity Matrices at the equator and high latitudes and artificial stars at both poles](img/readme/planet-en.webp)

## [Dyson Sphere Generator](https://dspbp.com/en/sphere/)

Browse over 500 designs across **Multilayer**, **One layer**, **Bands** and **Solar Sails**.  
**Bands** need Dyson Sphere Stress System level 1 or 2.  
Change colors or use **Custom** for text and pictures.  
Mix layers and pieces from different designs in **DIY**.

<table>
<tr><th width="50%">Browse</th><th width="50%">DIY</th></tr>
<tr>
<td><img src="img/readme/sphere-en.webp" alt="Van Gogh's The Starry Night on a Dyson sphere, with sail and rocket counts and estimated power output"></td>
<td><img src="img/readme/sphere-diy-en.webp" alt="Custom sphere with animal pieces on the left and its layers on the right"></td>
</tr>
</table>

1. Pick a design in **Browse**. **Shuffle** shows more.
2. Check rocket and sail counts and estimated power.
3. Click **Copy blueprint**.
4. Open the in-game **Dyson Sphere** panel.
5. Select a star.

| Design | Where to click **Paste Blueprint Code** |
| --- | --- |
| Multilayer | **All Layers**. The sphere must have no nodes. |
| One layer, Bands | Add an empty layer with the radius and angles under **How to paste**. Select it. |
| Solar sails | **Dyson Swarm**. Pasting **replaces existing orbits**. Then assign each EM-Rail Ejector an orbit. |

## Other tools and references

- [Production Calculator](https://dspbp.com/en/calc/) — Check inputs, machine counts and estimated power. Select steps to generate a blueprint.
- [Blueprint Viewer](https://dspbp.com/en/viewer/) — Paste a code to inspect the layout and change equipment tiers.
- [Seed Finder](https://dspbp.com/en/seed/) — Explore star maps, locate rare resources or filter seeds.
- [Game mechanics Q&A](https://dspbp.com/en/tips/) answers 384 questions, including why factories stop. The [recipe speed table](https://dspbp.com/en/recipes/) lists output per machine per minute.

The five tools come in nine languages: English, Simplified Chinese, Traditional Chinese, French, German, Japanese, Korean, Spanish and Russian.  
The Q&A and recipe table are in English and Chinese.

## What's new in 5.2

**5.2.0** added the Dyson Sphere Generator and sphere previews in the Blueprint Viewer.  
**5.2.1** preserves your proliferator setting across tech levels.  
With Low tech equipment, every belt stays at the tier you pick.  
**5.2.2** gives the generator, calculator, viewer and game doc pages thin grey frame lines and a lighter grid.  
[Full changelog](CHANGELOG.md#english)

## Privacy

Anonymous usage records help improve the site. We don't record IP addresses or upload your sphere's text or pictures.

## Offline use

Choose **Code → Download ZIP** and unzip the repository.  
Open `ov/en/index.html` for version 4.6.4 or `ov/en/calc/index.html` for the calculator. No installation needed.

## Contributing

[Open an issue](https://github.com/zoujack018/dsp-handcraft/issues).

`src/` contains layout code and checks, `web/` the pages, `rust/` the search engine and `tools/` the build scripts.  
Rebuild the site with `npm install` then `npm run build`.

## Credits and license

- [DSQ](https://github.com/122474363/DSQ) (Dyson Sphere Program production calculator) supplied the calculator's recipe data and interface, plus the beltless blueprint generator.
- Game data comes from [antian369/dsp-calc](https://github.com/antian369/dsp-calc).
- The blueprint codec was adapted from [cying314/edit-dspblue-print](https://github.com/cying314/edit-dspblue-print).
- MartinAlfie contributed the Planetary Logistics Station option.

For sources and licenses, see `data/THIRD_PARTY.md`.

GPL-3.0 (`LICENSE`) applies except to the **Rust search engine**.  
`rust/LICENSE` covers `rust/` and all compiled forms, including `dsp-engine.wasm`.  
You may read and study the engine's source and propose changes to this project.  
You may build and run the engine locally to develop and test those changes.  
Otherwise, you may run, host, deploy, distribute or use the engine only on <https://dspbp.com> or sites the author authorizes in writing.  
Third-party parts retain their original licenses (`rust/NOTICE`).

---

## 中文

《戴森球计划》[蓝图生成器](https://dspbp.com/)在浏览器里免费用，无需安装或注册。  
排好产线或[设计好戴森球](https://dspbp.com/sphere/)，复制蓝图贴进游戏。

[![每分钟 60 个引力矩阵的整条产线，右边是产量曲线和建筑清单](img/readme/line-zh.webp)](https://dspbp.com/)

### [产线蓝图生成器](https://dspbp.com/)

- 「整条产线」从矿到成品算好台数，照玩家手搓的习惯分行排，每种物品走自己的带。
- 「一塔一物」一座物流站只供一道配方，原料全从站里来，产物送回站。
- 「无带产线」第一次贴时有传送带。建好后只拆传送带，原地再贴一次，分拣器就直接在工厂之间递货。详见「建造步骤」。

<table>
<tr><th width="50%">一塔一物</th><th width="50%">无带产线</th></tr>
<tr>
<td><img src="img/readme/tower-zh.webp" alt="一塔一物，一座物流站给引力矩阵这道配方供应全部原料，收回 1 条带的引力矩阵"></td>
<td><img src="img/readme/beltless-zh.webp" alt="每分钟 60 个引力矩阵的无带产线，图中是第一次贴时的传送带。建好后只拆带子，原地重贴，分拣器就能在工厂之间直接递货。"></td>
</tr>
</table>

选了增产剂，喷涂机和供料的带子一起排好。  
「建设纬度」可选「赤道」「高纬度」「全球」。选「赤道」的图只能贴在赤道附近。  
选「全球」后勾哪块铺哪块，两极也能拼进同一张蓝图。  
还能排弹射器、发射井、人造恒星等阵列。  
出图后检查碰撞、传送带连接、分拣器距离和供电。无带产线照「建造步骤」做。

**以绿糖为例**

1. 「目标产物」选引力矩阵，每分钟产量填 60。
2. 「排列方案」选「整条产线」。
3. 在图纸上方选已解锁的设备。
4. 点「生成蓝图」。
5. 点「复制蓝图」。图下有提示的话，先看一眼。

**回到游戏**

1. 研究「批量建造」。
2. 按字母 `O` 或数字 `0` 打开蓝图库。
3. 点剪刀右边的纸张加号，选中新建的空蓝图。
4. 在「代码分享」一行点「粘贴」，再点「保存更改」。
5. 双击蓝图，选地方建造。

![全球模式下选好区域，还没生成蓝图。赤道两侧和高纬度做引力矩阵，两极放人造恒星](img/readme/planet-zh.webp)

### [戴森球生成器](https://dspbp.com/sphere/)

「浏览」里有五百多种图案，分「多层」「单层」「窄带」「太阳帆」。  
窄带只需 1 级或 2 级「戴森球应力系统」。  
可以换配色，点「定制」还能写字、放图。  
在「DIY」里用不同图案的层和小件拼球。

<table>
<tr><th width="50%">浏览</th><th width="50%">DIY</th></tr>
<tr>
<td><img src="img/readme/sphere-zh.webp" alt="梵高《星月夜》图案的戴森球，上方列出太阳帆和小型运载火箭的数量及发电量"></td>
<td><img src="img/readme/sphere-diy-zh.webp" alt="中间是自己拼的戴森球，左边可选动物小件，右边列出每一层"></td>
</tr>
</table>

1. 在「浏览」里挑图案，或点「换一批」。
2. 看要多少火箭和太阳帆、能发多少电。
3. 点「复制蓝图」。
4. 在游戏里打开戴森球面板。
5. 选好恒星。

| 图案 | 在哪儿点「粘贴蓝图代码」 |
| --- | --- |
| 多层 | 「所有层级」。球里不能有节点。 |
| 单层、窄带 | 加个空层，照「怎么贴」填半径和角度，选中这层再贴。 |
| 太阳帆 | 「戴森云」。**原轨道会被替换**，贴完给每台电磁轨道弹射器选轨道。 |

### 其他工具和游戏资料

- [量产计算器](https://dspbp.com/calc/)算用料、台数和预计用电，选中要建的部分就能生成蓝图。
- 在[蓝图预览器](https://dspbp.com/viewer/)里贴入蓝图代码，看平面图，整张换设备等级。
- [种子查找器](https://dspbp.com/seed/)能看星图、查珍奇，也能勾条件找种子。
- 工厂停了？查 [384 条游戏问答](https://dspbp.com/tips/)。每台机器每分钟出多少？看[配方速度表](https://dspbp.com/recipes/)。

五个工具有九种语言：英、简中、繁中、法、德、日、韩、西、俄。  
游戏问答和配方速度表只有中文和英文。

### 最近更新 · 5.2

**5.2.0** 新增戴森球生成器，蓝图预览器也能看戴森球了。  
**5.2.1** 换科技时保留增产剂设置。  
用低科技设备时，传送带选哪档，整张图就是哪档。  
**5.2.2** 生成器、计算器、预览器和游戏资料的外框换成灰细线，格子画浅了。  
[完整更新记录](CHANGELOG.md#中文)

### 隐私

匿名记录使用情况，用来改进网站。不记 IP 地址，定制戴森球的文字和图片不上传。

### 离线使用

点 **Code → Download ZIP**，解压后打开 `ov/index.html`（4.6.4 版）。  
量产计算器在 `ov/calc/index.html`，都不用安装。

### 参与

欢迎[提 issue](https://github.com/zoujack018/dsp-handcraft/issues)。

`src/` 负责排布和检查，`web/` 是页面，`rust/` 是搜索引擎，`tools/` 是构建脚本。  
先运行 `npm install`，再用 `npm run build` 重新打包网页。

### 致谢和许可

- 量产计算器的配方数据和界面、无带蓝图生成器来自[戴森球计划量产量化计算器（DSQ）](https://github.com/122474363/DSQ)。
- 游戏数据来自 [antian369/dsp-calc](https://github.com/antian369/dsp-calc)。
- 蓝图编解码改自 [cying314/edit-dspblue-print](https://github.com/cying314/edit-dspblue-print)。
- 行星内物流运输站选项由 MartinAlfie 贡献。

第三方文件来源和许可见 `data/THIRD_PARTY.md`。

除 **Rust 搜索引擎**外，本项目按 GPL-3.0 发布（见 `LICENSE`）。  
`rust/` 及其全部编译产物（含 `dsp-engine.wasm`）按 `rust/LICENSE` 授权。  
引擎源码公开，可阅读、研究，也可用来给本项目提修改。  
为开发、测试这些修改，可在本机编译和运行。  
除此之外，仅可在 <https://dspbp.com> 或作者书面授权的网站运行、托管、部署、分发或使用该引擎。  
引擎内的第三方部分保留原许可，见 `rust/NOTICE`。
