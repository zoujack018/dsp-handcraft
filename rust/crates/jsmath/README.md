# jsmath

和 V8 逐位一样的 Math 函数和 JS 数值规矩。对拍的是这台 Mac（Apple 芯片）上 Homebrew 的 Node v26.13.1，V8 14.6.202.34。

## 有什么

| 函数 | 照 V8 的哪里 |
| --- | --- |
| `exp` `log` `sin` `cos` `tan` `asin` `acos` `atan` `atan2` | `src/base/ieee754.cc`（fdlibm），两种口味见下 |
| `hypot(&[f64])`、`hypot2`、`hypot3` | `src/builtins/math.tq`：0~3 个参数走 FastMathHypot，4 个以上走慢路，算法不一样 |
| `pow` | `src/numbers/ieee754.cc` 的 `math::pow`：几个特例，其余调平台 C 库的 pow |
| `round` `sign` `max` `min` `max_of` `min_of` `imul` `clz32` `fround` | `math.tq` 和 CSA 的 Float64Round |
| `to_int32` `to_uint32` | `x \| 0`、`x >>> 0` |
| `number_to_string` `to_fixed` `int_to_string_radix` | `src/numbers/conversions.cc`：DoubleToCString、DoubleToFixedCString、DoubleToRadixCString（只移了整数） |

数转字符串都按二进制值的精确十进制算（自带的小大整数），不靠 Rust 的格式化。

## 要知道的

1. Math.pow 不是 V8 自己算的。`--use-std-math-pow` 默认开，除了指数是 NaN、±∞、2、0.5 这几个特例，都调平台 C 库的 `pow`。macOS 的 pow 不是正确舍入（千分之一左右的输入差 1 ulp），算法不公开，照抄不了。所以 `pow` 本机调同一个 C 库 pow；编到 wasm 时从宿主导入 `jsmath.pow`，实例化时要给 `{ jsmath: { pow: Math.pow } }`。这也说明 JS 的 Math.pow 本身就随系统变。
2. fdlibm 那九个有两种口味。Homebrew 的 Node 是 clang 编的，默认 `-ffp-contract=on`，同一个表达式里的 `a*b + c` 编成了一条 fmadd，只舍入一次（`objdump -d` 看 libnode 里的 `v8::base::ieee754::log` 就有）。结果和 fdlibm 原样有千分之几的输入差 1 ulp。`jsmath::fused` 在同样的地方用 `mul_add`，是默认；`jsmath::plain` 照源码先乘后加，开 `plain` 特性时顶层换成它。
3. Chrome 又不一样。headless Chromium 145 在这台 Mac 上量过，每个函数 25 万个输入：exp、log、tan、asin、acos、atan、atan2 和 `plain` 一个不差，和这台 Node 差万分之五到千分之八；sin、cos 和两种都差约 2%（推断：Chrome 的 sin、cos 用的是 glibc 那份，这里没移）。网页上的 JS 和这台 Node 出的结果本来就可能不一样。

## 标准答案

```bash
node tools/rust/jsmath-vectors.mjs   # 约 1.5 秒，写 out/rust-golden/jsmath/（约 280 MB，不进仓库）
cd rust && cargo test -p jsmath      # 约 2 秒（调试版），22 项，要 0 处不一样
```

`DSP_GOLDEN` 设了就读 `$DSP_GOLDEN/jsmath`。没有标准答案时测试报错，提示先跑脚本。标准答案只对同一种系统有效（pow 和收缩都跟构建走）。

| 文件 | 条数 | 一条 |
| --- | --- | --- |
| `exp` `log` `sin` `cos` `tan` `asin` `acos` `atan` `.f64` | 各 1,000,000 | `[x, 结果]` |
| `pow` `atan2` `hypot2` `.f64` | 各 1,000,000 | `[a, b, 结果]`（atan2 是 `[y, x, 结果]`） |
| `hypot3.f64` | 300,000 | `[a, b, c, 结果]` |
| `hypotn` `maxn` `minn` `.f64` | 各 100,000 | `[个数, 参数×6（不足补 0）, 结果]` |
| `round` `fround` `max` `min` `int32` `.f64` | 各 200,000 | int32 是 `[x, x\|0, x>>>0]` |
| `sign` `imul` `clz32` `.f64` | 50,000、100,000、100,000 | |
| `tostring.txt` `tofixed.txt` `radix.txt` | 各 300,000 | 一行：x 的位（16 位十六进制）、位数或进制、结果 |

`.f64` 是小端 f64 的定长记录；比的时候比位，NaN 算一样。输入是定种子的伪随机，混了全位随机、规划器用到的范围（exp 的 [-50, 0]、log 的 mulberry32 输出、pow 的 (0, 2] 底和 [0, 1] 指数、[-10, 10] 的角、n·π/2 附近和要大约化的大参数、格子坐标差）、各分支的边界和特殊值（±0、次正规、NaN、±∞、整数、半整数、10 的幂附近、两个最短写法一样近的数）。用 `--jitless` 和只开解释器各出一遍，结果一样（只有几个输入 NaN 的位不同），所以不受 JIT 档位影响。
