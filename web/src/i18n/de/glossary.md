# 德文用词表（翻页面上的字时照这张表，补翻译时也照这个）

游戏自己的叫法优先（物品、建筑、配方名在 `names.js`，游戏里的按钮、科技名用 `node tools/i18n/game-term.mjs out/locale 1031 <中文词>` 查）。没有游戏叫法的照下表。

| 中文 | 英文（页面现在的） | 德文 |
|---|---|---|
| 蓝图 | blueprint | Bauplan（游戏的叫法；复数 Baupläne） |
| 蓝图生成器 | Blueprint Generator | Bauplan-Generator（页头、信标写 DSP-Bauplan-Generator） |
| 戴森球生成器 | Sphere Generator | Sphären-Generator（顶栏标签） |
| 量产计算器 | Production Calculator | Produktionsrechner（「量产量化计算器」也写这个） |
| 生成蓝图 | Generate blueprint | Bauplan erstellen |
| 复制蓝图 | Copy blueprint | Bauplan kopieren |
| 粘贴蓝图代码（游戏按钮） | Paste Blueprint Code | Bauplan-Code einfügen（游戏的叫法） |
| 批量建造（科技） | Mass Construction | Massenkonstruktion（游戏的叫法） |
| 配方 | recipe | Entwurf（游戏的叫法：德文游戏里配方一律是 Entwurf，复数 Entwürfe，没有 Rezept） |
| 科技 | Technology | Technologie（游戏的叫法） |
| 研究 / 解锁 | research / unlock | Forschung / freischalten（游戏的叫法） |
| 增产剂 | Proliferator | Proliferator（游戏的叫法） |
| 增产（额外产出） | Extra products / Extra | Zusatzprodukte（游戏的叫法；短的地方写「Zusatz」） |
| 加速（生产加速） | Speedup / Speed | Produktionsbeschleunigung（游戏的叫法；短的地方写「Beschleunigung」，最短「Beschl.」，游戏也这么缩） |
| 喷涂机 | Spray Coater | Sprühbeschichter（游戏的叫法） |
| 喷（增产剂） | spray | besprühen（游戏的叫法：mit Proliferator besprüht） |
| 传送带（泛指） | belt | Fließband（游戏的叫法；短：Band，复数 Bänder；一级的那种游戏叫 Fließband Typ I） |
| 分拣器 | sorter | Sorter（游戏的叫法；一级的那种叫 Sorter Typ I） |
| 集装分拣器 | Pile Sorter | Stapel-Sorter（游戏的叫法） |
| 集装 / 叠 N 层（带上叠放） | stack / stack of N | stapeln / N-fach gestapelt（游戏写「{0}x gestapelte Fracht」，名词 Stapel；这里的「层」是叠的高度，别写成 Ebene） |
| 物流站 | station | Logistikstation（游戏的叫法；短：Station） |
| 行星内物流运输站 / 星际物流运输站 | PLS / ILS | Planetare Logistikstation / Interstellare Logistikstation（游戏的叫法；短：PLS / ILS，德文首字母正好一样） |
| 卫星配电站 | Satellite Substation | Satelliten-Substation（游戏的叫法；短：Substation） |
| 电力感应塔 | Tesla Tower | Tesla-Turm（游戏的叫法） |
| 分馏塔 | Fractionator | Fraktionierer（游戏的叫法） |
| 全息信标 | Holo Beacon | Holographisches Leuchtfeuer（游戏的叫法；短：Leuchtfeuer） |
| 储物仓 | Storage | Depot（游戏的叫法；小型、大型是 Depot Typ I / Typ II） |
| 物流配送器 | Logistics Distributor | Frachtverteiler（游戏的叫法） |
| 工厂（泛指生产建筑） | factory | Anlage（复数 Anlagen；游戏里「生产设施」叫 Produktionsanlage） |
| 熔炉 / 制造台 / 化工厂 / 研究站 | smelter / assembler / chemical plant / lab | Schmelzofen / Assemblierer / Chemiefabrik / Labor（游戏的叫法，熔炉的名字都是 …-Schmelzofen；具体型号照 names.js，游戏自己缩写的 Zusammens.-Masch. Typ I 也照抄） |
| 原料 | input / raw material | Material（配方的输入，游戏的叫法：Materialien auffüllen）；合计里要从外面运进来的写 Rohstoffe |
| 目标产物 | target product | Zielprodukt（短：Ziel） |
| 产物 | product | Produkt |
| 副产物 | byproduct | Nebenprodukt |
| 外部供应 | external supply | Externe Zufuhr（「由外部供给」写 extern zugeführt） |
| 每分钟 / 「/分」 | per minute / /min | pro Minute / /min |
| 利用率 | utilization | Auslastung（空间利用率：Flächennutzung） |
| 建设纬度 / 赤道 / 高纬度 | Build latitude / Equator / High latitude | Breitenzone / Äquator / Hohe Breiten（Äquator 是游戏的叫法） |
| 排列方案：有带 / 无带 / 一塔一物 | Layout: Belted / Beltless / Station | Layout: Mit Band / Bandlos / Station（一塔一物写全是 Eine Station, ein Produkt） |
| 无带流（蓝图） | beltless (blueprint) | bandlos（bandloser Bauplan） |
| 搜索力度：标准 / 美观 | Search effort: Standard / Polished | Suchaufwand: Standard / Feinschliff |
| 格 | cell | Feld（复数 Felder；游戏的距离单位写 Raster，页面不用）；仓、站里放东西的「格」是 Slot（游戏的叫法） |
| 层（高架的层） | level | Ebene（L1、L2 照写） |
| 用电 / 待机 / 满负荷 | power / idle / full load | Stromverbrauch / untätig / Volllast（untätig 是游戏的叫法；「工作」那栏写 Betrieb） |
| 深色模式 / 浅色模式 | Dark mode / Light mode | Dunkler Modus / Heller Modus |
| 返回计算器 | Back to calculator | Zurück zum Rechner |
| 源代码 | Source code | Quellcode |
| 手搓（产线） | handcrafted (line) | handgebaut（手搓产线：handgebaute Linie） |
| 产线 | line / production line | Produktionslinie（游戏的叫法；短：Linie） |
| Mk.I / Mk.II / Mk.III（等级） | Mk.I / Mk.II / Mk.III | Typ I / Typ II / Typ III（游戏的叫法，写在名字后面：Fließband Typ III、Proliferator Typ II；页面上「Mk.I 增产」「普通 / 高速 / 极速」这种也写 Typ） |
| 蓝图代码 / 蓝图字符串 | blueprint code / Blueprint string | Bauplan-Code（游戏的叫法） |
| 粘贴 / 贴（蓝图） | paste | einfügen（游戏的叫法） |
| 拆（传送带） | dismantle / remove | zerlegen（游戏的叫法） |
| 物品 / 建筑 | Items / Buildings | Gegenstände / Gebäude（游戏的叫法） |
| 设备（计算器里泛指） | Buildings | Anlage（同「工厂」） |
| 中间产物 / 成品 | intermediate / product | Zwischenprodukt / Endprodukt |
| 原矿 / 珍奇矿 | raw ore / rare resources | Rohstoff / seltene Erze（「原矿」这一类有水、原油，不写 Erz；游戏叫 Natürliche Ressource） |
| 黑雾掉落 | Dark Fog drop | Dunkelnebel-Beute（Dunkelnebel 是游戏的叫法） |
| 阵列（弹射器阵列、{0}阵列） | array | Array（连字符接在名字后面：EM-Werfer-Array、Fraktionierer-Array、Künstlicher-Stern-Array；「{0}阵列」写 {0}-Array） |
| 太阳能环 / 风电阵列 | Solar ring / Wind turbine array | Solarring / Windkraftwerk-Array |
| 物流方式 | Logistics | Logistik |
| 供应 / 需求 / 仓储（物流站） | Supply / Demand / Storage | Versorgung / Nachfrage / Lager（游戏的叫法） |
| 本地 / 星际（物流站） | Local / Remote | lokal / fern（游戏：Lokalanbieter、Fernabnehmer） |
| 站口 / N 号口 | port / port N | Anschluss / Anschluss N（游戏的叫法） |
| 出货叠 N 层（物流站） | output stacked N high | Ausgabe N-fach gestapelt（游戏里这项叫 Anzahl ausgehender Fracht） |
| 翘曲器 | warper | Warper（游戏：Raum-Warper；站上「翘曲器必备」是 Warper benötigt） |
| 物流站设置：运输机最远路程 / 运输船最远路程 / 曲速启用路程 / 运输机起送量 / 运输船起送量 / 最大充能功率 | Drone transport range / Vessel transport range / Distance to enable warp / Min. load of drones / Min. load of vessels / Max. charging power | Drohnen-Transportreichweite / Schiff-Transportreichweite / Warp-Distanz / Min. Ladegewicht von Drohnen / Min. Ladegewicht von Schiffen / Max. Ladeleistung（游戏的叫法） |
| 自动集装机 | Automatic Piler | Automatischer Frachtstapler（游戏的叫法；短：Auto-Stapler，游戏也这么写） |
| 四向分流器 | Four-way Splitter | Teiler（游戏的叫法） |
| 供电 / 供电范围 / 电网 | Power / power coverage / grid | Stromversorgung / Abdeckung / Stromnetz（Abdeckung、Stromnetz 是游戏的叫法） |
| 充电 / 放电 / 燃料 | charging / discharging / fuel | laden / entladen / Brennstoff（游戏的叫法） |
| 恒星光度 / 风能利用率 | Star luminosity / Wind power ratio | Leuchtkraft / Windenergie-Verhältnis（游戏的叫法） |
| 科技名：垂直建造 / 超级磁场发生器 / 集装分拣器改良 / 运输站集装物流 | Vertical Construction / Super Magnetic Field Generator / Pile Sorter Upgrade / Station Integrated Logistics | Vertikale Konstruktion / Super-Magnetfeld-Generator / Stapel-Sorter-Aufwertung / Integrierte Stationslogistik（游戏的叫法） |
| 纬度带 / 分割线 | latitude band / band line | Breitenstreifen / Trennlinie（游戏报错里的「回归线」是 Wendekreislinie） |
| 宽度上限 / 长度上限 / 长宽比 | Max width / Max length / aspect ratio | Max. Breite / Max. Länge / Seitenverhältnis |
| 档（「调高一档」） | step | Stufe |
| 预计（用时） | expected / about {0} s | voraussichtlich / ca. {0} s |
| 排布 / 排法 | lay out / layout | anordnen / Anordnung |
| 布线 / 布线图 | routing / layout | Bandführung / Bandplan |
| 高架 / 地面 | Elevated / Ground | erhöht / Boden（Boden 是游戏的叫法） |
| 带子区（无带蓝图） | belt area | Bandbereich |
| 轮（搜索的一轮） / 退火 | round / annealing | Durchlauf / Annealing |
| 检查（结果那张卡） | Checks | Prüfung（检查通过：Prüfung bestanden） |
| 页面 / 总页面 / 归档（计算器） | Page / Main page / Archive | Seite / Hauptseite / archivieren |
| [无中生有]（DSQ 假配方的前缀） | [From nothing] | [Aus dem Nichts]（names-game.js 里已经带上） |

写法：称呼照游戏用 du（游戏里「Drücke」「Klicke」「Du hast …」占绝大多数，Sie 只有零星几条），说明、提示用 du 的命令式（「Wähle …」「Klicke auf …」），能省主语就省；按钮、菜单项写不定式或名词（「Bauplan kopieren」「Einfügen」「Schließen」），同游戏。大小写照德文规矩：名词大写，标签、按钮只有开头和名词大写，不学英文每个词大写；物品、建筑名照 names.js 一字不改（游戏自己的怪写法 KristallSilizium、Zusammens.-Masch. 也照抄）。复合词照游戏的习惯，名字、缩写后面接词用连字符（Bauplan-Code、Stapel-Sorter、{0}-Array），太长的换短词。引号用 „…“（词典里自己写；页面拆开再拼的句子会自动换成 "…"，不用管），破折号写「 – 」（前后空格），冒号前不空格。数字照页面出来的样子用小数点（12.5，不改成 12,5：代进去的数都是小数点，词典里写死的数也照这样，免得一页两种写法），单位 `60/min`、`12 MW`、`3.5 m`、`{0} s`，百分号紧贴数字 `25%`（拼句子时页面会删掉 % 前的空格），台数写 `×{0}`。界面窄（左栏约 260 px，三格并排的选项每格大约只放得下十个字母，估计）：标签尽量 12 个字母以内，宁可用短复合词（Suchaufwand、Breitenzone）也别写成短语；缩写只用游戏用过的（Max.、Min.、Beschl.、Zus.）；顶栏按钮的短名写「Band Typ III」「Zusatz Typ I」「Beschl. Typ I」这种。
