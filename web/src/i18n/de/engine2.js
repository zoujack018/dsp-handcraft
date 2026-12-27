// 德文词典（engine2）：键是页面上出现的中文原文（{0}、{1} 是代进去的值），值是德文。
export default {
  // web/src/beltless.js
  '带子区 · 拖动换位置': 'Bandbereich · zum Verschieben ziehen',
  '物流站 {0}': 'Station {0}',
  '中间产物带': 'Band für Zwischenprodukte',
  '无带蓝图平面图': 'Grundriss des bandlosen Bauplans',

  // web/src/drawing.js
  '产线布线图': 'Bandplan der Produktionslinie',
  '· 编号 {0}{1}': '· Nr. {0}{1}',
  '+ 物流配送器': '+ Frachtverteiler',
  '原料': 'Material',
  '成品': 'Endprodukt',
  '{0}{1} · {2} {3} · 叠 {4} 层': '{0}{1} · {2} {3} · {4}-fach gestapelt',
  '{0}{1} · {2} · 每叠 {3} 层': '{0}{1} · {2} · {3} pro Stapel',
  '{0}{1} · {2} · 约三层体量示意': '{0}{1} · {2} · etwa 3 Ebenen hoch dargestellt',
  '物流塔 {0} · 点一下看站口、存储，可以改供需和上限': 'Station {0} · Klicke darauf, um Anschlüsse und Slots zu sehen und Versorgung/Nachfrage und Limits zu ändern',
  '预留的物流站位置：搜索时按这里留空地，搜索结束后再真正接站，位置可能会变': 'Reservierter Stationsplatz: Die Suche hält diesen Platz frei und schließt die Station erst am Ende an; der Platz kann sich noch ändern',
  '站': 'Stat.',
  'class="route-hit" data-route-run="{0}" tabindex="0" role="button" aria-label="{1}，L{2}，{3} 格，查看线路简介" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"': 'class="route-hit" data-route-run="{0}" tabindex="0" role="button" aria-label="{1}, L{2}, {3} Felder, Übersicht anzeigen" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"',
  '上行': 'aufwärts',
  '下行': 'abwärts',
  '原料入口': 'Materialeingang',
  '成品出口': 'Produktausgang',
  '原料入口 · {0}': 'Materialeingang · {0}',
  'role="group" aria-label="{0}，{1} 乘 {2} 格"': 'role="group" aria-label="{0}, {1} mal {2} Felder"',

  // web/src/model.js
  '储物仓': 'Depot',

  // web/calc/bridge.js

  // src/vendor/dsq (DSQ name aliases and messages)
  '模板': 'Vorlage',
  '制造台Mk.I': 'Zusammens.-Masch. Typ I',
  '制造台MkⅡ': 'Zusammens.-Masch. Typ II',
  '制造台Mk.III': 'Zusammens.-Masch. Typ III',
  '粒子对撞机': 'Mikro-Beschleuniger',
  '分拣器MK.I': 'Sorter Typ I',
  '分拣器MK.Ⅲ': 'Sorter Typ III',
  '分拣器MK.Ⅳ': 'Stapel-Sorter',
  '传送带MK.I': 'Fließband Typ I',
  '传送带MK.Ⅲ': 'Fließband Typ III',
  'X射线裂解(制氢)与重整精炼(制精炼油)可能需手动提供初始启动的精炼油/氢': 'Röntgencracken (Wasserstoff) und Reformierung (Raffiniertes Öl) brauchen zum Anlaufen eventuell etwas Raffiniertes Öl bzw. Wasserstoff von Hand',
  '未知的建筑类型': 'Unbekannter Gebäudetyp',
  '喷涂剂排线错误': 'Fehler bei der Bandführung des Proliferators',
  '参数解析错误：数据段太短': 'Fehler beim Lesen der Parameter: Datenabschnitt zu kurz',

  // src/beltless/input.js
  '无带流生成器不认识「{0}」，换一种设备再试': 'Der Generator für bandlose Baupläne kennt „{0}“ nicht. Versuche es mit einer anderen Anlage',
  '无带流生成器认不出这些物品：{0}': 'Der Generator für bandlose Baupläne erkennt diese Gegenstände nicht: {0}',

  // src/vendor/codec/parser.js
  '未知物品_{0}': 'Unbekannter Gegenstand {0}',

  // src/fractionate/anneal.js
  '物流站': 'Logistikstation',
  '集装机': 'Auto-Stapler',
  '设备块高过站顶': 'Der Anlagenblock reicht über die Oberkante der Station hinaus',
  '第 {0} 组新氢线接不上站 {1} 号口': 'Gruppe {0}: Das Band für frischen Wasserstoff erreicht Stationsanschluss {1} nicht',
  '第 {0} 组新氢线从南边进设备块': 'Gruppe {0}: Das Band für frischen Wasserstoff führt von Süden in den Anlagenblock',
  '第 {0} 组重氢线接不上站 {1} 号口': 'Gruppe {0}: Das Deuterium-Band erreicht Stationsanschluss {1} nicht',
  '第 {0} 组增产剂带接不上站 {1} 号口': 'Gruppe {0}: Das Proliferator-Band erreicht Stationsanschluss {1} nicht',
  '重氢分馏 {0} 塔': 'Deuterium-Fraktionierung, {0} Fraktionierer',
  '{0}×{1} 格；分馏塔 {2} 座。dsp-handcraft 退火排法生成': '{0}×{1} Felder; {2} Fraktionierer. Erstellt mit dsp-handcraft (Annealing-Anordnung)',
  '空位挑不出': 'Kein freier Platz zu finden',
  '{0}和{1}相撞（东西向按最窄纬度）': '{0} und {1} kollidieren (Ost-West bei der schmalsten Breite)',
  '、左右对称': ', spiegelsymmetrisch',
  '，这张贴 {0} 份共约 {1}/分': ', mit {0} eingefügten Kopien insgesamt ca. {1}/min',
  '退火排法：物流站在最上面正中，下面 {0} 组对列{1}，每组一个氢循环（{2} 座）。按稳态算出重氢约 {3}/分{4}（一座塔最多流过 7200/分、分走 {5}%，串在一起的塔流过的氢一座比一座少，推断）。': 'Annealing-Anordnung: Die Logistikstation steht oben in der Mitte, darunter {0} Gruppen mit gepaarten Spalten{1}, ein Wasserstoffkreislauf pro Gruppe ({2} Fraktionierer). Im Gleichgewicht ergibt das ca. {3}/min Deuterium{4} (durch einen Fraktionierer fließen höchstens 7200/min, davon werden {5}% umgewandelt; in einer Kette bekommt jeder Fraktionierer weniger Wasserstoff als der vorige, vermutet).',
  '重氢回站前也喷；': 'Deuterium wird vor der Rückkehr zur Station ebenfalls besprüht; ',
  '、一台喷涂机，{0}物流站要供氢和{1}': ' und einen Sprühbeschichter; {0}die Station muss Wasserstoff und {1} liefern',
  '；物流站要供氢': '; die Station muss Wasserstoff liefern',
  '氢从物流站出来过一台自动集装机叠到 4 层；物流站要供氢，收重氢。': 'Wasserstoff verlässt die Station über einen automatischen Frachtstapler, der ihn 4-fach stapelt; die Station muss Wasserstoff liefern und nimmt Deuterium zurück.',
  '氢从物流站出来先过喷涂机、再过一台自动集装机叠到 4 层；物流站要供氢和{0}，收重氢。': 'Wasserstoff verlässt die Station über einen Sprühbeschichter und dann einen automatischen Frachtstapler, der ihn 4-fach stapelt; die Station muss Wasserstoff und {0} liefern und nimmt Deuterium zurück.',
  '一座物流站最多带 3 组（每条收集带一条极速带单层 1800/分），这张图粘贴 {0} 份。': 'Eine Logistikstation versorgt höchstens 3 Gruppen (jedes Sammelband ist ein Fließband Typ III, ungestapelt 1800/min). Füge diesen Bauplan {0}-mal ein.',
  '退火排法排不出 {0}/分（{1}）': 'Die Annealing-Anordnung schafft keine {0}/min ({1})',

  // src/fractionate/array.js
  '上半右组': 'Gruppe oben rechts',
  '上半左组': 'Gruppe oben links',
  '下半右组': 'Gruppe unten rechts',
  '下半左组': 'Gruppe unten links',
  '不喷': 'Kein Proliferator',
  '宽度上限 {0} 格': 'Max. Breite {0} Felder',
  '长度上限 {0} 格': 'Max. Länge {0} Felder',
  '长宽比上限 {0}': 'Max. Seitenverhältnis {0}',
  '要 {0} 座，这张图粘贴 {1} 份（每份 {2} 座）。': '{0} Fraktionierer nötig: Füge diesen Bauplan {1}-mal ein ({2} pro Kopie).',
  '{0}内放不下一个氢循环（最小 {1}×{2}）。{3}': '{0}: Nicht einmal ein Wasserstoffkreislauf passt hinein (der kleinste braucht {1}×{2}). {3}',
  '{0}放不下 {1} 个循环（{2}×{3}），每份改用 {4} 个循环。{5}': '{0}: {1} Kreisläufe ({2}×{3}) passen nicht hinein, daher nutzt jede Kopie {4} Kreisläufe. {5}',
  '一座物流站最多带 {0} 座塔（4 个循环）。{1}': 'Eine Logistikstation versorgt höchstens {0} Fraktionierer (4 Kreisläufe). {1}',
  '「建设纬度」{0}的纬度带（{1}）': 'Breitenstreifen der Breitenzone {0} ({1})',
  '{0} 行高': '{0} Zeilen hoch',
  '一圈 {0} 格': 'Umfang {0} Felder',
  '{0}内放不下一个氢循环（最小一份 {1} 座也要 {2}×{3}），换个纬度（赤道、中纬、高纬放得下）。这张按 1 个循环排，贴不进这一片。{4}': '{0}: Nicht einmal ein Wasserstoffkreislauf passt hinein (selbst die kleinste Kopie mit {1} Fraktionierern braucht {2}×{3}); wähle eine andere Breitenzone (Äquator, Mittlere Breiten und Hohe Breiten passen). Dieser Bauplan nutzt 1 Kreislauf und lässt sich in dieser Zone nicht einfügen. {4}',
  '{0}放不下 1 个循环 {1} 座（{2}×{3}），每份少放几座（{4}×{5}）。{6}': '{0}: Ein Kreislauf mit {1} Fraktionierern ({2}×{3}) passt nicht hinein, daher hat jede Kopie weniger Fraktionierer ({4}×{5}). {6}',
  '图高 {0} 格，「建设纬度」{1}的纬度带只有 {2} 行，贴不进去': 'Der Bauplan ist {0} Felder hoch, aber der Breitenstreifen der Breitenzone {1} hat nur {2} Zeilen; er lässt sich dort nicht einfügen',
  '图宽 {0} 格，「建设纬度」{1}一圈只有 {2} 格': 'Der Bauplan ist {0} Felder breit, aber der Streifen der Breitenzone {1} hat nur {2} Felder Umfang',
  '「建设纬度」{0}的纬度带（{1} 行高）': 'Breitenstreifen der Breitenzone {0} ({1} Zeilen hoch)',
  '最小一份也要 {0}×{1}': 'die kleinste Kopie braucht immer noch {0}×{1}',
  '排不出更小的': 'keine kleinere Anordnung gefunden',
  '{0}放不下一组氢循环（{1}），换个纬度（赤道、中纬、高纬放得下）。这张照不分纬度排，贴不进这一片。': '{0}: Nicht einmal eine Gruppe von Wasserstoffkreisläufen passt hinein ({1}); wähle eine andere Breitenzone (Äquator, Mittlere Breiten und Hohe Breiten passen). Dieser Bauplan ignoriert die Breitenzone und lässt sich in dieser Zone nicht einfügen.',
  '每份 {0} 座': '{0} Fraktionierer pro Kopie',
  '一张 {0} 座': 'einen Bauplan mit {0} Fraktionierern',
  '{0}放不下{1}（{2}×{3}），每份少放几座（{4}×{5}），这张图粘贴 {6} 份（每份 {7} 座）。': '{0}: Kein Platz für {1} ({2}×{3}), daher hat jede Kopie weniger Fraktionierer ({4}×{5}): Füge diesen Bauplan {6}-mal ein ({7} Fraktionierer pro Kopie).',
  '分馏阵列模板有 {0} 座建筑没归到循环里': 'Die Vorlage des Fraktionierer-Arrays hat {0} Gebäude, die keinem Kreislauf zugeordnet sind',
  '{0}×{1} 格；分馏塔 {2} 座，{3} 个氢循环；按每座 {4}/分（集装 4 层，{5}）约 {6}/分。dsp-handcraft 生成': '{0}×{1} Felder; {2} Fraktionierer, {3} Wasserstoffkreisläufe; bei {4}/min je Fraktionierer (4-fach gestapelt, {5}) ca. {6}/min. Erstellt mit dsp-handcraft (dspbp.com)',
  '喷{0}': 'mit {0} besprüht',
  '不喷增产剂': 'ohne Proliferator',
  '每座分馏塔按 {0}/分 估算：极速带集装 4 层的氢流过每座塔约 {1}/分，{2}时分馏概率 {3}。': 'Jeder Fraktionierer ist mit {0}/min veranschlagt: Wasserstoff auf einem 4-fach gestapelten Fließband Typ III fließt mit ca. {1}/min durch jeden Fraktionierer; {2} beträgt die Umwandlungschance {3}.',
  '氢从物流站出来先过喷涂机、再过两台自动集装机叠到 4 层；物流站要供氢和{0}（5 号口送去喷涂机），收重氢。': 'Wasserstoff verlässt die Station über einen Sprühbeschichter und dann zwei automatische Frachtstapler, die ihn 4-fach stapeln; die Station muss Wasserstoff und {0} liefern (Anschluss 5 versorgt den Sprühbeschichter) und nimmt Deuterium zurück.',
  '氢从物流站出来过两台自动集装机叠到 4 层；物流站要供氢，收重氢。': 'Wasserstoff verlässt die Station über zwei automatische Frachtstapler, die ihn 4-fach stapeln; die Station muss Wasserstoff liefern und nimmt Deuterium zurück.',
  '有 {0} 个塔位换成了直带（氢照样流过）。': '{0} Fraktionierer-Plätze wurden durch gerades Band ersetzt (Wasserstoff fließt trotzdem durch).',
  '这张横着放（整张转了 90°），只在赤道附近贴得上：离开赤道东西向格子变窄，循环两头最外面的带子先撞分馏塔，再往外塔和塔也撞。': 'Dieser Bauplan liegt quer (um 90° gedreht) und lässt sich nur nahe dem Äquator einfügen: Abseits davon werden die Felder in Ost-West-Richtung schmaler; zuerst kollidieren die äußersten Bänder an den Kreislaufenden mit Fraktionierern, weiter draußen auch die Fraktionierer untereinander.',
  '建筑 {0} 的 index 为 {1}': 'Gebäude {0} hat index {1}',
  '建筑 {0} 的 {1}={2} 越界': 'Gebäude {0}: {1}={2} liegt außerhalb des gültigen Bereichs',
  '建筑 {0} 在 ({1},{2})，超出 {3}×{4} 的范围': 'Gebäude {0} bei ({1},{2}) liegt außerhalb der Fläche {3}×{4}',
  '传送带 {0} 和 {1} 重叠于 {2}': 'Bänder {0} und {1} überlappen bei {2}',
  '传送带 {0}→{1} 不相邻（{2} 格）': 'Band {0}→{1} ist nicht benachbart ({2} Felder)',
  '没有物流站': 'Keine Logistikstation',
  '分馏塔 {0} 有 {1} 条进料带': 'Fraktionierer {0} hat {1} Eingangsbänder',
  '分馏塔 {0} 的直通口（2 号）没接带子，氢会堵住': 'Fraktionierer {0}: Am Durchgangsanschluss (2) hängt kein Band, der Wasserstoff staut sich',
  '分馏塔 {0} 的产物口（0 号）没接带子': 'Fraktionierer {0}: Am Produktanschluss (0) hängt kein Band',
  '分馏塔 {0} 出来的重氢流不回物流站': 'Deuterium aus Fraktionierer {0} fließt nicht zur Station zurück',
  '建筑 {0}（{1}）不在供电范围内': 'Gebäude {0} ({1}) liegt außerhalb der Stromabdeckung',
  '电力感应塔没有连成一张网': 'Die Tesla-Türme bilden kein zusammenhängendes Netz',
  '，高 {0} 层': ', Ebene {0}',
  '{0}和{1}中心不到 3.5 m': '{0} und {1}: Mittelpunkte weniger als 3.5 m auseinander',
  '{0}和{1}相撞': '{0} und {1} kollidieren',
  '{0}（赤道上就撞）': '{0} (schon am Äquator)',
  '{0}（贴到离赤道远的地方会撞：东西向格子最窄到赤道的 {1}%）': '{0} (fern vom Äquator eingefügt: Die Ost-West-Felder schrumpfen auf {1}% der Breite am Äquator)',

  // src/fractionate/flow.js
  '{0} 座塔的循环里没有集装机，回程的氢叠不回 4 层、新氢并不进去': 'Der Kreislauf mit {0} Fraktionierern hat keinen Auto-Stapler: Zurücklaufender Wasserstoff lässt sich nicht wieder 4-fach stapeln und frischer Wasserstoff kann nicht einfließen',
  '{0} 座塔的循环没有新氢并进来': 'In den Kreislauf mit {0} Fraktionierern fließt kein frischer Wasserstoff ein',
  '{0} 座塔不在氢循环上': '{0} Fraktionierer liegen auf keinem Wasserstoffkreislauf',
  '塔 {0} 的重氢流不回物流站': 'Deuterium aus Fraktionierer {0} fließt nicht zur Station zurück',
  '收集带最重的一节 {0}/分，超过一条极速带单层 {1}/分': 'Der am stärksten belastete Abschnitt des Sammelbands trägt {0}/min, mehr als ein ungestapeltes Fließband Typ III ({1}/min)',

  // src/plan/addons.js
  '{0}（有一段单个物品 {1}/分）': '{0} (ein Abschnitt trägt {1}/min eines einzelnen Gegenstands)',
  '{0}带上放了 {1} 台自动集装机（带运力不够一条带时集装）': 'Band für {0}: {1} automatische Frachtstapler platziert (sie stapeln, wo ein Band nicht reicht)',
  '{0}带上放不下够用的自动集装机，超过一条带的运力 {1}/分': 'Band für {0}: kein Platz für genug automatische Frachtstapler; mehr als die Kapazität eines Bands von {1}/min',
  '产物「{0}」出线前没有能放自动集装机的直带，没集装': 'Produkt „{0}“ hat vor dem Verlassen der Linie kein gerades Bandstück für einen automatischen Frachtstapler, daher nicht gestapelt',
  '「{0}」那条带没地方放喷涂机，没喷': 'Kein Platz für einen Sprühbeschichter am Band „{0}“, daher nicht besprüht',
  '物流站的空口、空的物品格不够用，或绕不过去': 'nicht genug freie Anschlüsse oder Slots an der Station, oder kein Weg drumherum',
  '边缘没有空位': 'kein freier Platz am Rand',
  '「{0}」的喷涂机接不上增产剂带（{1}），没喷': 'Der Sprühbeschichter für „{0}“ erreicht kein Proliferator-Band ({1}), daher nicht besprüht',

  // src/plan/graph.js
  '「{0}」需要{1}（{2}），目前只能排熔炉、制造台、化工厂、研究站、粒子对撞机和精炼厂的等离子精炼。可以把它设为外部供应。': '„{0}“ braucht {1} ({2}). Derzeit lassen sich nur Schmelzöfen, Assemblierer, Chemiefabriken, Labore, Mikro-Beschleuniger und die Plasmaraffination der Ölraffinerie anordnen. Du kannst es auf externe Zufuhr setzen.',
  '（副产）': ' (Nebenprodukt)',
  '物品「{0}」的生产组缺失': 'Produktionsgruppe für Gegenstand „{0}“ fehlt',

  // src/plan/index.js
  '{0} 条进工厂的带没喷上增产剂（{1}）': '{0} Bänder zu Anlagen sind nicht mit Proliferator besprüht ({1})',
  '{0} 个工厂/分拣器不在{1}范围内': '{0} Anlagen/Sorter liegen außerhalb der {1}-Abdeckung',
  '选了不用原地升降，还有 {0} 处原地竖直升降（增产剂带等的接线还不会走坡）': 'Senkrechte Höhenwechsel sind abgeschaltet, trotzdem gibt es noch {0} davon (Anschlüsse wie Proliferator-Bänder können noch keine Rampen nutzen)',
  '宽': 'Breite',
  '长': 'Länge',
  '接站、供电之后{0} {1} 格，超过上限 {2} 格': 'Nach Stationen und Stromversorgung beträgt die {0} {1} Felder, über dem Limit von {2}',
  '没重走': 'nicht neu verlegt',
  '产物带要的自动集装机放不下，改成一条带最多按 {0} 台集装机排（超了拆带）': 'Die für Produktbänder nötigen automatischen Frachtstapler passten nicht; jedes Band wird daher für höchstens {0} Auto-Stapler geplant (darüber wird das Band geteilt)',
  '产物带要的自动集装机放不下，改成产物带不放集装机、一条带不超过单条带运力（超了拆带）': 'Die für Produktbänder nötigen automatischen Frachtstapler passten nicht; Produktbänder bekommen daher keine Auto-Stapler, und jedes trägt höchstens die Kapazität eines Bands (darüber wird das Band geteilt)',

  // src/plan/layout/belts.js
  '{0} 带上供给顺序不足 {1}/分': '{0}: Entlang des Bands fehlen {1}/min Nachschub',
  '{0} 找不到能竖直穿过的空列': '{0}: keine freie Spalte zum senkrechten Durchqueren',
  '{0} 的带子贴着站列，留不出喷涂机的直带空当': '{0}: Das Band liegt direkt an der Stationsspalte, keine gerade Lücke für einen Sprühbeschichter',

  // src/plan/layout/elevation.js
  '高架段太多（{0}）': 'Zu viele erhöhte Abschnitte ({0})',
  '高架格 ({0},{1}) 超出归属表范围': 'Erhöhtes Feld ({0},{1}) liegt außerhalb der Zuordnungstabelle',
  '{0} 的高架段和别的高架段撞在一起（{1} 层都占满了，升到第 {2} 层）': '{0}: Ein erhöhter Abschnitt kollidiert mit einem anderen (alle {1} Ebenen belegt, auf Ebene {2} gestiegen)',
  '{0} 的高架段无处可放': '{0}: kein Platz für den erhöhten Abschnitt',
  '这里只能原地升降': 'hier passt nur ein senkrechter Höhenwechsel',
  '喷涂机要骑在平的一截高架上': 'der Sprühbeschichter muss auf einem flachen erhöhten Abschnitt sitzen',
  '自己走回头路': 'der Abschnitt läuft auf sich selbst zurück',
  '{0} 的高架段无处可放{1}': '{0}: kein Platz für den erhöhten Abschnitt{1}',

  // src/plan/layout/ports.js
  '{0} 的夹带在边缘找不到出口': '{0}: Das Seitenband findet am Rand keinen Ausgang',
  '物流站的站口不够用（{0} 条带没接上站）': 'Nicht genug Stationsanschlüsse ({0} Bänder nicht an eine Station angeschlossen)',

  // src/plan/layout/positions.js
  '{0} 的块合计 {1} 台，应为 {2} 台': '{0}: Die Blöcke umfassen zusammen {1} Anlagen, erwartet {2}',

  // src/plan/layout/score.js
  '储液罐「{0}」的罐口接不上：罐口那截带子只能拐进紧贴的那条带，罐要在那条带的上游头上': 'Lagerbehälter „{0}“ lässt sich nicht anschließen: Das Band am Behälteranschluss kann nur in das direkt anliegende Band abbiegen, daher muss der Behälter am Anfang dieses Bands stehen',
  '{0} 的「{1}」用 {2} 根 {3} 格长的分拣器也不够快（每台需 {4}/分），换更快的分拣器': '{0}: „{1}“ ist selbst mit {2} Sorter(n) der Länge {3} zu langsam ({4}/min pro Anlage nötig). Verwende schnellere Sorter',
  '{0} 的「{1}」要伸 {2} 格才够得着轨道，超过 3 格': '{0}: „{1}“ muss {2} Felder weit bis zur Spur reichen, mehr als 3',
  '{0} 的下侧要接 {1} 种物品，超过 {2} 个分拣器位': '{0}: Die Unterseite braucht {1} verschiedene Gegenstände, mehr als ihre {2} Sorter-Plätze',
  '{0} 的上侧要接 {1} 种物品，超过 {2} 个分拣器位': '{0}: Die Oberseite braucht {1} verschiedene Gegenstände, mehr als ihre {2} Sorter-Plätze',
  '一条带叠 {0} 层的': 'eines {0}-fach gestapelten Bands',
  '一条带过 {0} 台集装机的': 'eines Bands mit {0} Auto-Staplern',
  '一条带叠 4 层的': 'eines 4-fach gestapelten Bands',
  '单条带': 'eines einzelnen Bands',
  '{0} 流量 {1}/分 超过{2}运力 {3}/分': '{0}: Durchsatz {1}/min übersteigt die Kapazität {2} ({3}/min)',
  '宽 {0} 格，超过上限 {1} 格': 'Breite {0} Felder, über dem Limit von {1}',
  '长 {0} 格，超过上限 {1} 格': 'Länge {0} Felder, über dem Limit von {1}',
  '长宽比 {0}:1 超过上限 {1}:1': 'Seitenverhältnis {0}:1, über dem Limit von {1}:1',
  '{0}带长 {1} 格，超过上限 {2} 格': '{0}-Band ist {1} Felder lang, über dem Limit von {2}',
  '行利用率 {0}%，低于 {1}%': 'Reihenauslastung {0}%, unter {1}%',
  '{0} 处上下两侧分拣器在同一列': '{0} Stellen mit Sortern oben und unten in derselben Spalte',
  '{0}#{1} 的取料分拣器在所有出料点上游，拿不到货': '{0}#{1}: Der Aufnahme-Sorter liegt stromaufwärts aller Ausgabepunkte und bekommt nichts',
  '{0} 的「{1}」从侧面出，1 根 1 格长的分拣器不够快（每台需 {2}/分），换更快的分拣器': '{0}: „{1}“ geht seitlich hinaus, und ein Sorter der Länge 1 ist zu langsam ({2}/min pro Anlage nötig). Verwende schnellere Sorter',
  '{0} 的喷涂空当被分拣器或工厂堵住': '{0}: Die Lücke für den Sprühbeschichter ist durch einen Sorter oder eine Anlage blockiert',
  '{0} 个工厂/分拣器离任何能放供电设施的地方都太远': '{0} Anlagen/Sorter sind zu weit von jedem möglichen Platz für ein Stromgebäude entfernt',

  // src/plan/layout/tracks.js
  '通道{0} 需要 {1} 条地面轨道，超过分拣器够得着的 {2} 条': 'Gang {0}: nicht genug Spuren; braucht {1} Bodenspuren, Sorter erreichen nur {2}',
  '通道{0} 需要 {1} 条地面轨道，第 {2} 条有 {3} 根分拣器够不着': 'Gang {0} braucht {1} Bodenspuren; {3} Sorter erreichen Spur {2} nicht',

  // src/plan/modules.js
  '等': ' usw.',
  '冶炼：{0}{1}': 'Schmelzen: {0}{1}',

  // src/plan/power.js
  '未知供电方式 {0}': 'Unbekannte Stromversorgung {0}',
  '{0}分成了互不相连的几群，找不到放中继的空地，贴好后请手动补一座': '{0}: Das Netz zerfällt in getrennte Gruppen, und es gibt keinen freien Platz für ein Relais; ergänze nach dem Einfügen von Hand ein weiteres Stromgebäude',
  '有 {0} 个工厂/分拣器不在{1}范围内': '{0} Anlagen/Sorter liegen außerhalb der {1}-Abdeckung',

  // src/plan/reroute.js
  '重走：带子高到第 15 层以上': 'Neuverlegung: Bänder steigen über Ebene 15',
  '撞顶盘 {0}→{1}': 'Kollisionen mit oberen Scheiben {0}→{1}',
  '不可行': 'nicht machbar',
  '供电没覆盖': 'keine Stromabdeckung',

  // src/plan/sorters.js
  '槽 {0} 超出 arena': 'Slot {0} liegt außerhalb der arena',
  '槽 {0} 和前一条重叠': 'Slot {0} überlappt den vorherigen',
  '槽 {0} 和最早那条重叠': 'Slot {0} überlappt den ältesten',
  'top {0} 不在最新那条的末尾 {1}': 'top {0} liegt nicht am Ende des neuesten {1}',
  'map 指向不在的槽 {0}': 'map zeigt auf fehlenden Slot {0}',
  'map 的哈希 {0} 和槽 {1} 的 {2} 不一样': 'map-Hash {0} weicht von {2} in Slot {1} ab',
  '未知分拣器 ID {0}': 'Unbekannte Sorter-ID {0}',

  // src/plan/stations.js
  '物流站 {0} 满了，放不下翘曲器格：它的运输船不用翘曲器（照样能跑，远路慢）': 'Logistikstation {0} ist voll, kein Slot für Warper: Ihre Schiffe fliegen ohne Warper (funktioniert trotzdem, auf langen Strecken langsamer)',

  // src/plan/storage.js
  '储液罐供货': 'Lagerbehälter-Versorgung',
  '储物仓供货': 'Depot-Versorgung',
  '储物仓收货': 'Depot-Abnahme',
  '宽度上限内放不下，或': 'passt nicht in die max. Breite, oder ',
  '送入': 'zugeführt',
  '送出': 'abgeführt',
  '{0}的{1}没接上{2}（{3}接不上），照旧从边缘{4}': '{1} {0} ist nicht mit einem {2} verbunden ({3}kein Anschluss möglich), daher wie bisher am Rand {4}',
  '{0}的{1}叠到 {2} 层也只够 {3} 分钟': '{1} für {0} reicht selbst {2}-fach gestapelt nur {3} Minuten',
  '接上储物仓之后长 {0} 格，超过上限 {1} 格': 'Mit angeschlossenen Depots ist die Länge {0} Felder, über dem Limit von {1}',
  '增产剂带的源头没接上储物仓，照旧从边缘送入': 'Die Quelle des Proliferator-Bands ist nicht mit einem Depot verbunden, daher wie bisher am Rand zugeführt',

  // src/plan/tasks.js
  '未知任务 {0}': 'Unbekannte Aufgabe {0}',
};
