/**
 * 英文兜底那份：只在某一块才用的短写法（scoped），这种语言自己有译文的词都去掉——不然英文的「Speed」会盖过自己的「Beschleunigung」
 * （用户 12/25「修复多语言显示问题」）。新版页面用（tools/build-next.mjs 拼语言包时同一个函数）；旧版照旧
 */
export function englishBack(own, en) {
  const has = new Set([...own.dicts.flatMap((d) => Object.keys(d)), ...Object.keys(own.names ?? {})]);
  const scoped = (en.scoped ?? []).map(([sel, d]) => [sel, Object.fromEntries(Object.entries(d).filter(([k]) => !has.has(k)))]).filter(([, d]) => Object.keys(d).length);
  return { ...en, scoped };
}
