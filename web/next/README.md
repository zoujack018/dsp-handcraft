# 新版前端（web/next/）

全站改版落进代码的新版界面。为什么这样分、新旧两版怎么并存，见 `docs/frontend.md`；样子的规矩见 `docs/redesign.md`。

只往下引，`test/next-layers.test.js` 拦着：

| 目录 | 放什么 | 能引 |
| --- | --- | --- |
| `lib/` | 不碰页面的逻辑：数字写法、各页地址和新旧版链接、分享 | `lib/` |
| `ui/` | 设计系统：`tokens.css`（颜色、字号、线、间距只写在这里）、基础样式、组件 | `ui/`、`lib/` |
| `gallery/` | 组件样张：用组件把量产计算器的样图原样拼一遍，量对齐用 | 自己、`ui/`、`lib/` |
| `tools/<工具>/` | 每个工具自己的页面：`viewer/`、`calc/`、`generator/`、`seed/`、`tips/`（游戏资料：目录、16 章、配方速度表） | 自己、`ui/`、`lib/` |

组件是「数据 → HTML 字符串」的纯函数（拼字用 `ui/html.js` 的 html 标签模板，插进去的字自动转义）。写进 `innerHTML` 一律过 `ui/html.js` 的 `inner()`：普通字符串会转义，自己拼的 HTML 用 html`` 或 `raw()` 标明。物品名、配方名、报错原文可能来自别人的链接和蓝图，不能套 `raw()`（12/23 审出过两处打开链接就执行脚本的，`test/next-safe.test.js` 拦着）。打包时在 Node 里先画好写进页面，页面里的 `main.js` 只接点击。

字的基线：`.bl` 把盒子底边裁到字母基线，所以样图里「基线在 y」直接写成「底边在 y」（`ui/base.css` 开头有说明）。

打包和看：

```bash
node tools/build-next.mjs
```

一个文件夹出好几页的（游戏资料）在 `tools/build-next.mjs` 的 `PAGES` 里写 `pages`：view.js 返回 `[{ out, fill, files }]`，同一个模板、同一份脚本和样式；view.js 还能给 `modules()`（页面 import 的 `nx:名字` 模块，如资料搜索的题目表）和 `assets()`（原样抄过去的图）。

输出在 `out/next/`（新版在网站根目录；`new/` 是跳回根目录的空页；旧版用 `node tools/old-switch.mjs --from <发布副本> --to out/next` 抄进 `old/`），要用网址打开（模块脚本在 file:// 下打不开）。本机 `.claude/launch.json` 的 `next` 挂在 5230 端口，样张在 `/gallery/`。
