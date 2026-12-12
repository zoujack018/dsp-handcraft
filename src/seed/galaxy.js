// 星区：UniverseGen.CreateGalaxy 的便宜部分（恒星、行星、主题、气体、矿点组数估算、黑雾巢穴数），不含地形。
import { DotNet35Random } from './random.js';
import { f, ceilToInt, roundEven } from './mathf.js';
import { GAME_DATA } from './data.js';
import { generatePositions, createStar, createBirthStar, STAR_TYPES, SPECTR, MAIN, GIANT, WHITE_DWARF, NEUTRON, BLACK_HOLE, SP_M, SP_O, SP_X } from './stars.js';
import { createStarPlanets, TIDAL_LOCKED, TIDAL_LOCKED_2, TIDAL_LOCKED_4, LAY_SIDE, CLOCKWISE, MULTI_SATELLITES } from './planets.js';
import { veinSpots } from './veins.js';
import { randomStarName, LCID_EN, LCID_ZH } from './names.js';

/** 黑雾默认设置（CombatSettings.SetDefault）；peace 为和平模式（不建巢穴） */
export const DEFAULT_DARK_FOG = { peace: false, maxDensity: 1, initialColonize: 1 };

function normalize(opts) {
  const seed = Number(opts.seed);
  if (!Number.isInteger(seed) || seed < 0 || seed > 99999999) throw new Error(`种子要在 0–99999999 之间：${opts.seed}`);
  const starCount = opts.starCount ?? 64;
  if (!Number.isInteger(starCount) || starCount < 1 || starCount > 80) throw new Error(`恒星数要在 1–80 之间（游戏里 32–64）：${opts.starCount}`);
  const resourceMultiplier = opts.resourceMultiplier ?? 1;
  const darkFog = { ...DEFAULT_DARK_FOG, ...(opts.darkFog ?? {}) };
  return { seed, starCount, resourceMultiplier, darkFog };
}

// GameDesc.isRareResource：资源倍率 ≤ 0.1（「极少」）时气体产率 ×0.8
const gasCoefOf = (multiplier) => (f(multiplier) <= f(0.1001) ? f(0.8) : 1);

/**
 * 只算恒星（位置、类型、光谱、光度、资源系数、巢穴数，可选星名），不建行星。搜索时先用它过滤。
 * 返回 { seed, starCount, stars }，stars 里没有 planets。
 */
export function createStars(opts) {
  const o = normalize(opts);
  const r = new DotNet35Random(o.seed);
  const poses = generatePositions(r.next(), o.starCount);
  const n = poses.length; // 漫步凑不够点时比要的少（游戏同样处理）
  const stars = new Array(n);
  if (n <= 0) return { ...o, starCount: 0, stars: [] };
  const n1 = f(r.nextDouble());
  const n2 = f(r.nextDouble());
  const n3 = f(r.nextDouble());
  const n4 = f(r.nextDouble());
  const holes = ceilToInt(f(0.01) * n + n1 * f(0.3));
  const neutrons = ceilToInt(f(0.01) * n + n2 * f(0.3));
  const dwarfs = ceilToInt(f(0.016) * n + n3 * f(0.4));
  const giants = ceilToInt(f(0.013) * n + n4 * f(1.4));
  const num9 = n - holes;
  const num10 = num9 - neutrons;
  const num11 = num10 - dwarfs;
  const num12 = Math.trunc((num11 - 1) / giants);
  const num13 = Math.trunc(num12 / 2);
  const usedEn = new Set();
  const usedZh = new Set();
  for (let i = 0; i < n; i++) {
    const seed = r.next();
    let s;
    if (i === 0) {
      s = createBirthStar(n, seed, o.darkFog);
    } else {
      let needSpectr = SP_X;
      if (i === 3) needSpectr = SP_M;
      else if (i === num11 - 1) needSpectr = SP_O;
      let needType = MAIN;
      if (i % num12 === num13) needType = GIANT;
      if (i >= num9) needType = BLACK_HOLE;
      else if (i >= num10) needType = NEUTRON;
      else if (i >= num11) needType = WHITE_DWARF;
      s = createStar(i, n, poses[i], seed, needType, needSpectr, o.darkFog);
    }
    s.distance = Math.sqrt(s.position[0] * s.position[0] + s.position[1] * s.position[1] + s.position[2] * s.position[2]);
    // 显示的巢穴数：和平模式没有；游戏只给前 100 颗星建初始巢穴
    s.hives = o.darkFog.peace || i >= 100 ? 0 : s.initialHiveCount;
    s.dysonLumino = f(roundEven(f(f(Math.pow(s.luminosity, 0.33000001311302185)) * 1000)) / 1000);
    s.typeName = STAR_TYPES[s.type];
    s.spectrName = SPECTR[s.spectr];
    if (opts.names !== false) {
      s.nameEn = randomStarName(s.nameSeed, LCID_EN, s.type, usedEn);
      s.nameZh = randomStarName(s.nameSeed, LCID_ZH, s.type, usedZh);
      usedEn.add(s.nameEn);
      usedZh.add(s.nameZh);
    }
    delete s.starCount;
    stars[i] = s;
  }
  return { ...o, starCount: n, special: { blackHoles: holes, neutronStars: neutrons, whiteDwarfs: dwarfs, giants }, stars };
}

function finishPlanets(planets, stars, birthPlanetId, data, withVeins) {
  for (const p of planets) {
    p.tidalLock = p.singularity & TIDAL_LOCKED ? '1:1' : p.singularity & TIDAL_LOCKED_2 ? '1:2' : p.singularity & TIDAL_LOCKED_4 ? '1:4' : null;
    p.laySide = !!(p.singularity & LAY_SIDE);
    p.reverseRotation = !!(p.singularity & CLOCKWISE);
    p.multipleSatellites = !!(p.singularity & MULTI_SATELLITES);
    p.birth = p.id === birthPlanetId;
    if (withVeins) p.veinSpots = veinSpots(p, stars[p.star], data);
  }
}

function findBirthPlanet(star, data) {
  // 出生星球：0 号星里第一个主题是 Birth 的行星
  for (const p of star?.planets ?? []) if (data.themes.get(p.theme)?.distribute === 1) return p.id;
  return 0;
}

/**
 * 只算出生星系（出生恒星和它的 4 个天体）。出生恒星的种子是主随机数的第 6 个数，和恒星数无关，
 * 它的行星也不受别的星影响，所以比整个星区便宜得多。opts：{ seed, darkFog, names, veins, data }
 */
export function createBirthSystem(opts) {
  const data = opts.data ?? GAME_DATA;
  const o = normalize({ ...opts, starCount: 64 });
  const r = new DotNet35Random(o.seed);
  r.next(); // 位置种子
  for (let k = 0; k < 4; k++) r.nextDouble();
  const s = createBirthStar(64, r.next(), o.darkFog);
  delete s.starCount;
  s.distance = 0;
  s.hives = o.darkFog.peace ? 0 : s.initialHiveCount;
  s.typeName = STAR_TYPES[s.type];
  s.spectrName = SPECTR[s.spectr];
  if (opts.names !== false) {
    s.nameEn = randomStarName(s.nameSeed, LCID_EN, s.type, new Set());
    s.nameZh = randomStarName(s.nameSeed, LCID_ZH, s.type, new Set());
  }
  const ctx = { starCount: 64, habitableCount: 0, gasCoef: gasCoefOf(o.resourceMultiplier), data };
  const planets = createStarPlanets(s, ctx);
  const birthPlanetId = findBirthPlanet(s, data);
  finishPlanets(planets, [s], birthPlanetId, data, opts.veins !== false);
  return { seed: o.seed, star: s, birthPlanetId };
}

/**
 * 搜索用的按需星系读取器，复用 createStars 的结果。行星主题依赖前面星系的宜居行星数，
 * 所以必须按恒星编号生成到目标星；不能按距离跳过中间星系。矿点彼此独立，可用 veins(s)
 * 只算查询范围内的矿。已经读过的星系直接复用；不生成目标编号之后的行星。
 */
export function createSystemReader(g, opts = {}) {
  const data = opts.data ?? GAME_DATA;
  const ctx = { starCount: g.starCount, habitableCount: 0, gasCoef: gasCoefOf(g.resourceMultiplier), data };
  let next = 0;
  let birthPlanetId = 0;
  return (index) => {
    while (next <= index && next < g.stars.length) {
      const s = g.stars[next++];
      const planets = createStarPlanets(s, ctx);
      if (s.index === 0) birthPlanetId = findBirthPlanet(s, data);
      const withVeins = typeof opts.veins === 'function' ? opts.veins(s) : opts.veins !== false;
      finishPlanets(planets, g.stars, birthPlanetId, data, withVeins);
    }
    return g.stars[index];
  };
}

/**
 * 整个星区（不含地形）。opts：{ seed, starCount=64, resourceMultiplier=1, darkFog={peace,maxDensity,initialColonize}, names=true, veins=true, data }
 * 除了 veinSpots（矿点组数，估算），其余字段按游戏代码逐位复刻。
 */
export function createGalaxy(opts) {
  const data = opts.data ?? GAME_DATA;
  const g = createStars(opts);
  const ctx = { starCount: g.starCount, habitableCount: 0, gasCoef: gasCoefOf(g.resourceMultiplier), data };
  const planets = [];
  for (const s of g.stars) {
    for (const p of createStarPlanets(s, ctx)) planets.push(p);
  }
  const birthPlanetId = findBirthPlanet(g.stars[0], data);
  finishPlanets(planets, g.stars, birthPlanetId, data, opts.veins !== false);
  return { ...g, gameVersion: data.version, habitableCount: ctx.habitableCount, birthPlanetId, veinsEstimated: true };
}
