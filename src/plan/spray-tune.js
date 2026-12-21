// 主干接力的开关（测速时在副本里关掉比）。只认计算器实际分到增产剂的组，联产的任一产物是目标就算末道。
export const SPRAY_RELAY = true;

export function spraysUpstream(calc) {
  if (!calc.spray?.to?.length || !calc.targets?.length) return false;
  const goals = new Set(calc.targets.map((t) => t.itemId));
  const to = new Set(calc.spray.to);
  return calc.units.some((u) => u.spray && to.has(u.id) && !goals.has(u.itemId) && !u.shared?.some((id) => goals.has(id)));
}
