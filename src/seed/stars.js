// 恒星：位置（UniverseGen.GenerateTempPoses / RandomPoses）和每颗星的属性（StarGen.CreateStar / CreateBirthStar / SetStarAge）。
// float 的写法见 mathf.js：中间值按 double，存进 float 时套 f()。
import { DotNet35Random } from './random.js';
import { f, pow, log, clamp, clamp01, lerp, fmin, roundToInt } from './mathf.js';

export const STAR_TYPES = ['MainSeqStar', 'GiantStar', 'WhiteDwarf', 'NeutronStar', 'BlackHole'];
export const SPECTR = ['M', 'K', 'G', 'F', 'A', 'B', 'O', 'X'];
export const MAIN = 0, GIANT = 1, WHITE_DWARF = 2, NEUTRON = 3, BLACK_HOLE = 4;
export const SP_M = 0, SP_O = 6, SP_X = 7;

/** 醉汉漫步生成 targetCount*4 个点，再从末尾往前删掉下标不是 4 的倍数的点。返回 [x,y,z] 数组（光年，double） */
export function generatePositions(seed, targetCount) {
  const iterCount = 4;
  const poses = randomPoses(seed, targetCount * iterCount, 2.0, 2.3, 3.5, 0.18);
  for (let i = poses.length - 1; i >= 0; i--) {
    if (i % iterCount !== 0) poses.splice(i, 1);
    if (poses.length <= targetCount) break;
  }
  return poses;
}

function randomPoses(seed, maxCount, minDist, minStepLen, maxStepLen, flatten) {
  const r = new DotNet35Random(seed);
  const num = r.nextDouble();
  const poses = [[0, 0, 0]];
  // 漫步时只检查 x/z 相邻格里的点，最后仍用原来的三维 double 距离判断。
  // 哈希冲突只会多查点，不会漏碰撞；随机数消耗、接受顺序和坐标完全不变。
  const heads = new Int32Array(1024).fill(-1);
  const next = new Int32Array(maxCount + 1);
  const bucket = (x, z) => (x + z * 37) & 1023;
  const insert = (i) => {
    const p = poses[i];
    const h = bucket(Math.floor(p[0] / minDist), Math.floor(p[2] / minDist));
    next[i] = heads[h];
    heads[h] = i;
  };
  insert(0);
  const collides = (x, y, z) => {
    const cx = Math.floor(x / minDist), cz = Math.floor(z / minDist);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
      for (let i = heads[bucket(gx, gz)]; i >= 0; i = next[i]) {
        const p = poses[i];
        const dx = x - p[0], dy = y - p[1], dz = z - p[2];
        if (dx * dx + dy * dy + dz * dz < minDist * minDist) return true;
      }
    }
    return false;
  };
  const drunk = [];
  const walkers = Math.trunc(num * (8 - 6) + 6);
  for (let i = 0; i < walkers; i++) {
    let tries = 0;
    while (tries++ < 256) {
      const x = r.nextDouble() * 2.0 - 1.0;
      const y = (r.nextDouble() * 2.0 - 1.0) * flatten;
      const z = r.nextDouble() * 2.0 - 1.0;
      let s = r.nextDouble();
      const d = x * x + y * y + z * z;
      if (d > 1.0 || d < 1e-8) continue;
      s = (s * (maxStepLen - minStepLen) + minDist) / Math.sqrt(d);
      const p = [x * s, y * s, z * s];
      if (!collides(p[0], p[1], p[2])) {
        drunk.push(p);
        poses.push(p);
        insert(poses.length - 1);
        if (poses.length < maxCount) break;
        return poses;
      }
    }
  }
  let rounds = 0;
  while (rounds++ < 256) {
    for (let j = 0; j < drunk.length; j++) {
      if (r.nextDouble() > 0.7) continue;
      let tries = 0;
      while (tries++ < 256) {
        const x = r.nextDouble() * 2.0 - 1.0;
        const y = (r.nextDouble() * 2.0 - 1.0) * flatten;
        const z = r.nextDouble() * 2.0 - 1.0;
        let s = r.nextDouble();
        const d = x * x + y * y + z * z;
        if (d > 1.0 || d < 1e-8) continue;
        s = (s * (maxStepLen - minStepLen) + minDist) / Math.sqrt(d);
        const o = drunk[j];
        const p = [o[0] + x * s, o[1] + y * s, o[2] + z * s];
        if (!collides(p[0], p[1], p[2])) {
          drunk[j] = p;
          poses.push(p);
          insert(poses.length - 1);
          if (poses.length < maxCount) break;
          return poses;
        }
      }
    }
  }
  return poses;
}

/** StarGen.RandNormal：Box-Muller，返回 float */
export function randNormal(avg, sd, r1, r2) {
  return f(f(avg) + f(sd) * f(Math.sqrt(-2.0 * Math.log(1.0 - r1)) * Math.sin(Math.PI * 2.0 * r2)));
}

function newStar(index, seed, starCount) {
  return {
    index,
    id: index + 1,
    seed,
    position: [0, 0, 0],
    level: 0,
    mass: 1,
    lifetime: 50,
    age: 0,
    type: MAIN,
    temperature: 8500,
    spectr: 0,
    classFactor: 0,
    color: 0,
    luminosity: 1,
    radius: 1,
    acdiskRadius: 0,
    habitableRadius: 1,
    lightBalanceRadius: 1,
    dysonRadius: 10,
    orbitScaler: 1,
    resourceCoef: 1,
    safetyFactor: 1,
    hivePatternLevel: 0,
    maxHiveCount: 0,
    initialHiveCount: 0,
    starCount,
  };
}

/** 温度、光谱、颜色、光度、半径、宜居带、轨道缩放（CreateStar 和 CreateBirthStar 共用的一段） */
function spectrum(s, num15, radiusMul, habitAdd) {
  s.temperature = f(Math.pow(num15, 0.56 + 0.14 / (Math.log10(num15 + 4) / Math.log10(5.0))) * 4450.0 + 1300.0);
  let c = Math.log10((s.temperature - 1300.0) / 4500.0) / Math.log10(2.6) - 0.5;
  if (c < 0.0) c *= 4.0;
  if (c > 2.0) c = 2.0;
  else if (c < -4.0) c = -4.0;
  const cf = f(c);
  s.spectr = roundToInt(cf + 4);
  s.color = clamp01((cf + 3.5) * f(0.2));
  s.classFactor = cf;
  s.luminosity = pow(num15, 0.7);
  s.radius = f(Math.pow(s.mass, 0.4) * radiusMul);
  s.acdiskRadius = 0;
  const num17 = f(cf + 2);
  s.habitableRadius = f(pow(1.7, num17) + f(habitAdd) * fmin(1, s.orbitScaler));
  s.lightBalanceRadius = pow(1.7, num17);
  s.orbitScaler = pow(1.35, num17);
  if (s.orbitScaler < 1) s.orbitScaler = lerp(s.orbitScaler, 1, 0.6);
}

function dyson(s) {
  s.dysonRadius = f(s.orbitScaler * f(0.28));
  const phys = f(s.radius * 1200); // physicsRadius
  if (s.dysonRadius * 40000.0 < phys * 1.5) s.dysonRadius = f((phys * 1.5) / 40000.0);
}

/** StarGen.SetStarAge：年龄 ≥ 1 变成黑洞 / 中子星 / 白矮星，≥ 0.96 变成巨星 */
export function setStarAge(s, age, rn, rt) {
  const num = f(rn * 0.1 + 0.95);
  const num2 = f(rt * 0.4 + 0.8);
  const num3 = f(rt * 9.0 + 1.0);
  s.age = age;
  if (age >= 1) {
    if (s.mass >= 18) {
      s.type = BLACK_HOLE;
      s.spectr = SP_X;
      s.mass = f(s.mass * (2.5 * num2));
      s.radius = f(s.radius * 1);
      s.acdiskRadius = f(s.radius * 5);
      s.temperature = 0;
      s.luminosity = f(s.luminosity * (f(0.001) * num));
      s.habitableRadius = 0;
      s.lightBalanceRadius = f(s.lightBalanceRadius * (f(0.4) * num));
      s.color = 1;
    } else if (s.mass >= 7) {
      s.type = NEUTRON;
      s.spectr = SP_X;
      s.mass = f(s.mass * (f(0.2) * num));
      s.radius = f(s.radius * f(0.15));
      s.acdiskRadius = f(s.radius * 9);
      s.temperature = f(num3 * 10000000);
      s.luminosity = f(s.luminosity * (f(0.1) * num));
      s.habitableRadius = 0;
      s.lightBalanceRadius = f(s.lightBalanceRadius * (3 * num));
      s.orbitScaler = f(s.orbitScaler * (1.5 * num));
      s.color = 1;
    } else {
      s.type = WHITE_DWARF;
      s.spectr = SP_X;
      s.mass = f(s.mass * (f(0.2) * num));
      s.radius = f(s.radius * f(0.2));
      s.acdiskRadius = 0;
      s.temperature = f(num2 * 150000);
      s.luminosity = f(s.luminosity * (f(0.04) * num2));
      s.habitableRadius = f(s.habitableRadius * (f(0.15) * num2));
      s.lightBalanceRadius = f(s.lightBalanceRadius * (f(0.2) * num));
      s.color = f(0.7);
    }
  } else if (age >= f(0.96)) {
    let num4 = f(Math.pow(5.0, Math.abs(Math.log10(s.mass) - 0.7)) * 5.0);
    if (num4 > 10) num4 = f((log(num4 * f(0.1)) + 1) * 10);
    const num5 = f(1 - pow(s.age, 30) * 0.5);
    s.type = GIANT;
    s.mass = f(num5 * s.mass);
    s.radius = f(num4 * num2);
    s.acdiskRadius = 0;
    s.temperature = f(num5 * s.temperature);
    s.luminosity = f(f(1.6) * s.luminosity);
    s.habitableRadius = f(9 * s.habitableRadius);
    s.lightBalanceRadius = f(3 * s.habitableRadius);
    s.orbitScaler = f(f(3.3) * s.orbitScaler);
  }
}

/**
 * 黑雾巢穴数（CreateStar 末尾）。df：{ maxDensity, initialColonize }，游戏默认都是 1。
 * r3：这颗星的第三个随机数（只给黑雾用）；num10：它的第一个 NextDouble；dist：到出生点的距离（float）。
 */
function hives(s, df, r3, num10, dist) {
  let num18 = pow(s.color, 1.3);
  let num19 = clamp((dist - 2) / 20, 0, 2.5);
  if (num19 > 1) {
    num19 = f(log(num19) + 1);
    num19 = f(log(num19) + 1);
  }
  num19 = f(num19 / f(1.4));
  if (s.type === BLACK_HOLE) num18 = 5;
  else if (s.type === NEUTRON) num18 = f(1.7);
  else if (s.type === WHITE_DWARF) num18 = f(1.2);
  else if (s.type === GIANT) num18 = num18 > f(0.6) ? num18 : f(0.6);
  else if (s.spectr === SP_O) num18 = f(num18 + f(0.05));
  num18 = f(num18 * f(0.9));
  num18 = f(num18 + f(0.07));
  const num20 = clamp01(1 - pow(num18, 0.73) * pow(num19, 0.27) + f(num10) * f(0.08) - f(0.04));
  s.hivePatternLevel = num20 >= f(0.7) ? 0 : num20 >= f(0.3) ? 1 : 2;
  s.safetyFactor = num20;
  const num21 = r3.nextRange(0, 1000);
  const epic = s.type === NEUTRON || s.type === BLACK_HOLE ? 2 : 1;
  const maxDensity = f(df.maxDensity);
  s.maxHiveCount = Math.trunc(Math.trunc(maxDensity * epic * 1000 + num21 + 0.5) / 1000);
  const ic = f(df.initialColonize);
  if (ic < f(0.015)) {
    s.initialHiveCount = 0;
  } else {
    const max = s.maxHiveCount;
    const num23 = pow(clamp01(s.safetyFactor * f(1.05) - f(0.15)), 0.82);
    let num24 = f(clamp01(1 - num23 - (max - 1) * f(0.05)) * (f(1.1) - max * f(0.1)));
    num24 = ic <= 1 ? f(num24 * ic) : lerp(num24, 1 + (ic - 1) * f(0.2), (ic - 1) * f(0.5));
    if (s.type === GIANT) num24 = f(num24 * f(1.2));
    else if (s.type === WHITE_DWARF) num24 = f(num24 * f(1.4));
    else if (s.type === NEUTRON) num24 = f(num24 * f(1.6));
    else if (s.type === BLACK_HOLE) num24 = f(num24 * f(1.8));
    else if (s.spectr === SP_O) num24 = f(num24 * f(1.1));
    let num25 = f(num24 * max);
    if (num25 > max + f(0.75)) num25 = f(max + f(0.75));
    let sd = f(0.5);
    if (num25 <= 0.01) sd = 0;
    else if (num25 < 1) sd = f(f(Math.sqrt(num25)) * f(0.29) + f(0.21));
    else if (num25 > 1) sd = f(f(0.3) + f(0.2) * num25);
    let n = 64;
    do {
      const a = r3.nextDouble();
      const b = r3.nextDouble();
      s.initialHiveCount = Math.trunc(randNormal(num25, sd, a, b) + 0.5);
    } while (n-- > 0 && (s.initialHiveCount < 0 || s.initialHiveCount > max));
    if (s.initialHiveCount < 0) s.initialHiveCount = 0;
    else if (s.initialHiveCount > max) s.initialHiveCount = max;
  }
  if (s.type === BLACK_HOLE) {
    const num27 = Math.trunc(Math.trunc(maxDensity * 1000 + num21 + 0.5) / 1000);
    if (s.initialHiveCount < num27) s.initialHiveCount = num27;
    if (s.initialHiveCount < 1) s.initialHiveCount = 1;
  }
}

/** StarGen.CreateStar。needType：0 主序 1 巨星 2 白矮星 3 中子星 4 黑洞；needSpectr：0 强制 M，6 强制 O，7 不限 */
export function createStar(index, starCount, pos, seed, needType, needSpectr, df) {
  const s = newStar(index, seed, starCount);
  s.level = starCount > 1 ? f(index / (starCount - 1)) : 0;
  const r = new DotNet35Random(seed);
  s.nameSeed = r.next();
  const seed3 = r.next();
  s.position = pos;
  const dist = f(Math.sqrt(pos[0] * pos[0] + pos[1] * pos[1] + pos[2] * pos[2]));
  let num2 = f(dist / 32);
  if (num2 > 1) {
    for (let k = 0; k < 5; k++) num2 = f(log(num2) + 1);
  }
  s.resourceCoef = f(pow(7, num2) * f(0.6));
  const r2 = new DotNet35Random(seed3);
  const num3 = r2.nextDouble();
  const num4 = r2.nextDouble();
  const num5 = r2.nextDouble();
  const rn = r2.nextDouble();
  const rt = r2.nextDouble();
  const num6 = (r2.nextDouble() - 0.5) * 0.2;
  const num7 = r2.nextDouble() * 0.2 + 0.9;
  const num8 = r2.nextDouble() * 0.4 - 0.2;
  const num9 = Math.pow(2.0, num8);
  const r3 = new DotNet35Random(r2.next());
  const num10 = r3.nextDouble();
  let num11 = lerp(-0.98, 0.88, s.level);
  num11 = num11 < 0 ? f(num11 - f(0.65)) : f(num11 + f(0.65));
  let sd = f(0.33);
  if (needType === GIANT) {
    num11 = num8 > -0.08 ? f(-1.5) : f(1.6);
    sd = f(0.3);
  }
  let num12 = randNormal(num11, sd, num3, num4);
  if (needSpectr === SP_M) num12 = -3;
  else if (needSpectr === SP_O) num12 = 3;
  num12 = num12 > 0 ? f(num12 * 2) : f(num12 * 1);
  num12 = f(clamp(num12, f(-2.4), f(4.65)) + f(num6) + 1);
  if (needType === BLACK_HOLE) s.mass = f(18 + f(num3 * num4) * 30);
  else if (needType === NEUTRON) s.mass = f(7 + f(num3) * 11);
  else if (needType === WHITE_DWARF) s.mass = f(1 + f(num4) * 5);
  else s.mass = pow(2, num12);
  let num13 = 5.0;
  if (s.mass < 2) num13 = 2.0 + 0.4 * (1.0 - s.mass);
  s.lifetime = f(10000.0 * Math.pow(0.1, Math.log10(s.mass * 0.5) / Math.log10(num13) + 1.0) * num7);
  if (needType === GIANT) {
    s.lifetime = f(10000.0 * Math.pow(0.1, Math.log10(s.mass * 0.58) / Math.log10(num13) + 1.0) * num7);
    s.age = f(f(num5) * f(0.04) + f(0.96));
  } else if (needType === WHITE_DWARF || needType === NEUTRON || needType === BLACK_HOLE) {
    s.age = f(f(num5) * f(0.4) + 1);
    if (needType === WHITE_DWARF) s.lifetime = f(s.lifetime + 10000);
    else if (needType === NEUTRON) s.lifetime = f(s.lifetime + 1000);
  } else if (s.mass < 0.5) s.age = f(f(num5) * f(0.12) + f(0.02));
  else if (s.mass < 0.8) s.age = f(f(num5) * f(0.4) + f(0.1));
  else s.age = f(f(num5) * f(0.7) + f(0.2));
  let num14 = f(s.lifetime * s.age);
  if (num14 > 5000) num14 = f((log(num14 / 5000) + 1) * 5000);
  if (num14 > 8000) num14 = f((log(log(log(num14 / 8000) + 1) + 1) + 1) * 8000);
  s.lifetime = f(num14 / s.age);
  const num15 = f((1 - pow(clamp01(s.age), 20) * 0.5) * s.mass);
  spectrum(s, num15, num9, 0.25);
  setStarAge(s, s.age, rn, rt);
  dyson(s);
  hives(s, df, r3, num10, dist);
  return s;
}

/** StarGen.CreateBirthStar：出生恒星在原点，资源系数固定 0.6 */
export function createBirthStar(starCount, seed, df) {
  const s = newStar(0, seed, starCount);
  s.resourceCoef = f(0.6);
  const r = new DotNet35Random(seed);
  s.nameSeed = r.next();
  const seed3 = r.next();
  const r2 = new DotNet35Random(seed3);
  const ra = r2.nextDouble();
  const rb = r2.nextDouble();
  const num = r2.nextDouble();
  const rn = r2.nextDouble();
  const rt = r2.nextDouble();
  const num2 = r2.nextDouble() * 0.2 + 0.9;
  const num3 = r2.nextDouble() * 0.4 - 0.2;
  const num4 = Math.pow(2.0, num3);
  const r3 = new DotNet35Random(r2.next());
  const num5 = r3.nextDouble();
  const num6 = clamp(randNormal(0, 0.08, ra, rb), f(-0.2), f(0.2));
  s.mass = pow(2, num6);
  const num7 = 2.0 + 0.4 * (1.0 - s.mass);
  s.lifetime = f(10000.0 * Math.pow(0.1, Math.log10(s.mass * 0.5) / Math.log10(num7) + 1.0) * num2);
  s.age = f(num * 0.4 + 0.3);
  const num8 = f((1 - pow(clamp01(s.age), 20) * 0.5) * s.mass);
  spectrum(s, num8, num4, 0.2);
  setStarAge(s, s.age, rn, rt);
  dyson(s);
  s.hivePatternLevel = 0;
  s.safetyFactor = f(f(0.847) + f(num5) * f(0.026));
  const num11 = r3.nextRange(0, 1000);
  const maxDensity = f(df.maxDensity);
  s.maxHiveCount = Math.trunc(Math.trunc(maxDensity * 1000 + num11 + 0.5) / 1000);
  const ic = f(df.initialColonize);
  const atLeast = ic * s.maxHiveCount < f(0.7) ? 0 : 1;
  if (ic < f(0.015)) {
    s.initialHiveCount = 0;
  } else {
    let num13 = f(f(0.6) * ic * s.maxHiveCount);
    let sd = f(0.5);
    if (num13 < 1) sd = f(f(Math.sqrt(num13)) * f(0.29) + f(0.21));
    else if (num13 > s.maxHiveCount) num13 = s.maxHiveCount;
    let n = 16;
    do {
      const a = r3.nextDouble();
      const b = r3.nextDouble();
      s.initialHiveCount = Math.trunc(randNormal(num13, sd, a, b) + 0.5);
    } while (n-- > 0 && (s.initialHiveCount < 0 || s.initialHiveCount > s.maxHiveCount));
    if (s.initialHiveCount < atLeast) s.initialHiveCount = atLeast;
    else if (s.initialHiveCount > s.maxHiveCount) s.initialHiveCount = s.maxHiveCount;
  }
  return s;
}
