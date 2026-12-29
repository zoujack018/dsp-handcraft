//! route() 的选项（src/plan/route.js 的 DEFAULTS）。两种：
//! - `RouteOptions`：调用方给 route() 的对象（JS 的 options），给了的键才有；标准答案里的 route-options.json 就是它。
//! - `Opt`：route() 里用的（JS 的 `opt = {...DEFAULTS, ...options, penalty: {...DEFAULTS.penalty, ...options.penalty}}`），
//!   每个字段都有值，`Opt::default()` 就是 DEFAULTS；`RouteOptions::resolve()` 照 JS 的展开合出来。
//!   route() 另有一条：给了 station、没给 maxLevel（或给的 null）时 maxLevel 改 6（route.js），不在 resolve 里，移 route() 时照抄。
//!
//! 函数（rejectFloor）不是数据，单独一个参数 `RouteHooks`。
use crate::conv::{Cx, Dict, Error, FromV, Rd, Res, ToV, Wr};
use crate::ids::{ItemKey, RealItem};
use crate::{record, str_enum};
use golden::fast::IndexMap;
use golden::Value;

// model 不依赖 data crate。两者在编译时引入同一个 JSON 数字。
const SORTER_HEADROOM: f64 = include!("../../../../data/SorterHeadroom.json");

str_enum! {
    /// 供电方式
    pub enum PowerKind { Tesla = "tesla", Substation = "substation" }
}

str_enum! {
    /// 物流站种类：星际 / 行星
    pub enum StationType { Ils = "ils", Pls = "pls" }
}

/// earlySorters：true 总把分拣器挪到高架之前排，false 总不挪，'auto' 按计时挑（只影响快慢；标准答案钉成 false）
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EarlySorters {
    Auto,
    Fixed(bool),
}

impl FromV for EarlySorters {
    fn from_v(v: &Value, _: &Cx) -> Res<Self> {
        match v {
            Value::Bool(b) => Ok(EarlySorters::Fixed(*b)),
            Value::Str(s) if s == "auto" => Ok(EarlySorters::Auto),
            _ => Err(Error::new("earlySorters 只能是 true、false、'auto'")),
        }
    }
}
impl ToV for EarlySorters {
    fn to_v(&self, _: &Cx) -> Value {
        match self {
            EarlySorters::Auto => Value::Str("auto".into()),
            EarlySorters::Fixed(b) => Value::Bool(*b),
        }
    }
}

record! {
    /// 物流站的槽位安排（routeOptions.station.slots、stationSlots）
    pub struct StationSlots {
        warper: bool = req "warper",
        shared_warper: Option<bool> = opt "sharedWarper",
        keep_free: bool = req "keepFree",
        /// 一站几个槽（靠左侧时 index.js 补上）
        cap: Option<f64> = opt "cap",
    }
}

record! {
    /// 物流站靠左侧（routeOptions.station）
    pub struct StationOpt {
        kind: Option<StationType> = opt "type",
        /// 站输出货物的集装数量
        stack: f64 = req "stack",
        slots: Option<StationSlots> = nul "slots",
    }
}

record! {
    /// 块外已有的站（avoidStations）
    pub struct AvoidStation {
        x: f64 = req "x",
        y: f64 = req "y",
        kind: StationType = req "type",
    }
}

/// 罚分权重（DEFAULTS.penalty 合上调用方给的）
#[derive(Clone, Debug, PartialEq)]
pub struct PenaltyTable {
    pub tracks: f64,
    pub slots: f64,
    pub shortfall: f64,
    pub belt: f64,
    pub clash: f64,
    pub slow: f64,
    pub long: f64,
    pub level: f64,
    pub route: f64,
    pub fill: f64,
    pub power: f64,
    pub width: f64,
    pub height: f64,
    pub spray: f64,
    pub lanky: f64,
    /// 调用方另给的项（不在 DEFAULTS.penalty 里）：score.js 的 preLegFloor 用 for…in 查每一项 ≥ 0，也会走到它们
    pub extra: IndexMap<String, f64>,
}

impl Default for PenaltyTable {
    fn default() -> Self {
        PenaltyTable {
            tracks: 3000.0,
            slots: 3000.0,
            shortfall: 2000.0,
            belt: 2000.0,
            clash: 3000.0,
            slow: 400.0,
            long: 25.0,
            level: 3000.0,
            route: 5000.0,
            fill: 2.0,
            power: 300.0,
            width: 400.0,
            height: 400.0,
            spray: 1500.0,
            lanky: 400.0,
            extra: IndexMap::default(),
        }
    }
}

impl PenaltyTable {
    const KEYS: [&'static str; 15] = [
        "tracks",
        "slots",
        "shortfall",
        "belt",
        "clash",
        "slow",
        "long",
        "level",
        "route",
        "fill",
        "power",
        "width",
        "height",
        "spray",
        "lanky",
    ];

    fn slot(&mut self, k: &str) -> Option<&mut f64> {
        Some(match k {
            "tracks" => &mut self.tracks,
            "slots" => &mut self.slots,
            "shortfall" => &mut self.shortfall,
            "belt" => &mut self.belt,
            "clash" => &mut self.clash,
            "slow" => &mut self.slow,
            "long" => &mut self.long,
            "level" => &mut self.level,
            "route" => &mut self.route,
            "fill" => &mut self.fill,
            "power" => &mut self.power,
            "width" => &mut self.width,
            "height" => &mut self.height,
            "spray" => &mut self.spray,
            "lanky" => &mut self.lanky,
            _ => return None,
        })
    }
    /// 按 JS 的键取（DEFAULTS 里的和另给的都行）
    pub fn get(&self, k: &str) -> Option<f64> {
        Some(match k {
            "tracks" => self.tracks,
            "slots" => self.slots,
            "shortfall" => self.shortfall,
            "belt" => self.belt,
            "clash" => self.clash,
            "slow" => self.slow,
            "long" => self.long,
            "level" => self.level,
            "route" => self.route,
            "fill" => self.fill,
            "power" => self.power,
            "width" => self.width,
            "height" => self.height,
            "spray" => self.spray,
            "lanky" => self.lanky,
            _ => return self.extra.get(k).copied(),
        })
    }
    /// JS 的 `{...DEFAULTS.penalty, ...given}`
    pub fn merged(given: Option<&Dict<f64>>) -> Self {
        let mut t = PenaltyTable::default();
        for (k, v) in given.into_iter().flat_map(|d| d.iter()) {
            match t.slot(k) {
                Some(s) => *s = *v,
                None => {
                    t.extra.insert(k.clone(), *v);
                }
            }
        }
        t
    }
    /// 所有项（DEFAULTS 的先后，再接另给的），同 JS 的 for…in
    pub fn entries(&self) -> Vec<(String, f64)> {
        let mut out: Vec<(String, f64)> = Self::KEYS
            .iter()
            .map(|k| (k.to_string(), self.get(k).expect("KEYS 里的键")))
            .collect();
        out.extend(self.extra.iter().map(|(k, v)| (k.clone(), *v)));
        out
    }
}

impl FromV for PenaltyTable {
    fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
        let d = Dict::<f64>::from_v(v, cx)?;
        for k in Self::KEYS {
            if !d.contains_key(k) {
                return Err(Error::new(format!("合好的罚分表缺 {k}")));
            }
        }
        Ok(PenaltyTable::merged(Some(&d)))
    }
}
impl ToV for PenaltyTable {
    fn to_v(&self, _: &Cx) -> Value {
        Value::Rec(
            self.entries()
                .into_iter()
                .map(|(k, v)| (k, Value::Num(v)))
                .collect(),
        )
    }
}

/// 两种选项结构体一起定义：DEFAULTS 里的字段（`名字: 合好后的类型 = Opt 的读法 RouteOptions 的读法 "键" => 默认值`），
/// 和不在 DEFAULTS 里、route() 会读的字段（两边一样：没给就没有）
macro_rules! route_options {
    (
        defaults { $( $(#[$m:meta])* $f:ident : $t:ty = $rm:ident $pm:ident $key:literal => $def:expr ),* $(,)? }
        caller { $( $(#[$cm:meta])* $cf:ident : $ct:ty = $cmode:ident $ckey:literal ),* $(,)? }
    ) => {
        /// 调用方给 route() 的选项（JS 的 options 对象）：给了的键才有（None 是没给；能是 null 的字段 Some(None) 是给的 null）。
        /// 合上默认值用 `resolve()`
        #[derive(Clone, Debug, PartialEq, Default)]
        pub struct RouteOptions {
            $( $(#[$m])* pub $f: Option<$t>, )*
            /// 给了的几项罚分权重（合的时候盖在 DEFAULTS.penalty 上）
            pub penalty: Option<Dict<f64>>,
            $( $(#[$cm])* pub $cf: $ct, )*
            /// 别的键（搜索、驱动才读的 core、capMoves、streets（布尔）……，contracts.md §3.1），原样留着
            pub extra: IndexMap<String, Value>,
        }

        /// route() 里用的选项（JS 的 opt）：DEFAULTS 合上调用方给的。`Opt::default()` 就是 DEFAULTS
        #[derive(Clone, Debug, PartialEq)]
        pub struct Opt {
            $( $(#[$m])* pub $f: $t, )*
            pub penalty: PenaltyTable,
            $( $(#[$cm])* pub $cf: $ct, )*
            pub extra: IndexMap<String, Value>,
        }

        impl Default for Opt {
            fn default() -> Self {
                Opt { $( $f: $def, )* penalty: PenaltyTable::default(), $( $cf: None, )* extra: IndexMap::default() }
            }
        }

        impl RouteOptions {
            /// 照 JS 的 `{...DEFAULTS, ...options, penalty: {...DEFAULTS.penalty, ...options.penalty}}` 合（给了的键盖掉默认值，null 也算给了）
            pub fn resolve(&self) -> Opt {
                let d = Opt::default();
                Opt {
                    $( $f: match &self.$f { Some(x) => x.clone(), None => d.$f }, )*
                    penalty: PenaltyTable::merged(self.penalty.as_ref()),
                    $( $cf: self.$cf.clone(), )*
                    extra: self.extra.clone(),
                }
            }
        }

        impl FromV for RouteOptions {
            fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
                let mut r = Rd::new(v, cx, "RouteOptions")?;
                let out = RouteOptions {
                    $( $f: r.$pm($key)?, )*
                    penalty: r.opt("penalty")?,
                    $( $cf: r.$cmode($ckey)?, )*
                    extra: r.rest(),
                };
                r.end()?;
                Ok(out)
            }
        }
        impl ToV for RouteOptions {
            fn to_v(&self, cx: &Cx) -> Value {
                let mut w = Wr::new(cx);
                $( w.$pm($key, &self.$f); )*
                w.opt("penalty", &self.penalty);
                $( w.$cmode($ckey, &self.$cf); )*
                w.rest(&self.extra);
                w.done()
            }
        }

        impl FromV for Opt {
            fn from_v(v: &Value, cx: &Cx) -> Res<Self> {
                let mut r = Rd::new(v, cx, "Opt")?;
                let out = Opt {
                    $( $f: r.$rm($key)?, )*
                    penalty: r.req("penalty")?,
                    $( $cf: r.$cmode($ckey)?, )*
                    extra: r.rest(),
                };
                r.end()?;
                Ok(out)
            }
        }
        impl ToV for Opt {
            fn to_v(&self, cx: &Cx) -> Value {
                let mut w = Wr::new(cx);
                $( w.$rm($key, &self.$f); )*
                w.req("penalty", &self.penalty);
                $( w.$cmode($ckey, &self.$cf); )*
                w.rest(&self.extra);
                w.done()
            }
        }
    };
}

// DEFAULTS 的字段照 route.js 的先后、同样的默认值（标准答案里的 route-defaults.json 是 JS 的 DEFAULTS，测试拿它对）
route_options! {
    defaults {
        /// 传送带等级 1/2/3
        belt: f64 = req opt "belt" => 3.0,
        /// 带上堆叠层数
        stack: f64 = req opt "stack" => 1.0,
        /// 自动集装机
        pilers: bool = req opt "pilers" => true,
        /// 开集装机时产物带一条按多少运力排：null 按单条带的 4 倍，正整数 k 按 k 台集装机
        pile_model: Option<f64> = nul opt_nul "pileModel" => None,
        sorter_stack: f64 = req opt "sorterStack" => 1.0,
        /// 估的站位让供电：0、1、2
        hold_holes: f64 = req opt "holdHoles" => 0.0,
        max_tracks: f64 = req opt "maxTracks" => 3.0,
        fourth_track: bool = req opt "fourthTrack" => false,
        wide_tracks: bool = req opt "wideTracks" => false,
        /// 一段一段定轨（tracks.rs 的 step_assign）
        track_steps: bool = req opt "trackSteps" => false,
        /// 一段一段定轨时一条带还能半路换轨道（折线）
        track_cuts: bool = req opt "trackCuts" => false,
        side_split: bool = req opt "sideSplit" => false,
        exact_split: bool = req opt "exactSplit" => false,
        left_margin: f64 = req opt "leftMargin" => 1.0,
        /// 分拣器：2011 / 2012 / 2013 / 2014
        sorter: f64 = req opt "sorter" => 2013.0,
        max_aspect: Option<f64> = nul opt_nul "maxAspect" => None,
        max_width: Option<f64> = nul opt_nul "maxWidth" => None,
        max_height: Option<f64> = nul opt_nul "maxHeight" => None,
        lanky_hard: bool = req opt "lankyHard" => false,
        headroom: f64 = req opt "headroom" => SORTER_HEADROOM,
        sorter_len_weight: f64 = req opt "sorterLenWeight" => 2.0,
        max_belt: Option<f64> = nul opt_nul "maxBelt" => None,
        min_fill: f64 = req opt "minFill" => 0.7,
        /// 调用方给 null 时合出来也是 null（route() 接着按 station 改 6）
        max_level: Option<f64> = nul opt_nul "maxLevel" => Some(4.0),
        single_weight: f64 = req opt "singleWeight" => 2.0,
        split_weight: f64 = req opt "splitWeight" => 8.0,
        far_weight: f64 = req opt "farWeight" => 4.0,
        entry_weight: f64 = req opt "entryWeight" => 40.0,
        same_side: bool = req opt "sameSide" => true,
        group_ports: bool = req opt "groupPorts" => true,
        /// 进口都在右边、出口都在左边，各排在一处（plan::ports 的 gather_ports）
        port_sides: bool = req opt "portSides" => false,
        no_lift: bool = req opt "noLift" => false,
        long_from: f64 = req opt "longFrom" => 24.0,
        long_weight: f64 = req opt "longWeight" => 1.0,
        level_weight: f64 = req opt "levelWeight" => 3.0,
        pyramid_weight: f64 = req opt "pyramidWeight" => 0.5,
        pyramid_from: f64 = req opt "pyramidFrom" => 1.0,
        turn_weight: f64 = req opt "turnWeight" => 1.0,
        lift_weight: f64 = req opt "liftWeight" => 4.0,
        raw_chain: f64 = req opt "rawChain" => 3.0,
        crowd_weight: f64 = req opt "crowdWeight" => 6.0,
        power: Option<PowerKind> = nul opt_nul "power" => None,
        power_holes: bool = req opt "powerHoles" => false,
        /// 供电的细项（zone 可以是字符串或纬度区对象、ew 可以是数或对象……，contracts.md §3.1）：移供电那一步时再细分
        power_options: Dict<Value> = req opt "powerOptions" => Dict::new(),
        /// 物流站靠左侧
        station: Option<StationOpt> = nul opt_nul "station" => None,
        external_stack: f64 = req opt "externalStack" => 1.0,
        /// 只喷这几种物品（真号）
        spray_items: Option<Vec<RealItem>> = nul opt_nul "sprayItems" => None,
        /// 喷涂机放在这几组（组号）取料之前
        spray_to: Option<Vec<String>> = nul opt_nul "sprayTo" => None,
        area_weight: f64 = req opt "areaWeight" => 1.0,
        quick: bool = req opt "quick" => false,
        early_sorters: EarlySorters = req opt "earlySorters" => EarlySorters::Auto,
        sorter_cache: bool = req opt "sorterCache" => true,
    }
    caller {
        /// 边缘放站：估站位
        station_holes: Option<bool> = opt "stationHoles",
        /// 边缘放站：段的端头就是出入口
        free_ends: Option<bool> = opt "freeEnds",
        station_slots: Option<Option<StationSlots>> = opt_nul "stationSlots",
        station_type: Option<StationType> = opt "stationType",
        avoid_stations: Option<Vec<AvoidStation>> = opt "avoidStations",
        /// 不接站的物品（真号，跨线蓝图块间的）
        west_items: Option<Vec<RealItem>> = opt "westItems",
        /// 跨线物品中留在段头的口：true 为全部，数组为指定物品
        west_free: Option<Value> = opt "westFree",
        /// 跨线块固定的行宽和内部空列
        row_width: Option<f64> = opt "rowWidth",
        /// 目标长宽比：排版内核的行宽瞄着它；≥ 1 时竖的、方的图加代价（plan::shared 的 tallness）
        aspect_target: Option<Option<f64>> = opt_nul "aspectTarget",
        mid_streets: Option<f64> = opt "midStreets",
        /// 靠接缝的一边、离接缝的软代价及通到接缝的高架
        seam_edge: Option<Option<String>> = opt_nul "seamEdge",
        seam_cost: Option<Option<f64>> = opt_nul "seamCost",
        seam_legs: Option<bool> = opt "seamLegs",
        /// 别的块用带子送来的原料（按产物带的运力算）
        pile_raw: Option<Vec<ItemKey>> = opt "pileRaw",
        /// 单独定过集装机台数的产物：[[物品真号, 台数], …]，台数同 pileModel，0 是产物带不放集装机；没写的照 pileModel
        pile_items: Option<Vec<[f64; 2]>> = opt "pileItems",
        /// 实验开关
        spray_on_legs: Option<bool> = opt "sprayOnLegs",
        spray_gap_off: Option<String> = opt "sprayGapOff",
        // 下面是搜索（src/plan/place.js）读的，route() 不读。JS 按 === true / !== false 判，这里只认布尔（别的类型读的时候报错）
        /// 搜索内核：'typeset' 是排版内核，别的（不写、'master'）是主干内核
        core: Option<String> = opt "core",
        /// 主干内核的邻域加辅路动作（=== true 才开）
        streets: Option<bool> = opt "streets",
        /// 合并、挪台不让超运力（!== false 就限）
        cap_moves: Option<bool> = opt "capMoves",
        /// 主干内核一步动作以后，几成机会让右边没动过的块留在原地（空隙先留着），不写就照旧整行跟着平移
        hold: Option<f64> = opt "hold",
        /// 几成的动作在挑中那块附近做（0 到 1）
        near: Option<f64> = opt "nearMoves",
        /// 保留搜索调用的字段，旧键在 unsupported 里拒绝
        move_mix: Option<String> = opt "moveMix",
        /// 主干内核热启动时每轮都从热启动那张出发（=== true）
        warm_all: Option<bool> = opt "warmAll",
        /// 交几张骨架（整数且大于 1 才算）
        skeletons: Option<f64> = opt "skeletons",
        /// 动作的账、工作量的账（=== true 才记）
        move_stats: Option<bool> = opt "moveStats",
        work_stats: Option<bool> = opt "workStats",
        /// 一模一样的初始解只评估头一个（=== false 关）
        dedup_cands: Option<bool> = opt "dedupCands",
    }
}

/// routeOptions 里 route() 和搜索（place.js、typeset.js）都不读、只有驱动和后处理读的键（plan/index.js、reroute.js 的 rerouteOptions、
/// ground.js 的 groundOptions、addons……，网页的 pileTech 规划器还不读）：Rust 版的搜索不管它们，结果照样和 JS 一样。
/// 另有一族 rr 加大写字母开头的（rrTau 这种，reroute.js 认）见 [`RouteOptions::unsupported`]
pub const DRIVER_ONLY_KEYS: [&str; 23] = [
    "reroute",
    "groundTax",
    "taxGround",
    "taxMid",
    "taxNode",
    "taxRepeat",
    "taxAir",
    "taxHeight",
    "sideFallback",
    "handoffLeft",
    "bigIters",
    "lanes",
    "autoSegments",
    "attachCoat",
    "attachHeur",
    "attachKeep",
    "attachTries",
    "pilerRoom",
    "splitCands",
    "sprayPlan",
    "sprayTidy",
    "sprayFan",
    "pileTech",
];

impl RouteOptions {
    /// Rust 版的搜索跑不了这份选项的原因，没有时 None。extra 里（不是 DEFAULTS 和写成字段的那些）每个键都要认识：
    /// 只给驱动、后处理读的（[`DRIVER_ONLY_KEYS`]、rr 加大写字母开头的重走参数）照常跑；
    /// 别的不认识的键都不跑。
    /// 不跑的交回去，JS 那头照 JS 跑、记一次「option」退回（src/plan/rust-engine.js）：悄悄不管一个选项会排出不一样的图
    pub fn unsupported(&self) -> Option<String> {
        if self.move_mix.is_some() {
            return Some("routeOptions.moveMix 已不支持".into());
        }
        if let Some(v) = &self.west_free {
            let valid = match v {
                Value::Undef | Value::Null | Value::Bool(_) => true,
                Value::Arr(items) => items.iter().all(|x| matches!(x, Value::Num(n) if n.is_finite() && *n >= 0.0 && n.fract() == 0.0)),
                _ => false,
            };
            if !valid {
                return Some("routeOptions.westFree 要是布尔或物品编号数组".into());
            }
        }
        for k in self.extra.keys() {
            let k = k.as_str();
            let reroute_param =
                k.len() > 2 && k.starts_with("rr") && k.as_bytes()[2].is_ascii_uppercase();
            if DRIVER_ONLY_KEYS.contains(&k) || reroute_param {
                continue;
            }
            return Some(format!("routeOptions.{k} 是 Rust 版不认识的键"));
        }
        None
    }
}

/// route() 的函数参数（JS 里挂在选项上的函数，不是数据，标准答案里没有）
#[derive(Default)]
pub struct RouteHooks<'a> {
    /// rejectFloor(下限)：退火问「最终代价不低于这个下限时是不是注定被拒」，答 true 就提前返回 `Rejected { cost: 下限 }`。
    /// place.js 给的那个会偷看下一个随机数、读当前代价和温度；挖配电站空位的第二遍外面再包一层（route.js）
    pub reject_floor: Option<&'a mut dyn FnMut(f64) -> bool>,
    /// 高架之前、坡道里多问几次（JS 没有这几问）：结果一样，只是拒得早。对拍要逐问比时关着
    pub sooner: bool,
}
