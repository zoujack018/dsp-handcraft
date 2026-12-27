// 布局、参数写成字符串和它的 128 位摘要：后处理记录、去重认「是不是同一张」用。

/**
 * 后处理记录的键用的序列化：Map、Set、类型化数组、undefined、NaN、±Infinity、−0、bigint、数组空位和数组上另挂的属性都分得开，
 * 同一个对象第二次出现记成 #n（共享引用、环也分得开）；键的先后照对象原样（先后不同只会算成不一样，少命中，不会错）。
 * 最外层跳过键 skip。有函数、symbol、普通对象以外的（类的实例、Date……）返回 null（不记）
 */
export function canonical(root, skip) {
  const seen = new Map();
  const out = [];
  let ok = true;
  const num = (v) => (Object.is(v, -0) ? '-0' : String(v));
  const walk = (v) => {
    if (v === null) return out.push('n');
    switch (typeof v) {
      case 'undefined':
        return out.push('u');
      case 'number':
        return out.push(num(v));
      case 'string':
        return out.push(JSON.stringify(v));
      case 'boolean':
        return out.push(v ? 'T' : 'F');
      case 'bigint':
        return out.push(`${v}n`);
      case 'object':
        break;
      default:
        ok = false;
        return;
    }
    const id = seen.get(v);
    if (id !== undefined) return out.push(`#${id}`);
    seen.set(v, seen.size);
    if (Array.isArray(v)) {
      out.push('[');
      let present = 0;
      for (let k = 0; k < v.length; k++) {
        if (k in v) {
          walk(v[k]);
          present++;
        } else out.push('h');
        out.push(',');
      }
      // Object.keys 先按顺序列出有值的下标，后面才是另挂的属性
      const keys = Object.keys(v);
      for (let j = present; j < keys.length; j++) (out.push(`${JSON.stringify(keys[j])}:`), walk(v[keys[j]]), out.push(','));
      return out.push(']');
    }
    if (ArrayBuffer.isView(v)) return out.push(`~${v.constructor.name}(${Array.from(v, num).join(',')})`);
    if (v instanceof Map) {
      out.push('M{');
      for (const [k, x] of v) (walk(k), out.push('=>'), walk(x), out.push(','));
      return out.push('}');
    }
    if (v instanceof Set) {
      out.push('S{');
      for (const x of v) (walk(x), out.push(','));
      return out.push('}');
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) {
      ok = false;
      return;
    }
    out.push('{');
    for (const k of Object.keys(v)) {
      if (v === root && k === skip) continue;
      out.push(`${JSON.stringify(k)}:`);
      walk(v[k]);
      out.push(',');
    }
    out.push('}');
  };
  walk(root);
  return ok ? out.join('') : null;
}

const fmix32 = (h) => {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
};
/**
 * 字符串的 128 位摘要（MurmurHash3 x86_128 的轮函数和收尾；两个 UTF-16 码元拼一个 32 位字，最后一块补 0，长度进收尾），32 个十六进制字。
 * 不用 node:crypto：src 也在网页里跑
 */
export function hash128(s) {
  const n = s.length;
  let h1 = 0x9747b28c;
  let h2 = h1;
  let h3 = h1;
  let h4 = h1;
  // 超出末尾的 charCodeAt 是 NaN，位运算里当 0
  const word = (i) => s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16);
  for (let i = 0; i < n; i += 8) {
    let k1 = word(i);
    let k2 = word(i + 2);
    let k3 = word(i + 4);
    let k4 = word(i + 6);
    k1 = Math.imul(k1, 0x239b961b);
    k1 = Math.imul((k1 << 15) | (k1 >>> 17), 0xab0e9789);
    h1 ^= k1;
    h1 = (h1 << 19) | (h1 >>> 13);
    h1 = (Math.imul((h1 + h2) | 0, 5) + 0x561ccd1b) | 0;
    k2 = Math.imul(k2, 0xab0e9789);
    k2 = Math.imul((k2 << 16) | (k2 >>> 16), 0x38b34ae5);
    h2 ^= k2;
    h2 = (h2 << 17) | (h2 >>> 15);
    h2 = (Math.imul((h2 + h3) | 0, 5) + 0x0bcaa747) | 0;
    k3 = Math.imul(k3, 0x38b34ae5);
    k3 = Math.imul((k3 << 17) | (k3 >>> 15), 0xa1e38b93);
    h3 ^= k3;
    h3 = (h3 << 15) | (h3 >>> 17);
    h3 = (Math.imul((h3 + h4) | 0, 5) + 0x96cd1c35) | 0;
    k4 = Math.imul(k4, 0xa1e38b93);
    k4 = Math.imul((k4 << 18) | (k4 >>> 14), 0x239b961b);
    h4 ^= k4;
    h4 = (h4 << 13) | (h4 >>> 19);
    h4 = (Math.imul((h4 + h1) | 0, 5) + 0x32ac3b17) | 0;
  }
  h1 ^= n;
  h2 ^= n;
  h3 ^= n;
  h4 ^= n;
  h1 = (h1 + h2 + h3 + h4) | 0;
  h2 = (h2 + h1) | 0;
  h3 = (h3 + h1) | 0;
  h4 = (h4 + h1) | 0;
  h1 = fmix32(h1);
  h2 = fmix32(h2);
  h3 = fmix32(h3);
  h4 = fmix32(h4);
  h1 = (h1 + h2 + h3 + h4) | 0;
  h2 = (h2 + h1) | 0;
  h3 = (h3 + h1) | 0;
  h4 = (h4 + h1) | 0;
  return [h1, h2, h3, h4].map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}
