# 法文用词表（翻页面上的字时照这张表，补翻译时也照这个）

游戏自己的叫法优先（物品、建筑、配方名在 `names.js`，游戏里的按钮、科技名用 `node tools/i18n/game-term.mjs out/locale 1036 <中文词>` 查）。没有游戏叫法的照下表。标了（游戏的叫法）的都在游戏法文 Locale 里查过。游戏法文把石矿、石材都叫 Pierre，页面上石材写 Brique de pierre（`names.js`）。

| 中文 | 英文（页面现在的） | 法文 |
|---|---|---|
| 蓝图 | blueprint | plan（游戏的叫法：Bibliothèque de plans；阳性 le plan） |
| 蓝图生成器 | Blueprint Generator | Générateur de plans（页头、网站名写 Générateur de plans DSP） |
| 戴森球生成器 | Sphere Generator | Générateur de sphères（顶栏标签） |
| 量产计算器 | Production Calculator | Calculateur de production（网站名写 Calculateur de production DSP） |
| 生成蓝图 | Generate blueprint | Générer le plan |
| 复制蓝图 | Copy blueprint | Copier le plan |
| 粘贴蓝图代码（游戏按钮） | Paste Blueprint Code | Coller le code du plan（游戏的叫法） |
| 批量建造（科技） | Mass Construction | Construction en lot（游戏的叫法） |
| 配方 | recipe | recette（游戏的叫法） |
| 科技 | Technology | technologie（游戏的叫法，科技面板叫 Technologies） |
| 研究 / 解锁 | research / unlock | rechercher / déverrouiller（游戏的叫法） |
| 增产剂 | Proliferator | multiplicateur（游戏的叫法，物品名 Multiplicateur MK I） |
| 增产（额外产出） | Extra products / Extra | production bonus（游戏的叫法；短的地方写 Bonus，游戏自己的短写是 Bonus prod.） |
| 加速（生产加速） | Speedup / Speed | accélération de la production（游戏的叫法；短的地方写 Accélération，再短写游戏的 Accél. prod） |
| 喷涂机 | Spray Coater | pulvérisateur（游戏的叫法） |
| 喷（增产剂） | spray | pulvériser（游戏的叫法：« pulvérisé de multiplicateur »） |
| 传送带 / 带子（泛指） | belt | convoyeur（游戏的叫法；一级的那种叫 Convoyeur MK I，另两级 Convoyeur MK II / MK III） |
| 分拣器 | sorter | trieur（游戏的叫法：Trieur MK I / MK II / MK III） |
| 集装分拣器 | Pile Sorter | trieur-empileur（游戏的叫法） |
| 集装 / 叠 N 层（带上叠放） | stack / stack of N | empilement / pile de N（游戏的叫法：Empilement、« piles de cargaisons »；「带上叠 2 层」写 « empilé par 2 »；不用 niveau，那是高架的层） |
| 物流站 | station | station logistique（游戏的叫法；短：station） |
| 行星内物流运输站 / 星际物流运输站 | PLS / ILS | Station logistique planétaire / Station logistique interstellaire（游戏的叫法；短：station planétaire / station interstellaire） |
| 卫星配电站 | Satellite Substation | Station satellite（游戏的叫法） |
| 电力感应塔 | Tesla Tower | Tour de Tesla（游戏的叫法） |
| 分馏塔 | Fractionator | Machine à fractionnement（游戏的叫法） |
| 全息信标 | Holo Beacon | Balise holographique（游戏的叫法） |
| 储物仓 | Storage | entrepôt（游戏的建筑名是复数的 Entrepôts MK I / MK II，泛指写单数 entrepôt） |
| 物流配送器 | Logistics Distributor | Distributeur logistique（游戏的叫法） |
| 工厂（泛指生产建筑） | factory | machine（游戏说「设施」用 installation，太正式；usine 只出现在 Usine chimique 里） |
| 熔炉 / 制造台 / 化工厂 / 研究站 | smelter / assembler / chemical plant / lab | four / assembleur / usine chimique / labo（游戏的叫法） |
| 原料 | input / raw material | matériaux（游戏的叫法：« Ajouter des matériaux »）；要从外面运进来的原材料、合计里的写 matières premières（也是游戏的叫法） |
| 目标产物 | target product | produit cible |
| 产物 | product | produit（游戏的叫法） |
| 副产物 | byproduct | sous-produit（游戏的叫法） |
| 外部供应 | external supply | approvisionnement externe（「由外部供给」写 fourni de l'extérieur） |
| 每分钟 / 「/分」 | per minute / /min | par minute / /min（游戏写 cargaisons/min） |
| 利用率 | utilization | taux d'utilisation（短：utilisation） |
| 建设纬度 / 赤道 / 高纬度 | Build latitude / Equator / High latitude | Latitude de construction / Équateur / Haute latitude |
| 排列方案：有带（直接生成）/ 无带（无带生成）/ 一塔一物 | Layout: Belted / Beltless / Station | Disposition：Avec convoyeurs / Sans convoyeur / Une station, un produit（左栏三格一样宽，每格只放得下 9 个字母左右：格里写 scoped 短名 Tapis / Sans tapis / Station，问号里的说明也用这三个开头；tapis 只用在这里） |
| 无带流（蓝图） | beltless (blueprint) | sans convoyeur（« plan sans convoyeur »） |
| 搜索力度：标准 / 美观 | Search effort: Standard / Polished | Effort de recherche：Standard / Soigné（recherche 这里是「搜索」，科技的「研究」也叫 recherche，看上下文） |
| 格 | cell | case（仓、站里的栏位写 emplacement，游戏的叫法） |
| 层（高架的层） | level | niveau（「第 1 层」写 niveau 1，L1 照写；研究站、仓叠几层写 étage，游戏的叫法） |
| 用电 / 待机 / 满负荷 | power / idle / full load | consommation / inactif / pleine charge（前两个是游戏的叫法；待机功率、工作功率游戏叫 Consommation passive / active） |
| 深色模式 / 浅色模式 | Dark mode / Light mode | Mode sombre / Mode clair |
| 返回计算器 | Back to calculator | Retour au calculateur |
| 源代码 | Source code | Code source |
| 戴森球计划 | Dyson Sphere Program | Dyson Sphere Program（游戏名不译；游戏词典里那条 Programme Sphère de Dyson 页面不用） |
| 蓝图字符串 / 蓝图代码 | Blueprint string | code du plan（游戏的叫法） |
| 贴（粘贴）/ 拆 | paste / dismantle | coller / démanteler（游戏的叫法） |
| 产线 | line | ligne de production（游戏的叫法；短：ligne） |
| 手搓（手搓产线） | handcrafted (line) | fait main（« ligne de production faite main »） |
| 中间产物 / 成品 | intermediate / product | produit intermédiaire / produit fini |
| 原矿 / 珍奇矿 | raw ore / rare | minerai brut / ressource rare（游戏在矿名后面标 (rare)） |
| 黑雾掉落 | Dark Fog drop | butin de la Nuée des ombres（游戏的叫法：Nuée des ombres、Butin） |
| 物品 / 建筑（选目标弹窗的两页） | Items / Buildings | Objets / Bâtiments（游戏的叫法） |
| 设备（计算器） | buildings | machine（同「工厂」） |
| 「{0} 台」「{0} 座」 | ×{0} | ×{0}（同英文，免得配单复数） |
| 行 / 排 / 列 | row / column | rangée / colonne（ligne 留给产线） |
| 口 / 号口 / 站口 | port / port N | port（port 3、port de la station） |
| 供应 / 需求 / 仓储（物流站的栏位） | Supply / Demand / Storage | Pourvoyeur / Récepteur / Dépôt（游戏的叫法；句子里写 fournir / demander） |
| 本地 / 星际 | local / remote | local / interstellaire（游戏的叫法；星际需求游戏叫 Télérécepteur，星际供应叫 Télépourvoyeur） |
| 空间翘曲器 | Space Warper | Générateur de distorsion（游戏的叫法；「翘曲器必备」游戏叫 Générateurs requis） |
| 四向分流器 / 自动集装机 | Four-way Splitter / Automatic Piler | Séparateur / Groupeur automatique（游戏的叫法） |
| 科技：垂直建造 / 集装分拣器改良 / 运输站集装物流 / 超级磁场发生器 | Vertical Construction / Pile Sorter Upgrade / Station Integrated Logistics / Super Magnetic Field Generator | Construction verticale / Amélioration du trieur-empileur / Logistique groupée pour stations / Générateur de champs magnétiques puissants（游戏的叫法） |
| 等级 Mk.I / Mk.II / Mk.III | Mk.I / Mk.II / Mk.III | MK I / MK II / MK III（游戏的写法，跟在名字后面：Assembleur MK I） |
| 开 / 关 | On / Off | On / Off（游戏的叫法） |
| 档（调高一档 / 纬度那一档） | one step / band | d'un cran / bande de latitude |
| 预计（用时） | about … s | environ {0} s / durée estimée |
| 搜索 / 退火 / 第 N 轮 | searching / annealing / round N | recherche / recuit / tour N |
| 排布 / 排法 | layout | disposition（「正在排布…」写 « Disposition en cours… »） |
| 布局图 / 布线图 | Layout / belt layout | disposition / tracé des convoyeurs |
| 带子区（无带蓝图） | belt area | zone des convoyeurs |
| 带格 | belt cells | cases de convoyeur |
| 高架 / 地面 | elevated / ground | surélevé / au sol |
| 纬度带 / 分割线（回归线） | latitude band / band line | bande de latitude / tropique（游戏报错 « Section du plan traversée par un tropique »） |
| 份 / 张 | copies / blueprints | copie / plan（「分 3 份粘贴」写 « à coller en 3 copies »） |
| 满载模式 | Full load | Station pleine（不用 pleine charge，那是满负荷） |
| 宽度上限 / 长度上限 / 长宽比 | Max width / Max length / aspect ratio | Largeur max. / Longueur max. / Proportions |
| 供电 / 不配电 | Power / No power | Alimentation / Sans alimentation |
| 阵列 | array | réseau（« Réseau de déployeurs EM »：游戏的建筑名，复数、小写） |
| 太阳能环 | Solar ring | anneau solaire |
| 消耗（选目标弹窗的一页） | Consume | Consommation |
| 恒星光度 / 风能利用率 | Star luminosity / Wind power ratio | luminosité de l'étoile / exploitation de l'énergie éolienne（游戏的叫法：Luminosité、Exploitation de l'énergie éolienne） |
| 燃料 | Fuel | combustible（游戏的叫法） |
| 检查 | Checks | Vérifications |
| 页面 / 总页面 / 归档（计算器） | page / Main page / Archive | page / page principale / archiver |
| 顶栏 / 生产清单（计算器） | toolbar / Production list | barre du haut / liste de production |

写法：语气照游戏法文，对玩家用 vous（« Vous avez obtenu… »、« Veuillez sélectionner… »）。按钮写动词不定式（游戏也是：Copier、Coller、Rechercher、Renommer、Supprimer），如 « Générer le plan »；标签写名词短语；说明、提示用祈使句（« Collez le plan… »）或无人称句（« Impossible de… »），短一点。大小写：句首大写，标题、按钮、标签也只大写第一个词（« Latitude de construction »）；物品、建筑名照 `names.js` 的写法，句中也大写开头（同英文那份，页面代进去的名字就是这样）；泛指的词小写（convoyeur、trieur、station、machine）。

标点：冒号、分号、问号、叹号前面不空格，同英文（« Taille: 12 × 8 »）。页面自己拼句子时把中文的「：；？！」换成 `': '`、`'; '`、`'? '`、`'! '`，`core.js` 收拾译文时还会删掉 `, . ; : ! ? ) %` 前面的普通空格，手加的空格只在整条对上的地方留得住，一页上就会有的空有的不空；要法式空格以后在 `core.js` 给法文统一加（窄不换行空格），词典里别手加。百分号也贴着数（`12%`）。引号用 « »，里面两边各一个不换行空格，源码里写 `'«\u00a0Générer le plan\u00a0»'`；中文「」那一截没整条翻到时页面会换成直引号 "…"，所以带「」的短片段也给词条（同英文的 `'「生成蓝图」'`）。撇号用直的 '（同游戏），字符串里有撇号就用双引号括（同英文那几份）或写 `\'`。括号用半角 ( )。

数和单位：照页面的写法，小数点是 . 不改成逗号（页面代进去的数都是 .，改了一页上两种都有）；`60/min`、`12 MW`、`300 kW`、`3.5 m`、`23.4°`、`4 : 1`，秒写 s、分钟写 min。{0} 代进去的多是物品、建筑名，冠词、省音、阴阳性、单复数都跟着它变不了：别写 « de {0} »（Hydrogène 前面得是 d'），写成 {0} 在前、「名词 {0}」或「名词: {0}」，形容词别去跟 {0} 配。

长短：法文一般比英文长两三成。左栏内容宽 240 px、13px 字：两格的选项每格约 105 px（16 个字母左右），三格的约 65 px（9 个字母左右），放不下的在 `extra.js`、`calc.js` 的 scoped 里给短名（同英文），顶上那排下拉按钮也写 scoped 短名（同英文的 `.pill-text`）；短名先用游戏自己的缩写（Accél. prod、Bonus prod.、max.），别让页面出省略号。
