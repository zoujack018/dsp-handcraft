//! 初始解（place.js 的 wholeBlocks、splitOver、layeredRows、wrapRows、initialStates）
use model::golden::fast::HashSet;

use model::golden::fast::IndexMap;
use model::{Block, Dict, Graph, SearchState};

use super::moves::{compact, truthy};
use crate::caps::{layers, BlockCaps};
use crate::shared::lanky_width;

/// wholeBlocks：每组一块，块号就是组号
pub fn whole_blocks(graph: &Graph) -> Dict<Block> {
    graph
        .groups
        .iter()
        .map(|g| {
            (
                g.id.clone(),
                Block {
                    gid: g.id.clone(),
                    n: g.count,
                },
            )
        })
        .collect()
}

/// splitOver：台数超过 caps（每块最多几台）的块就地切成 ⌈台数 ÷ 最多几台⌉ 块、台数尽量平均，在同一行里挨着放。
/// 新块 ID 照 wrapRows 的写法（组ID~w序号），跳过已有的；空列给切开后最左那块。没有超的块（或没给 caps）时原样返回
pub fn split_over(st: SearchState, caps: Option<&BlockCaps>) -> SearchState {
    let Some(caps) = caps else {
        return st;
    };
    let Some(blocks) = st.blocks.as_ref() else {
        return st;
    };
    let over = |b: &Block| caps.get(&b.gid).is_some_and(|c| b.n > c);
    if !blocks.values().any(over) {
        return st;
    }
    let mut used: HashSet<String> = blocks.keys().cloned().collect();
    let mut pieces: IndexMap<String, Vec<String>> = IndexMap::default();
    let mut out: Dict<Block> = Dict::new();
    for (bid, b) in blocks.iter() {
        if !over(b) {
            out.insert(bid.clone(), b.clone());
            continue;
        }
        let k = (b.n / caps.get(&b.gid).expect("超了就有 cap")).ceil();
        let mut ids = Vec::new();
        let mut p = 0u64;
        let mut i = 0.0;
        while i < k {
            while used.contains(&format!("{}~w{p}", b.gid)) {
                p += 1;
            }
            let id = format!("{}~w{p}", b.gid);
            used.insert(id.clone());
            out.insert(
                id.clone(),
                Block {
                    gid: b.gid.clone(),
                    n: (b.n / k).floor() + if i < b.n % k { 1.0 } else { 0.0 },
                },
            );
            ids.push(id);
            i += 1.0;
        }
        pieces.insert(bid.clone(), ids);
    }
    let mut pads: Dict<f64> = Dict::new();
    for (bid, &v) in st.pads.iter() {
        let k = pieces.get(bid).and_then(|ids| ids.first()).unwrap_or(bid);
        pads.insert(k.clone(), v);
    }
    let rows = st
        .rows
        .iter()
        .map(|r| {
            r.iter()
                .flat_map(|bid| match pieces.get(bid) {
                    Some(ids) => ids.clone(),
                    None => vec![bid.clone()],
                })
                .collect()
        })
        .collect();
    SearchState {
        rows,
        pads,
        blocks: Some(out),
        streets: st.streets,
        extra: st.extra,
    }
}

/// layeredRows：按最长路径分层，一层一行，整组不拆
pub fn layered_rows(graph: &Graph) -> Vec<Vec<String>> {
    let l = layers(graph);
    let mut rows: Vec<Vec<String>> = Vec::new();
    for g in &graph.groups {
        let k = l[&g.id] as usize;
        if rows.len() <= k {
            rows.resize(k + 1, Vec::new());
        }
        rows[k].push(g.id.clone());
    }
    compact(rows)
}

/// wrapRows：按目标宽度折行。组按生产层级从原料往成品排，一行放满就换行，放不下的组拆成两块；
/// 奇数行倒序（蛇形），奇数行整体右移半个工厂（制造台 2 列、熔炉 1 列）
pub fn wrap_rows(graph: &Graph, width: f64) -> SearchState {
    let l = layers(graph);
    let mut groups: Vec<_> = graph.groups.iter().collect();
    groups.sort_by_key(|g| l[&g.id]); // 稳定排序，同 JS 的 L.get(a.id) - L.get(b.id)
    let mut rows: Vec<Vec<String>> = vec![Vec::new()];
    let mut blocks: Dict<Block> = Dict::new();
    let mut w = 0.0;
    for g in groups {
        let mut left = g.count;
        let mut part = 0u64;
        while left > 0.0 {
            // 空行至少放一台，防止死循环
            let room = jsmath::max(
                if w == 0.0 { 1.0 } else { 0.0 },
                ((width - w - g.trailing) / g.pitch).floor(),
            );
            // 行尾只剩一台的空间、而组还剩不少时，宁可换行，避免切出一台的小块
            if room <= 0.0 || (room == 1.0 && left > 2.0 && w > 0.0) {
                rows.push(Vec::new());
                w = 0.0;
                continue;
            }
            let n = jsmath::min(room, left);
            let bid = if part == 0 && n == g.count {
                g.id.clone()
            } else {
                format!("{}~w{part}", g.id)
            };
            blocks.insert(
                bid.clone(),
                Block {
                    gid: g.id.clone(),
                    n,
                },
            );
            rows.last_mut().expect("至少一行").push(bid);
            w += n * g.pitch + g.trailing;
            left -= n;
            part += 1;
        }
    }
    for (i, r) in rows.iter_mut().enumerate() {
        if i % 2 == 1 {
            r.reverse();
        }
    }
    let mut pads: Dict<f64> = Dict::new();
    for (i, r) in rows.iter().enumerate() {
        if i % 2 == 1 && !r.is_empty() {
            let gid = &blocks.get(&r[0]).expect("刚放的块").gid;
            let pitch = graph.group_by_id(gid).expect("图里的组").pitch;
            pads.insert(r[0].clone(), if pitch == 4.0 { 2.0 } else { 1.0 });
        }
    }
    SearchState {
        rows: compact(rows),
        pads,
        blocks: Some(blocks),
        streets: None,
        extra: IndexMap::default(),
    }
}

/// initialStates：按层排布 + 几种目标宽度的折行排布。usable 是限宽时一行里能放工厂的列数；给了 caps 时超运力的块切开（splitOver）；
/// lanky 时注定排成细长的行宽不要（layout/shared.js 的 lankyWidth）
pub fn initial_states(
    graph: &Graph,
    usable: Option<f64>,
    caps: Option<&BlockCaps>,
    lanky: bool,
) -> Vec<SearchState> {
    let total = graph.groups.iter().fold(0.0, |a, g| a + g.width);
    let widest = graph.groups.iter().fold(f64::NEG_INFINITY, |a, g| {
        jsmath::max(a, g.pitch * 2.0 + g.trailing)
    });
    let limited = truthy(usable);
    let u = usable.unwrap_or(f64::NAN);
    let mut states = Vec::new();
    if !limited {
        let st = SearchState {
            rows: layered_rows(graph),
            pads: Dict::new(),
            blocks: Some(whole_blocks(graph)),
            streets: None,
            extra: IndexMap::default(),
        };
        states.push(split_over(st, caps));
    }
    let mut seen: Vec<f64> = Vec::new();
    let r0 = if limited { (total / u).ceil() } else { 1.0 };
    let mut r = r0;
    while r <= r0 + 7.0 {
        for slack in [0.0, 4.0] {
            let mut w = jsmath::max(widest, (total / r).ceil() + slack);
            if limited {
                w = jsmath::min(w, u);
            }
            // seen 是 Set：SameValueZero
            if seen.iter().any(|&x| x == w || (x.is_nan() && w.is_nan())) {
                continue;
            }
            seen.push(w);
            if lanky && lanky_width(w, total) {
                continue;
            }
            states.push(split_over(wrap_rows(graph, w), caps));
        }
        r += 1.0;
    }
    states
}
