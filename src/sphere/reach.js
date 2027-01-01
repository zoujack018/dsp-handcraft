// 滑杆的范围：网页（parts.js）和后台都用。只引 vec.js，别引作品：网页那边会跟着把几百种作品再下一遍（test/sphere-page-size.test.js 守着）
import { dot, turn } from './vec.js';

/** 最外一层能拖到多大（米） */
export const SIZE = [4000, 60000], STEP = 100;
/** 转速差拉到两头：0 是出来时的样子，往左（负的）隔层反转，往右同向，拉得越远层和层隔得越开 */
export const GAP = [-100, 100], NOTCH = 5;
export const upOf = (l) => turn(l.rot ?? [0, 0, 0, 1], [0, 1, 0]);
/** 这些层里有没有朝两边转的 */
export const opposed = (layers) => layers.some((l) => dot(upOf(l), upOf(layers[0])) < -1e-9);
