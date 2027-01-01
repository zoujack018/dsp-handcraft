// 站里各页的地址，和新旧两版之间的链接（docs/frontend.md 第四节）。
// 新版是网站默认打开的界面（用户 12/25：「这个上线之后就为默认的网页打开的界面了，然后老的界面就在右上角切换…老的就放在一个单独的文件夹」）：
// 新版在网站根目录，旧版（4.6.4 那套界面）整套在 /ov/ 下面，里面的路径和新版一样（/ov/en/calc/）；5.0.0 时它在 /old/ 下面，那些地址跳到 /ov/ 同一页（网站的 404.html 跳，tools/old-switch.mjs 的 notFoundPage）。12/25 以前新版在 /new/ 下面，那些地址跳到根目录同一页（tools/build-next.mjs 出跳转页）。
// 两版共用根目录的引擎（engine/、dsp-engine.wasm）、截图（img/）和网站图标；旧版页面用相对地址，/ov/ 里另有一份
/* global NX_DSQ */
/** 打给 DSQ 的那份（tools/build-dsq.mjs 填 NX_DSQ）：三个工具同在 dsqnew/ 下，种子查找器和游戏资料去 dspbp.com */
export const DSQ = typeof NX_DSQ !== 'undefined' && NX_DSQ;
/** DSQ 那份生成器、预览器底下写的一句（计算器的写在 web/dsq/foot.html） */
export const DSQ_NOTE = '本页匿名记录打开、生成、复制、出错等使用情况，发给 dspbp.com 用来改进。不收集个人信息，不记 IP。';
const DSQ_HREF = { calc: 'index.html', gen: 'generator.html', viewer: 'viewer.html', seed: 'https://dspbp.com/seed/', tips: 'https://dspbp.com/tips/' };
export const NEW_ROOT = '';
export const OLD_ROOT = '/ov';
/** 5.0.0 时旧版的前缀（用户 12/25「不要写 /old，写 /ov」）：文件夹 5.1 起没有了，老地址跳到 /ov/ 同一页 */
export const LEGACY_OLD_ROOT = '/old';
/** 12/25 以前新版的前缀：文件夹 5.1 起没有了，老地址跳到根目录同一页 */
export const LEGACY_NEW_ROOT = '/new';

/** 从网站根目录算起的一页（/en/calc/）在新版里的地址 */
export const newUrl = (path) => `${NEW_ROOT}${path}`;

/** 每个工具在语言入口下的路径（中文入口在根目录，外语是 /en/ 这样） */
export const TOOL_PATH = { calc: 'calc/', gen: '', sphere: 'sphere/', viewer: 'viewer/', seed: 'seed/', tips: 'tips/' };

/** 游戏资料只有这几个入口（同 web/site.js 的 TIPS_LANGS，测试对着查），别的语言去英文那页，同旧版 */
const TIPS_DIRS = ['', 'zh-hant', 'en'];

/** 这一页的地址；lang 是语言入口的目录名（中文空着） */
export const toolHref = (tool, lang = '') => {
  if (DSQ) return DSQ_HREF[tool];
  const dir = tool === 'tips' && !TIPS_DIRS.includes(lang) ? 'en' : lang;
  return newUrl(`/${dir ? `${dir}/` : ''}${TOOL_PATH[tool] ?? ''}`);
};

/** 同一个工具旧版的地址（前面加 /ov）；戴森球生成器没有旧版，去旧版的蓝图生成器；search 是现在地址里的 ?s=… 这类，原样带过去（旧版本来就认分享短码）；path 是工具里的某一页（游戏资料的一章，两版地址一样） */
export const oldHref = (tool, { lang = '', search = '', path = toolHref(tool === 'sphere' ? 'gen' : tool, lang) } = {}) => {
  const p = path.startsWith(`${LEGACY_NEW_ROOT}/`) ? path.slice(LEGACY_NEW_ROOT.length) : path;
  return `${p.startsWith(`${OLD_ROOT}/`) ? '' : OLD_ROOT}${p}${search}`;
};
