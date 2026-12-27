// 行星：每颗星有几个行星、轨道、卫星（StarGen.CreateStarPlanets），每个行星的属性和主题（PlanetGen.CreatePlanet / SetPlanetTheme）。
// 不生成地形。float 的写法见 mathf.js。
import { DotNet35Random } from './random.js';
import { f, pow, log, sqrt, clamp, clamp01, lerp, fmax, fabs, ceil, round } from './mathf.js';
import { GIANT, WHITE_DWARF, NEUTRON, BLACK_HOLE } from './stars.js';

export const VOLCANO = 1, OCEAN = 2, DESERT = 3, ICE = 4, GAS = 5;
// 行星的特殊标记（EPlanetSingularity）
export const TIDAL_LOCKED = 1, TIDAL_LOCKED_2 = 2, TIDAL_LOCKED_4 = 4, LAY_SIDE = 8, CLOCKWISE = 16, MULTI_SATELLITES = 32;
const DIST_DEFAULT = 0, DIST_BIRTH = 1, DIST_INTERSTELLAR = 2;

const SP_M = 0, SP_K = 1, SP_G = 2, SP_F = 3, SP_A = 4, SP_B = 5, SP_O = 6;

/**
 * 给一颗星建全部行星。ctx：{ starCount, habitableCount（全局，会累加）, gasCoef, data, veins(planet, star) 可选 }
 * 必须按恒星下标顺序调用：海洋判定用到前面所有星累计的 habitableCount。
 */
export function createStarPlanets(star, ctx) {
  const r = new DotNet35Random(star.seed);
  r.next();
  r.next();
  r.next();
  const r2 = new DotNet35Random(r.next());
  const num = r2.nextDouble();
  const num2 = r2.nextDouble();
  const num3 = r2.nextDouble();
  r2.nextDouble(); // 小行星带用
  r2.nextDouble();
  r2.nextDouble();
  r2.nextDouble();
  // 第五个 Next 是巢穴轨道的随机数，这里不算巢穴轨道
  const planets = [];
  star.planets = planets;
  const add = (index, orbitAround, orbitIndex, number, gasGiant) => {
    const info = r2.next();
    const gen = r2.next();
    planets.push(createPlanet(star, index, orbitAround, orbitIndex, number, gasGiant, info, gen, ctx));
  };
  if (star.type === BLACK_HOLE || star.type === NEUTRON) {
    star.planetCount = 1;
    add(0, 0, 3, 1, false);
  } else if (star.type === WHITE_DWARF) {
    if (num < 0.699999988079071) {
      star.planetCount = 1;
      add(0, 0, 3, 1, false);
    } else {
      star.planetCount = 2;
      if (num2 < 0.30000001192092896) {
        add(0, 0, 3, 1, false);
        add(1, 0, 4, 2, false);
      } else {
        add(0, 0, 4, 1, true);
        add(1, 1, 1, 1, false);
      }
    }
  } else if (star.type === GIANT) {
    if (num < 0.30000001192092896) {
      star.planetCount = 1;
      add(0, 0, num3 > 0.5 ? 3 : 2, 1, false);
    } else if (num < 0.800000011920929) {
      star.planetCount = 2;
      if (num2 < 0.25) {
        add(0, 0, num3 > 0.5 ? 3 : 2, 1, false);
        add(1, 0, num3 > 0.5 ? 4 : 3, 2, false);
      } else {
        add(0, 0, 3, 1, true);
        add(1, 1, 1, 1, false);
      }
    } else {
      star.planetCount = 3;
      if (num2 < 0.15000000596046448) {
        add(0, 0, num3 > 0.5 ? 3 : 2, 1, false);
        add(1, 0, num3 > 0.5 ? 4 : 3, 2, false);
        add(2, 0, num3 > 0.5 ? 5 : 4, 3, false);
      } else if (num2 < 0.75) {
        add(0, 0, num3 > 0.5 ? 3 : 2, 1, false);
        add(1, 0, 4, 2, true);
        add(2, 2, 1, 1, false);
      } else {
        add(0, 0, num3 > 0.5 ? 4 : 3, 1, true);
        add(1, 1, 1, 1, false);
        add(2, 1, 2, 2, false);
      }
    }
  } else {
    mainSequencePlanets(star, ctx, r2, num, planets);
  }
  return planets;
}

function mainSequencePlanets(star, ctx, r2, num, planets) {
  const pGas = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const sp = star.spectr;
  let count;
  if (star.index === 0) {
    count = 4;
  } else if (sp === SP_M) {
    count = num < 0.1 ? 1 : num < 0.3 ? 2 : num < 0.8 ? 3 : 4;
    if (count <= 3) (pGas[0] = 0.2), (pGas[1] = 0.2);
    else (pGas[0] = 0.0), (pGas[1] = 0.2), (pGas[2] = 0.3);
  } else if (sp === SP_K) {
    count = num < 0.1 ? 1 : num < 0.2 ? 2 : num < 0.7 ? 3 : num < 0.95 ? 4 : 5;
    if (count <= 3) (pGas[0] = 0.18), (pGas[1] = 0.18);
    else (pGas[0] = 0.0), (pGas[1] = 0.18), (pGas[2] = 0.28), (pGas[3] = 0.28);
  } else if (sp === SP_G) {
    count = num < 0.4 ? 3 : num < 0.9 ? 4 : 5;
    if (count <= 3) (pGas[0] = 0.18), (pGas[1] = 0.18);
    else (pGas[0] = 0.0), (pGas[1] = 0.2), (pGas[2] = 0.3), (pGas[3] = 0.3);
  } else if (sp === SP_F) {
    count = num < 0.35 ? 3 : num < 0.8 ? 4 : 5;
    if (count <= 3) (pGas[0] = 0.2), (pGas[1] = 0.2);
    else (pGas[0] = 0.0), (pGas[1] = 0.22), (pGas[2] = 0.31), (pGas[3] = 0.31);
  } else if (sp === SP_A) {
    count = num < 0.3 ? 3 : num < 0.75 ? 4 : 5;
    if (count <= 3) (pGas[0] = 0.2), (pGas[1] = 0.2);
    else (pGas[0] = 0.1), (pGas[1] = 0.28), (pGas[2] = 0.3), (pGas[3] = 0.35);
  } else if (sp === SP_B) {
    count = num < 0.3 ? 4 : num < 0.75 ? 5 : 6;
    if (count <= 3) (pGas[0] = 0.2), (pGas[1] = 0.2);
    else (pGas[0] = 0.1), (pGas[1] = 0.22), (pGas[2] = 0.28), (pGas[3] = 0.35), (pGas[4] = 0.35);
  } else if (sp === SP_O) {
    count = num < 0.5 ? 5 : 6;
    (pGas[0] = 0.1), (pGas[1] = 0.2), (pGas[2] = 0.25), (pGas[3] = 0.3), (pGas[4] = 0.32), (pGas[5] = 0.35);
  } else {
    count = 1;
  }
  star.planetCount = count;
  let num14 = 0; // 绕恒星的第几个
  let num15 = 0; // 当前巨星的第几颗卫星
  let num16 = 0; // 正在给哪颗巨星（number）排卫星，0 表示绕恒星
  let num17 = 1; // 轨道号
  for (let i = 0; i < count; i++) {
    const info = r2.next();
    const gen = r2.next();
    const num18 = r2.nextDouble();
    const num19 = r2.nextDouble();
    let gas = false;
    if (num16 === 0) {
      num14++;
      if (i < count - 1 && num18 < pGas[i]) {
        gas = true;
        if (num17 < 3) num17 = 3;
      }
      while (true) {
        if (star.index === 0 && num17 === 3) {
          gas = true;
          break;
        }
        const left = count - i;
        const room = 9 - num17;
        if (room <= left) break;
        let p = f(left / room);
        p = num17 <= 3 ? f(lerp(p, 1, 0.15) + f(0.01)) : f(lerp(p, 1, 0.45) + f(0.01));
        if (r2.nextDouble() < p) break;
        num17++;
      }
    } else {
      num15++;
      gas = false;
    }
    planets.push(createPlanet(star, i, num16, num16 === 0 ? num17 : num15, num16 === 0 ? num14 : num15, gas, info, gen, ctx));
    num17++;
    if (gas) {
      num16 = num14;
      num15 = 0;
    }
    if (num15 >= 1 && num19 < 0.8) {
      num16 = 0;
      num15 = 0;
    }
  }
}

/** PlanetGen.CreatePlanet（不含名字、四元数和 astrosData） */
export function createPlanet(star, index, orbitAround, orbitIndex, number, gasGiant, infoSeed, genSeed, ctx) {
  const p = {
    id: star.id * 100 + index + 1,
    star: star.index,
    index,
    number,
    orbitAround,
    orbitAroundId: 0,
    orbitIndex,
    gasGiant,
    seed: genSeed,
    infoSeed,
    themeSeed: 0,
    type: 0,
    theme: 0,
    algoId: 0,
    modX: 0,
    modY: 0,
    style: 0,
    radius: 200,
    scale: 1,
    orbitRadius: 0,
    orbitInclination: 0,
    orbitLongitude: 0,
    orbitalPeriod: 0,
    orbitPhase: 0,
    obliquity: 0,
    rotationPeriod: 0,
    rotationPhase: 0,
    sunDistance: 0,
    habitableBias: 0,
    temperatureBias: 0,
    luminosity: 0,
    singularity: 0,
    waterItemId: 0,
    gasItems: [],
    gasSpeeds: [],
    gasTotalHeat: 0,
  };
  let parent = null;
  if (orbitAround > 0) {
    for (const q of star.planets) {
      if (orbitAround === q.number && q.orbitAround === 0) {
        parent = q;
        if (orbitIndex > 1) parent.singularity |= MULTI_SATELLITES;
        break;
      }
    }
    if (!parent) throw new Error(`星 ${star.index} 行星 ${index}：找不到母星 ${orbitAround}`);
    p.orbitAroundId = parent.id;
  }
  const r = new DotNet35Random(infoSeed);
  const num3 = r.nextDouble();
  const num4 = r.nextDouble();
  const num5 = r.nextDouble();
  const num6 = r.nextDouble();
  const num7 = r.nextDouble();
  const num8 = r.nextDouble();
  const num9 = r.nextDouble();
  const num10 = r.nextDouble();
  const num11 = r.nextDouble();
  const num12 = r.nextDouble();
  const num13 = r.nextDouble();
  const num14 = r.nextDouble();
  const rand1 = r.nextDouble();
  const num15 = r.nextDouble();
  const rand2 = r.nextDouble();
  const rand3 = r.nextDouble();
  const rand4 = r.nextDouble();
  p.themeSeed = r.next();
  const num16 = pow(1.2, num3 * (num4 - 0.5) * 0.5);
  let num17;
  if (orbitAround === 0) {
    num17 = f(ctx.data.orbitRadius[orbitIndex] * star.orbitScaler);
    const num18 = f((num16 - 1) / fmax(1, num17) + 1);
    num17 = f(num17 * num18);
  } else {
    const realRadius = f(parent.radius * parent.scale);
    num17 = f(((1600 * orbitIndex + 200) * pow(star.orbitScaler, 0.3) * lerp(num16, 1, 0.5) + realRadius) / 40000.0);
  }
  p.orbitRadius = num17;
  p.orbitInclination = f(num5 * 16.0 - 8.0);
  if (orbitAround > 0) p.orbitInclination = f(p.orbitInclination * f(2.2));
  p.orbitLongitude = f(num6 * 360.0);
  if (star.type >= NEUTRON) p.orbitInclination = p.orbitInclination > 0 ? f(p.orbitInclination + 3) : f(p.orbitInclination - 3);
  p.orbitalPeriod = parent
    ? Math.sqrt((39.47841760435743 * num17 * num17 * num17) / 1.0830842106853677e-8)
    : Math.sqrt((39.47841760435743 * num17 * num17 * num17) / (1.3538551990520382e-6 * star.mass));
  p.orbitPhase = f(num7 * 360.0);
  if (num15 < 0.03999999910593033) {
    p.obliquity = f(num8 * (num9 - 0.5) * 39.9);
    p.obliquity = p.obliquity < 0 ? f(p.obliquity - 70) : f(p.obliquity + 70);
    p.singularity |= LAY_SIDE;
  } else if (num15 < 0.10000000149011612) {
    p.obliquity = f(num8 * (num9 - 0.5) * 80.0);
    p.obliquity = p.obliquity < 0 ? f(p.obliquity - 30) : f(p.obliquity + 30);
  } else {
    p.obliquity = f(num8 * (num9 - 0.5) * 60.0);
  }
  p.rotationPeriod = (num10 * num11 * 1000.0 + 400.0) * (orbitAround === 0 ? pow(num17, 0.25) : 1) * (gasGiant ? f(0.2) : 1);
  if (!gasGiant) {
    if (star.type === WHITE_DWARF) p.rotationPeriod *= 0.5;
    else if (star.type === NEUTRON) p.rotationPeriod *= 0.20000000298023224;
    else if (star.type === BLACK_HOLE) p.rotationPeriod *= 0.15000000596046448;
  }
  p.rotationPhase = f(num12 * 360.0);
  p.sunDistance = parent ? parent.orbitRadius : p.orbitRadius;
  p.scale = 1;
  const period = parent ? parent.orbitalPeriod : p.orbitalPeriod;
  p.rotationPeriod = 1.0 / (1.0 / period + 1.0 / p.rotationPeriod);
  if (orbitAround === 0 && orbitIndex <= 4 && !gasGiant) {
    if (num15 > 0.9599999785423279) {
      p.obliquity = f(p.obliquity * f(0.01));
      p.rotationPeriod = p.orbitalPeriod;
      p.singularity |= TIDAL_LOCKED;
    } else if (num15 > 0.9300000071525574) {
      p.obliquity = f(p.obliquity * f(0.1));
      p.rotationPeriod = p.orbitalPeriod * 0.5;
      p.singularity |= TIDAL_LOCKED_2;
    } else if (num15 > 0.8999999761581421) {
      p.obliquity = f(p.obliquity * f(0.2));
      p.rotationPeriod = p.orbitalPeriod * 0.25;
      p.singularity |= TIDAL_LOCKED_4;
    }
  }
  if (num15 > 0.85 && num15 <= 0.9) {
    p.rotationPeriod = 0.0 - p.rotationPeriod;
    p.singularity |= CLOCKWISE;
  }
  const hr = star.habitableRadius;
  if (gasGiant) {
    p.type = GAS;
    p.radius = 80;
    p.scale = 10;
    p.habitableBias = 100;
  } else {
    let num20 = ceil(ctx.starCount * f(0.29));
    if (num20 < 11) num20 = 11;
    const num21 = f(num20 - ctx.habitableCount);
    const num22 = f(ctx.starCount - star.index);
    const sd = p.sunDistance;
    let num23 = 1000;
    let num24 = 1000;
    if (hr > 0 && sd > 0) {
      num24 = f(sd / hr);
      num23 = fabs(log(num24));
    }
    const num25 = f(clamp(sqrt(hr), 1, 2) - f(0.04));
    let num26 = f(num21 / num22);
    num26 = lerp(num26, 0.35, 0.5);
    num26 = clamp(num26, 0.08, 0.8);
    p.habitableBias = f(num23 * num25);
    p.temperatureBias = f(f(1.2) / (num24 + f(0.2)) - 1);
    let num27 = clamp01(p.habitableBias / num26);
    const num28 = f(num26 * 10);
    num27 = pow(num27, num28);
    if ((num13 > num27 && star.index > 0) || (orbitAround > 0 && orbitIndex === 1 && star.index === 0)) {
      p.type = OCEAN;
      ctx.habitableCount++;
    } else if (num24 < f(0.833333)) {
      const num29 = fmax(0.15, num24 * f(2.5) - f(0.85));
      p.type = num14 < num29 ? DESERT : VOLCANO;
    } else if (num24 < f(1.2)) {
      p.type = DESERT;
    } else {
      const num30 = f(f(0.9) / num24 - f(0.1));
      p.type = num14 < num30 ? DESERT : ICE;
    }
    p.radius = 200;
  }
  let lum = pow(star.lightBalanceRadius / (p.sunDistance + f(0.01)), 0.6);
  if (lum > 1) {
    lum = f(log(lum) + 1);
    lum = f(log(lum) + 1);
    lum = f(log(lum) + 1);
  }
  p.luminosity = f(round(lum * 100) / 100);
  setPlanetTheme(p, star, rand1, rand2, rand3, rand4, ctx);
  return p;
}

/** PlanetGen.SetPlanetTheme：按存档里的主题顺序建候选表，同一星系用过的主题不再用 */
function setPlanetTheme(p, star, rand1, rand2, rand3, rand4, ctx) {
  const { themes, themeIds } = ctx.data;
  const used = (id) => {
    for (let j = 0; j < p.index; j++) if (star.planets[j].theme === id) return true;
    return false;
  };
  const cand = [];
  for (const id of themeIds) {
    const t = themes.get(id);
    let ok = false;
    if (star.index === 0 && p.type === OCEAN) {
      ok = t.distribute === DIST_BIRTH;
    } else {
      let warm = t.temperature * p.temperatureBias >= f(-0.1);
      if (Math.abs(t.temperature) < f(0.5) && t.planetType === DESERT) warm = Math.abs(p.temperatureBias) < Math.abs(t.temperature) + f(0.1);
      if (t.planetType === p.type && warm) {
        if (star.index === 0) ok = t.distribute === DIST_DEFAULT;
        else ok = t.distribute === DIST_DEFAULT || t.distribute === DIST_INTERSTELLAR;
      }
    }
    if (ok && !used(t.id)) cand.push(t.id);
  }
  if (cand.length === 0) {
    for (const id of themeIds) if (themes.get(id).planetType === DESERT && !used(id)) cand.push(id);
  }
  if (cand.length === 0) {
    for (const id of themeIds) if (themes.get(id).planetType === DESERT) cand.push(id);
  }
  p.theme = cand[Math.trunc(rand1 * cand.length) % cand.length];
  const t = themes.get(p.theme);
  p.algoId = 0;
  if (t.algos.length) {
    p.algoId = t.algos[Math.trunc(rand2 * t.algos.length) % t.algos.length];
    // (double)(ModX.y - ModX.x)：Mono 里 float 减法按 double 做，转 double 不舍入
    p.modX = t.modX[0] + rand3 * (t.modX[1] - t.modX[0]);
    p.modY = t.modY[0] + rand4 * (t.modY[1] - t.modY[0]);
  }
  p.style = p.themeSeed % 60;
  p.type = t.planetType;
  p.waterItemId = t.waterItemId;
  if (p.type === GAS) {
    const r = new DotNet35Random(p.themeSeed);
    const rc = pow(star.resourceCoef, 0.3);
    let heat = 0;
    for (let k = 0; k < t.gasSpeeds.length; k++) {
      let v = t.gasSpeeds[k];
      v = f(v * (f(r.nextDouble()) * f(0.19090915) + f(0.9090909)));
      v = f(v * ctx.gasCoef);
      const speed = f(v * rc);
      p.gasItems.push(t.gasItems[k]);
      p.gasSpeeds.push(speed);
      heat += f(ctx.data.items.get(t.gasItems[k])?.heatValue ?? 0) * speed;
    }
    p.gasTotalHeat = heat;
  }
}
