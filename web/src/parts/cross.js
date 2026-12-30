// 跨 46.8° 线的两区蓝图（src/plan/crossplan.js）和给它叠带（src/plan/fold/cross.js）：网页后台选「高纬度」、图太高时用，见 web/src/parts.js
export { crossSeam, seamProbe } from '../../../src/emit/check.js';
export { crowded } from '../../../src/plan/crossaim.js';
export { LINE_468 } from '../../../src/plan/crossline.js';
export { checkCross, planCross } from '../../../src/plan/crossplan.js';
export { crossStats, foldCross, layCross } from '../../../src/plan/fold/cross.js';
export { cutSeam, flatSeam } from '../../../src/plan/fold/seam.js';
