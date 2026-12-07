// 母星系里（巨星、母星以外）会出现的行星主题和每种能有的特点（'tidal' 潮汐锁定 1:1，数字是珍奇：8 可燃冰、13 刺笋…），按出现多少排。
// tools/seed-birth.mjs 数 200000 个种子生成，别手改。
export const BIRTH_PLANETS = [
  { theme: 9, feats: ['tidal'] },
  { theme: 24, feats: [8] },
  { theme: 10, feats: [8] },
  { theme: 6, feats: ['tidal'] },
  { theme: 12, feats: ['tidal'] },
  { theme: 17, feats: ['tidal'] },
  { theme: 7, feats: ['tidal', 8] },
  { theme: 20, feats: ['tidal', 8] },
  { theme: 11, feats: ['tidal', 8, 13] },
  { theme: 23, feats: ['tidal'] },
  { theme: 19, feats: ['tidal'] },
];
