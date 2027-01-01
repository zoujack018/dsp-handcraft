# 页面的多语言

页面代码只写中文（源语言）。别的语言是页面搭好以后整页翻过去的：每种语言一个文件夹，词典的键是中文原文，值是这种语言。

翻不全的字（新加的、改过的、词典里没有的）在那种语言的页面上整段照旧显示中文，当占位。所以开发时只管中文：不用同时写英文，`npm test` 也不会因为缺翻译报错（只打一行「还有几条没翻」）。翻译隔一阵集中补一次。

只补英文（`langs.js` 的 `MAINTAINED`）。别的语言（法、德、日、韩、西、俄）2026/12/06 封存了（用户：「把所有语言封存,仅留英语,在开发的时候有变动不更新其他语言,没有语言的地方直接显示英语」）：页面改了不补它们，它们的语言包里带着英文那套当 fallback，翻不全的整段显示英文（英文也没有才是中文），信标上缺的字和物品名也拿英文补；简介停在封存时的样子。`status.mjs` 不写语言时只查英文。2026/12/23 用户要「把语言都翻译好」，六种都集中补齐过一次（含新版前端的 `next.js`），12/27、12/28 用户要求又各补齐一次（12/28 晚那次是 Astra 6.3 翻的，跟着 5.1.0 发）；之后仍照上面的做。

繁体中文（`zh-hant/`，2026/12/09 加的）不是词典：页面上的简体打包时和运行时都按字形转成繁体（`convert.js`），所以页面新加、改过的字不用补，繁体页自动跟上，缺字时也不会退回英文。要人看的只有两样，`status.mjs` 不带参数时一起报（不挡 `npm test`）：页面上新出现的汉字，和一简多繁的字（后、里、干、发、复、制、系、台……）出现在没核对过的词里。看过没问题的跑 `node tools/i18n/zh-hant.mjs --accept` 记下；要按词换别的字（「复制」是「複製」、「恢复」是「恢復」），写进 `zh-hant/phrases.js` 的 `PHRASES`。用字照台湾教育部的标准字形，只换字形、不换说法（「传送带」是「傳送帶」，不改成「輸送帶」）；游戏没有官方繁体中文，物品、建筑名也是逐字转的。

## 文件

- `core.js` 翻法：整句查词典 → 句式（带 `{0}` 的）→ 按标点拆开各自翻 → 把认识的词换掉；哪一截都不认识就整段出原文。
- `page.js` 整页翻，之后跟着页面的改动翻。
- `prerender.js` 打包时把外语入口 HTML 里写死的界面字预先翻好（`web/site.js` 调），给不跑脚本的抓取器看；只换运行时翻出来也一样、再翻一遍不变的字。
- `langs.js` 登记有哪几种语言（给工具和测试用，页面不引它）。每种语言的文件夹是一个语言包：`index.js` 给 `meta`、`generator`、`calc`、`beacon`。
- 生成器：`tools/build-web.js` 的 `genLangEntry` 每种语言打一份语言包（挂在 `window.dsphcPacks` 上），网站上每种语言的入口只内联自己那份（中文一份都不带），嵌进 DSQ 的那份内联全部；`index.js` 照它翻页面。记过别的语言的人打开某个入口，页面开头那段脚本把他送去那种语言的入口。
- 计算器：`calc-start.js`，`calcLangEntry` 每种语言打一份 `calc-语言.js` 放在计算器旁边，哪个入口都能载。
- `ja/`、`de/`、`fr/`、`es/`、`ru/`、`ko/`：结构同英文；物品名的官方译名在 `names-game.js`（`tools/i18n/game-names.mjs` 生成，别手改），手补的在 `names.js`；用词表 `glossary.md`；`beacon.js` 是蓝图里全息信标上的字。
- `sphere.js`（每种语言一份）球体蓝图生成器自己的词典：单独一份就翻得全那一页，页面打开时才载，叠在网站的语言包上（`web/next/ui/lang.js` 的 `moreWords`）。末尾的 `sample` 是还没打字时画在球上的样字。
- `convert.js` 字形转换（繁体用）：单字默认 + 按词的例外，长的词先配，转两遍和转一遍一样。`core.js` 的 `createTranslator` 见了 `{ convert }` 就走这个，不查词典。
- `zh-hant/` 繁体中文：`chars.js` 单字默认（`node tools/i18n/zh-hant.mjs --table` 用 macOS 自带的 ICU「Hans-Hant」逐字生成，字形换成台湾的标准字形，别手改），`phrases.js` 一简多繁的字的默认和按词的例外（手写），`reviewed.js` 核对过的字和词（`--accept` 写，只给工具用）。`--icu` 把页面上的字整句拿 ICU 转一遍和我们的比（只在 Mac 上），`--scan web/dist/zh-hant` 扫打包好的页面里还剩的简体专有字形。网站的简介、常见问题、游戏机制页、配方表打包时照简体那份转（`web/faq.js`、`web/site.js`），蓝图里全息信标的字照中文那份转（`web/src/beacon.js`），种子查找器的星名在 `seed-app.js` 里转（星名那块不让整页翻）。
- `en/` 英文（别的语言照它的键翻）：`index.js` 定两页各用哪几份词典、谁盖谁；`names.js` 物品、建筑、配方名（照游戏的官方英文名），`template.js`、`app.js`、`engine1.js`、`engine2.js` 是生成器页面和规划器的话，`extra.js` 是补遗（盖在前面几份上面，生成器新补的写这里），`calc.js` 是计算器的。`extra.js`、`calc.js` 末尾的 `scoped` 是只在页面某一块里才这么翻的（顶上按钮写短名之类）。

## 补翻译

1. `node tools/i18n/status.mjs`：每种语言还有哪些字没翻、在源码哪一行、补进哪个文件；改过的字顺带给出词典里最像的旧条目和旧译文。`--json` 出机器读的清单。
2. 补进 `<语言>/extra.js`（生成器）或 `<语言>/calc.js`（计算器）。带 `{0}`、`{1}` 的是句式，占位符照搬，语序随这种语言。
3. `echo '中文' | node tools/i18n/try.mjs --lang en` 试翻（`--calc` 用计算器那份）；`node --test test/i18n.test.js` 查词典的毛病（占位符不在键里、拉丁字母的语言值里有中文、日文值里混进简体字）。用词照那种语言的 `glossary.md`。
4. `npm run build:web` 重建网页。

只进控制台、不上页面的字记在 `tools/i18n/status.mjs` 的 CONSOLE_ONLY，不算没翻。

## 加一种语言（日文就是照这个加的）

1. 照 `ja/` 建一个文件夹，`index.js` 给 `meta`（`name` 这种语言自己的叫法，`html` 写进 `<html lang>` 的，`game` 游戏 Locale 目录的编号，`style` 译文怎么收拾：词间有空格的写 `latin`（韩文也是），日文写 `ja`；`hint` 中文入口给这种语言的浏览器看的那条提示）、`generator`、`calc` 两页的词典和 `beacon`。
2. 物品、建筑、配方名照游戏的官方译名：把游戏目录的 `Locale` 拷到 `out/locale/`，`node tools/i18n/game-names.mjs out/locale <编号> --prefix '[无中生有]=…' > <语言>/names-game.js`，对不上的列在标准错误里，手补进 `names.js`。游戏现在有 1031 德、1033 英、1036 法、1041 日、1042 韩、1049 俄、2052 简中、3082 西。游戏里的按钮、科技名用 `node tools/i18n/game-term.mjs out/locale <编号> <中文词>` 查。
3. 页面上的字：先定一张用词表（照 `ja/glossary.md`），照英文那几份词典逐份翻，每份用 `node tools/i18n/check-dict.mjs en/<文件> <语言>/<文件>` 自检（键、顺序、占位符一样；日文加 `--ja` 查汉字，不用汉字的语言加 `--latin`）。几份可以分给几个人同时翻；还没登记时 `try.mjs --lang <语言>` 用文件夹里已有的几份试翻。
4. 登记：`langs.js` 的 `PACKS`；`web/site.js` 的 `LANGS`；页面开头定语言那段脚本的 `LANGS` 和 `HINT`（抄 `meta.hint`；`web/index.template.html`、`web/calc/index.html`）；语言菜单上的叫法（`web/src/app.js` 的 `NAMES`、`web/calc/calc.js` 的 `LANG_NAMES`）。`test/site.test.js` 查这几处一致。
5. 网站入口的简介、常见问题和网页标题：照 `web/faq-ja.js` 写一份 `web/faq-<语言>.js`（`ABOUT_<语言>`、`SITE_<语言>`），在 `web/faq.js` 末尾的 `MORE` 接上。
6. 蓝图里全息信标的字：`<语言>/beacon.js`（键同 `en/beacon.js`）。
7. 字体：汉字的语言（日文、繁体）要换字体，不然汉字照简中字体的字形画；谚文同理。照 `html[lang="ja"]`、`html[lang="ko"]` 那几行（`web/index.template.html`、`web/calc/index.html`）。
8. 发布副本的 `web/build.js` 照 `tools/build-web.js`：入口、计算器都照 `LANGS` 循环，新语言不用改；语言包（`genLangEntry`）那段要跟上。

生成器的页面只带自己那种语言的语言包（2026/12/06 起）：中文页 1.25 MB（压缩后 428 KB），英文页多 0.2 MB、日文页多 0.3 MB；以前全部语言都打进每一页，加日文时已经到 1.85 MB。
