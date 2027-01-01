// 恒星给戴森球定的框：光度（发电乘它）、最小和最大半径、最里面那颗行星的轨道（离它 2200 米内不能放层）。照 DysonSphere.Init，和种子算出来的恒星对得上

/**
 * 常见恒星的中间值（1200 个种子里数的）。每颗星都有出入，要准的照种子取（starOf）。
 * 最里面那颗行星要么远得碍不着，要么挤在一小段里：母星系、M、K、G 型把那一小段整个让开（gap），最大半径也取小的，几乎哪颗星贴了都不挪位。
 * F 以上那一段太宽，全让开就剩不下多少地方，还用中间值
 */
export const STARS = [
  { id: 'birth', name: '母星系', luminosity: 1, min: 4000, max: 21500, planet: 16350, gap: 3250 },
  { id: 'M', name: 'M 型', luminosity: 0.861, min: 4000, max: 18400, planet: 13300, gap: 2800 },
  { id: 'K', name: 'K 型', luminosity: 0.935, min: 4000, max: 19300, planet: 14450, gap: 3100 },
  { id: 'G', name: 'G 型', luminosity: 1.001, min: 4000, max: 21300, planet: 16550, gap: 3750 },
  { id: 'F', name: 'F 型', luminosity: 1.071, min: 4000, max: 28600, planet: 23740 },
  { id: 'A', name: 'A 型', luminosity: 1.316, min: 4000, max: 45000, planet: 34299 },
  { id: 'B', name: 'B 型', luminosity: 1.652, min: 4300, max: 54500, planet: 41996 },
  { id: 'O', name: 'O 型', luminosity: 2.432, min: 7800, max: 73800, planet: 53098 },
  { id: 'redGiant', name: '红巨星', luminosity: 0.974, min: 18000, max: 63000, planet: 108086 },
  { id: 'blueGiant', name: '蓝巨星', luminosity: 2.083, min: 13100, max: 191300, planet: 325637 },
  { id: 'whiteDwarf', name: '白矮星', luminosity: 0.391, min: 4000, max: 35800, planet: 67991 },
  { id: 'neutronStar', name: '中子星', luminosity: 0.714, min: 4000, max: 76400, planet: 136626 },
  { id: 'blackHole', name: '黑洞', luminosity: 0.181, min: 6500, max: 57600, planet: 102999 },
];
/** 这些半径（层、戴森云的轨道都一样）哪种恒星放得下、不会被游戏挪动：母星系放得下就是母星系，不然照大一点的星 */
export const holder = (radii) => { const list = ['birth', 'A', 'B', 'O', 'neutronStar'].map((id) => STARS.find((s) => s.id === id)); return list.find((s) => radii.every((r) => r >= s.min && r <= s.max && Math.abs(r - s.planet) >= (s.gap ?? 2200))) ?? list.at(-1); };
const f = Math.fround, hundreds = (x) => Math.round(f(x) / 100) * 100, GIANT = 1;
/** 种子算出来的一颗恒星（src/seed 的 createGalaxy）→ 戴森球的框 */
export function starOf(s) {
  let min = Math.max(4000, f(f(s.radius * 1200) * 1.5));
  if (s.type === GIANT) min = f(min * f(0.6));
  return { luminosity: s.dysonLumino, min: Math.ceil(f(min / 100)) * 100, max: hundreds(f(f(s.dysonRadius * 40000) * 2)), planet: s.planets?.[0] ? f(s.planets[0].orbitRadius * 40000) : null };
}
