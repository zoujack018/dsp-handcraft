# 页面的多语言

页面代码只写中文（源语言）。别的语言是页面搭好以后整页翻过去的：每种语言一个文件夹，词典的键是中文原文，值是这种语言。

翻不全的字（新加的、改过的、词典里没有的）在那种语言的页面上整段照旧显示中文，当占位。所以开发时只管中文：不用同时写英文，`npm test` 也不会因为缺翻译报错（只打一行「还有几条没翻」）。翻译隔一阵集中补一次。

## 文件

- `core.js` 翻法：整句查词典 → 句式（带 `{0}` 的）→ 按标点拆开各自翻 → 把认识的词换掉；哪一截都不认识就整段出原文。
- `page.js` 整页翻，之后跟着页面的改动翻。
- `langs.js` 登记有哪几种语言；`index.js` 是生成器的入口（登记的语言都打进页面），`calc-start.js` 是计算器的（`tools/build-web.js` 的 `calcLangEntry` 每种语言打一份 `calc-语言.js` 放在计算器旁边）。
- `ja/` 日文：结构同英文；物品名的官方译名在 `names-game.js`（`tools/i18n/game-names.mjs` 生成，别手改），手补的在 `names.js`；用词表 `glossary.md`。
- `en/` 英文：`index.js` 定两页各用哪几份词典、谁盖谁；`names.js` 物品、建筑、配方名（照游戏的官方英文名），`template.js`、`app.js`、`engine1.js`、`engine2.js` 是生成器页面和规划器的话，`extra.js` 是补遗（盖在前面几份上面，生成器新补的写这里），`calc.js` 是计算器的。`extra.js`、`calc.js` 末尾的 `scoped` 是只在页面某一块里才这么翻的（顶上按钮写短名之类）。

## 补翻译

1. `node tools/i18n/status.mjs`：每种语言还有哪些字没翻、在源码哪一行、补进哪个文件；改过的字顺带给出词典里最像的旧条目和旧译文。`--json` 出机器读的清单。
2. 补进 `<语言>/extra.js`（生成器）或 `<语言>/calc.js`（计算器）。带 `{0}`、`{1}` 的是句式，占位符照搬，语序随这种语言。
3. `echo '中文' | node tools/i18n/try.mjs --lang en` 试翻（`--calc` 用计算器那份）；`node --test test/i18n.test.js` 查词典的毛病（占位符不在键里、拉丁字母的语言值里有中文、日文值里混进简体字）。日文照 `ja/glossary.md` 的用词。
4. `npm run build:web` 重建网页。

只进控制台、不上页面的字记在 `tools/i18n/status.mjs` 的 CONSOLE_ONLY，不算没翻。

## 加一种语言（日文就是照这个加的）

1. 照 `ja/` 建一个文件夹，`index.js` 给 `meta`（`name` 这种语言自己的叫法，`html` 写进 `<html lang>` 的，`game` 游戏 Locale 目录的编号，`style` 译文怎么收拾：词间有空格的写 `latin`，日文写 `ja`，繁体写 `cjk`）和 `generator`、`calc` 两页的词典。
2. 物品、建筑、配方名照游戏的官方译名：把游戏目录的 `Locale` 拷到 `out/locale/`，`node tools/i18n/game-names.mjs out/locale <编号> --prefix '[无中生有]=…' > <语言>/names-game.js`，对不上的列在标准错误里，手补进 `names.js`。游戏现在有 1031 德、1033 英、1036 法、1041 日、1042 韩、1049 俄、2052 简中、3082 西。游戏里的按钮、科技名用 `node tools/i18n/game-term.mjs out/locale <编号> <中文词>` 查。
3. 页面上的字：先定一张用词表（照 `ja/glossary.md`），照英文那几份词典逐份翻，每份用 `node tools/i18n/check-dict.mjs en/<文件> <语言>/<文件>` 自检（键、顺序、占位符一样；日文加 `--ja` 查汉字）。几份可以分给几个人同时翻。
4. 登记：`langs.js` 的三张表；`web/site.js` 的 `LANGS`、`GEN`、`CALC`；页面开头定语言那段脚本的 `LANGS`（`web/index.template.html`、`web/calc/index.html`，`test/site.test.js` 查这三处一致）和没有中文的浏览器看到的那条提示（同一段里的 `HINT`）；语言菜单上的叫法（`web/src/app.js` 的 `NAMES`、`web/calc/calc.js` 的 `LANG_NAMES`）。
5. 网站入口的简介、常见问题、游戏机制页和网页标题：照 `web/faq-ja.js` 写一份 `web/faq-<语言>.js`，在 `web/faq.js` 末尾接上，`web/site.js` 引它的标题和简介。
6. 蓝图里全息信标的字：`web/src/beacon.js` 的 `WORDS` 和 `NAMES`。
7. 汉字的语言（日文、繁体）要换字体，不然汉字照简中字体的字形画：照 `html[lang="ja"]` 那几行（`web/index.template.html`、`web/calc/index.html`）。
8. 发布副本的 `web/build.js` 照 `tools/build-web.js` 多出这种语言的入口（`<语言>/`、`<语言>/calc/`、`<语言>/tips/`）和 `calc/calc-<语言>.js`。

生成器把登记的语言都打进页面里：加日文时页面从 1.51 MB 变成 1.85 MB，压缩后（网站实际传的）从 489 KB 变成 549 KB；语言多了要不要改成按需载入，到时候量页面大小再定。
