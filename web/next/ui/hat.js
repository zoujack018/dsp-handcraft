// 顶栏上的两样圣诞东西：站标的帽子、「圣诞」按钮的礼物。单独一个文件：顶栏每页都有，不把整套装饰带进首屏
import { raw } from './html.js';

/** 顶栏站标上的小帽子（ui/xmas/hat.webp；过了季节、种子查找器不显示，xmas.css） */
export const logoHat = () => raw('<i class="xm xm-logohat" aria-hidden="true"></i>');
/** 顶栏「圣诞」按钮的礼物：16 格，开着是红盒子白丝带。旧版页面上同一个按钮是线框的（tools/old-switch.mjs） */
export const giftIcon = () => raw('<svg class="nx-gift" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path class="b" d="M2 8H14V15H2Z"/><path class="l" d="M1 5H15V8H1Z"/><path class="t" d="M7 5H9V15H7Z"/><path class="k" d="M8 4.500C7.500 2.200 6.200 1 4.800 1C3.300 1 2.900 2.500 3.900 3.500C4.800 4.300 6.400 4.500 8 4.500C9.600 4.500 11.200 4.300 12.100 3.500C13.100 2.500 12.700 1 11.200 1C9.800 1 8.500 2.200 8 4.500Z"/></svg>');
