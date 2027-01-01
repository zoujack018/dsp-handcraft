// 两张圆图拼成一颗球：网页裁图（web/next/tools/sphere/crop.js）和画到球上（art.js）共用的尺寸
/** 圆的边正好是半个球的边。边外面多带这么多度，接缝处两张图叠着渐变要用 */
export const BLEED = 30;
/** 离正中 d 度的地方画在离圆心多远（圆的半径是 1）。等面积摊平：正中不放得太大，边上也不拉得太长 */
export const disc = (d) => Math.SQRT2 * Math.sin((d * Math.PI) / 360);
/** 裁好的圆图：圆半径几个像素、连带外面那一截的方图多大 */
export const RADIUS = 160, SIDE = 2 * Math.ceil(RADIUS * disc(90 + BLEED));
/** 绕一圈的长图：一度几个像素，左右各多带 BLEED 度 */
export const DOT = 2, LONG = (360 + 2 * BLEED) * DOT, TALL = 180 * DOT;
/** 腰带半宽几度：接缝那根滑杆两种用法 */
export const beltHalf = (seam) => Math.max(4, seam * 0.7);
