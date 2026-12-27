// 游戏自带的随机数 DotNet35Random（.NET 3.5 System.Random 的拷贝，Knuth 减法发生器）。
// 注意和微软现在的 System.Random 不同：inextp 从 31 起，Next() 是 (int)(Sample()*int.MaxValue)。
// 种子表用 Int32Array，写入时自动按 32 位整数回绕，和 C# 的 unchecked int 一样。

const MBIG = 2147483647;
const MSEED = 161803398;

export class DotNet35Random {
  constructor(seed) {
    const a = new Int32Array(56);
    let num = (MSEED - Math.abs(seed)) | 0;
    a[55] = num;
    let num2 = 1;
    for (let i = 1; i < 55; i++) {
      const k = (21 * i) % 55;
      a[k] = num2;
      num2 = (num - num2) | 0;
      if (num2 < 0) num2 = (num2 + MBIG) | 0;
      num = a[k];
    }
    for (let j = 1; j < 5; j++) {
      for (let k = 1; k < 56; k++) {
        a[k] = a[k] - a[1 + ((k + 30) % 55)];
        if (a[k] < 0) a[k] = a[k] + MBIG;
      }
    }
    this.a = a;
    this.inext = 0;
    this.inextp = 31;
  }

  sample() {
    if (++this.inext >= 56) this.inext = 1;
    if (++this.inextp >= 56) this.inextp = 1;
    const a = this.a;
    let num = (a[this.inext] - a[this.inextp]) | 0;
    if (num < 0) num = (num + MBIG) | 0;
    a[this.inext] = num;
    return num * 4.656612875245797e-10;
  }

  /** Next()：0 到 2^31-2 */
  next() {
    return (this.sample() * 2147483647) | 0;
  }

  /** Next(maxValue) */
  nextMax(max) {
    return (this.sample() * max) | 0;
  }

  /** Next(minValue, maxValue)：范围不超过 1 时直接返回 minValue，不消耗随机数 */
  nextRange(min, max) {
    const n = (max - min) >>> 0;
    if (n <= 1) return min;
    return ((Math.trunc(this.sample() * n) >>> 0) + min) | 0;
  }

  nextDouble() {
    return this.sample();
  }
}
