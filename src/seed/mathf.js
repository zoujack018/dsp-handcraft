// 复刻游戏里的 float 运算。游戏跑在 Unity 的 Mono 上：float 表达式的中间值按 double 算，
// 只在存进 float（字段、局部变量、数组、参数、返回值、显式 (float)）时舍入成 float32。
// 所以这里的写法是：表达式用 JS 的 double 算，C# 每次存 float 的地方套一次 f()。
// float 字面量要先变成 float32：0.2f 是 f(0.2) = 0.20000000298023224，不是 0.2。

export const f = Math.fround;

/** Math.Round(double)：.NET 默认银行家舍入（.5 取偶） */
export function roundEven(x) {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

// Unity 的 Mathf：参数是 float（调用时舍入），返回 float（返回时舍入），中间用 double
export const pow = (a, b) => f(Math.pow(f(a), f(b)));
export const log = (a) => f(Math.log(f(a)));
export const sqrt = (a) => f(Math.sqrt(f(a)));
export const clamp = (v, lo, hi) => {
  v = f(v);
  lo = f(lo);
  hi = f(hi);
  return v < lo ? lo : v > hi ? hi : v;
};
export const clamp01 = (v) => {
  v = f(v);
  return v < 0 ? 0 : v > 1 ? 1 : v;
};
export const lerp = (a, b, t) => {
  a = f(a);
  return f(a + (f(b) - a) * clamp01(t));
};
export const fmax = (a, b) => (f(a) > f(b) ? f(a) : f(b));
export const fmin = (a, b) => (f(a) < f(b) ? f(a) : f(b));
export const fabs = (a) => Math.abs(f(a));
export const ceil = (a) => f(Math.ceil(f(a)));
export const ceilToInt = (a) => Math.ceil(f(a));
export const round = (a) => f(roundEven(f(a)));
export const roundToInt = (a) => roundEven(f(a));
