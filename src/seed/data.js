// 生成星区要用的游戏数据：主题表、矿脉表、物品名、StarGen 的静态数组。
// 换数据只改这一个文件：prepareData 把导出的 JSON（C# 字段名）整理成生成代码用的样子。
import raw from './data/game-data.json' with { type: 'json' };
import { f } from './mathf.js';

export const PLANET_TYPES = ['None', 'Vocano', 'Ocean', 'Desert', 'Ice', 'Gas'];
export const DISTRIBUTE = ['Default', 'Birth', 'Interstellar', 'Rare'];

const enumIndex = (v, names) => (typeof v === 'number' ? v : names.indexOf(v));
const vec2 = (v) => (Array.isArray(v) ? [f(v[0]), f(v[1])] : [f(v.x), f(v.y)]);
const floats = (a) => (a ?? []).map(f);

export function prepareData(src) {
  const themes = new Map();
  for (const t of src.themes) {
    themes.set(t.ID, {
      id: t.ID,
      zh: t.zh ?? t.DisplayName,
      en: t.en ?? t.Name,
      planetType: enumIndex(t.PlanetType, PLANET_TYPES),
      temperature: f(t.Temperature),
      distribute: enumIndex(t.Distribute, DISTRIBUTE),
      algos: t.Algos ?? [],
      modX: vec2(t.ModX),
      modY: vec2(t.ModY),
      veinSpot: t.VeinSpot ?? [],
      veinCount: floats(t.VeinCount),
      veinOpacity: floats(t.VeinOpacity),
      rareVeins: t.RareVeins ?? [],
      rareSettings: floats(t.RareSettings),
      gasItems: t.GasItems ?? [],
      gasSpeeds: floats(t.GasSpeeds),
      wind: f(t.Wind),
      ionHeight: f(t.IonHeight),
      waterHeight: f(t.WaterHeight),
      waterItemId: t.WaterItemId,
      iceFlag: t.IceFlag ?? 0,
    });
  }
  const items = new Map();
  for (const [id, it] of Object.entries(src.items ?? {})) items.set(Number(id), { zh: it.zh ?? it.Name, en: it.en ?? it.Name, heatValue: it.HeatValue ?? 0 });
  const veins = new Map();
  for (const v of src.veins ?? []) veins.set(v.ID, { id: v.ID, zh: v.zh ?? v.Name, en: v.en ?? v.Name, item: v.MiningItem });
  const sg = src.starGen ?? {};
  const arr = (x) => (Array.isArray(x) ? x : x?.values ?? []);
  return {
    version: src.gameVersion ?? '',
    // 新游戏存进存档的主题 ID 顺序（GameDesc.savedThemeIds）；选主题按这个顺序建候选表
    themeIds: src.themeIds ?? src.themes.map((t) => t.ID),
    themes,
    items,
    veins,
    veinArrayLength: src.veinArrayLength ?? 15,
    orbitRadius: arr(sg.orbitRadius).map(f),
  };
}

export const GAME_DATA = prepareData(raw);
