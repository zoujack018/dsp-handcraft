# 标准 JSON 的格式

JS 写（`tools/rust/cjson.mjs` 的 `cjson`），Rust 读写（`golden::parse`、`golden::to_text`）。Rust 读进来再写回去一字不差。

## 普通的值

- 紧凑，没有空白，一份一行。
- `null`、`true`、`false`、字符串：同 `JSON.stringify`（字符串的转义也一样）。
- 有限的数（-0 除外）：同 `JSON.stringify`，就是 JS 最短往返的写法（`0.1`、`1e-7`、`1e+21`）。Rust 用 serde_json 的 `float_roundtrip` 读回逐位一样；写的时候照 ECMAScript 的 Number::toString 排（`golden::js_num`）。
- 普通对象：键照 `Object.keys` 的先后。值是 `undefined` 的键照写，和没有这个键分得开。
- 真对象里以 `$` 开头的键多加一个 `$`（`"$x"` 写成 `"$$x"`），读的时候去掉。
- 数组：照下标。有空洞、数组上另挂属性的报错。

## 标签

别的值写成只有一个键的对象，键是下面之一。

| 写法 | 是什么 |
| --- | --- |
| `{"$undef":1}` | `undefined` |
| `{"$num":"-0"}` | -0；另外三种是 `"NaN"`、`"Infinity"`、`"-Infinity"` |
| `{"$map":[[k,v],…]}` | Map，照插入的先后；键保留类型（数是数、字符串是字符串） |
| `{"$set":[v,…]}` | Set，照插入的先后 |
| `{"$typed":["Int32Array",[…]]}` | 类型数组，元素照数的写法 |
| `{"$group":"g3"}` | graph 的组对象：只在 `graph.groups` 里写全，别处（布局 `pos` 的 `g`、`graph.byId` 的值）只写组号；Rust 读成组下标（`model::GroupIdx`） |
| `{"$tight":"g3"}` | 跨线图的一块里这个组排紧那套几何的对象（`g.tight`）：只在 `graph.groups` 那一项的 `tight` 里写全，布局 `pos` 的 `g` 只写组号；Rust 读成组下标 + 组数 |
| `{"$fn":"name"}` | 函数，只写名字。导出脚本用 `fn: 'throw'`，碰到函数就报错；route() 的结果里没有 |

## 别的规矩

- 同一个对象出现两次（共享引用）：各写一遍。route() 的结果里除了组对象没有共享引用（导出时查过）。有环报错。
- 不支持（报错）：BigInt、类的实例（原型不是 Object）。Symbol 键和不可枚举的属性不写（同 JSON）。
- Rust 里对象分两种：读进来的是 `Value::Obj`，键的先后算数；model 的结构体写出来是 `Value::Rec`，比的时候不看键的先后。
  JS 按代码路径陆续加键，同一种记录键的先后会变（比如 legs 的 `broken` 在 `level` 前后都有），这不是数据。
  Map、`Dict`（JS 对象当字典用，如 pads、blocks）、数组的先后都比。

## 比

`golden::diff(标准答案, 实际, 选项)`：

- 数按位比：-0 和 0 不一样；NaN 和 NaN 算一样（格式里不带 NaN 的位）。
- `undefined`、`null`、没有这个键：三样都不一样。
- 报前 `max` 处差（总数照数），路径写法 `$.legs[3].cells[0][2]`、`$.pos{"g3"}.x0`、`$.items{1201}`、Set 的第 i 个 `<i>`。
- 忽略表用同样的写法，`*` 通配一段（`$.legs[*].road`），盖住的连下面的都不比。
