//! 网络和怎么跑，从 JSON 读进来。网络的写法见 src/emit/flow-net.js
use crate::KINDS;
use golden::Value;

/// 分拣器、喷涂机接在哪：第几条带的第几小段，或者第几台工厂
#[derive(Clone, Copy, Debug)]
pub enum End {
    Belt(usize, i32),
    Plant(usize),
}

#[derive(Clone, Debug)]
pub struct Fac {
    pub lab: bool,
    pub kind: i32,
    /// 一次要多少工时、一帧做多少工时
    pub spend: i64,
    pub speed: i64,
    /// 喷了增产剂是多出产物（不然是加快）
    pub extra: bool,
    /// 叠在上面的那座研究站
    pub up: Option<usize>,
    pub takes: Vec<(u32, i32)>,
    pub gives: Vec<(u32, i32)>,
}

pub(crate) struct ArmNet {
    pub from: End,
    pub to: End,
    pub trip: i64,
    pub big: bool,
    pub filter: u32,
}

pub(crate) struct Head {
    pub k: usize,
    pub item: u32,
    pub station: bool,
    /// 这座站自己设的叠层；0 是没设，照 Order 的
    pub stack: i32,
    pub need: f64,
}

pub(crate) struct Tail {
    pub k: usize,
    pub to: Option<(usize, i32)>,
    /// 中间料的带尾：只有成品从这里送走
    pub shared: bool,
    /// 接的站收得下哪几种，别的堵在站口；不是接站的没有
    pub only: Option<Vec<u32>>,
    /// 站和站之间递料的带子：出去的不算产量
    pub pass: bool,
}

pub(crate) type Coat = (Option<(usize, i32)>, (usize, i32));

pub struct Net {
    pub(crate) belts: Vec<(i32, i32)>,
    pub(crate) facs: Vec<Fac>,
    pub(crate) arms: Vec<ArmNet>,
    pub(crate) coats: Vec<Coat>,
    pub(crate) pilers: Vec<(usize, usize)>,
    /// 四向分流器：送进它的、从它出来的各是哪几条带
    pub(crate) fans: Vec<(Vec<usize>, Vec<usize>)>,
    pub(crate) heads: Vec<Head>,
    pub(crate) tails: Vec<Tail>,
}

/// 怎么跑
pub struct Order {
    pub seed: u32,
    /// 站出货叠几层
    pub stack: i32,
    /// 集装分拣器一趟拿几叠、放货叠几层、是不是满级
    pub sorter: (i32, i32, bool),
    /// 从第几分钟开始量（可以量几次：不够的接着跑，到下一个时候再量）、每次量几分钟
    pub from: Vec<f64>,
    pub minutes: f64,
    pub goals: Vec<Goal>,
    /// 出到几成算够
    pub enough: f64,
    /// 流速监测器的几种统计时长（帧）：要的话报每种时长里最少过几个（Answer 的 lows）
    pub lamps: Vec<u32>,
}

/// 一种成品
pub struct Goal {
    pub item: u32,
    /// 要的每分钟
    pub rate: f64,
    /// 只按要的量拿走（好几种成品时：不然超产的会抢别人的料）
    pub cut: bool,
    /// 量的总数少，容许差几个（窗口卡在哪一刻的误差）
    pub slack: f64,
}

/// 每种成品每分钟出多少（照 goals 的先后），和最少的那种出到几成
pub struct Answer {
    pub rates: Vec<f64>,
    pub share: f64,
    /// 真跑了几帧（转圈了就提前停）
    pub ran: u64,
    /// 从空图开工到每种成品都出够，要几分钟；没到过的是 None
    pub full: Option<f64>,
    /// 从空图开工起每 BIN 秒送走几个，一种成品一行：页面照它画产量曲线
    pub curve: Vec<Vec<u32>>,
    /// 每 5 分钟一段，Order 的 lamps 那几种时长里最少过了几个：[成品][时长][段]。没要的是空的
    pub lows: Vec<Vec<Vec<u32>>>,
    /// 每台工厂（照 Net 的 facs）从第 5 分钟起隔一会儿看一眼，几回在干活、几回做完了堵着、几回缺第一种料、缺第二种……。没要 lamps 的是空的
    pub idle: Vec<Vec<u32>>,
}

fn num(v: &Value, key: &str) -> Result<f64, String> {
    v.get(key)
        .and_then(Value::as_num)
        .ok_or_else(|| format!("网络缺 {key}"))
}
fn arr<'a>(v: &'a Value, key: &str) -> Result<&'a [Value], String> {
    v.get(key)
        .and_then(Value::as_arr)
        .ok_or_else(|| format!("网络缺 {key}"))
}
fn nums(v: &Value) -> Vec<f64> {
    v.as_arr()
        .map(|a| a.iter().filter_map(Value::as_num).collect())
        .unwrap_or_default()
}
fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

impl Net {
    pub fn from_v(v: &Value) -> Result<Net, String> {
        let belts: Vec<(i32, i32)> = arr(v, "belts")?
            .iter()
            .map(|b| match nums(b)[..] {
                [len, speed] => Ok((len as i32, speed as i32)),
                _ => Err("带子写得不对".to_string()),
            })
            .collect::<Result<_, _>>()?;
        let count = arr(v, "facs")?.len();
        let spot = |a: &[f64]| -> Result<(usize, i32), String> {
            match a {
                [k, i] if (*k as usize) < belts.len() && (*i as i32) < belts[*k as usize].0 => {
                    Ok((*k as usize, *i as i32))
                }
                _ => Err("接的带子不对".into()),
            }
        };
        let end = |v: Option<&Value>| -> Result<End, String> {
            match nums(v.unwrap_or(&Value::Null))[..] {
                [f] if (f as usize) < count => Ok(End::Plant(f as usize)),
                ref a => spot(a).map(|(k, i)| End::Belt(k, i)),
            }
        };
        let pairs = |f: &Value, key: &str| -> Result<Vec<(u32, i32)>, String> {
            let list: Vec<_> = arr(f, key)?
                .iter()
                .filter_map(|x| match nums(x)[..] {
                    [id, n] => Some((id as u32, n as i32)),
                    _ => None,
                })
                .collect();
            if list.len() > KINDS {
                return Err("一道配方的种类太多".into());
            }
            Ok(list)
        };
        let facs = arr(v, "facs")?
            .iter()
            .map(|f| {
                let up = num(f, "up")?;
                Ok(Fac {
                    lab: flag(f, "lab"),
                    kind: num(f, "kind")? as i32,
                    spend: num(f, "spend")? as i64,
                    speed: num(f, "speed")? as i64,
                    extra: flag(f, "extra"),
                    up: (up >= 0.0 && (up as usize) < count).then_some(up as usize),
                    takes: pairs(f, "takes")?,
                    gives: pairs(f, "gives")?,
                })
            })
            .collect::<Result<_, String>>()?;
        let arms = arr(v, "arms")?
            .iter()
            .map(|a| {
                Ok(ArmNet {
                    from: end(a.get("from"))?,
                    to: end(a.get("to"))?,
                    trip: num(a, "trip")? as i64,
                    big: flag(a, "big"),
                    filter: num(a, "filter")? as u32,
                })
            })
            .collect::<Result<_, String>>()?;
        let coats = arr(v, "coats")?
            .iter()
            .map(|c| {
                let on = nums(c.get("on").unwrap_or(&Value::Null));
                let on = if on.is_empty() {
                    None
                } else {
                    Some(spot(&on)?)
                };
                Ok((on, spot(&nums(c.get("feed").unwrap_or(&Value::Null)))?))
            })
            .collect::<Result<_, String>>()?;
        let belt_of = |x: f64| {
            if x >= 0.0 && (x as usize) < belts.len() {
                Ok(x as usize)
            } else {
                Err("带子的编号不对".to_string())
            }
        };
        let pilers = arr(v, "pilers")?
            .iter()
            .map(|p| Ok((belt_of(num(p, "from")?)?, belt_of(num(p, "to")?)?)))
            .collect::<Result<_, String>>()?;
        let several = |f: &Value, key: &str| -> Result<Vec<usize>, String> {
            nums(f.get(key).unwrap_or(&Value::Null))
                .into_iter()
                .map(belt_of)
                .collect()
        };
        let fans = arr(v, "fans")?
            .iter()
            .map(|f| Ok((several(f, "from")?, several(f, "to")?)))
            .collect::<Result<_, String>>()?;
        let heads = arr(v, "heads")?
            .iter()
            .map(|h| {
                Ok(Head {
                    k: belt_of(num(h, "k")?)?,
                    item: num(h, "item")? as u32,
                    station: flag(h, "station"),
                    stack: num(h, "stack")? as i32,
                    need: num(h, "need")?,
                })
            })
            .collect::<Result<_, String>>()?;
        let tails = arr(v, "tails")?
            .iter()
            .map(|t| {
                let to = nums(t.get("to").unwrap_or(&Value::Null));
                Ok(Tail {
                    k: belt_of(num(t, "k")?)?,
                    to: if to.is_empty() {
                        None
                    } else {
                        Some(spot(&to)?)
                    },
                    shared: flag(t, "shared"),
                    only: t
                        .get("only")
                        .map(|x| nums(x).iter().map(|&id| id as u32).collect()),
                    pass: flag(t, "pass"),
                })
            })
            .collect::<Result<_, String>>()?;
        Ok(Net {
            belts,
            facs,
            arms,
            coats,
            pilers,
            fans,
            heads,
            tails,
        })
    }
}

impl Order {
    pub fn from_v(v: &Value) -> Result<Order, String> {
        let s = nums(v.get("sorter").unwrap_or(&Value::Null));
        let [take, put, both] = s[..] else {
            return Err("缺集装分拣器等级".into());
        };
        let from = nums(v.get("from").unwrap_or(&Value::Null));
        if from.is_empty() {
            return Err("没说从第几分钟开始量".into());
        }
        Ok(Order {
            seed: num(v, "seed")? as u32,
            stack: num(v, "stack")? as i32,
            sorter: (take as i32, put as i32, both > 0.0),
            from,
            minutes: num(v, "minutes")?,
            goals: arr(v, "goals")?
                .iter()
                .filter_map(|g| match nums(g)[..] {
                    [item, rate, cut, slack] => Some(Goal {
                        item: item as u32,
                        rate,
                        cut: cut > 0.0,
                        slack,
                    }),
                    _ => None,
                })
                .collect(),
            enough: num(v, "enough")?,
            lamps: nums(v.get("lamps").unwrap_or(&Value::Null))
                .into_iter()
                .map(|x| x as u32)
                .collect(),
        })
    }
}
