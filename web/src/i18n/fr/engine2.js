// 法文词典（engine2）：键是页面上出现的中文原文（{0}、{1} 是代进去的值），值是法文。
export default {
  // web/src/beltless.js
  '带子区 · 拖动换位置': 'Zone des convoyeurs · glisser pour déplacer',
  '物流站 {0}': 'Station {0}',
  '中间产物带': 'Convoyeur des produits intermédiaires',
  '无带蓝图平面图': 'Schéma du plan sans convoyeur',

  // web/src/drawing.js
  '产线布线图': 'Tracé des convoyeurs de la ligne de production',
  '· 编号 {0}{1}': '· N° {0}{1}',
  '+ 物流配送器': '+ Distributeur logistique',
  '原料': 'Matériau',
  '成品': 'Produit fini',
  '{0}{1} · {2} {3} · 叠 {4} 层': '{0}{1} · {2}: {3} · étages: {4}',
  '{0}{1} · {2} · 每叠 {3} 层': '{0}{1} · {2} · étages par pile: {3}',
  '{0}{1} · {2} · 约三层体量示意': '{0}{1} · {2} · hauteur figurée: environ 3 niveaux',
  '物流塔 {0} · 点一下看站口、存储，可以改供需和上限': 'Station {0} · cliquez pour voir les ports et le stockage, et changer Pourvoyeur/Récepteur et les limites',
  '预留的物流站位置：搜索时按这里留空地，搜索结束后再真正接站，位置可能会变': "Emplacement réservé pour une station logistique: la recherche garde cet espace libre et ne connecte la station qu'à la fin; l'emplacement peut changer",
  '站': 'Stn',
  'class="route-hit" data-route-run="{0}" tabindex="0" role="button" aria-label="{1}，L{2}，{3} 格，查看线路简介" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"': 'class="route-hit" data-route-run="{0}" tabindex="0" role="button" aria-label="{1}, L{2}, {3} cases, voir le résumé du trajet" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"',
  '上行': 'montée',
  '下行': 'descente',
  '原料入口': 'Entrée des matériaux',
  '成品出口': 'Sortie des produits',
  '原料入口 · {0}': 'Entrée des matériaux · {0}',
  'role="group" aria-label="{0}，{1} 乘 {2} 格"': 'role="group" aria-label="{0}, {1} par {2} cases"',

  // web/src/model.js
  '储物仓': 'Entrepôt',

  // web/calc/bridge.js

  // src/vendor/dsq (DSQ name aliases and messages)
  '模板': 'Modèle',
  '制造台Mk.I': 'Assembleur MK I',
  '制造台MkⅡ': 'Assembleur MK II',
  '制造台Mk.III': 'Assembleur MK III',
  '粒子对撞机': 'Micro-collisionneur',
  '分拣器MK.I': 'Trieur MK I',
  '分拣器MK.Ⅲ': 'Trieur MK III',
  '分拣器MK.Ⅳ': 'Trieur-empileur',
  '传送带MK.I': 'Convoyeur MK I',
  '传送带MK.Ⅲ': 'Convoyeur MK III',
  'X射线裂解(制氢)与重整精炼(制精炼油)可能需手动提供初始启动的精炼油/氢': 'Le Craquage par rayons X (Hydrogène) et le Reformage (Pétrole raffiné) peuvent nécessiter un peu de Pétrole raffiné/Hydrogène fourni à la main pour démarrer',
  '未知的建筑类型': 'Type de bâtiment inconnu',
  '喷涂剂排线错误': 'Erreur de tracé du multiplicateur',
  '参数解析错误：数据段太短': "Erreur d'analyse des paramètres: section de données trop courte",

  // src/beltless/input.js
  '无带流生成器不认识「{0}」，换一种设备再试': 'Le générateur sans convoyeur ne connaît pas «\u00a0{0}\u00a0». Essayez une autre machine',
  '无带流生成器认不出这些物品：{0}': 'Le générateur sans convoyeur ne reconnaît pas ces objets: {0}',

  // src/vendor/codec/parser.js
  '未知物品_{0}': 'Objet inconnu {0}',

  // src/fractionate/anneal.js
  '物流站': 'Station logistique',
  '集装机': 'Groupeur automatique',
  '设备块高过站顶': "Le bloc d'équipements dépasse le haut de la station",
  '第 {0} 组新氢线接不上站 {1} 号口': "Groupe {0}: le convoyeur d'hydrogène frais n'atteint pas le port {1} de la station",
  '第 {0} 组新氢线从南边进设备块': "Groupe {0}: le convoyeur d'hydrogène frais entre dans le bloc d'équipements par le sud",
  '第 {0} 组重氢线接不上站 {1} 号口': "Groupe {0}: le convoyeur de deutérium n'atteint pas le port {1} de la station",
  '第 {0} 组增产剂带接不上站 {1} 号口': "Groupe {0}: le convoyeur de multiplicateur n'atteint pas le port {1} de la station",
  '重氢分馏 {0} 塔': 'Fractionnement de deutérium, {0} machines',
  '{0}×{1} 格；分馏塔 {2} 座。dsp-handcraft 退火排法生成': '{0}×{1} cases; Machine à fractionnement ×{2}. Généré par dsp-handcraft (disposition par recuit)',
  '空位挑不出': 'Aucun emplacement libre à choisir',
  '{0}和{1}相撞（东西向按最窄纬度）': '{0} et {1} entrent en collision (est-ouest, aux cases les plus étroites)',
  '、左右对称': ', en miroir gauche-droite',
  '，这张贴 {0} 份共约 {1}/分': ', collez {0} copies pour environ {1}/min au total',
  '退火排法：物流站在最上面正中，下面 {0} 组对列{1}，每组一个氢循环（{2} 座）。按稳态算出重氢约 {3}/分{4}（一座塔最多流过 7200/分、分走 {5}%，串在一起的塔流过的氢一座比一座少，推断）。': "Disposition par recuit: la station logistique est en haut au centre, avec {0} groupe(s) de colonnes appariées en dessous{1}, une boucle d'hydrogène par groupe ({2} machines). En régime permanent, on obtient environ {3}/min de deutérium{4} (une machine laisse passer au plus 7200/min et en convertit {5}%; dans une chaîne, chaque machine voit passer moins d'hydrogène que la précédente, par déduction).",
  '重氢回站前也喷；': 'le deutérium est aussi pulvérisé avant de retourner à la station; ',
  '、一台喷涂机，{0}物流站要供氢和{1}': " et un pulvérisateur; {0}la station logistique doit fournir de l'hydrogène et du {1}",
  '；物流站要供氢': "; la station logistique doit fournir de l'hydrogène",
  '氢从物流站出来过一台自动集装机叠到 4 层；物流站要供氢，收重氢。': "L'hydrogène sort de la station par un groupeur automatique qui l'empile par 4; la station logistique doit fournir de l'hydrogène et récupère le deutérium.",
  '氢从物流站出来先过喷涂机、再过一台自动集装机叠到 4 层；物流站要供氢和{0}，收重氢。': "L'hydrogène sort de la station par un pulvérisateur, puis par un groupeur automatique qui l'empile par 4; la station logistique doit fournir de l'hydrogène et du {0} et récupère le deutérium.",
  '一座物流站最多带 3 组（每条收集带一条极速带单层 1800/分），这张图粘贴 {0} 份。': 'Une station logistique dessert au plus 3 groupes (chaque convoyeur collecteur est un Convoyeur MK III, 1800/min non empilé). Ce plan est à coller en {0} copies.',
  '退火排法排不出 {0}/分（{1}）': 'La disposition par recuit ne peut pas atteindre {0}/min ({1})',

  // src/fractionate/array.js
  '上半右组': 'groupe en haut à droite',
  '上半左组': 'groupe en haut à gauche',
  '下半右组': 'groupe en bas à droite',
  '下半左组': 'groupe en bas à gauche',
  '不喷': 'Sans multiplicateur',
  '宽度上限 {0} 格': 'la largeur max. de {0} cases',
  '长度上限 {0} 格': 'la longueur max. de {0} cases',
  '长宽比上限 {0}': 'les proportions max. de {0}',
  '要 {0} 座，这张图粘贴 {1} 份（每份 {2} 座）。': 'Il faut {0} machines: ce plan est à coller en {1} copies ({2} machines chacune).',
  '{0}内放不下一个氢循环（最小 {1}×{2}）。{3}': "Pas même une boucle d'hydrogène ne tient dans {0} (la plus petite fait {1}×{2}). {3}",
  '{0}放不下 {1} 个循环（{2}×{3}），每份改用 {4} 个循环。{5}': '{1} boucles ({2}×{3}) ne tiennent pas dans {0}: chaque copie utilise donc {4} boucle(s). {5}',
  '一座物流站最多带 {0} 座塔（4 个循环）。{1}': 'Une station logistique dessert au plus {0} machines (4 boucles). {1}',
  '「建设纬度」{0}的纬度带（{1}）': 'la bande «\u00a0{0}\u00a0» de «\u00a0Latitude de construction\u00a0» ({1})',
  '{0} 行高': '{0} rangées de haut',
  '一圈 {0} 格': '{0} cases de circonférence',
  '{0}内放不下一个氢循环（最小一份 {1} 座也要 {2}×{3}），换个纬度（赤道、中纬、高纬放得下）。这张按 1 个循环排，贴不进这一片。{4}': "Pas même une boucle d'hydrogène ne tient dans {0} (la plus petite copie, {1} machines, fait encore {2}×{3}); choisissez une autre latitude (Équateur, Latitude moyenne et Haute latitude conviennent). Ce plan est disposé avec 1 boucle et ne se collera pas dans cette zone. {4}",
  '{0}放不下 1 个循环 {1} 座（{2}×{3}），每份少放几座（{4}×{5}）。{6}': 'Une boucle de {1} machines ({2}×{3}) ne tient pas dans {0}: chaque copie a donc moins de machines ({4}×{5}). {6}',
  '图高 {0} 格，「建设纬度」{1}的纬度带只有 {2} 行，贴不进去': "Le plan fait {0} cases de haut, mais la bande «\u00a0{1}\u00a0» de «\u00a0Latitude de construction\u00a0» n'a que {2} rangées: impossible de l'y coller",
  '图宽 {0} 格，「建设纬度」{1}一圈只有 {2} 格': 'Le plan fait {0} cases de large, mais la bande «\u00a0{1}\u00a0» de «\u00a0Latitude de construction\u00a0» ne fait que {2} cases de circonférence',
  '「建设纬度」{0}的纬度带（{1} 行高）': 'la bande «\u00a0{0}\u00a0» de «\u00a0Latitude de construction\u00a0» ({1} rangées de haut)',
  '最小一份也要 {0}×{1}': 'la plus petite copie fait encore {0}×{1}',
  '排不出更小的': 'aucune disposition plus petite trouvée',
  '{0}放不下一组氢循环（{1}），换个纬度（赤道、中纬、高纬放得下）。这张照不分纬度排，贴不进这一片。': "Pas même un groupe de boucles d'hydrogène ne tient dans {0} ({1}); choisissez une autre latitude (Équateur, Latitude moyenne et Haute latitude conviennent). Ce plan est disposé sans tenir compte de la latitude et ne se collera pas dans cette zone.",
  '每份 {0} 座': '{0} machines par copie',
  '一张 {0} 座': 'un plan de {0} machines',
  '{0}放不下{1}（{2}×{3}），每份少放几座（{4}×{5}），这张图粘贴 {6} 份（每份 {7} 座）。': 'Impossible de placer {1} ({2}×{3}) dans {0}: chaque copie a donc moins de machines ({4}×{5}); ce plan est à coller en {6} copies ({7} machines chacune).',
  '分馏阵列模板有 {0} 座建筑没归到循环里': 'Le modèle de réseau de fractionnement a {0} bâtiments non affectés à une boucle',
  '{0}×{1} 格；分馏塔 {2} 座，{3} 个氢循环；按每座 {4}/分（集装 4 层，{5}）约 {6}/分。dsp-handcraft 生成': "{0}×{1} cases; Machine à fractionnement ×{2}, {3} boucles d'hydrogène; à {4}/min chacune (empilé par 4, {5}), environ {6}/min. Généré par dsp-handcraft (dspbp.com)",
  '喷{0}': 'avec {0}',
  '不喷增产剂': 'sans multiplicateur',
  '每座分馏塔按 {0}/分 估算：极速带集装 4 层的氢流过每座塔约 {1}/分，{2}时分馏概率 {3}。': "Chaque Machine à fractionnement est estimée à {0}/min: l'hydrogène sur un Convoyeur MK III empilé par 4 passe dans chaque machine à environ {1}/min et, {2}, la probabilité de fractionnement est de {3}.",
  '氢从物流站出来先过喷涂机、再过两台自动集装机叠到 4 层；物流站要供氢和{0}（5 号口送去喷涂机），收重氢。': "L'hydrogène sort de la station par un pulvérisateur, puis par deux groupeurs automatiques qui l'empilent par 4; la station logistique doit fournir de l'hydrogène et du {0} (le port 5 alimente le pulvérisateur) et récupère le deutérium.",
  '氢从物流站出来过两台自动集装机叠到 4 层；物流站要供氢，收重氢。': "L'hydrogène sort de la station par deux groupeurs automatiques qui l'empilent par 4; la station logistique doit fournir de l'hydrogène et récupère le deutérium.",
  '有 {0} 个塔位换成了直带（氢照样流过）。': "{0} emplacements de machine ont été remplacés par du convoyeur droit (l'hydrogène y passe quand même).",
  '这张横着放（整张转了 90°），只在赤道附近贴得上：离开赤道东西向格子变窄，循环两头最外面的带子先撞分馏塔，再往外塔和塔也撞。': "Ce plan est couché (tourné de 90°) et ne se colle que près de l'équateur: en s'en éloignant, les cases sont plus étroites d'est en ouest; d'abord les convoyeurs les plus à l'extérieur, aux extrémités des boucles, heurtent les Machines à fractionnement, puis, plus loin, les machines se heurtent entre elles.",
  '建筑 {0} 的 index 为 {1}': "Le bâtiment {0} a l'index {1}",
  '建筑 {0} 的 {1}={2} 越界': 'Bâtiment {0}: {1}={2} hors limites',
  '建筑 {0} 在 ({1},{2})，超出 {3}×{4} 的范围': 'Le bâtiment {0} en ({1},{2}) est hors de la zone {3}×{4}',
  '传送带 {0} 和 {1} 重叠于 {2}': 'Les convoyeurs {0} et {1} se superposent en {2}',
  '传送带 {0}→{1} 不相邻（{2} 格）': "Le convoyeur {0}→{1} n'est pas adjacent ({2} cases)",
  '没有物流站': 'Aucune station logistique',
  '分馏塔 {0} 有 {1} 条进料带': "La Machine à fractionnement {0} a {1} convoyeurs d'entrée",
  '分馏塔 {0} 的直通口（2 号）没接带子，氢会堵住': "Machine à fractionnement {0}: le port de passage (2) n'a pas de convoyeur, l'hydrogène va se bloquer",
  '分馏塔 {0} 的产物口（0 号）没接带子': "Machine à fractionnement {0}: le port de produit (0) n'a pas de convoyeur",
  '分馏塔 {0} 出来的重氢流不回物流站': 'Le deutérium de la Machine à fractionnement {0} ne retourne pas à la station',
  '建筑 {0}（{1}）不在供电范围内': 'Le bâtiment {0} ({1}) est hors de portée du réseau électrique',
  '电力感应塔没有连成一张网': 'Les Tours de Tesla ne forment pas un seul réseau',
  '，高 {0} 层': ', niveau {0}',
  '{0}和{1}中心不到 3.5 m': '{0} et {1}: moins de 3.5 m entre les centres',
  '{0}和{1}相撞': '{0} et {1} entrent en collision',
  '{0}（赤道上就撞）': "{0} (collision dès l'équateur)",
  '{0}（贴到离赤道远的地方会撞：东西向格子最窄到赤道的 {1}%）': "{0} (collision une fois collé loin de l'équateur: les cases est-ouest se réduisent jusqu'à {1}% de leur largeur à l'équateur)",

  // src/fractionate/flow.js
  '{0} 座塔的循环里没有集装机，回程的氢叠不回 4 层、新氢并不进去': "La boucle de {0} machines n'a pas de groupeur automatique: l'hydrogène de retour ne peut pas être réempilé par 4 et l'hydrogène frais ne peut pas s'y joindre",
  '{0} 座塔的循环没有新氢并进来': "La boucle de {0} machines ne reçoit pas d'hydrogène frais",
  '{0} 座塔不在氢循环上': "{0} machines ne sont pas sur une boucle d'hydrogène",
  '塔 {0} 的重氢流不回物流站': 'Le deutérium de la machine {0} ne retourne pas à la station',
  '收集带最重的一节 {0}/分，超过一条极速带单层 {1}/分': "Le tronçon le plus chargé du convoyeur collecteur transporte {0}/min, au-delà d'un Convoyeur MK III non empilé ({1}/min)",

  // src/plan/addons.js
  '{0}（有一段单个物品 {1}/分）': "{0} (un tronçon transporte {1}/min d'un seul objet)",
  '{0}带上放了 {1} 台自动集装机（带运力不够一条带时集装）': 'Convoyeur {0}: Groupeur automatique ×{1} (empile la cargaison quand un seul convoyeur ne suffit pas)',
  '{0}带上放不下够用的自动集装机，超过一条带的运力 {1}/分': "{0}: pas assez de place sur le convoyeur pour les groupeurs automatiques nécessaires; au-delà de la capacité d'un convoyeur, {1}/min",
  '产物「{0}」出线前没有能放自动集装机的直带，没集装': "Produit «\u00a0{0}\u00a0»: aucun convoyeur droit avant la sortie de la ligne pour y placer un groupeur automatique, pas d'empilement",
  '「{0}」那条带没地方放喷涂机，没喷': 'Convoyeur «\u00a0{0}\u00a0»: pas de place pour un pulvérisateur, non pulvérisé',
  '物流站的空口、空的物品格不够用，或绕不过去': "pas assez de ports libres ou d'emplacements d'objet libres dans les stations, ou aucun chemin pour les contourner",
  '边缘没有空位': 'aucune place libre au bord',
  '「{0}」的喷涂机接不上增产剂带（{1}），没喷': '«\u00a0{0}\u00a0»: le pulvérisateur ne peut pas atteindre un convoyeur de multiplicateur ({1}), non pulvérisé',

  // src/plan/graph.js
  '「{0}」需要{1}（{2}），目前只能排熔炉、制造台、化工厂、研究站、粒子对撞机和精炼厂的等离子精炼。可以把它设为外部供应。': "Bâtiment requis pour «\u00a0{0}\u00a0»: {1} ({2}). Pour l'instant, seuls les fours, assembleurs, usines chimiques, labos, collisionneurs et le Raffinage du plasma de la raffinerie peuvent être disposés. Vous pouvez passer cet objet en approvisionnement externe.",
  '（副产）': ' (sous-produit)',
  '物品「{0}」的生产组缺失': "Groupe de production manquant pour l'objet «\u00a0{0}\u00a0»",

  // src/plan/index.js
  '{0} 条进工厂的带没喷上增产剂（{1}）': '{0} convoyeurs entrant dans des machines ne sont pas pulvérisés de multiplicateur ({1})',
  '{0} 个工厂/分拣器不在{1}范围内': '{1}: {0} machines/trieurs hors de portée',
  '选了不用原地升降，还有 {0} 处原地竖直升降（增产剂带等的接线还不会走坡）': 'Montées sur place désactivées, mais il en reste {0} (les raccordements comme les convoyeurs de multiplicateur ne savent pas encore utiliser les pentes)',
  '宽': 'largeur',
  '长': 'longueur',
  '接站、供电之后{0} {1} 格，超过上限 {2} 格': "Après le raccordement des stations et de l'alimentation, la {0} est de {1} cases, au-delà de la limite de {2}",
  '没重走': 'non retracé',
  '产物带要的自动集装机放不下，改成一条带最多按 {0} 台集装机排（超了拆带）': 'Les groupeurs automatiques nécessaires sur les convoyeurs de produits ne tenaient pas: chaque convoyeur est donc prévu pour {0} groupeurs au plus (au-delà, le flux est réparti sur plusieurs convoyeurs)',
  '产物带要的自动集装机放不下，改成产物带不放集装机、一条带不超过单条带运力（超了拆带）': "Les groupeurs automatiques nécessaires sur les convoyeurs de produits ne tenaient pas: les convoyeurs de produits n'ont donc pas de groupeur et chacun transporte au plus la capacité d'un convoyeur (au-delà, le flux est réparti sur plusieurs convoyeurs)",

  // src/plan/layout/belts.js
  '{0} 带上供给顺序不足 {1}/分': "{0}: l'approvisionnement le long du convoyeur manque de {1}/min",
  '{0} 找不到能竖直穿过的空列': '{0}: aucune colonne libre pour traverser verticalement',
  '{0} 的带子贴着站列，留不出喷涂机的直带空当': '{0}: le convoyeur longe la colonne des stations, aucun tronçon droit libre pour un pulvérisateur',

  // src/plan/layout/elevation.js
  '高架段太多（{0}）': 'Trop de tronçons surélevés ({0})',
  '高架格 ({0},{1}) 超出归属表范围': "Case surélevée ({0},{1}) hors de la table d'attribution",
  '{0} 的高架段和别的高架段撞在一起（{1} 层都占满了，升到第 {2} 层）': '{0}: le tronçon surélevé heurte un autre tronçon surélevé (les {1} niveaux sont tous occupés, monté au niveau {2})',
  '{0} 的高架段无处可放': '{0}: aucun endroit pour placer le tronçon surélevé',
  '这里只能原地升降': 'seule une montée sur place tient ici',
  '喷涂机要骑在平的一截高架上': 'le pulvérisateur doit reposer sur un tronçon surélevé plat',
  '自己走回头路': 'il revient sur ses pas',
  '{0} 的高架段无处可放{1}': '{0}: aucun endroit pour placer le tronçon surélevé{1}',

  // src/plan/layout/ports.js
  '{0} 的夹带在边缘找不到出口': '{0}: le convoyeur intercalé ne trouve pas de sortie au bord',
  '物流站的站口不够用（{0} 条带没接上站）': 'Pas assez de ports de station ({0} convoyeurs non reliés à une station)',

  // src/plan/layout/positions.js
  '{0} 的块合计 {1} 台，应为 {2} 台': '{0}: les blocs totalisent {1} machines au lieu de {2}',

  // src/plan/layout/score.js
  '储液罐「{0}」的罐口接不上：罐口那截带子只能拐进紧贴的那条带，罐要在那条带的上游头上': "Le Réservoir de stockage «\u00a0{0}\u00a0» ne peut pas se raccorder: le convoyeur partant de son port ne peut tourner que dans le convoyeur juste à côté, le réservoir doit donc être à l'extrémité amont de ce convoyeur",
  '{0} 的「{1}」用 {2} 根 {3} 格长的分拣器也不够快（每台需 {4}/分），换更快的分拣器': '{0}: même avec {2} trieur(s) de longueur {3}, «\u00a0{1}\u00a0» ne passe pas assez vite ({4}/min nécessaires par machine). Utilisez des trieurs plus rapides',
  '{0} 的「{1}」要伸 {2} 格才够得着轨道，超过 3 格': "{0}: «\u00a0{1}\u00a0» doit s'étendre sur {2} cases pour atteindre la voie, plus de 3",
  '{0} 的下侧要接 {1} 种物品，超过 {2} 个分拣器位': '{0}: le côté bas doit relier {1} objets, plus que ses {2} emplacements de trieur',
  '{0} 的上侧要接 {1} 种物品，超过 {2} 个分拣器位': '{0}: le côté haut doit relier {1} objets, plus que ses {2} emplacements de trieur',
  '一条带叠 {0} 层的': 'un convoyeur empilé par {0}',
  '一条带过 {0} 台集装机的': 'un convoyeur passant par {0} groupeurs',
  '一条带叠 4 层的': 'un convoyeur empilé par 4',
  '单条带': 'un seul convoyeur',
  '{0} 流量 {1}/分 超过{2}运力 {3}/分': "{0}: débit de {1}/min, au-delà de la capacité d'{2}, {3}/min",
  '宽 {0} 格，超过上限 {1} 格': 'Largeur {0} cases, au-delà de la limite de {1}',
  '长 {0} 格，超过上限 {1} 格': 'Longueur {0} cases, au-delà de la limite de {1}',
  '长宽比 {0}:1 超过上限 {1}:1': 'Proportions {0}:1, au-delà de la limite de {1}:1',
  '{0}带长 {1} 格，超过上限 {2} 格': 'Le convoyeur {0} fait {1} cases de long, au-delà de la limite de {2}',
  '行利用率 {0}%，低于 {1}%': 'Utilisation des rangées {0}%, inférieure à {1}%',
  '{0} 处上下两侧分拣器在同一列': '{0} endroits avec des trieurs en haut et en bas sur la même colonne',
  '{0}#{1} 的取料分拣器在所有出料点上游，拿不到货': "{0}#{1}: le trieur d'entrée est en amont de tous les points de sortie et ne reçoit rien",
  '{0} 的「{1}」从侧面出，1 根 1 格长的分拣器不够快（每台需 {2}/分），换更快的分拣器': '{0}: «\u00a0{1}\u00a0» sort par le côté, et un trieur de longueur 1 ne suffit pas ({2}/min nécessaires par machine). Utilisez des trieurs plus rapides',
  '{0} 的喷涂空当被分拣器或工厂堵住': "{0}: l'espace de pulvérisation est bloqué par un trieur ou une machine",
  '{0} 个工厂/分拣器离任何能放供电设施的地方都太远': '{0} machines/trieurs sont trop loin de tout emplacement possible pour une installation électrique',

  // src/plan/layout/tracks.js
  '通道{0} 需要 {1} 条地面轨道，超过分拣器够得着的 {2} 条': "Allée {0}: il faut {1} voies au sol, mais les trieurs n'en atteignent que {2}",
  '通道{0} 需要 {1} 条地面轨道，第 {2} 条有 {3} 根分拣器够不着': "Allée {0}: il faut {1} voies au sol; {3} trieurs n'atteignent pas la voie {2}",

  // src/plan/modules.js
  '等': ' etc.',
  '冶炼：{0}{1}': 'Fonte: {0}{1}',

  // src/plan/power.js
  '未知供电方式 {0}': "Mode d'alimentation inconnu: {0}",
  '{0}分成了互不相连的几群，找不到放中继的空地，贴好后请手动补一座': "{0}: les installations forment plusieurs groupes non reliés et il n'y a pas de place libre pour un relais; ajoutez-en un à la main après le collage",
  '有 {0} 个工厂/分拣器不在{1}范围内': '{1}: {0} machines/trieurs hors de portée',

  // src/plan/reroute.js
  '重走：带子高到第 15 层以上': 'Nouveau tracé: des convoyeurs montent au-dessus du niveau 15',
  '撞顶盘 {0}→{1}': 'collisions avec les disques supérieurs {0}→{1}',
  '不可行': 'irréalisable',
  '供电没覆盖': 'alimentation non couverte',

  // src/plan/sorters.js
  '槽 {0} 超出 arena': "Emplacement {0} hors de l'arena",
  '槽 {0} 和前一条重叠': "L'emplacement {0} chevauche le précédent",
  '槽 {0} 和最早那条重叠': "L'emplacement {0} chevauche le plus ancien",
  'top {0} 不在最新那条的末尾 {1}': "top {0} n'est pas à la fin du plus récent, {1}",
  'map 指向不在的槽 {0}': 'map pointe vers un emplacement absent: {0}',
  'map 的哈希 {0} 和槽 {1} 的 {2} 不一样': "le hash {0} de map diffère de celui de l'emplacement {1}, {2}",
  '未知分拣器 ID {0}': 'ID de trieur inconnu: {0}',

  // src/plan/stations.js
  '物流站 {0} 满了，放不下翘曲器格：它的运输船不用翘曲器（照样能跑，远路慢）': "La station {0} est pleine, pas d'emplacement pour les générateurs de distorsion: ses vaisseaux volent sans (ils fonctionnent quand même, mais plus lentement sur les longs trajets)",

  // src/plan/storage.js
  '储液罐供货': 'Fourniture par réservoir',
  '储物仓供货': 'Fourniture par entrepôt',
  '储物仓收货': 'Réception par entrepôt',
  '宽度上限内放不下，或': 'ne tient pas dans la largeur max., ou ',
  '送入': 'fourni',
  '送出': 'évacué',
  '{0}的{1}没接上{2}（{3}接不上），照旧从边缘{4}': '{1} «\u00a0{0}\u00a0»: non relié à un {2} ({3}raccordement impossible), toujours {4} par le bord',
  '{0}的{1}叠到 {2} 层也只够 {3} 分钟': '{1} pour «\u00a0{0}\u00a0»: seulement {3} minutes de réserve, même sur {2} étages',
  '接上储物仓之后长 {0} 格，超过上限 {1} 格': 'Avec les entrepôts raccordés, la longueur est de {0} cases, au-delà de la limite de {1}',
  '增产剂带的源头没接上储物仓，照旧从边缘送入': "La source du convoyeur de multiplicateur n'est pas reliée à un entrepôt: le multiplicateur reste fourni par le bord",

  // src/plan/tasks.js
  '未知任务 {0}': 'Tâche inconnue: {0}',
};
