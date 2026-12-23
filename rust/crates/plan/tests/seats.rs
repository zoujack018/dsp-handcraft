//! 接站时替喷涂机留位置（finish/seats.rs、path.rs 的 find_berth）。JS 没有这一步，没有标准答案：在小网格上看找到的路合不合要求、省不省
use plan::finish::cells::{k2, k3};
use plan::finish::path::{
    abreast, berth_cells, dir_index, Ask, Berth, Finder, Grid, Heur, Obstacles, Route, Tidy, CLIMB,
    DIRS, TURN,
};

const W: i32 = 16;
const H: i32 = 12;

type Spot = ([i32; 3], u8);

fn ask(start: [i32; 3], end: [i32; 3]) -> Ask<'static> {
    Ask {
        start,
        end,
        start_dir: 0,
        end_dir: Some(0),
        ignore: &[],
        cut: f64::INFINITY,
        pre: false,
        budget: 240_000,
        climb: CLIMB,
        turn: TURN,
        lean: 1.0,
    }
}

fn berth(g: &Grid, a: &Ask, tap: i32, heur: bool) -> Option<(Vec<[i32; 3]>, f64, Spot)> {
    berth_by(g, a, tap, heur, Tidy::OFF)
}

fn berth_by(
    g: &Grid,
    a: &Ask,
    tap: i32,
    heur: bool,
    tidy: Tidy,
) -> Option<(Vec<[i32; 3]>, f64, Spot)> {
    let mut h = Heur::new(g, &[], a.climb);
    let mut b = Berth {
        tap,
        clash: &mut |_, _| false,
        mates: &[],
        tidy,
    };
    let (r, at) = Finder::default().find_berth(g, heur.then_some(&mut h), a, &mut b);
    match r {
        Route::Path { cells, cost } => Some((cells, cost, at)),
        _ => None,
    }
}

/// 整条带：站口往外两格、路、段里到第一个取料口为止。`spot` 那里有没有 5 格同层的直带
fn straight(cells: &[[i32; 3]], tap: i32, (mid, d): Spot) -> bool {
    let (s, e) = (cells[0], *cells.last().unwrap());
    let mut t = vec![[s[0] - 1, s[1], s[2]]];
    t.extend(cells);
    t.extend((1..=tap).map(|i| [e[0] + i, e[1], e[2]]));
    let [dx, dy] = DIRS[d as usize];
    let want: Vec<_> = (-2..=2)
        .map(|i| [mid[0] + i * dx, mid[1] + i * dy, mid[2]])
        .collect();
    t.windows(5).any(|w| w == want)
}

/// 走法和代价：平着一格一格走，升降原地走
fn walked(cells: &[[i32; 3]], climb: f64) -> f64 {
    let (mut cost, mut d) = (0.0, 0u8);
    for w in cells.windows(2) {
        let [dx, dy, dz] = [0, 1, 2].map(|i| w[1][i] - w[0][i]);
        assert_eq!(dx.abs() + dy.abs() + dz.abs(), 1, "一步一格");
        if dz != 0 {
            cost += 4.0;
            continue;
        }
        let m = dir_index(dx as f64, dy as f64).unwrap();
        cost += 1.0 + w[0][2] as f64 * climb + if m == d { 0.0 } else { TURN };
        d = m;
    }
    cost
}

fn cell(v: [i32; 3]) -> i64 {
    k3(v[0] as f64, v[1] as f64, v[2] as f64)
}

#[test]
fn open_field() {
    let g = Grid::new(&Obstacles::default(), W, H, 6);
    // 本来就有直带的，和平常找的一样省
    let a = ask([1, 5, 0], [9, 5, 0]);
    let (cells, cost, at) = berth(&g, &a, 0, false).unwrap();
    assert_eq!((cells.len(), cost), (9, 8.0));
    assert!(straight(&cells, 0, at));
    // 站口贴着段头：段里到第一个取料口够长就骑进段里，不够长要绕
    let a = ask([5, 5, 0], [6, 5, 0]);
    let (cells, cost, at) = berth(&g, &a, 3, false).unwrap();
    assert_eq!((cells.len(), cost), (2, 1.0));
    assert!(straight(&cells, 3, at));
    let (cells, cost, at) = berth(&g, &a, 0, false).unwrap();
    assert!(cost > 1.0 && straight(&cells, 0, at));
}

#[test]
fn overhead() {
    // 正中间横着一条高架，低的那层压着喷涂机的头顶：绕开，或者骑在另一段
    let mut o = Obstacles::default();
    o.belts.extend((3..H).map(|y| cell([4, y, 1])));
    let g = Grid::new(&o, W, H, 6);
    let a = ask([1, 5, 0], [7, 5, 0]);
    let (cells, _, (mid, d)) = berth(&g, &a, 0, false).unwrap();
    assert!(straight(&cells, 0, (mid, d)));
    assert!(berth_cells(mid, d)
        .iter()
        .all(|c| !o.belts.contains(&cell(*c))));
    // 路上哪儿都放不下的，找不到
    let mut o = Obstacles::default();
    o.solid
        .extend((0..W).flat_map(|x| [k2(x as f64, 4.0), k2(x as f64, 6.0)]));
    let g = Grid::new(&o, W, H, 6);
    assert!(
        berth(&g, &a, 0, false).is_none(),
        "两侧是墙，增产剂带进不来"
    );
}

/// 随便撒障碍：找到的合要求、代价算得对、不比平常找的省；平常那条自己就有地方骑时一样省；换启发值代价不变
#[test]
fn scattered() {
    scatter(Tidy::OFF);
}

/// 要整齐的（高一层贵、离站口远贵）也一样：代价算得对，换启发值代价不变
#[test]
fn scattered_tidy() {
    scatter(Tidy::ON);
}

fn scatter(tidy: Tidy) {
    let mut seed = 7u32;
    let mut rnd = |n: u32| {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (seed >> 8) % n
    };
    let (mut found, mut longer, mut same) = (0, 0, 0);
    for _ in 0..400 {
        let mut o = Obstacles::default();
        let (s, e) = ([2, rnd(H as u32) as i32, 0], [12, rnd(H as u32) as i32, 0]);
        for _ in 0..30 + rnd(80) {
            let c = [rnd(W as u32) as i32, rnd(H as u32) as i32, rnd(3) as i32];
            if (c[0], c[1]) == (s[0], s[1]) || (c[0], c[1]) == (e[0], e[1]) {
                continue;
            }
            let k = k2(c[0] as f64, c[1] as f64);
            match rnd(3) {
                0 => o.solid.insert(k),
                1 => o.ground.insert(k),
                _ => o.belts.insert(cell(c)),
            };
        }
        let g = Grid::new(&o, W, H, 2);
        let a = Ask {
            climb: tidy.climb,
            turn: TURN,
            lean: 1.0,
            ..ask(s, e)
        };
        let tap = rnd(4) as i32;
        let plain = Finder::default().find(&g, None, &a);
        let got = berth_by(&g, &a, tap, false, tidy);
        let h = berth_by(&g, &a, tap, true, tidy);
        assert_eq!(got.is_some(), h.is_some());
        let Some((cells, cost, (mid, d))) = got else {
            continue;
        };
        found += 1;
        assert_eq!((cells[0], *cells.last().unwrap()), (s, e));
        assert!((walked(&cells, tidy.climb) + tidy.fee(mid, s) - cost).abs() < 1e-9);
        assert!((h.unwrap().1 - cost).abs() < 1e-9);
        for c in &cells[1..cells.len() - 1] {
            let k = k2(c[0] as f64, c[1] as f64);
            assert!(!o.solid.contains(&k) && !o.belts.contains(&cell(*c)));
            assert!(c[2] > 0 || !o.ground.contains(&k));
        }
        assert!(straight(&cells, tap, (mid, d)));
        let hold = berth_cells(mid, d);
        for c in &hold {
            assert!(!o.solid.contains(&k2(c[0] as f64, c[1] as f64)));
            assert!(!o.belts.contains(&cell(*c)) && !cells.contains(c));
        }
        let Route::Path { cells, cost: least } = plain else {
            panic!("要留位置的找到了，不留的找不到");
        };
        assert!(cost >= least - 1e-9);
        // 平常那条自己就有地方骑
        let fits = |spot: Spot| {
            straight(&cells, tap, spot)
                && Finder::default().sits(&g, &[], spot.0, spot.1, &[])
                && !berth_cells(spot.0, spot.1)
                    .iter()
                    .any(|c| cells.contains(c))
        };
        let near = (-1..=tap).map(|i| [e[0] + i, e[1], 0]);
        let rides = cells.iter().copied().chain(near);
        if tidy == Tidy::OFF && rides.clone().any(|c| (0..4).any(|d| fits((c, d)))) {
            assert!((cost - least).abs() < 1e-9);
            same += 1;
        }
        longer += (cost > least + 1e-9) as u32;
    }
    assert!(
        found > 150 && longer > 20 && (same > 100 || tidy != Tidy::OFF),
        "找到 {found}，绕远 {longer}，本来就有地方 {same}"
    );
}

#[test]
fn near_the_port() {
    // 一路都是直的，骑哪儿都行：要整齐的骑在口外第二格
    let g = Grid::new(&Obstacles::default(), W, H, 6);
    let a = ask([1, 5, 0], [12, 5, 0]);
    let (_, cost, (mid, _)) = berth_by(&g, &a, 0, false, Tidy::ON).unwrap();
    assert_eq!((mid, cost), ([2, 5, 0], 11.0));
    // 离口每远一格、每高一层多付
    let far = Tidy::ON.fee([6, 5, 1], [1, 5, 0]);
    assert_eq!(far, 4.0 * Tidy::ON.near + Tidy::ON.tall);
    assert_eq!(Tidy::OFF.fee([6, 5, 1], [1, 5, 0]), 0.0);
}

#[test]
fn side_by_side() {
    let one: Spot = ([5, 5, 0], 0);
    // 带子平行、取料格对齐、挨着或者隔一条
    assert!(abreast(one, ([5, 6, 0], 0)) && abreast(one, ([5, 3, 0], 0)));
    assert!(!abreast(one, ([5, 8, 0], 0)), "隔两条就不算");
    assert!(!abreast(one, ([6, 6, 0], 0)), "没对齐");
    assert!(!abreast(one, ([5, 6, 1], 0)), "不在一层");
    assert!(!abreast(one, ([5, 6, 0], 1)), "不平行");
    // 头一台的增产剂带占着的格子，和它并排的能共用，别的不能
    let mut o = Obstacles::default();
    let held = berth_cells(one.0, one.1);
    o.belts
        .extend(held.iter().filter(|c| c[2] == 1).map(|&c| cell(c)));
    let g = Grid::new(&o, W, H, 6);
    let mut f = Finder::default();
    let next: Spot = ([5, 6, 0], 0);
    assert!(!f.sits(&g, &[], next.0, next.1, &[]));
    assert!(f.sits(&g, &[], next.0, next.1, &[one]));
    assert!(!f.sits(&g, &[], [6, 6, 0], 0, &[one]), "错开一格的不行");
}
