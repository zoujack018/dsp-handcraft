# 第三方文件来源

Rust 搜索引擎的源代码（`rust/` 目录）和网站上编出来的 `dsp-engine.wasm` 不按 GPL-3.0 发布，按 `rust/LICENSE`：版权归 dspbp.com（dsp-handcraft 的作者），只许在 dspbp.com 上运行和使用，保留所有权利。

本目录与 `src/vendor/`、`icons/`、`web/calc/`（打包后在 `calc/`）下的部分文件不是本项目原创（第三方来的代码都放在 `src/vendor/`，`src/codec/` 里剩下的 `beacon.js`、`relabel.js`、`iconTags.js` 是本项目写的），来源和许可如下。本项目整体以 GPL-3.0 发布（见根目录 `LICENSE`）。

| 文件 | 来源 | 许可 |
| --- | --- | --- |
| `data/Vanilla.json`、`data/Buildings.json` | [antian369/dsp-calc](https://github.com/antian369/dsp-calc)（数据源自 [DSPCalculator/dsp-calc](https://github.com/DSPCalculator/dsp-calc)） | 木兰宽松许可证 第2版，见 `LICENSE-dsp-calc-MulanPSL2.txt` |
| `src/vendor/codec/*`（蓝图字符串编解码：`parser.js`、`md5.js`、`params.js`、`items.js`） | antian369/dsp-calc 的 `src/blueprint/`，其 README 注明改自 [cying314/edit-dspblue-print](https://github.com/cying314/edit-dspblue-print) 的 `src/utils/`；cying314 的 README 写明解析参考 [huww98/dsp_blueprint_editor](https://github.com/huww98/dsp_blueprint_editor)，`parser.js`、`md5.js` 的结构和它的 `src/blueprint/parser.ts`、`md5.ts` 一样 | cying314 仓库的 LICENSE 是 GPL-2.0 原文，源文件和 README 没写「或更高版本」；huww98 的仓库没有许可文件（2026/12/07 查） |
| `src/gamedata.js` 的 `FLUIDS`（哪些物品是液体；同出处的物品堆叠上限 `STACK_SIZE` 2026/12/09 随箱子供货一起删了；Rust 版的液体表 `rust/crates/data/src/fluids.rs` 不用这份，是从游戏自己导出的物品表生成的） | [dsp2b/dsp2b](https://github.com/dsp2b/dsp2b) 的 `data/itemProtoSet.json`（原版游戏物品表导出） | GPL-3.0 |
| `web/calc/dsq-data.js`（打包后 `calc/dsq-data.js`，量产计算器的配方数据）；量产计算器 `web/calc/` 的界面照它重做，图集 `calc-icons.*` 由它的 `Scripts/data.json` 拼成（`web/calc/make-icons.py`） | [122474363/DSQ](https://github.com/122474363/DSQ)（戴森球计划量产量化计算器）的 `Scripts/data.js`，原样抄来不改 | GPL-3.0 |
| `src/vendor/dsq/`（无带流蓝图生成器：`blueprint.js` 逻辑、`data.js` 物品和建筑表、`ids.js` 物品名对游戏 ID） | 同上 DSQ 的 `Scripts/blueprint.js`、`Scripts/data.js` 末尾的 `GAME_ITEM_IDS`（和 `web/calc/dsq-data.js` 同一份） | GPL-3.0 |
| `src/seed/`（种子查找器的星区生成：恒星、行星、主题、矿脉、星名），`src/seed/data/game-data.json`（行星主题表、矿脉表），`src/seed/names.js`（星名表） | 照游戏《戴森球计划》0.10.35 的星区生成逻辑用 JS 重写，数据表从游戏文件导出；结果和 [soarqin/DSPSeedCalc](https://github.com/soarqin/DSPSeedCalc) 的输出逐字段对过 | 游戏的内容和数据版权归 Youthcat Studio |
| `icons/*.png`（物品图标）、`favicon.ico`（网站图标） | [122474363/DSQ](https://github.com/122474363/DSQ)（戴森球计划量产量化计算器）的 `Scripts/data.json`、`favicon.ico` 导出；物品图标原图是游戏《戴森球计划》的美术素材 | DSQ 仓库为 GPL-3.0；游戏素材版权归原作者 |
| `web/src/seed-rare-icons.js`（种子查找器里八种珍奇和重氢的小图标，48×48 的 WebP） | 和物品图标同一个来源：DSQ 的 `Scripts/data.json` 里游戏原版的物品图标，`web/src/make-rare-icons.py` 裁边、缩小后写进这个文件；原图是游戏《戴森球计划》的美术素材 | DSQ 仓库为 GPL-3.0；游戏素材版权归原作者 |
| `img/` 的 `tip-*.webp`（游戏资料页里的按钮、缺电、树和石头的小图标）、`station-*.avif`（物流站和传送带的游戏截图） | 游戏《戴森球计划》里的图标和截图 | 游戏素材版权归原作者，只作说明用 |

本项目对这些文件的修改：

- `Vanilla.json` 去掉了 UTF-8 BOM，方便以 JSON 模块直接导入；加了游戏 0.10.35 的黑雾引力透镜（物品 1211、配方 162，和 ProjectGenesis 的 ProtoID.cs、komonad/dsp-solver 2026/10/14 更新的数据一致），地基的格位跟着游戏挪到 1707。
- `src/vendor/codec/`（原 `src/codec/`）：改成 ES 模块（导入补全 `.js`、`pako` 命名空间导入），能在 Node 和浏览器里直接跑。删除了与旧混带布局绑定的 `builder.js`、`constant.js` 和没用到的 `enumParamOpt.js`；`itemsData.js`、`itemsUtil.js` 并成 `items.js`，只留物品名和编解码用到的几个判断；参数解析器原来是 `ParamParser`、`ParamOpt` 几层类，收成「字段 + 表」（`params.js`），各种建筑的参数位置、换算、解出来的对象和原来一样；三种建筑格式的读写合并了重复的部分；加了 DSQ 那份老格式的编码（`toOldStr`，见下一条）。2026/12/07 重写后用 1695 张蓝图（测试用的和存下来的玩家、生成器蓝图）核过：解码出的对象、重新编码的字符串都和改前逐字一样。
- `src/vendor/dsq/`（原 `src/beltless/dsq.js`、`ids.js`）：改成模块；数据（物品表、建筑表、几种工厂的占地、分拣器槽位、电力感应塔位置）拆到 `data.js`，增产剂的增产、加速数照用 `src/gamedata.js` 的 `SPRAY_LEVELS`（数一样）；逻辑拆成有名字的函数（排建筑、放分拣器、铺一列带子、拆分拣器、串喷涂带），原来的六大段 `switch` 改成查表；DSQ 自带的那份蓝图编码器（780 行，和 `src/vendor/codec/` 同源的老格式）删掉，改用 `src/vendor/codec/parser.js` 的 `toOldStr`；去掉调试打印和注释掉的代码，`itemMap` 里被后一项覆盖的重复 `water` 键删掉。行为上改过两处（结果和 DSQ 不同）：研究站补的第二根进货分拣器（DSQ 写成了出货）、拆带子时补的分拣器挑空槽（`freeSlot`）；别的照 DSQ 的算法，2026/12/07 重写时用比对脚本核过几百条线的无带蓝图逐字一样。DSQ 给 X 射线裂解、重整精炼写的弹窗提醒（调页面的 `cocoMessage`，这里没有，一调就抛错）和「自产自用的几台排到最后接」删了（网页只排等离子精炼），喷涂带排不通时改成普通的报错。
