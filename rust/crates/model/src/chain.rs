//! chainTiles（src/model/layout.js）：一种物品的整条带按流向列出每一格 [x, y, z]，劈开的段里死胡同那一半单独成链（extra）。
use crate::layout::{Cell, Chain, Cont, LabGap, Layout, Leg, LegKind, LegStation, Part, Segment};
use crate::record;

record! {
    /// chainTiles 的结果
    pub struct ChainTiles {
        /// 按流向的每一格
        main: Vec<Cell> = req "main",
        /// 劈开的段里不在主链上的那几半，各自从劈开处往外
        extra: Vec<Vec<Cell>> = req "extra",
        in_port: bool = req "inPort",
        out_port: bool = req "outPort",
        /// 原料从物流站的哪个口出来（入口带 stub 时，取最后一个；JS 是 leg.station 原样）
        in_station: Option<LegStation> = nul "inStation",
        /// 成品进物流站的哪个口
        out_station: Option<LegStation> = nul "outStation",
    }
}

/// range(from, to) 再配上 y：from 到 to（含两端）每格 [x, y, 0]，方向随两头的大小（JS 的 step 按 from <= to 定，NaN 时 -1）
fn run(out: &mut Vec<Cell>, from: f64, to: f64, y: f64) {
    let step = if from <= to { 1.0 } else { -1.0 };
    let mut x = from;
    while if step > 0.0 { x <= to } else { x >= to } {
        out.push([x, y, 0.0]);
        x += step;
    }
}

fn ran(from: f64, to: f64, y: f64) -> Vec<Cell> {
    let mut v = Vec::new();
    run(&mut v, from, to, y);
    v
}

/// chainTiles(layout, chain)：布局拆开传（route() 里还没拼成 Layout 时也能用）；lab_gaps 是 layout.labGaps（没有研究站夹带时 None）
pub fn chain_tiles(
    segments: &[Segment],
    legs: &[Leg],
    lab_gaps: Option<&[LabGap]>,
    chain: &Chain,
) -> ChainTiles {
    let mut main: Vec<Cell> = Vec::new();
    let mut extra: Vec<Vec<Cell>> = Vec::new();
    let mut in_port = false;
    let mut out_port = false;
    let mut in_station = None;
    let mut out_station = None;
    for part in &chain.parts {
        match *part {
            Part::Gap(i) => {
                // 研究站夹带：两台研究站中间那一列，从带头往北到带尾（原地升起那格）
                let g = &lab_gaps.expect("链里有研究站夹带，布局要有 labGaps")[i as usize];
                let mut y = g.y0;
                while y <= g.y1 {
                    main.push([g.x, y, 0.0]);
                    y += 1.0;
                }
            }
            Part::Leg(i) => {
                let l = &legs[i as usize];
                match &l.kind {
                    LegKind::In(k) => {
                        in_port = true;
                        // 物流站：先是站口那两节短带（从站往外），再到走廊里的出入口格（JS 的 if (l.stub)：空数组也算有）
                        if let Some(stub) = &k.stub {
                            main.extend_from_slice(stub);
                            in_station = k.station.clone();
                        }
                        if let Some(pre) = &k.pre {
                            main.extend_from_slice(pre);
                        }
                        if k.direct != Some(true) && l.seam.is_none() {
                            main.push([k.edge, k.py, 0.0]);
                        }
                        main.extend_from_slice(&l.cells);
                    }
                    LegKind::Out(k) => {
                        out_port = true;
                        main.extend_from_slice(&l.cells);
                        if k.direct != Some(true) && l.seam.is_none() {
                            main.push([k.edge, k.py, 0.0]);
                        }
                        if let Some(post) = &k.post {
                            main.extend_from_slice(post);
                        }
                        if let Some(stub) = &k.stub {
                            main.extend(stub.iter().rev().copied());
                            out_station = k.station.clone();
                        }
                    }
                    LegKind::Link(_) => main.extend_from_slice(&l.cells),
                }
            }
            Part::Seg(i) => {
                let s = &segments[i as usize];
                match s.split {
                    None => {
                        if s.dir > 0.0 {
                            run(&mut main, s.a, s.b, s.y);
                        } else {
                            run(&mut main, s.b, s.a, s.y);
                        }
                    }
                    Some(split) => {
                        let left = if split > s.a {
                            ran(split - 1.0, s.a, s.y)
                        } else {
                            Vec::new()
                        };
                        let right = ran(split, s.b, s.y);
                        match s.cont {
                            Some(Cont::L) => {
                                main.extend(left);
                                if !right.is_empty() {
                                    extra.push(right);
                                }
                            }
                            Some(Cont::R) => {
                                main.extend(right);
                                if !left.is_empty() {
                                    extra.push(left);
                                }
                            }
                            None => {
                                if !left.is_empty() {
                                    extra.push(left);
                                }
                                if !right.is_empty() {
                                    extra.push(right);
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    ChainTiles {
        main,
        extra,
        in_port,
        out_port,
        in_station,
        out_station,
    }
}

impl Layout {
    /// chainTiles(this, chain)
    pub fn chain_tiles(&self, chain: &Chain) -> ChainTiles {
        chain_tiles(&self.segments, &self.legs, self.lab_gaps.as_deref(), chain)
    }
}
