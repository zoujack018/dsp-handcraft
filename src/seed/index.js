// 种子查找器的生成部分：不依赖别的包，Node 和浏览器都能用。
// createGalaxy 算整个星区（不含地形）；createStars 只算恒星（搜索时先过滤）；createBirthSystem 只算出生星系（最便宜）。
// 除矿点组数（veinSpots，估算）外，结果按游戏 0.10.35 的代码逐位复刻。
export { createGalaxy, createStars, createBirthSystem, createSystemReader, DEFAULT_DARK_FOG } from './galaxy.js';
export { DotNet35Random } from './random.js';
export { GAME_DATA, prepareData } from './data.js';
export { STAR_TYPES, SPECTR } from './stars.js';
export { VEIN_NAMES, RARE_VEINS } from './veins.js';
export { starKind, starKindName, nearestStar, starsWithin, nearestRare, planetHasRare, themeName, veinName, itemName } from './query.js';
