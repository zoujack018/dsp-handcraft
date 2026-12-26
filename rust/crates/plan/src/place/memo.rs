//! 认排法用的键：place.js 的 stateMemo（同一轮退火评估过的排法）和 exactKey 认排法的那两处（canonOf、initWork 的 unique）
use model::golden::fast::HashMap;
use std::rc::Rc;

use model::{Block, Dict, SearchState};

/// stateMemo 记的一条：route() 问过的代价下限（按先后），算完时的代价（被拒的没有）
#[derive(Clone, Debug, Default)]
pub struct MemoEntry {
    pub floors: Vec<f64>,
    pub cost: Option<f64>,
    /// 记下时那张带块号的键：测试数命中里有几次换了块号
    #[cfg(test)]
    pub named: Option<Rc<[u16]>>,
}

/// 0..65535 的整数（−0 也算 0）：JS 的 `(v & 0xffff) === v`
pub(crate) fn small(v: f64) -> bool {
    (0.0..=65535.0).contains(&v) && v.fract() == 0.0
}

/// stateMemo(limit)：同一轮退火里评估过的排法 → 记下的下限和代价。键和 sameState 一样严（块、空列连键的先后），
/// 块 ID、组 ID 按第一次出现编成从 1 起的小整数，连同各段的个数和数值逐个编成一个 16 位的码（都要是 0..65535 的整数，否则不记）。
/// 表满 limit 个就整张挪去旧表、开新表，最多记 2 × limit 个；旧表里查到的挪回新表（照 JS 的 Map 一样会触发换表）。
/// 查、存用哪把键由调用方定：带块号的（[`StateMemo::key`]，同 JS）或者不带的（[`StateMemo::shape`]，换了块号也查得到）
pub struct StateMemo {
    limit: usize,
    ids: HashMap<String, u32>,
    buf: Vec<u16>,
    /// 最近两份空列、块表编好的码：多数动作不改它们，和当前排法共用一份，照抄就行。新编的排第二，又碰到才挪到最前
    tails: Vec<Tail>,
    /// 编号 → 这一块的组、台数、空列（shape 用）
    blocks: Vec<[u16; 3]>,
    now: HashMap<Rc<[u16]>, Rc<MemoEntry>>,
    old: HashMap<Rc<[u16]>, Rc<MemoEntry>>,
}

struct Tail {
    pads: Dict<f64>,
    blocks: Dict<Block>,
    code: Vec<u16>,
}

/// 0..65535 的整数编成一个码，别的 None
fn code(v: f64) -> Option<u16> {
    small(v).then_some(v as u16)
}

impl StateMemo {
    pub fn new(limit: usize) -> Self {
        StateMemo {
            limit,
            ids: HashMap::default(),
            buf: Vec::new(),
            tails: Vec::new(),
            blocks: Vec::new(),
            now: HashMap::default(),
            old: HashMap::default(),
        }
    }

    fn id(&mut self, s: &str) -> u16 {
        if let Some(&v) = self.ids.get(s) {
            return v as u16; // String.fromCharCode 取低 16 位；超过 0xffff 个时 key 最后返回 None
        }
        let v = self.ids.len() as u32 + 1;
        self.ids.insert(s.to_string(), v);
        v as u16
    }

    pub fn set(&mut self, k: Rc<[u16]>, e: Rc<MemoEntry>) {
        self.now.insert(k, e);
        if self.now.len() >= self.limit {
            self.old = std::mem::take(&mut self.now);
        }
    }

    pub fn get(&mut self, k: &Rc<[u16]>) -> Option<Rc<MemoEntry>> {
        if let Some(e) = self.now.get(k) {
            return Some(e.clone());
        }
        let e = self.old.get(k)?.clone();
        self.set(k.clone(), e.clone());
        Some(e)
    }

    /// 排法的键；有别的值（不是 0..65535 的整数、blocks 是 null）时 None，不记
    pub fn key(&mut self, x: &SearchState) -> Option<Rc<[u16]>> {
        let mut buf = std::mem::take(&mut self.buf);
        buf.clear();
        let ok = self.encode(x, &mut buf).is_some() && self.ids.len() <= 0xffff;
        let key = ok.then(|| buf.as_slice().into());
        self.buf = buf;
        key
    }

    /// 依次：行数；每行几块、各块的编号；空列个数，各个的块、几列；块数，各块的编号、组、台数；辅路条数、各条的列号
    fn encode(&mut self, x: &SearchState, buf: &mut Vec<u16>) -> Option<()> {
        buf.push(code(x.rows.len() as f64)?);
        for row in &x.rows {
            buf.push(code(row.len() as f64)?);
            for bid in row {
                buf.push(self.id(bid));
            }
        }
        self.tail(&x.pads, x.blocks.as_ref()?, buf)?;
        let streets = x.streets();
        buf.push(code(streets.len() as f64)?);
        for &v in streets {
            buf.push(code(v)?);
        }
        Some(())
    }

    fn tail(&mut self, pads: &Dict<f64>, blocks: &Dict<Block>, buf: &mut Vec<u16>) -> Option<()> {
        let known = |t: &Tail| t.pads.shares(pads) && t.blocks.shares(blocks);
        if let Some(i) = self.tails.iter().position(known) {
            self.tails.swap(0, i);
            buf.extend_from_slice(&self.tails[0].code);
            return Some(());
        }
        let from = buf.len();
        buf.push(code(pads.len() as f64)?);
        for (bid, &v) in pads.iter() {
            buf.extend([self.id(bid), code(v)?]);
        }
        buf.push(code(blocks.len() as f64)?);
        for (bid, b) in blocks.iter() {
            buf.extend([self.id(bid), self.id(&b.gid), code(b.n)?]);
        }
        self.tails.truncate(1);
        self.tails.push(Tail {
            pads: pads.clone(),
            blocks: blocks.clone(),
            code: buf[from..].to_vec(),
        });
        Some(())
    }

    /// 不带块号的键，从带块号的那把（[`StateMemo::key`]）换出来：行数，每行几块、各块的组、台数、空列，再是辅路。route() 只看这些
    /// （块号只拿来认是不是同一块、写进结果的字），所以两张的这把键一样，route() 问的下限和代价就一样；布局里的块号不一样，不能拿来当同一张用
    pub fn shape(&mut self, key: &[u16]) -> Rc<[u16]> {
        let mut end = 1;
        for _ in 0..key[0] {
            end += 1 + key[end] as usize;
        }
        let (rows, rest) = key.split_at(end);
        let (pads, rest) = rest[1..].split_at(2 * rest[0] as usize);
        let (blocks, streets) = rest[1..].split_at(3 * rest[0] as usize);
        // 行里的块都在块表里（查过）：上一张留下的不用清
        self.blocks.resize(self.ids.len() + 1, [0; 3]);
        for b in blocks.chunks_exact(3) {
            self.blocks[b[0] as usize] = [b[1], b[2], 0];
        }
        for p in pads.chunks_exact(2) {
            self.blocks[p[0] as usize][2] = p[1];
        }
        let buf = &mut self.buf;
        buf.clear();
        buf.push(rows[0]);
        let mut left = &rows[1..];
        while let [n, more @ ..] = left {
            let (row, more) = more.split_at(*n as usize);
            buf.push(*n);
            for &id in row {
                buf.extend(self.blocks[id as usize]);
            }
            left = more;
        }
        buf.extend_from_slice(streets);
        buf.as_slice().into()
    }
}

/// exactKey([rows, blocks, pads, streets || []]) 的等价物：两个排法的这个键一样 ⇔ JS 的 exactKey 一样
/// （行、块、空列连键的先后，数按位比、-0 和 0 不一样、NaN 都一样）。只用来比相等（canonOf、initWork 的 unique）
pub fn exact_state_key(st: &SearchState) -> Vec<u8> {
    let mut k = Vec::with_capacity(256);
    let num = |k: &mut Vec<u8>, v: f64| {
        let bits = if v.is_nan() {
            f64::NAN.to_bits()
        } else {
            v.to_bits()
        };
        k.extend_from_slice(&bits.to_le_bytes());
    };
    let text = |k: &mut Vec<u8>, s: &str| {
        k.extend_from_slice(&(s.len() as u32).to_le_bytes());
        k.extend_from_slice(s.as_bytes());
    };
    k.extend_from_slice(&(st.rows.len() as u32).to_le_bytes());
    for r in &st.rows {
        k.extend_from_slice(&(r.len() as u32).to_le_bytes());
        for b in r {
            text(&mut k, b);
        }
    }
    match &st.blocks {
        None => k.push(0),
        Some(blocks) => {
            k.push(1);
            k.extend_from_slice(&(blocks.len() as u32).to_le_bytes());
            for (bid, b) in blocks.iter() {
                text(&mut k, bid);
                text(&mut k, &b.gid);
                num(&mut k, b.n);
            }
        }
    }
    k.extend_from_slice(&(st.pads.len() as u32).to_le_bytes());
    for (bid, &v) in st.pads.iter() {
        text(&mut k, bid);
        num(&mut k, v);
    }
    let streets = st.streets();
    k.extend_from_slice(&(streets.len() as u32).to_le_bytes());
    for &v in streets {
        num(&mut k, v);
    }
    k
}

/// canonOf：单子里每个初始解和前面哪个一模一样（exactKey），canon[i] 是头一个一样的下标（自己是头一个时等于 i）
pub fn canon_of(states: &[SearchState]) -> Vec<u32> {
    let mut first: HashMap<Vec<u8>, u32> = HashMap::default();
    states
        .iter()
        .enumerate()
        .map(|(i, st)| *first.entry(exact_state_key(st)).or_insert(i as u32))
        .collect()
}
