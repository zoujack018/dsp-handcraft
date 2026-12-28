// 引擎里只在某几种模式用到的几块代码：消耗页阵列（parts/launch.js）、分馏塔阵列（parts/fractionate.js）、一塔一物（parts/tower.js）、
// 无带（parts/beltless.js）、跨线图（parts/cross.js）、大图（parts/big.js）、全球拼图（parts/globe.js），前四块加起来约占后台线程代码的三分之一。后台线程照 part('launch').ejectorArray(...) 取，取的时候才要这块代码。
// 这一份是全带上的：命令行、测试、考卷、DSQ 和嵌进别的网站的单文件版都用它，取哪块都马上有。
// 网站上的打包（web/engine-build.js）把这个文件换成 parts-lazy.js：每块拆成 engine/ 下一个文件，页面空闲时或第一次取时才下载，
// 首页因此小三成（为什么拆、量的数见 docs/decisions.md）。
import * as launch from './parts/launch.js';
import * as fractionate from './parts/fractionate.js';
import * as tower from './parts/tower.js';
import * as beltless from './parts/beltless.js';
import * as cross from './parts/cross.js';
import * as big from './parts/big.js';
import * as globe from './parts/globe.js';

const PARTS = { launch, fractionate, tower, beltless, cross, big, globe };
/** 取一块：{ 函数名: 函数 } */
export const part = (name) => PARTS[name];
/** 网站根目录在哪（页面 init 时给）、预先下载：全带上的用不着 */
export const setPartsBase = () => {};
export const prefetchParts = () => {};
