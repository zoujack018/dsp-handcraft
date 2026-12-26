//! 换边：一段带子上的分拣器都接同一行工厂时，这段可以挪到那行工厂的另一侧（上面换下面），带子连着谁、往哪流都不变。
//!
//! 平铺的图里每条带占一行，放哪边都一样高；叠带以后一行能放两条，单数的通道就空着半层。挪几段过去凑成双，图能少几行。
//! 只挑换哪几段、不走线：换完的底子和没换的一起排队（task.rs 的 gather），走不通还有原来的。JS 自己叠时没有这个。
use std::rc::Rc;

use crate::model::{few, Lane, Model, Res, Table};
use crate::rows::RELAX;
use crate::seat::Want;
use crate::Kit;

/// 一次最多几段一起换：换一段不会更矮时，常要连着换两三段（这段挤进去、那段让出来）
const TOGETHER: usize = 3;
/// 一条通道最多几行，再高的当是排不下
const TALLEST: i32 = 7;
const NEVER: i32 = 100;

/// 挑几段换边，让各条通道最矮的行数加起来最少（工厂不挪）。返回换好的底子和少了几行；一行也少不了是 None
pub fn rebalance(kit: &mut Kit, p: &Model, most: f64) -> Res<Option<(Model, i32)>> {
    let n = p.base.segs.len();
    // 两种摆法放在一起：第 id 段照原来的，第 id + n 段是换了边的它。换不了的就是它自己
    let mut b = (*p.base).clone();
    let mut can = Vec::new();
    for id in 0..n {
        let s = match p.base.turn(id, &mut kit.seats)? {
            Some((mut s, l)) => {
                can.push(id);
                s.at(b.sorters.len());
                b.sorters.extend(l);
                s
            }
            None => b.segs[id].clone(),
        };
        b.segs.push(s);
    }
    if can.is_empty() {
        return Ok(None);
    }
    b.turned = can.clone();
    let both = Model { base: Rc::new(b), ..p.clone() };
    let start = kit.used();
    let mut look = Look { spans: (0..2 * n).map(|id| both.span(id, |_| 0)).collect(), both, n, known: Table::default(), lanes: p.base.lanes.clone() };
    let mut low: Vec<i32> = p.base.lanes.iter().enumerate().map(|(c, ids)| look.lowest(kit, c, ids, TALLEST)).collect();
    let first: i32 = low.iter().sum();
    loop {
        // 换这几段，牵动的那几条通道最少能省几行：上限先照「一行两条」估，有指望的才真排
        let mut best: (i32, Vec<(usize, Vec<usize>)>) = (0, Vec::new());
        for together in 1..=TOGETHER {
            let mut l = Vec::new();
            look.sets(&can, together, &mut |look, set| {
                let after = look.after(set);
                let hope = after.iter().map(|(c, ids)| look.floor(*c, ids) - low[*c]).sum::<i32>();
                if hope < 0 {
                    l.push((hope, after));
                }
            });
            l.sort_by_key(|a| a.0);
            for (hope, after) in l {
                if hope >= best.0 || kit.late() || kit.used() - start > most {
                    break;
                }
                let mut gain = hope;
                for (c, ids) in &after {
                    let least = look.floor(*c, ids);
                    gain += look.lowest(kit, *c, ids, least + best.0 - gain - 1) - least; // 再高就比不过手上的了，不用知道高多少
                    if gain >= best.0 {
                        break;
                    }
                }
                if gain < best.0 {
                    best = (gain, after);
                }
            }
            if best.0 < 0 {
                break;
            }
        }
        if best.0 == 0 {
            break;
        }
        for (c, ids) in best.1 {
            low[c] = look.lowest(kit, c, &ids, TALLEST);
            look.lanes[c] = ids;
        }
    }
    let ids: Vec<usize> = can.into_iter().filter(|id| look.lanes.iter().any(|l| l.contains(&(id + n)))).collect();
    let less = first - low.iter().sum::<i32>();
    if less <= 0 || kit.late() {
        return Ok(None);
    }
    Ok(Some((Model { base: Rc::new(p.base.turned(&ids, &mut kit.seats)?), ..p.clone() }, less)))
}

struct Look {
    both: Model,
    n: usize,
    /// 每段最左最右的列；每条通道现在有哪几段；排过的：最矮几行，和这是准数还是只知道至少这么高
    spans: Vec<(i32, i32)>,
    lanes: Vec<Vec<usize>>,
    known: Table<(i32, bool)>,
}
impl Look {
    /// 通道 c 放这几段，最矮几行排得下。超过 most 行的只知道超过了，回一个比 most 大的
    fn lowest(&mut self, kit: &mut Kit, c: usize, ids: &[usize], most: i32) -> i32 {
        if !few(ids, &self.both.base.segs) {
            return NEVER; // 挤到一条通道里太多，seat 做不了
        }
        let key: Vec<i32> = std::iter::once(c).chain(ids.iter().copied()).map(|v| v as i32).collect();
        let least = self.floor(c, ids);
        let (mut h, mut sure) = self.known.get(&key[..]).copied().unwrap_or((least, false));
        if sure || h > most {
            return h;
        }
        // 原来就排不下的，挪一挪工厂多半高一两行就行（rows.rs 的 align）；换出来的排不下，别换
        let (never, own) = if ids.iter().all(|&id| id < self.n) { (least + 2, true) } else { (NEVER, false) };
        let top = if own && most >= never { TALLEST } else { most.min(TALLEST) };
        let mut lane = Lane::of(&self.both, ids, |_| 0);
        let want = Want { most: 1, tries: 200, as_is: false };
        let holds = |h: &i32| RELAX.into_iter().filter(|how| !how.slow).any(|how| !kit.channel_plans(&self.both, c, *h, &mut lane, &[], how, want).is_empty());
        (h, sure) = match (h..=top).find(holds) {
            Some(h) => (h, true),
            None => (h.max(top + 1), false),
        };
        if !sure && h > TALLEST {
            (h, sure) = (never, true);
        }
        self.known.insert(key.into(), (h, sure));
        h
    }
    /// 一行放两条，至少几行
    fn floor(&self, c: usize, ids: &[usize]) -> i32 {
        let at = |x: i32| ids.iter().filter(|&&id| self.spans[id].0 <= x && self.spans[id].1 >= x).count() as i32;
        let most = ids.iter().map(|&id| at(self.spans[id].0)).max().unwrap_or(0);
        ((most + 1) / 2).max(self.both.base.inner(c) as i32)
    }
    /// 第 id 段现在是哪种摆法
    fn now(&self, id: usize) -> usize {
        let there = self.both.base.segs[id].channel;
        if self.lanes[there].contains(&id) { id } else { id + self.n }
    }
    /// 这几段都换一换，牵动的那几条通道各变成哪几段
    fn after(&self, set: &[usize]) -> Vec<(usize, Vec<usize>)> {
        let mut out: Vec<(usize, Vec<usize>)> = Vec::new();
        let mut of = |c: usize, change: &mut dyn FnMut(&mut Vec<usize>)| {
            let i = out.iter().position(|l| l.0 == c).unwrap_or_else(|| {
                out.push((c, self.lanes[c].clone()));
                out.len() - 1
            });
            change(&mut out[i].1);
        };
        for &id in set {
            let from = self.now(id);
            let to = if from == id { id + self.n } else { id };
            of(self.both.base.segs[from].channel, &mut |l| l.retain(|&i| i != from));
            of(self.both.base.segs[to].channel, &mut |l| l.insert(l.partition_point(|&i| i % self.n < id), to));
        }
        out
    }
    /// 几段几段地数，只数连得上的（隔着的各换各的就行）
    fn sets(&self, can: &[usize], together: usize, each: &mut dyn FnMut(&Look, &[usize])) {
        let ends = |id: usize| [self.both.base.segs[id].channel, self.both.base.segs[id + self.n].channel];
        let near = |a: usize, b: usize| ends(a).iter().any(|c| ends(b).contains(c));
        for (i, &a) in can.iter().enumerate() {
            if together == 1 {
                each(self, &[a]);
                continue;
            }
            for (j, &b) in can.iter().enumerate().skip(i + 1) {
                if together == 2 {
                    if near(a, b) {
                        each(self, &[a, b]);
                    }
                    continue;
                }
                for &c in &can[j + 1..] {
                    if [near(a, b), near(b, c), near(a, c)].iter().filter(|&&v| v).count() > 1 {
                        each(self, &[a, b, c]);
                    }
                }
            }
        }
    }
}
