// 站里各页的地址，和新旧两版之间的链接（docs/frontend.md 第四节）。
// 打开网站先看旧版（用户 12/23）：旧版在网站根目录，新版整套在 /new/ 下面，里面的路径和旧版一样。
// 两版共用根目录的引擎（engine/、dsp-engine.wasm）、截图（img/）和网站图标，这几样不加 /new
export const NEW_ROOT = '/new';

/** 从网站根目录算起的一页（/en/calc/）在新版里的地址 */
export const newUrl = (path) => `${NEW_ROOT}${path}`;

/** 每个工具在语言入口下的路径（中文入口在根目录，外语是 /en/ 这样） */
export const TOOL_PATH = { calc: 'calc/', gen: '', viewer: 'viewer/', seed: 'seed/', tips: 'tips/' };

/** 游戏资料只有这几个入口（同 web/site.js 的 TIPS_LANGS，测试对着查），别的语言去英文那页，同旧版 */
const TIPS_DIRS = ['', 'zh-hant', 'en'];

/** 这一页的地址；lang 是语言入口的目录名（中文空着） */
export const toolHref = (tool, lang = '') => {
  const dir = tool === 'tips' && !TIPS_DIRS.includes(lang) ? 'en' : lang;
  return newUrl(`/${dir ? `${dir}/` : ''}${TOOL_PATH[tool] ?? ''}`);
};

/** 同一个工具旧版的地址（去掉开头的 /new）；search 是现在地址里的 ?s=… 这类，原样带过去（旧版本来就认分享短码）；path 是工具里的某一页（游戏资料的一章，两版地址一样） */
export const oldHref = (tool, { lang = '', search = '', path = toolHref(tool, lang) } = {}) => `${path.startsWith(`${NEW_ROOT}/`) ? path.slice(NEW_ROOT.length) : path}${search}`;
