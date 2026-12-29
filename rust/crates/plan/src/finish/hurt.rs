//! 跨线的块：收尾差在哪几处。千台的一块常常只差一两处（一台没电、一条带没地方放喷涂机），整张扔掉重搜太贵：
//! 记下是哪几处、每一行从哪两台中间切开离它最近，JS 那边照着拉开几列再收尾一次（plan/mend.js）。
use model::layout::Layout;
use std::cell::RefCell;

/// 左右几格以内算一处、算够得着（供电范围的一半出头）
const NEAR: f64 = 12.0;

/// 哪种毛病、写好的那一处
type Spot = (&'static str, String);
thread_local! {
    static LIST: RefCell<Option<Vec<Spot>>> = const { RefCell::new(None) };
}

/// 开一张新的；on 为假时后面都不记
pub fn start(on: bool) {
    LIST.with(|v| *v.borrow_mut() = on.then(Vec::new));
}
pub fn forget(kinds: &[&str]) {
    LIST.with(|v| {
        if let Some(v) = v.borrow_mut().as_mut() {
            v.retain(|x| !kinds.contains(&x.0));
        }
    });
}
pub fn take() -> Option<Vec<String>> {
    let list = LIST.with(|v| v.borrow_mut().take())?;
    (!list.is_empty()).then(|| list.into_iter().map(|x| x.1).collect())
}

/// 缺电的那几处 far：不一处处记，找最少几个「从这里拉开就放得下一座、都够得着」的地方（工厂之间的缝，设施放在那一行正中）
pub fn note_power(l: &Layout, far: &[[f64; 2]], cover: f64, [kx, ky]: [f64; 2]) {
    if far.is_empty() || LIST.with(|v| v.borrow().is_none()) {
        return;
    }
    let mut spots: Vec<[f64; 2]> = Vec::new();
    for q in l.pos.values() {
        let y = l.row_cy[q.row as usize];
        for (i, &c) in q.centers.iter().enumerate() {
            spots.push([if i == 0 { q.x0 } else { (q.centers[i - 1] + c) / 2.0 }, y]);
        }
    }
    // 拉开几列以后两边各远出去一格半
    let reach = |s: &[f64; 2], t: &[f64; 2]| {
        let dx = kx * ((s[0] - t[0]).abs() + 1.5);
        let dy = ky * (s[1] - t[1]);
        dx * dx + dy * dy <= cover * cover
    };
    spots.retain(|s| far.iter().any(|t| reach(s, t)));
    let mut left: Vec<[f64; 2]> = far.to_vec();
    while !left.is_empty() {
        let mut best: Option<([f64; 2], usize)> = None;
        for s in &spots {
            let n = left.iter().filter(|t| reach(s, t)).count();
            // 一样多的取坐标小的：spots 的先后跟着哈希表走，不能作数
            if n > 0 && best.is_none_or(|(b, m)| n > m || (n == m && (s[0], s[1]) < (b[0], b[1]))) {
                best = Some((*s, n));
            }
        }
        let Some((s, _)) = best else {
            note(l, "power", &left[..1]);
            return;
        };
        left.retain(|t| !reach(&s, t));
        note(l, "power", &[s]);
    }
}
/// 差在 at 这些格（离得近的算一处）。每处写成「种类|几格|列|行|第几行,块,第几台前;…」，块和台照现在的布局找，后面再平移也不变
pub fn note(l: &Layout, kind: &'static str, at: &[[f64; 2]]) {
    if LIST.with(|v| v.borrow().is_none()) {
        return;
    }
    let mut spots: Vec<([f64; 2], usize)> = Vec::new();
    for p in at {
        let near = |q: &[f64; 2]| (q[0] - p[0]).abs() <= NEAR && (q[1] - p[1]).abs() <= 8.0;
        match spots.iter_mut().find(|q| near(&q.0)) {
            Some(q) => q.1 += 1,
            None => spots.push((*p, 1)),
        }
    }
    for (p, n) in spots {
        let mut cuts: Vec<(u32, f64, String)> = Vec::new();
        for q in l.pos.values() {
            for (i, &c) in q.centers.iter().enumerate() {
                let b = match i {
                    0 => q.x0,
                    _ => (q.centers[i - 1] + c) / 2.0,
                };
                let d = (b - p[0]).abs();
                match cuts.iter_mut().find(|x| x.0 == q.row) {
                    Some(x) if x.1 <= d => {}
                    Some(x) => (x.1, x.2) = (d, format!("{},{},{i}", q.row, q.bid)),
                    None => cuts.push((q.row, d, format!("{},{},{i}", q.row, q.bid))),
                }
            }
        }
        // 这一行到不了那里的（右边没东西）不用切
        cuts.retain(|x| x.1 <= NEAR);
        let far = |row: u32| l.row_cy[row as usize] - p[1];
        let cuts: Vec<String> = (cuts.iter())
            .map(|x| format!("{},{}", x.2, far(x.0)))
            .collect();
        let s = format!("{kind}|{n}|{}|{}|{}", p[0], p[1], cuts.join(";"));
        LIST.with(|v| v.borrow_mut().as_mut().expect("开着").push((kind, s)));
    }
}
