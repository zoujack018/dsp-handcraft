// 蓝图字符串末尾的校验码：游戏用的 MD5 变体（初始值第 7、8 字节是 dc ef，不是标准 MD5 的 cd ef，所以不能用现成的库）。
// 改自 cying314/edit-dspblue-print 的 src/utils/md5.js（GPL-2.0，经 antian369/dsp-calc），它又照 huww98/dsp_blueprint_editor 的 md5.ts 写
const K = Int32Array.of(
  0xd76aa478, 0xe8d7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304623, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b9f1122, 0xfd987193, 0xa679438e, 0x39b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xc9b6c7aa, 0xd62f105d, 0x02443453, 0xd8a1e681, 0xe7d3fbc8,
  0x21f1cde6, 0xc33707d6, 0xf4d50d87, 0x475a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
);
const S = Uint8Array.of(
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
);
const INIT = new DataView(Uint8Array.of(0x01, 0x23, 0x45, 0x67, 0x89, 0xab, 0xdc, 0xef, 0xfe, 0xdc, 0xba, 0x98, 0x46, 0x57, 0x32, 0x10).buffer);
const BLOCK = 64;

const rotateLeft = (x, s) => (x << s) | (x >>> (32 - s));

function updateBlock(s, buf) {
  let [a, b, c, d] = s;
  for (let i = 0; i < 64; i++) {
    let f, g;
    if (i < 16) {
      f = (b & c) | (~b & d);
      g = i;
    } else if (i < 32) {
      f = (d & b) | (~d & c);
      g = (5 * i + 1) % 16;
    } else if (i < 48) {
      f = b ^ c ^ d;
      g = (3 * i + 5) % 16;
    } else {
      f = c ^ (b | ~d);
      g = (7 * i) % 16;
    }
    f = (f + a + K[i] + buf.getInt32(g * 4, true)) | 0;
    a = d;
    d = c;
    c = b;
    b = b + rotateLeft(f, S[i]);
  }
  s[0] = (s[0] + a) | 0;
  s[1] = (s[1] + b) | 0;
  s[2] = (s[2] + c) | 0;
  s[3] = (s[3] + d) | 0;
}

/** data：ArrayBuffer；返回 16 字节的 ArrayBuffer */
export function digest(data) {
  const s = Int32Array.of(INIT.getInt32(0, true), INIT.getInt32(4, true), INIT.getInt32(8, true), INIT.getInt32(12, true));
  let i = 0;
  for (; i <= data.byteLength - BLOCK; i += BLOCK) updateBlock(s, new DataView(data, i, BLOCK));
  // 最后不满一块的：补 0x80、补零，末 8 字节写总位数
  const last = new ArrayBuffer(Math.ceil((data.byteLength - i + 9) / BLOCK) * BLOCK);
  const bytes = new Uint8Array(data);
  const tail = new DataView(last);
  let j = 0;
  for (; i + j < data.byteLength; j++) tail.setUint8(j, bytes[i + j]);
  tail.setUint8(j, 0x80);
  tail.setUint32(last.byteLength - 8, data.byteLength * 8, true);
  for (let k = 0; k <= last.byteLength - BLOCK; k += BLOCK) updateBlock(s, new DataView(last, k, BLOCK));
  const out = new DataView(new ArrayBuffer(16));
  for (let k = 0; k < 4; k++) out.setInt32(k * 4, s[k], true);
  return out.buffer;
}
