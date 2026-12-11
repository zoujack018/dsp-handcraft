//! 物品、配方表（gamedata.js 的 ITEMS、RECIPES、PRODUCERS、RAW_ITEM_IDS、addGameData、item、recipe、recipesProducing、
//! defaultRecipe、recipeChoices、factory）。JS 是模块级的 Map，这里是 GameData 的字段；表都保插入顺序（IndexMap），同 JS 的 Map。

use indexmap::IndexMap;
use serde::Deserialize;

use crate::factory::{
    factory_kind, kind_ok, make_factory, Factory, FactoryKind, Latitude, FACTORY_KIND,
};
use crate::ids::{ItemId, RecipeId};
use crate::lat::{LatZoneKey, LAT_ZONE_KEYS};
use crate::{norm_name, DataError};

/// data/Vanilla.json（gamedata.js 只读这一份）
const VANILLA_JSON: &str = include_str!("../../../../data/Vanilla.json");

/// 物品、配方的原始写法（同 data/Vanilla.json，也是 addGameData 收的 defs，见 web/src/handoff.js 的 readDefs）
#[derive(Clone, Debug, Default, Deserialize)]
pub struct GameDefs {
    #[serde(default)]
    pub items: Vec<RawItem>,
    #[serde(default)]
    pub recipes: Vec<RawRecipe>,
}

/// 一个物品的原始写法（别的字段不用）
#[derive(Clone, Debug, Deserialize)]
pub struct RawItem {
    #[serde(rename = "ID")]
    pub id: ItemId,
    #[serde(rename = "Name")]
    pub name: String,
    #[serde(rename = "Type", default)]
    pub ty: Option<i32>,
    #[serde(rename = "Speed", default)]
    pub speed: Option<f64>,
    #[serde(rename = "WorkEnergyPerTick", default)]
    pub work_energy_per_tick: Option<f64>,
}

/// 一道配方的原始写法。Type 要有（Vanilla 和 readDefs 整理过的都有）
#[derive(Clone, Debug, Deserialize)]
pub struct RawRecipe {
    #[serde(rename = "ID")]
    pub id: RecipeId,
    #[serde(rename = "Type")]
    pub ty: i32,
    #[serde(rename = "Factories")]
    pub factories: Vec<ItemId>,
    #[serde(rename = "Name", default)]
    pub name: String,
    #[serde(rename = "Items")]
    pub items: Vec<ItemId>,
    #[serde(rename = "ItemCounts")]
    pub item_counts: Vec<f64>,
    #[serde(rename = "Results")]
    pub results: Vec<ItemId>,
    #[serde(rename = "ResultCounts")]
    pub result_counts: Vec<f64>,
    #[serde(rename = "TimeSpend")]
    pub time_spend: f64,
    #[serde(rename = "Proliferator", default)]
    pub proliferator: Option<i32>,
}

/// 物品（JS 的 { id, name, type, speed, power }）：ty、speed 在数据里没有时 None；power 是建筑工作时的功率（瓦）= WorkEnergyPerTick × 60
#[derive(Clone, Debug, PartialEq)]
pub struct Item {
    pub id: ItemId,
    pub name: String,
    pub ty: Option<i32>,
    pub speed: Option<f64>,
    pub power: f64,
}

/// 配方的一项原料或产物
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stack {
    pub id: ItemId,
    pub count: f64,
}

/// 配方（JS 的 { id, name, type, factories, inputs, outputs, time, proliferator }）：time 是秒（TimeSpend / 60），
/// ty 1 冶炼 2 化工 3 精炼 4 制造 15 研究站 -1 黑雾掉落…；proliferator 1 只能加速、3 加速或增产、0 都不行
#[derive(Clone, Debug, PartialEq)]
pub struct Recipe {
    pub id: RecipeId,
    pub name: String,
    pub ty: i32,
    pub factories: Vec<ItemId>,
    pub inputs: Vec<Stack>,
    pub outputs: Vec<Stack>,
    pub time: f64,
    pub proliferator: i32,
}

/// addGameData 的结果：加进来的物品、配方编号，和换掉的配方编号（replaced）
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Added {
    pub items: Vec<ItemId>,
    pub recipes: Vec<RecipeId>,
    pub replaced: Vec<RecipeId>,
}

/// 游戏数据：物品、配方、谁能产什么、原矿，和预先算好的各种工厂几何。JS 的模块级状态都在这里
#[derive(Clone, Debug)]
pub struct GameData {
    items: IndexMap<ItemId, Item>,
    item_by_name: IndexMap<String, ItemId>,
    recipes: IndexMap<RecipeId, Recipe>,
    /// PRODUCERS：物品 → 产它的配方（按登记顺序）
    producers: IndexMap<ItemId, Vec<RecipeId>>,
    raw_item_ids: Vec<ItemId>,
    /// factory() 的结果：FACTORY_KIND 的每个工厂 × 6 种（latitude 赤道 / 高纬，zone 四区）
    factories: Vec<Factory>,
}

/// 第几种工厂几何：zone 没给时按 latitude（0、1），给了按区（2~5）
fn variant(latitude: Latitude, zone: Option<LatZoneKey>) -> usize {
    match zone {
        None => match latitude {
            Latitude::Equator => 0,
            Latitude::High => 1,
        },
        Some(z) => 2 + z.index(),
    }
}

impl GameData {
    /// 照 data/Vanilla.json 建（同 JS 模块刚载入时）
    pub fn vanilla() -> GameData {
        GameData::from_json(VANILLA_JSON).expect("data/Vanilla.json 读不了")
    }

    /// 从 Vanilla.json 写法的 JSON 建
    pub fn from_json(json: &str) -> Result<GameData, DataError> {
        let defs: GameDefs = serde_json::from_str(json)
            .map_err(|e| DataError::BadData(format!("游戏数据 JSON 读不了：{e}")))?;
        GameData::from_defs(&defs)
    }

    /// 从原始表建：物品按顺序登记（同名的后一个占名字），配方按顺序登记，原矿是 Type 1 的物品
    pub fn from_defs(v: &GameDefs) -> Result<GameData, DataError> {
        let mut gd = GameData {
            items: IndexMap::new(),
            item_by_name: IndexMap::new(),
            recipes: IndexMap::new(),
            producers: IndexMap::new(),
            raw_item_ids: Vec::new(),
            factories: Vec::new(),
        };
        for it in &v.items {
            let (id, name) = gd.add_item(it);
            gd.item_by_name.insert(name, id);
        }
        for r in &v.recipes {
            gd.add_recipe(r, r.name.clone());
        }
        // new Set(vanilla.items.filter((i) => i.Type === 1).map((i) => i.ID))
        for it in &v.items {
            if it.ty == Some(1) && !gd.raw_item_ids.contains(&it.id) {
                gd.raw_item_ids.push(it.id);
            }
        }
        for (id, _) in FACTORY_KIND {
            let it = gd.items.get(&id).ok_or(DataError::UnknownItemId(id))?;
            let speed = it
                .speed
                .ok_or_else(|| DataError::BadData(format!("工厂 {id} 没有 Speed")))?;
            for (lat, zone) in [(Latitude::Equator, None), (Latitude::High, None)]
                .into_iter()
                .chain(LAT_ZONE_KEYS.map(|z| (Latitude::Equator, Some(z))))
            {
                debug_assert_eq!(variant(lat, zone), gd.factories.len() % 6);
                gd.factories
                    .push(make_factory(id, it.name.clone(), speed, lat, zone)?);
            }
        }
        Ok(gd)
    }

    /// addItem：登记一个物品（同编号的换掉、位置不变），返回编号和名字
    fn add_item(&mut self, it: &RawItem) -> (ItemId, String) {
        let item = Item {
            id: it.id,
            name: norm_name(&it.name),
            ty: it.ty,
            speed: it.speed,
            power: it.work_energy_per_tick.unwrap_or(0.0) * 60.0,
        };
        let out = (item.id, item.name.clone());
        self.items.insert(item.id, item);
        out
    }

    /// addRecipe：登记一道配方。同一个编号再登记一次时，「谁能产这个物品」里原地换成新的，新配方不再产的物品拿掉
    fn add_recipe(&mut self, r: &RawRecipe, name: String) {
        // 原料、产物个数对不上时 JS 的数量是 undefined，算起来是 NaN（网页经 readDefs 过滤，碰不到）
        let stacks = |ids: &[ItemId], counts: &[f64]| {
            ids.iter()
                .enumerate()
                .map(|(i, &id)| Stack {
                    id,
                    count: counts.get(i).copied().unwrap_or(f64::NAN),
                })
                .collect::<Vec<_>>()
        };
        let recipe = Recipe {
            id: r.id,
            name: norm_name(&name),
            ty: r.ty,
            factories: r.factories.clone(),
            inputs: stacks(&r.items, &r.item_counts),
            outputs: stacks(&r.results, &r.result_counts),
            time: r.time_spend / 60.0,
            proliferator: r.proliferator.unwrap_or(0),
        };
        let outputs: Vec<ItemId> = recipe.outputs.iter().map(|o| o.id).collect();
        let id = recipe.id;
        // Map.set：已有的键原地换
        if let Some(old) = self.recipes.insert(id, recipe) {
            for o in &old.outputs {
                let list = self.producers.get_mut(&o.id).expect("旧配方的产物有登记");
                let k = list.iter().position(|&x| x == old.id);
                let keep = outputs.contains(&o.id);
                match (k, keep) {
                    (Some(k), true) => list[k] = id,
                    (Some(k), false) => {
                        list.remove(k);
                    }
                    // indexOf 得 -1（旧配方的产物里同一物品写了两遍）：list[-1] = … 不进数组；splice(-1, 1) 拿掉最后一个
                    (None, true) => {}
                    (None, false) => {
                        list.pop();
                    }
                }
            }
        }
        for o in outputs {
            let list = self.producers.entry(o).or_default();
            if !list.contains(&id) {
                list.push(id);
            }
        }
    }

    /// addGameData：补进别的网页带来的物品和配方（嵌在「量产量化计算器」里时，见 web/src/handoff.js 的 defs）。
    /// 物品只加这边没有的（名字用这边的）；配方的原料、产物得是认识的物品、工厂得是这边有几何的，
    /// 这边没有的加进来，有一样不同的换成那边的，全都一样的不动（原料顺序不算）
    pub fn add_game_data(&mut self, defs: &GameDefs) -> Added {
        let mut added = Added::default();
        for it in &defs.items {
            if self.items.contains_key(&it.id) {
                continue;
            }
            let (id, name) = self.add_item(it);
            self.item_by_name.entry(name).or_insert(id);
            added.items.push(id);
        }
        for r in &defs.recipes {
            if !r
                .items
                .iter()
                .chain(&r.results)
                .all(|id| self.items.contains_key(id))
                || !r.factories.iter().all(|f| factory_kind(*f).is_some())
            {
                continue;
            }
            let old = self.recipes.get(&r.id);
            if old.is_some_and(|o| same_recipe(o, r)) {
                continue;
            }
            // r.Name || old?.name || ITEMS.get(r.Results[0]).name
            let name = if !r.name.is_empty() {
                r.name.clone()
            } else if let Some(o) = old.filter(|o| !o.name.is_empty()) {
                o.name.clone()
            } else {
                r.results
                    .first()
                    .and_then(|id| self.items.get(id))
                    .map(|it| it.name.clone())
                    .unwrap_or_default()
            };
            let replaced = old.is_some();
            self.add_recipe(r, name);
            if replaced {
                added.replaced.push(r.id);
            } else {
                added.recipes.push(r.id);
            }
        }
        added
    }

    /// ITEMS：全部物品，登记顺序
    pub fn items(&self) -> impl Iterator<Item = &Item> {
        self.items.values()
    }

    /// RECIPES：全部配方，登记顺序（换掉的在原位置）
    pub fn recipes(&self) -> impl Iterator<Item = &Recipe> {
        self.recipes.values()
    }

    /// RAW_ITEM_IDS：游戏里的原矿（物品 Type 1，Vanilla.json 的顺序），默认由物流站供应
    pub fn raw_item_ids(&self) -> &[ItemId] {
        &self.raw_item_ids
    }

    /// RAW_ITEM_IDS.has(id)
    pub fn is_raw(&self, id: ItemId) -> bool {
        self.raw_item_ids.contains(&id)
    }

    /// ITEMS.has(id)
    pub fn has_item(&self, id: ItemId) -> bool {
        self.items.contains_key(&id)
    }

    /// item(编号)
    pub fn item(&self, id: ItemId) -> Result<&Item, DataError> {
        self.items.get(&id).ok_or(DataError::UnknownItemId(id))
    }

    /// item(名字)：按 normName 后的名字找
    pub fn item_by_name(&self, name: &str) -> Result<&Item, DataError> {
        self.item_by_name
            .get(&norm_name(name))
            .and_then(|id| self.items.get(id))
            .ok_or_else(|| DataError::UnknownItemName(name.to_string()))
    }

    /// recipe(编号)
    pub fn recipe(&self, id: RecipeId) -> Result<&Recipe, DataError> {
        self.recipes.get(&id).ok_or(DataError::UnknownRecipeId(id))
    }

    /// recipe(名字)：登记顺序里第一道名字一样的
    pub fn recipe_by_name(&self, name: &str) -> Result<&Recipe, DataError> {
        let n = norm_name(name);
        self.recipes
            .values()
            .find(|r| r.name == n)
            .ok_or_else(|| DataError::UnknownRecipeName(name.to_string()))
    }

    /// recipesProducing 的编号（PRODUCERS.get(itemId) || []）
    pub fn producer_ids(&self, item: ItemId) -> &[RecipeId] {
        self.producers
            .get(&item)
            .map(|v| v.as_slice())
            .unwrap_or(&[])
    }

    /// recipesProducing：能产这种物品的配方，登记顺序
    pub fn recipes_producing(&self, item: ItemId) -> impl Iterator<Item = &Recipe> {
        self.producer_ids(item)
            .iter()
            .map(move |id| &self.recipes[id])
    }

    /// isSupported：配方的工厂里有排得了的
    fn is_supported(r: &Recipe) -> bool {
        r.factories.iter().any(|&f| kind_ok(f, r.id))
    }

    /// defaultRecipe：计算器默认用哪个配方做这种物品：编号最小的单产物配方（不管工厂排不排得了）；
    /// 没有时用「第一个产物是它、工厂排得了、原料里没有它自己」的带副产物配方；都没有是 None（原料）。
    /// 单产物配方原料里有它自己的（精炼油的重整精炼）改用可选配方的第一个
    pub fn default_recipe(&self, item: ItemId) -> Option<&Recipe> {
        let mut all: Vec<&Recipe> = self
            .recipes_producing(item)
            .filter(|r| r.ty != -1 && r.outputs[0].id == item)
            .collect();
        all.sort_by_key(|r| r.id);
        let own = |r: &Recipe| r.inputs.iter().any(|x| x.id == item);
        let one = all.iter().copied().find(|r| r.outputs.len() == 1);
        if let Some(one) = one {
            if own(one) {
                return self.recipe_choices(item).into_iter().next();
            }
            return Some(one);
        }
        all.into_iter()
            .find(|r| GameData::is_supported(r) && !own(r))
    }

    /// recipeChoices：一种物品可选的配方：类型不是 -1、这种物品是第一个产物（化工厂、精炼厂的配方排在后面也算）、工厂能排、原料里没有它自己。
    /// 第一个是默认（编号最小的单产物配方，没有就是编号最小的那个），其余按编号
    pub fn recipe_choices(&self, item: ItemId) -> Vec<&Recipe> {
        let co_product = |r: &Recipe| {
            r.outputs[0].id == item
                || r.factories.iter().any(|&f| {
                    matches!(
                        factory_kind(f),
                        Some(FactoryKind::Chemical | FactoryKind::Refinery)
                    )
                })
        };
        let mut all: Vec<&Recipe> = self
            .recipes_producing(item)
            .filter(|r| {
                r.ty != -1
                    && co_product(r)
                    && !r.inputs.iter().any(|x| x.id == item)
                    && GameData::is_supported(r)
            })
            .collect();
        all.sort_by_key(|r| r.id);
        let def = all
            .iter()
            .copied()
            .find(|r| r.outputs.len() == 1)
            .or_else(|| all.first().copied());
        match def {
            Some(d) => std::iter::once(d)
                .chain(all.into_iter().filter(|r| r.id != d.id))
                .collect(),
            None => Vec::new(),
        }
    }

    /// factory(id, latitude, zone)：工厂的名字、速度、种类和几何。zone 给了就不看 latitude（换纬度区的几何，结果带 zone）；
    /// 没给时 latitude 是 High 的化工厂、量子化工厂、精炼厂用高纬度版（这三种结果带 latitude）
    pub fn factory(
        &self,
        id: ItemId,
        latitude: Latitude,
        zone: Option<LatZoneKey>,
    ) -> Result<&Factory, DataError> {
        let k = FACTORY_KIND
            .iter()
            .position(|(f, _)| *f == id)
            .ok_or(DataError::UnknownFactory(id))?;
        Ok(&self.factories[k * 6 + variant(latitude, zone)])
    }
}

/// addGameData 的 same：原料、产物（按物品排好序，顺序不算）、时间、类型、能不能增产、工厂（按字符串排）都一样
fn same_recipe(old: &Recipe, r: &RawRecipe) -> bool {
    // JSON.stringify(ids.map((id, i) => [id, counts[i]]).sort((a, b) => a[0] - b[0]))：数量按 JSON 比，undefined、NaN、∞ 都写 null
    let side = |pairs: Vec<(ItemId, Option<f64>)>| {
        let mut v: Vec<(ItemId, Option<f64>)> = pairs
            .into_iter()
            .map(|(id, c)| (id, c.filter(|c| c.is_finite())))
            .collect();
        v.sort_by_key(|p| p.0);
        v
    };
    let mine = |s: &[Stack]| side(s.iter().map(|x| (x.id, Some(x.count))).collect());
    let theirs = |ids: &[ItemId], counts: &[f64]| {
        side(
            ids.iter()
                .enumerate()
                .map(|(i, &id)| (id, counts.get(i).copied()))
                .collect(),
        )
    };
    let factories = |f: &[ItemId]| {
        let mut v: Vec<String> = f.iter().map(|x| x.0.to_string()).collect();
        v.sort();
        v.join(",")
    };
    mine(&old.inputs) == theirs(&r.items, &r.item_counts)
        && mine(&old.outputs) == theirs(&r.results, &r.result_counts)
        && old.time * 60.0 == r.time_spend
        && old.ty == r.ty
        && old.proliferator == r.proliferator.unwrap_or(0)
        && factories(&old.factories) == factories(&r.factories)
}
