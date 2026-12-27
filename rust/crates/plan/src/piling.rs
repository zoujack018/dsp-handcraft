//! 自动集装机的叠层模型（src/plan/piling.js）。规则和推导见 JS 那边的注释（game-rules 第 36 条；推断，没进游戏验）。
//! 带上的货物记成 c[1..4]：每分钟各有几个 1~4 层的货物（c[0] 不用，照 JS 留着）。格位 = 货物数，物品 = 层数合计。
//! JS 的 REACH 缓存（pileReach 按 cap|k 记结果）只为快，这里不要：每次现算，结果一样。

use model::ids::ItemKey;

/// 一条带每分钟占的格位过了单条带运力的这么多（极速带 1700 / 1800）就在下游放一台集装机
pub const STACK_AT: f64 = 17.0 / 18.0;

/// 带上的货物：c[k] 是每分钟 k 层的货物数（k = 1..4），c[0] 不用
pub type Cargo = [f64; 5];

/// slotsOf：格位（每分钟的货物数）
pub fn slots_of(c: &Cargo) -> f64 {
    c[1] + c[2] + c[3] + c[4]
}

/// itemsOf：物品数（层数合计）
pub fn items_of(c: &Cargo) -> f64 {
    c[1] + 2.0 * c[2] + 3.0 * c[3] + 4.0 * c[4]
}

/// solve4：解 4 元线性方程组 A x = b（部分选主元消去，A 按行）。运算先后同 JS
fn solve4(a: &[[f64; 4]; 4], b: &[f64; 4]) -> [f64; 4] {
    let mut m = [[0.0; 5]; 4];
    for i in 0..4 {
        m[i][..4].copy_from_slice(&a[i]);
        m[i][4] = b[i];
    }
    for i in 0..4 {
        let mut p = i;
        for r in i + 1..4 {
            if m[r][i].abs() > m[p][i].abs() {
                p = r;
            }
        }
        if p != i {
            m.swap(i, p);
        }
        for r in 0..4 {
            // JS 的 !M[r][i]：0、-0、NaN 都跳过
            if r == i || m[r][i] == 0.0 || m[r][i].is_nan() {
                continue;
            }
            let f = m[r][i] / m[i][i];
            let pivot = m[i];
            for (v, pv) in m[r][i..].iter_mut().zip(&pivot[i..]) {
                *v -= f * pv;
            }
        }
    }
    [
        m[0][4] / m[0][0],
        m[1][4] / m[1][1],
        m[2][4] / m[2][2],
        m[3][4] / m[3][3],
    ]
}

#[allow(clippy::neg_cmp_op_on_partial_ord)] // 照 JS 的 !(a > b)：NaN 时也成立
/// pileOnce(c, cap, fresh)：过一台集装机之后带上的货物（返回新的，不改 c）。cap 是单条带的运力（每分钟格位）；
/// fresh 是上一台之后新放上来的单个物品（每分钟，JS 默认 Infinity），一台最多少掉这么多个货物，超了按比例收小
pub fn pile_once(c: &Cargo, cap: f64, fresh: f64) -> Cargo {
    let s = slots_of(c);
    let p = c[1] + c[2] + c[3]; // 不满 4 层的货物
    if !(p > 1e-9) {
        return *c;
    }
    let g = jsmath::min(1.0, jsmath::max(0.0, 1.0 - s / cap)); // 下一个格位空着的概率：手里那个落单
    let q = [0.0, c[1] / p, c[2] / p, c[3] / p];
    // t[a][a2]：手里留着 a 层（0 是空的）时来一个不满 4 层的货物 b，之后留着 a2 层
    let mut t = [[0.0f64; 4]; 4];
    for b in 1..=3 {
        t[0][b] += q[b];
        for a in 1..=3 {
            t[a][b] += g * q[b]; // 落单：手里那个原样出去，新来的留着
            t[a][(a + b).saturating_sub(4)] += (1.0 - g) * q[b]; // 合上：不超过 4 层出一个（留 0），超过出一个 4 层、余下的留着
        }
    }
    // 稳态分布 π：π T = π，各项和为 1（第一个方程换成归一化）
    let mut am = [[1.0; 4]; 4];
    for (row, j) in am.iter_mut().skip(1).zip(1..=3) {
        for a in 0..4 {
            row[a] = t[a][j] - if a == j { 1.0 } else { 0.0 };
        }
    }
    let pi = solve4(&am, &[1.0, 0.0, 0.0, 0.0]);
    // 每来一个不满 4 层的货物，手里有东西时出一个：落单出 a 层，合上出 min(4, a + b) 层
    let mut o = [0.0f64; 5];
    for a in 1..=3 {
        o[a] += pi[a] * g;
        for b in 1..=3 {
            o[(a + b).min(4)] += pi[a] * (1.0 - g) * q[b];
        }
    }
    let out = [0.0, o[1] * p, o[2] * p, o[3] * p, c[4] + o[4] * p];
    let drop = s - slots_of(&out);
    if !(drop > fresh) {
        return out;
    }
    let k = jsmath::max(0.0, fresh) / drop;
    let mut r = [0.0; 5];
    for i in 0..5 {
        r[i] = c[i] + (out[i] - c[i]) * k;
    }
    r
}

/// pileReach(cap, k)：一条带放 k 台集装机最多运多少（每分钟物品）：每台放在格位到 STACK_AT 的地方，每台之后下游补单个物品，
/// 最后一台之后补到满带。k 照 JS 的 for (i = 0; i < k; i++) 数（小数也照走）
pub fn pile_reach(cap: f64, k: f64) -> f64 {
    let mut c: Cargo = [0.0; 5];
    let mut i = 0.0;
    while i < k {
        let add = jsmath::max(0.0, cap * STACK_AT - slots_of(&c));
        c[1] += add;
        c = pile_once(&c, cap, add);
        i += 1.0;
    }
    items_of(&c) + cap - slots_of(&c)
}

/// pileCapOf(slot, pileModel)：开自动集装机时产物带一条按多少运力排。pileModel 不写（None：JS 的 null、undefined）按叠满 4 层算 slot × 4；
/// 大于 0 时按一条带最多放 ⌊pileModel⌋ 台集装机够得着的
pub fn pile_cap_of(slot: f64, pile_model: Option<f64>) -> f64 {
    match pile_model {
        Some(m) if m > 0.0 => pile_reach(slot, m.floor()),
        _ => slot * 4.0,
    }
}

/// productCap：产物带一条最多运多少（layout/belts.js 的 pileCap）。slot 是单条带每分钟的格位；stack、sorterStack、pilers、pileModel 是 route 选项。
/// 集装分拣器叠层（sorterStack > 1；JS 的 sorterStack || 1：0、NaN 按 1）时按格位 × 层数；开自动集装机时按 pileCapOf；都没有时就是单条带
pub fn product_cap(
    slot: f64,
    stack: f64,
    sorter_stack: f64,
    pilers: bool,
    pile_model: Option<f64>,
) -> f64 {
    let belt_cap = slot * stack;
    let ss = if sorter_stack != 0.0 && !sorter_stack.is_nan() {
        sorter_stack
    } else {
        1.0
    };
    if ss > 1.0 {
        jsmath::max(belt_cap, slot * sorter_stack)
    } else {
        jsmath::max(
            if pilers {
                jsmath::max(belt_cap, pile_cap_of(slot, pile_model))
            } else {
                belt_cap
            },
            slot,
        )
    }
}

/// itemPileCap(o, slot, id, all)：单独定过集装机台数的物品（route 选项 pileItems）按它定的算，别的照 all
pub fn item_pile_cap(
    own: Option<&[[f64; 2]]>,
    slot: f64,
    stack: f64,
    sorter_stack: f64,
    id: ItemKey,
    all: f64,
) -> f64 {
    let Some(list) = own else { return all };
    let id = f64::from(id.real().0);
    match list.iter().find(|x| x[0] == id) {
        Some(x) => product_cap(slot, stack, sorter_stack, x[1] > 0.0, Some(x[1])),
        None => all,
    }
}

/// takeItems(c, e)：取料 e 个（每分钟），原地改 c：先把 2 层的减成单个、再减 3 层的、最后减 4 层的；都是单个了才减格位
pub fn take_items(c: &mut Cargo, mut e: f64) {
    let mut k = 2;
    while k <= 4 && e > 0.0 {
        let m = jsmath::min(c[k], e / (k - 1) as f64);
        c[k] -= m;
        c[1] += m;
        e -= m * (k - 1) as f64;
        k += 1;
    }
    if e > 0.0 {
        c[1] = jsmath::max(0.0, c[1] - e);
    }
}
