//! 初始顺序（typeset.js 的 adjacency、jacobiEigen、laplacianEigen、spectralOrder、spectralSnake、layeredOrder）：
//! 按组之间的物品流建图，拉普拉斯矩阵第二小特征值的特征向量（Fiedler 向量）给每组一个坐标，上下游挨得近。
//! 浮点运算的先后照抄 JS（Jacobi 旋转、行和、边权累加），只用加减乘除和 sqrt（两边都是正确舍入），和 V8 逐位一样。
use std::cmp::Ordering;

use model::graph::Graph;

use crate::caps::layers;

/// adjacency 的结果：组号（graph.groups 的先后）和边权矩阵 A（对称，对角是 0）
#[derive(Clone, Debug, PartialEq)]
pub struct Adjacency {
    pub ids: Vec<String>,
    pub a: Vec<Vec<f64>>,
}

/// adjacency(graph)：组之间的边权，有一股流就算 1，流量大的略多（一条极速带 1800/分）。
/// 按 graph.items 的先后、每样物品的消费者的先后累加（浮点加法的先后照抄）
pub fn adjacency(graph: &Graph) -> Adjacency {
    let ids: Vec<String> = graph.groups.iter().map(|g| g.id.clone()).collect();
    let n = ids.len();
    let mut a = vec![vec![0.0; n]; n];
    for f in graph.items.values() {
        if f.producer == "RAW" {
            continue;
        }
        let Some(i) = graph.by_id.get(f.producer.as_str()) else {
            continue;
        };
        let i = i.0 as usize;
        for c in &f.consumers {
            let Some(j) = graph.by_id.get(c.to.as_str()) else {
                continue;
            };
            let j = j.0 as usize;
            if i == j {
                continue;
            }
            let w = 1.0 + c.rate / 1800.0;
            a[i][j] += w;
            a[j][i] += w;
        }
    }
    Adjacency { ids, a }
}

/// jacobiEigen 的结果：特征值，特征向量（vectors[k][i]：第 i 个特征向量的第 k 个分量）
#[derive(Clone, Debug, PartialEq)]
pub struct Eigen {
    pub values: Vec<f64>,
    pub vectors: Vec<Vec<f64>>,
}

/// jacobiEigen(M)：对称矩阵的特征分解（循环 Jacobi 旋转，最多 100 遍，非对角平方和小于 1e-20 停，|a[p][q]| < 1e-14 的不转）。
/// 每一步的运算和先后照抄 JS（先改两列、再改两行、再改 V），结果逐位一样
pub fn jacobi_eigen(m: &[Vec<f64>]) -> Eigen {
    let n = m.len();
    // 按行摊平：a[k·n + p] 是 JS 的 a[k][p]
    let mut a = vec![0.0; n * n];
    for (i, row) in m.iter().enumerate() {
        assert_eq!(row.len(), n, "jacobiEigen：要方阵");
        a[i * n..(i + 1) * n].copy_from_slice(row);
    }
    let mut v = vec![0.0; n * n];
    for i in 0..n {
        v[i * n + i] = 1.0;
    }
    for _sweep in 0..100 {
        let mut off = 0.0;
        for p in 0..n {
            for q in p + 1..n {
                off += a[p * n + q] * a[p * n + q];
            }
        }
        if off < 1e-20 {
            break;
        }
        for p in 0..n {
            for q in p + 1..n {
                let apq = a[p * n + q];
                if apq.abs() < 1e-14 {
                    continue;
                }
                let theta = (a[q * n + q] - a[p * n + p]) / (2.0 * apq);
                let t = (if theta >= 0.0 { 1.0 } else { -1.0 })
                    / (theta.abs() + (theta * theta + 1.0).sqrt());
                let c = 1.0 / (t * t + 1.0).sqrt();
                let s = t * c;
                for k in 0..n {
                    let akp = a[k * n + p];
                    let akq = a[k * n + q];
                    a[k * n + p] = c * akp - s * akq;
                    a[k * n + q] = s * akp + c * akq;
                }
                for k in 0..n {
                    let apk = a[p * n + k];
                    let aqk = a[q * n + k];
                    a[p * n + k] = c * apk - s * aqk;
                    a[q * n + k] = s * apk + c * aqk;
                }
                for k in 0..n {
                    let vkp = v[k * n + p];
                    let vkq = v[k * n + q];
                    v[k * n + p] = c * vkp - s * vkq;
                    v[k * n + q] = s * vkp + c * vkq;
                }
            }
        }
    }
    Eigen {
        values: (0..n).map(|i| a[i * n + i]).collect(),
        vectors: (0..n).map(|k| v[k * n..(k + 1) * n].to_vec()).collect(),
    }
}

/// laplacianEigen 的结果：组号、特征向量（同 Eigen）、按特征值从小到大的下标
#[derive(Clone, Debug, PartialEq)]
pub struct LapEigen {
    pub ids: Vec<String>,
    pub vectors: Vec<Vec<f64>>,
    pub idx: Vec<usize>,
}

/// 拉普拉斯矩阵：非对角是 −A（0 取反得 −0，同 JS），对角是 A 这一行的和（从 0 起按下标加）
pub fn laplacian(adj: &Adjacency) -> Vec<Vec<f64>> {
    adj.a
        .iter()
        .enumerate()
        .map(|(i, row)| {
            let mut r: Vec<f64> = row.iter().map(|v| -v).collect();
            r[i] = row.iter().fold(0.0, |s, v| s + v);
            r
        })
        .collect()
}

/// laplacianEigen(graph)：生产图拉普拉斯矩阵的特征分解，按特征值从小到大的下标（稳定排序，一样大的按原来的先后）。
/// JS 按 graph 缓存（WeakMap），这里调用方算一次传下去（TsCtx::eigen）。特征值有 NaN 时 JS 的比较不自洽，这里当相等（真实的图没有）
pub fn laplacian_eigen(graph: &Graph) -> LapEigen {
    let adj = adjacency(graph);
    let lap = laplacian(&adj);
    let Eigen { values, vectors } = jacobi_eigen(&lap);
    let mut idx: Vec<usize> = (0..values.len()).collect();
    idx.sort_by(|&x, &y| values[x].partial_cmp(&values[y]).unwrap_or(Ordering::Equal));
    LapEigen {
        ids: adj.ids,
        vectors,
        idx,
    }
}

/// JS 的 `a - b || …` 里数的那一段（a − b 是 0 或 NaN 时看下一段）：有限的数相减是 0 就是相等，所以就是数的大小；NaN 当相等
fn num_cmp(a: f64, b: f64) -> Ordering {
    a.partial_cmp(&b).unwrap_or(Ordering::Equal)
}

/// spectralOrder(graph)：谱排序，组按 Fiedler 向量的分量从小到大（一样大按层、再按原来的先后）。不超过 2 组时照原来的先后（不用 eigen）
pub fn spectral_order(graph: &Graph, eigen: &LapEigen) -> Vec<String> {
    let n = graph.groups.len();
    if n <= 2 {
        return graph.groups.iter().map(|g| g.id.clone()).collect();
    }
    let f = eigen.idx[1];
    let layer = layers(graph);
    let mut pts: Vec<(usize, f64, u32)> = eigen
        .ids
        .iter()
        .enumerate()
        .map(|(i, id)| (i, eigen.vectors[i][f], layer_of(&layer, id)))
        .collect();
    pts.sort_by(|x, y| num_cmp(x.1, y.1).then(x.2.cmp(&y.2)).then(x.0.cmp(&y.0)));
    pts.into_iter()
        .map(|(i, _, _)| eigen.ids[i].clone())
        .collect()
}

fn layer_of(layer: &model::golden::fast::IndexMap<String, u32>, id: &str) -> u32 {
    *layer
        .get(id)
        .unwrap_or_else(|| panic!("layers 里没有组 {id}"))
}

/// spectralSnake(graph, R)：二维谱排序（蛇形读出）。第 2、3 小特征值的特征向量给每组一个平面坐标 (u, v)：按 u 排好、按组宽累计切成 R 条带，
/// 带里按 v 从小到大、奇数带反过来，连起来就是队。不超过 3 组或 R ≤ 1 时同 spectralOrder
pub fn spectral_snake(graph: &Graph, eigen: &LapEigen, r: f64) -> Vec<String> {
    let n = graph.groups.len();
    if n <= 3 || r <= 1.0 {
        return spectral_order(graph, eigen);
    }
    assert!(
        r.fract() == 0.0 && r < 1e9,
        "spectralSnake：R 要是整数（{r}）"
    );
    let (f, h) = (eigen.idx[1], eigen.idx[2]);
    let layer = layers(graph);
    struct Pt {
        i: usize,
        u: f64,
        v: f64,
        l: u32,
        w: f64,
    }
    let mut pts: Vec<Pt> = eigen
        .ids
        .iter()
        .enumerate()
        .map(|(i, id)| Pt {
            i,
            u: eigen.vectors[i][f],
            v: eigen.vectors[i][h],
            l: layer_of(&layer, id),
            w: graph
                .group_by_id(id)
                .unwrap_or_else(|| panic!("spectralSnake：没有组 {id}"))
                .width,
        })
        .collect();
    pts.sort_by(|x, y| num_cmp(x.u, y.u).then(x.l.cmp(&y.l)).then(x.i.cmp(&y.i)));
    // 总宽按排好的先后加（同 JS 的 reduce）
    let total = pts.iter().fold(0.0, |a, p| a + p.w);
    let nb = r as usize;
    let mut bands: Vec<Vec<Pt>> = (0..nb).map(|_| Vec::new()).collect();
    let mut acc = 0.0;
    for p in pts {
        let at = jsmath::min(r - 1.0, (((acc + p.w / 2.0) * r) / total).floor());
        assert!(
            at >= 0.0 && at < r,
            "spectralSnake：带号 {at} 出界（总宽 {total}）"
        );
        acc += p.w;
        bands[at as usize].push(p);
    }
    let mut seq = Vec::with_capacity(n);
    for (k, mut b) in bands.into_iter().enumerate() {
        b.sort_by(|x, y| num_cmp(x.v, y.v).then(x.i.cmp(&y.i)));
        if k % 2 == 1 {
            b.reverse();
        }
        seq.extend(b.into_iter().map(|p| eigen.ids[p.i].clone()));
    }
    seq
}

/// layeredOrder(graph)：按层排序（最长路径分层，同层按原来的先后；同主干内核的折行初始解）
pub fn layered_order(graph: &Graph) -> Vec<String> {
    let layer = layers(graph);
    let mut gs: Vec<(&str, u32)> = graph
        .groups
        .iter()
        .map(|g| (g.id.as_str(), layer_of(&layer, &g.id)))
        .collect();
    gs.sort_by_key(|x| x.1);
    gs.into_iter().map(|(id, _)| id.to_string()).collect()
}
