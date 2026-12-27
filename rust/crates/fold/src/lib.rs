//! 叠带（src/plan/fold/ 的 JS）：一块的平铺图读成模型，挑工厂和配电站横着怎么放、段放哪行哪层、带子怎么走，叠成更小的。
//! [`task::Task`] 是整件事：JS 读好图（parse.js）交过来，它一张张交回走通了的，JS 写成蓝图、过独立检查（write.js、index.js 的 finish），说一声行不行再接着走。
//! 用不了时 JS 自己从头做；除了换边（flip.rs，只有这边有），图和活（花多少算多少）逐字一样。
//! 里头两块最费的也单独给 JS 叫：[`route`] 走线（router.js 的 Router.run），[`seat`] 一条通道里的段放哪行、分拣器落哪列（channels.js、rows.js）。
#![warn(clippy::undocumented_unsafe_blocks)]

pub mod model;
pub mod route;
pub mod seat;
pub mod task;
pub mod trial;

mod boxes;
mod build;
mod coaters;
mod flip;
mod mend;
mod tips;
mod order;
mod power;
mod rows;
mod vertical;

use model::Table;
use route::Router;
use seat::{Clock, Seats};

/// 一次叠带里几份底子共用的：走线、落列的大数组，账，记着的几样
pub struct Kit {
    pub router: Router,
    pub seats: Seats,
    /// 账（common.js 的 Meter）：从堆里取了几次、走了几条线、排了几次通道；落列的步数在 seats 里
    pub pops: f64,
    pub finds: f64,
    pub plans: f64,
    /// 到这时就停；没有上限是无穷大，不看钟
    due: f64,
    now: fn() -> f64,
    stop: Stop,
    /// 每条通道（照分拣器在哪几列认）排过的、挪过的
    fits: Table<rows::Known>,
    /// 每种工厂碍着供电的那一圈；喷涂机这些碰不碰工厂
    stamps: Vec<Option<Vec<(i32, i32)>>>,
    hits: boxes::Hits,
    /// 从近到远的几格
    around: Vec<(i32, i32)>,
    grids: build::Grids,
    tight: Vec<u8>,
    /// 找路照绕开建筑的步数估（route.rs 的 sharp）
    sharp: bool,
}
/// 一份底子的活干够了没有：以前用过 used，这回从 start 起，一共最多 share；账上总共不过 most
#[derive(Clone, Copy)]
struct Stop {
    used: f64,
    start: f64,
    share: f64,
    most: f64,
}

impl Kit {
    pub fn new(router: Router, seats: Seats, now: fn() -> f64) -> Kit {
        Kit {
            router, seats, now,
            pops: 0.0,
            finds: 0.0,
            plans: 0.0,
            due: f64::INFINITY,
            stop: Stop { used: 0.0, start: 0.0, share: f64::INFINITY, most: f64::INFINITY },
            fits: Table::default(),
            stamps: Vec::new(),
            hits: boxes::Hits::default(),
            around: coaters::around(),
            grids: build::Grids::default(),
            tight: Vec::new(),
            sharp: false,
        }
    }
    /// 账：取了几次堆、走了几条线、落列几步、排了几次通道
    pub fn tally(&self) -> [f64; 4] {
        [self.pops, self.finds, self.seats.seats, self.plans]
    }
    /// 花了多少活。全是整数，先加后加一个样
    pub fn used(&self) -> f64 {
        self.pops * 100.0 + self.finds * 80000.0 + self.seats.seats * 16.0 + self.plans * 80000.0
    }
    fn clock(&self) -> Clock {
        Clock { due: self.due, now: self.now }
    }
    fn late(&self) -> bool {
        self.clock().late()
    }
    fn stop(&self) -> bool {
        let Stop { used, start, share, most } = self.stop;
        let now = self.used();
        used + now - start > share || now > most || self.late()
    }
}
