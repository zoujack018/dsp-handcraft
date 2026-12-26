// 图的形状：多瘦长算细长。产线（plan/）和消耗页的阵列（launch/fuel.js）共用。

/** 细长：没设宽、长、长宽比上限时，长边超过短边这么多倍的图（plan/index.js 判达标、score.js 的细长硬罚分、初始行宽共用） */
export const LANKY_RATIO = 4;
/**
 * 小图不算细长：长边不超过这么多格的图，长边超过短边 4 倍也不算（用户 2026/12/09：小图强制不能细长很难受，小图细长有时候有帮助；
 * 门槛用长边不用面积，用户：「我感觉你会指定一个长度的」——长条烦人的是多长，按面积的话越细的条能越长）。
 * 小线排成一长条时分拣器多半只伸 1~2 格，低档分拣器靠这个才够快（硫酸 360 高速分拣器：方的 33×21 不可行，长条 54×9 可行）；
 * 64 格约一排 7 台化工厂；大线排成的长条（78×10、151×10 这种）照旧算细长
 */
export const LANKY_FREE_LONG = 64;
/** 细长：长边超过短边 LANKY_RATIO 倍，又长过 LANKY_FREE_LONG（有没有设宽、长、长宽比上限由调用方看） */
export const isLanky = (w, h) => Math.max(w, h) > Math.max(LANKY_RATIO * Math.min(w, h), LANKY_FREE_LONG);

const WIDE = 1.5; // 宽到长的这么多倍才算横着
const TALL = 2; // 竖的（长超过宽）再多算这么多倍：只算前一项时，竖着能省两个口的图（喷增产剂的铁块 2,700）有一半排成竖的
/** 要横着的图：这么宽、这么长的图不够横，差多少（0 够横，越竖越大）。搜索的代价、叠带挑哪张都按「占地 ×（1 + 这个数）」比大小 */
export const tallness = (width, height) => Math.max(0, 1 - width / (WIDE * height)) + TALL * Math.max(0, 1 - width / height);
