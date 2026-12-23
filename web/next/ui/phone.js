// 手机版的底栏（样图 8、19）：两页（左右两格，上面一道粗线是现在这页，下面一行小字写这页现在的样子）和最右一格橙色的下一步。
// 宽屏上藏着（phone.css 那段在 shell.css）；页写在 body 的 data-ph，哪块属于哪页由各页自己的样式说
import { html } from './html.js';

/** pages：[[页, 名字, 小字]]，on 是现在这页；hot：{ title, act, sub } 最右那格（橙色） */
export const phoneBar = ({ pages, on, hot }) => html`<nav class="nx-phbar" aria-label="页面">${pages.map(([k, t, sub]) => html`<button class="nx-phtab${k === on ? ' on' : ''}" type="button" data-act="ph" data-v="${k}" aria-current="${k === on ? 'true' : 'false'}"><b class="bl">${t}</b><small class="bl">${sub}</small></button>`)}${hot ? html`<button class="nx-phhot" type="button" data-act="${hot.act}"${hot.off ? html` disabled` : ''}><b class="bl">${hot.title}</b>${hot.sub ? html`<small class="bl">${hot.sub}</small>` : ''}</button>` : ''}</nav>`;

/** 手机上吗（640 宽以下，同 shell.css） */
export const phone = () => matchMedia('(max-width: 640px)').matches;

// 两侧各 288，四格读数各留 144。只给生成器和预览器用，选物窗仍按 phone() 排。
export const blueprintScreen = () => matchMedia('(width < 1152px)');
