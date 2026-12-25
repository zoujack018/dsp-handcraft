// 生成器存着的科技（新版 dsphc-gen-next；没有就读旧版 dsp-handcraft:settings），写成全站那份（dsphc-tech）的写法；都没存过是 null。
// 计算器第一次打开时用：全站那份只在改科技时才写，生成器里只换过目标的人那里是空的，不读这份就把他的设备换成第一次来的人的高科技
const read = (key) => {
  try {
    const o = JSON.parse(localStorage.getItem(key));
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
};
export function genTech() {
  const g = read('dsphc-gen-next') ?? read('dsp-handcraft:settings');
  if (!g) return null;
  const t = {};
  for (const k of ['belt', 'smelter', 'assembler', 'chemical', 'lab']) if (g[k] != null) t[k] = String(g[k]);
  if (g.spray != null) t.spray = { level: Number(String(g.spray).split('|')[0]) || 0, mode: String(g.spray).split('|')[1] };
  return t;
}
