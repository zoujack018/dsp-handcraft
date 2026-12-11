//! 纬度带、纬度区（gamedata.js 的 LAT_BANDS、LAT_ZONES、latZone、freeZone、crossBands、narrowestEW、widestEW、stationWorstM；
//! game-rules 第 9、26、41 条）。三角函数走 jsm（TODO(jsmath)），toFixed、Math.round 照 JS。

use std::f64::consts::PI;
use std::fmt;

use crate::jsm;
use crate::DataError;

/// 一条纬度带：起止格行（一行 0.36°，赤道带连南半球）、东西向一圈几格
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LatBand {
    pub lo: f64,
    pub hi: f64,
    pub cells: f64,
}

const fn band(lo: f64, hi: f64, cells: f64) -> LatBand {
    LatBand { lo, hi, cells }
}

/// 纬度带（半径 200 的星球上，游戏按纬度把地面网格分成的几条带：每条带的起止行、一圈几格）
pub const LAT_BANDS: [LatBand; 8] = [
    band(-80.0, 80.0, 1000.0), // 南北纬 28.8° 以内，161 行
    band(81.0, 130.0, 800.0),  // 到 46.8°
    band(131.0, 155.0, 600.0), // 到 55.8°
    band(156.0, 180.0, 500.0), // 到 64.8°
    band(181.0, 195.0, 400.0), // 到 70.2°
    band(196.0, 210.0, 300.0), // 到 75.6°
    band(211.0, 220.0, 200.0), // 到 79.2°
    band(221.0, 230.0, 160.0), // 到 82.8°
];

/// 一行的弧度：(2 * Math.PI) / 1000
pub(crate) const ROW_RAD: f64 = (2.0 * PI) / 1000.0;

/// 带的北沿（最窄处）的东西向格宽，赤道的几分之几
fn band_ratio(b: &LatBand) -> f64 {
    (jsm::cos(b.hi * ROW_RAD) * 1000.0) / b.cells
}

/// 带里东西向最宽的格（南沿；跨赤道的那条是 1）
fn band_widest(b: &LatBand) -> f64 {
    if b.lo <= 0.0 && b.hi >= 0.0 {
        1.0
    } else {
        (jsm::cos((b.lo - 1.0) * ROW_RAD) * 1000.0) / b.cells
    }
}

/// narrowestEW：高 rows 行的蓝图能贴到的最窄东西向格宽
pub fn narrowest_ew(rows: f64) -> f64 {
    let mut r = 1.0;
    for b in &LAT_BANDS {
        if b.hi - b.lo + 1.0 >= rows {
            r = jsm::min(r, band_ratio(b));
        }
    }
    r
}

/// STATION_EW_RATIO = narrowestEW(16)：两座物流站东西向的格数按这个折算（高于 15 行的蓝图最远贴到 64.8°）。
/// 写成 JS 算出来的数（用不着等 jsmath 的 cos）；测试里核对 narrowest_ew(16)
pub const STATION_EW_RATIO: f64 = 0.8515585831301453;

/// 纬度区（网页左栏「建设纬度」）的 key
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum LatZoneKey {
    Equator,
    Mid,
    High,
    Polar,
}

/// LAT_ZONE_KEYS（Object.keys(LAT_ZONES) 的顺序）
pub const LAT_ZONE_KEYS: [LatZoneKey; 4] = [
    LatZoneKey::Equator,
    LatZoneKey::Mid,
    LatZoneKey::High,
    LatZoneKey::Polar,
];

impl LatZoneKey {
    pub fn as_str(self) -> &'static str {
        match self {
            LatZoneKey::Equator => "equator",
            LatZoneKey::Mid => "mid",
            LatZoneKey::High => "high",
            LatZoneKey::Polar => "polar",
        }
    }
    pub fn parse(s: &str) -> Option<LatZoneKey> {
        LAT_ZONE_KEYS.iter().copied().find(|k| k.as_str() == s)
    }
    /// LAT_ZONE_KEYS.indexOf(key)
    pub fn index(self) -> usize {
        self as usize
    }
}

impl fmt::Display for LatZoneKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}

/// LAT_ZONES 的一项：名字、用哪几条带、赤道让开带边上几行（edge）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LatZoneDef {
    pub name: &'static str,
    pub bands: &'static [usize],
    pub edge: Option<f64>,
}

/// LAT_ZONES（用户 2026/12/05 定：赤道 / 中纬 / 高纬 / 极地）
pub const LAT_ZONES: [(LatZoneKey, LatZoneDef); 4] = [
    (
        LatZoneKey::Equator,
        LatZoneDef {
            name: "赤道",
            bands: &[0],
            edge: Some(15.0),
        },
    ),
    (
        LatZoneKey::Mid,
        LatZoneDef {
            name: "中纬",
            bands: &[1],
            edge: None,
        },
    ),
    (
        LatZoneKey::High,
        LatZoneDef {
            name: "高纬",
            bands: &[2, 3],
            edge: None,
        },
    ),
    (
        LatZoneKey::Polar,
        LatZoneDef {
            name: "极地",
            bands: &[4, 5],
            edge: None,
        },
    ),
];

pub fn lat_zone_def(key: LatZoneKey) -> &'static LatZoneDef {
    &LAT_ZONES[key.index()].1
}

/// FREE_ZONES 的一项（网页左栏的两档）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FreeZoneDef {
    pub name: &'static str,
    pub from: f64,
    pub to: f64,
}

/// FREE_ZONES（用户 2026/12/05 晚：赤道、高纬度两档，图高、图宽不封顶）
pub const FREE_ZONES: [(LatZoneKey, FreeZoneDef); 2] = [
    (
        LatZoneKey::Equator,
        FreeZoneDef {
            name: "赤道",
            from: 0.0,
            to: 23.4,
        },
    ),
    (
        LatZoneKey::High,
        FreeZoneDef {
            name: "高纬度",
            from: 0.0,
            to: 64.8,
        },
    ),
];

pub fn free_zone_def(key: LatZoneKey) -> Option<&'static FreeZoneDef> {
    FREE_ZONES.iter().find(|(k, _)| *k == key).map(|(_, d)| d)
}

/// 区的 key：纬度区的 key，或 crossBands 的单条带（JS 写 `band${i}`）
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ZoneTag {
    Zone(LatZoneKey),
    Band(usize),
}

impl fmt::Display for ZoneTag {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            ZoneTag::Zone(k) => f.write_str(k.as_str()),
            ZoneTag::Band(i) => write!(f, "band{i}"),
        }
    }
}

/// latZone() / freeZone() / crossBands 的带：能用的带、单张最高几行 rows、最宽几格 cells（freeZone 是 ∞）、最窄格宽 ew、纬度 from~to（°），
/// free 是 freeZone 的（JS 里有 free: true 这个键）
#[derive(Clone, Debug, PartialEq)]
pub struct Zone {
    pub key: ZoneTag,
    pub name: String,
    pub bands: Vec<LatBand>,
    pub rows: f64,
    pub cells: f64,
    pub ew: f64,
    pub from: f64,
    pub to: f64,
    pub free: bool,
}

/// latZone(key)
pub fn lat_zone(key: LatZoneKey) -> Zone {
    let z = lat_zone_def(key);
    let bands: Vec<LatBand> = z
        .bands
        .iter()
        .map(|&i| {
            let b = LAT_BANDS[i];
            match z.edge {
                Some(e) => LatBand {
                    lo: b.lo + e,
                    hi: b.hi - e,
                    cells: b.cells,
                },
                None => b,
            }
        })
        .collect();
    Zone {
        key: ZoneTag::Zone(key),
        name: z.name.to_string(),
        rows: jsm::min_of(bands.iter().map(|b| b.hi - b.lo + 1.0)),
        cells: jsm::min_of(bands.iter().map(|b| b.cells)),
        ew: jsm::min_of(bands.iter().map(band_ratio)),
        from: jsm::fixed(jsm::max(0.0, bands[0].lo - 1.0) * 0.36, 1),
        to: jsm::fixed(bands[bands.len() - 1].hi * 0.36, 1),
        bands,
        free: false,
    }
}

/// latZone(字符串)：不认识的 key 报和 JS 一样的错
pub fn lat_zone_named(key: &str) -> Result<Zone, DataError> {
    LatZoneKey::parse(key)
        .map(lat_zone)
        .ok_or_else(|| DataError::UnknownLatZone(key.to_string()))
}

/// freeZone(key)：latZone 换上 FREE_ZONES 的名字和纬度，rows、cells 不封顶。只有 equator、high
pub fn free_zone(key: LatZoneKey) -> Result<Zone, DataError> {
    let f = free_zone_def(key).ok_or_else(|| DataError::NotFreeZone(key.as_str().to_string()))?;
    Ok(Zone {
        name: f.name.to_string(),
        from: f.from,
        to: f.to,
        rows: f64::INFINITY,
        cells: f64::INFINITY,
        free: true,
        ..lat_zone(key)
    })
}

/// freeZone(字符串)
pub fn free_zone_named(key: &str) -> Result<Zone, DataError> {
    match LatZoneKey::parse(key) {
        Some(k) => free_zone(k),
        None => Err(DataError::NotFreeZone(key.to_string())),
    }
}

/// crossBands 的结果：分割线纬度 line（°）、南北两条带（同 latZone 的形状）、两档的 key
#[derive(Clone, Debug, PartialEq)]
pub struct CrossBands {
    pub line: f64,
    pub south: Zone,
    pub north: Zone,
    pub south_key: LatZoneKey,
    pub north_key: LatZoneKey,
}

/// crossBands：相邻两档的跨线蓝图跨的那条分割线和两边各一条整带；不是相邻的两档返回 None
pub fn cross_bands(keys: &[LatZoneKey]) -> Option<CrossBands> {
    // [...new Set(keys)] 再按 LAT_ZONE_KEYS 的下标稳定排序
    let mut ks: Vec<LatZoneKey> = Vec::new();
    for k in keys {
        if !ks.contains(k) {
            ks.push(*k);
        }
    }
    ks.sort_by_key(|k| k.index());
    if ks.len() != 2 || ks[1].index() as i64 - ks[0].index() as i64 != 1 {
        return None;
    }
    let s = *lat_zone_def(ks[0]).bands.iter().max().expect("有带");
    let n = *lat_zone_def(ks[1]).bands.iter().min().expect("有带");
    let band = |i: usize, zone: LatZoneKey| {
        let b = LAT_BANDS[i];
        Zone {
            key: ZoneTag::Band(i),
            name: format!(
                "{}那条带（一圈 {} 格）",
                lat_zone_def(zone).name,
                jsm::num_to_string(b.cells)
            ),
            bands: vec![b],
            rows: b.hi - b.lo + 1.0,
            cells: b.cells,
            ew: band_ratio(&b),
            from: jsm::fixed(jsm::max(0.0, b.lo - 1.0) * 0.36, 1),
            to: jsm::fixed(b.hi * 0.36, 1),
            free: false,
        }
    };
    Some(CrossBands {
        line: jsm::fixed(LAT_BANDS[s].hi * 0.36, 1),
        south: band(s, ks[0]),
        north: band(n, ks[1]),
        south_key: ks[0],
        north_key: ks[1],
    })
}

/// FACE_EW：分拣器对着伸时比距离用的东西向格宽范围（赤道的几倍，[`face_too_close`]）：所有纬度带里最窄的（82.8° 那条北沿）
/// 到高于 10 行的带里最宽的（46.8° 那条南沿）。JS 是模块加载时用 Math.cos 算一次的常数；这里第一次用时用 jsm 的 cos 算一次记住
/// （编成 wasm 时 cos 是宿主的 Math.cos，和同一个线程里的 JS 逐位一样）
pub fn face_ew() -> [f64; 2] {
    static FACE_EW: std::sync::OnceLock<[f64; 2]> = std::sync::OnceLock::new();
    *FACE_EW.get_or_init(|| {
        [
            jsm::min_of(LAT_BANDS.iter().map(band_ratio)),
            jsm::max_of(
                LAT_BANDS
                    .iter()
                    .filter(|b| b.hi - b.lo + 1.0 > 10.0)
                    .map(band_widest),
            ),
        ]
    })
}

/// faceTooClose：两根分拣器（左边那根、右边那根）中线的真实距离会不会小于 SORTER_FACE_GAP（game-rules 第 62 条）：
/// c 是各自工厂中心的列（格），s 是槽位离工厂中心的真实偏移（赤道格），格宽在 [`face_ew`] 里任取。
/// 距离 = (cR − cL)·k + (sR − sL)，对 k 是一次的，看两头和中间有没有过零。只算真实距离
/// （以前另外并上的「写的错开不到 0.75 格」，用户 12/11 实测写的错开 0.6 能贴，去掉了）
pub fn face_too_close(cl: f64, sl: f64, cr: f64, sr: f64) -> bool {
    face_too_close_in(face_ew(), cl, sl, cr, sr)
}

/// [`face_too_close`]，格宽范围 ew 由调用方先取好（[`face_ew`]；一个通道里要比很多对时只取一次）
pub fn face_too_close_in(ew: [f64; 2], cl: f64, sl: f64, cr: f64, sr: f64) -> bool {
    let a = cr - cl;
    let b = sr - sl;
    let d0 = a * ew[0] + b;
    let d1 = a * ew[1] + b;
    if (d0 < 0.0) != (d1 < 0.0) {
        return true;
    }
    jsm::min(d0.abs(), d1.abs()) < crate::SORTER_FACE_GAP
}

/// widestEW：高 rows 行的蓝图贴在 zone 里能碰到的最宽的东西向格（赤道的几倍，不小于 1；供电按它算东西向的覆盖、连接）。
/// zone 是 latZone / freeZone / crossBands 的带；只看行数够 rows 的带，一条都不够时看全部
pub fn widest_ew(zone: &Zone, rows: f64) -> f64 {
    let cand: Vec<LatBand> = if zone.free {
        let to = jsm::round(zone.to / 0.36);
        let from = jsm::round(zone.from / 0.36);
        LAT_BANDS
            .iter()
            .filter(|b| b.lo <= to && b.hi > from)
            .copied()
            .collect()
    } else {
        zone.bands.clone()
    };
    let fit: Vec<LatBand> = cand
        .iter()
        .filter(|b| b.hi - b.lo + 1.0 >= rows)
        .copied()
        .collect();
    let mut r = 1.0;
    for b in if fit.is_empty() { &cand } else { &fit } {
        r = jsm::max(r, band_widest(b));
    }
    r
}

/// stationWorstM 的结果：最坏纬度时的三维直线距离 m（m，没有够高的带时 ∞）和那条带的北沿纬度 deg（°）
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct WorstM {
    pub m: f64,
    pub deg: f64,
}

/// stationWorstM：两座站中心偏 (dx, dy) 格，贴在高 rows 行的蓝图能到的最坏纬度时的三维直线距离（独立检查用）。
/// 每条够高的带都把北边那座放在带的最北一行，底座离地 0.2 m；bands 在 JS 里默认 LAT_BANDS
pub fn station_worst_m(dx: f64, dy: f64, rows: f64, bands: &[LatBand]) -> WorstM {
    const R: f64 = 200.2;
    let dir = |lon: f64, lat: f64| {
        [
            jsm::cos(lat) * jsm::sin(lon),
            jsm::sin(lat),
            -jsm::cos(lat) * jsm::cos(lon),
        ]
    };
    let mut best = WorstM {
        m: f64::INFINITY,
        deg: 0.0,
    };
    for b in bands {
        if b.hi - b.lo + 1.0 < jsm::max(rows, dy.abs() + 1.0) {
            continue;
        }
        let p = dir(0.0, b.hi * ROW_RAD);
        let q = dir((dx.abs() * 2.0 * PI) / b.cells, (b.hi - dy.abs()) * ROW_RAD);
        let m = R * jsm::hypot(&[p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
        if m < best.m {
            best = WorstM {
                m,
                deg: jsm::fixed(b.hi * 0.36, 1),
            };
        }
    }
    best
}
