// 西班牙文词典（engine2）：键是页面上出现的中文原文（{0}、{1} 是代进去的值），值是西班牙文。
export default {
  // web/src/beltless.js
  '带子区 · 拖动换位置': 'Zona de cintas · arrastra para moverla',
  '物流站 {0}': 'Estación {0}',
  '中间产物带': 'Cinta de intermedios',
  '无带蓝图平面图': 'Esquema del plano sin cintas',

  // web/src/drawing.js
  '产线布线图': 'Esquema de la línea de producción',
  '· 编号 {0}{1}': '· N.º {0}{1}',
  '+ 物流配送器': '+ Distribuidor Logístico',
  '原料': 'Materia prima',
  '成品': 'Producto final',
  '{0}{1} · {2} {3} · 叠 {4} 层': '{0}{1} · {2}: {3} · pila de {4}',
  '{0}{1} · {2} · 每叠 {3} 层': '{0}{1} · {2} · pilas de {3}',
  '{0}{1} · {2} · 约三层体量示意': '{0}{1} · {2} · dibujado con unos 3 niveles de alto',
  '物流塔 {0} · 点一下看站口、存储，可以改供需和上限': 'Estación {0} · haz clic para ver puertos y almacenamiento, y cambiar proveedor/receptor y límites',
  '预留的物流站位置：搜索时按这里留空地，搜索结束后再真正接站，位置可能会变': 'Sitio reservado para una estación: la búsqueda deja este espacio libre y conecta la estación al terminar; el sitio puede cambiar',
  '站': 'Est.',
  'class="route-hit" data-route-run="{0}" tabindex="0" role="button" aria-label="{1}，L{2}，{3} 格，查看线路简介" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"': 'class="route-hit" data-route-run="{0}" tabindex="0" role="button" aria-label="{1}, L{2}, {3} casillas, ver resumen de la ruta" fill="none" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"',
  '上行': 'sube',
  '下行': 'baja',
  '原料入口': 'Entrada de materia prima',
  '成品出口': 'Salida de producto',
  '原料入口 · {0}': 'Entrada de materia prima · {0}',
  'role="group" aria-label="{0}，{1} 乘 {2} 格"': 'role="group" aria-label="{0}, {1} por {2} casillas"',

  // web/src/model.js
  '储物仓': 'Depósito',

  // web/calc/bridge.js

  // src/vendor/dsq (DSQ name aliases and messages)
  '模板': 'Plantilla',
  '制造台Mk.I': 'Ensamblador Mk.I',
  '制造台MkⅡ': 'Ensamblador Mk.II',
  '制造台Mk.III': 'Ensamblador Mk.III',
  '粒子对撞机': 'Colisionador de Partícula en miniatura',
  '分拣器MK.I': 'Clasificador',
  '分拣器MK.Ⅲ': 'Clasificador Mk.III',
  '分拣器MK.Ⅳ': 'Pile Sorter',
  '传送带MK.I': 'Cinta Transportadora Mk.I',
  '传送带MK.Ⅲ': 'Cinta Transportadora Mk.III',
  'X射线裂解(制氢)与重整精炼(制精炼油)可能需手动提供初始启动的精炼油/氢': 'Craqueo por Rayos X (Hidrógeno) y Refinación Reformada (Petróleo Refinado) pueden necesitar algo de Petróleo Refinado/Hidrógeno puesto a mano para arrancar',
  '未知的建筑类型': 'Tipo de edificio desconocido',
  '喷涂剂排线错误': 'Error en el trazado de la cinta de Proliferador',
  '参数解析错误：数据段太短': 'Error al analizar los parámetros: sección de datos demasiado corta',

  // src/beltless/input.js
  '无带流生成器不认识「{0}」，换一种设备再试': 'El generador sin cintas no reconoce "{0}". Prueba con otro edificio',
  '无带流生成器认不出这些物品：{0}': 'El generador sin cintas no reconoce estos artículos: {0}',

  // src/vendor/codec/parser.js
  '未知物品_{0}': 'Artículo desconocido {0}',

  // src/fractionate/anneal.js
  '物流站': 'Estación logística',
  '集装机': 'Apilador',
  '设备块高过站顶': 'El bloque de edificios sobrepasa la parte superior de la estación',
  '第 {0} 组新氢线接不上站 {1} 号口': 'Grupo {0}: la cinta de hidrógeno nuevo no llega al puerto {1} de la estación',
  '第 {0} 组新氢线从南边进设备块': 'Grupo {0}: la cinta de hidrógeno nuevo entra en el bloque de edificios por el sur',
  '第 {0} 组重氢线接不上站 {1} 号口': 'Grupo {0}: la cinta de Deuterio no llega al puerto {1} de la estación',
  '第 {0} 组增产剂带接不上站 {1} 号口': 'Grupo {0}: la cinta de Proliferador no llega al puerto {1} de la estación',
  '重氢分馏 {0} 塔': 'Fraccionamiento de Deuterio, {0} fraccionadores',
  '{0}×{1} 格；分馏塔 {2} 座。dsp-handcraft 退火排法生成': '{0}×{1} casillas; {2} fraccionadores. Generado por dsp-handcraft (distribución por recocido)',
  '空位挑不出': 'No hay ningún sitio libre que elegir',
  '{0}和{1}相撞（东西向按最窄纬度）': '{0} y {1} chocan (en sentido este-oeste, donde las casillas son más estrechas)',
  '、左右对称': ', simétricos de izquierda a derecha',
  '，这张贴 {0} 份共约 {1}/分': '; pega {0} copias para unos {1}/min en total',
  '退火排法：物流站在最上面正中，下面 {0} 组对列{1}，每组一个氢循环（{2} 座）。按稳态算出重氢约 {3}/分{4}（一座塔最多流过 7200/分、分走 {5}%，串在一起的塔流过的氢一座比一座少，推断）。': 'Distribución por recocido: la estación logística está arriba en el centro y debajo hay {0} grupos de columnas pareadas{1}, cada uno con un bucle de hidrógeno ({2} fraccionadores). En estado estable salen unos {3}/min de Deuterio{4} (por un fraccionador pasan como máximo 7200/min y convierte el {5}%; en una cadena, por cada fraccionador pasa menos hidrógeno que por el anterior; inferido).',
  '重氢回站前也喷；': 'el Deuterio también se rocía antes de volver; ',
  '、一台喷涂机，{0}物流站要供氢和{1}': ' y un Recubridor de Spray; {0}la estación debe suministrar Hidrógeno y {1}',
  '；物流站要供氢': '; la estación debe suministrar Hidrógeno',
  '氢从物流站出来过一台自动集装机叠到 4 层；物流站要供氢，收重氢。': 'El hidrógeno sale de la estación logística y pasa por un Apilador Automático que lo apila a 4; la estación debe suministrar Hidrógeno y recibe el Deuterio.',
  '氢从物流站出来先过喷涂机、再过一台自动集装机叠到 4 层；物流站要供氢和{0}，收重氢。': 'El hidrógeno sale de la estación logística, pasa primero por un Recubridor de Spray y luego por un Apilador Automático que lo apila a 4; la estación debe suministrar Hidrógeno y {0} y recibe el Deuterio.',
  '一座物流站最多带 3 组（每条收集带一条极速带单层 1800/分），这张图粘贴 {0} 份。': 'Una estación logística atiende como máximo 3 grupos (cada cinta colectora es una Cinta Transportadora Mk.III, 1800/min sin apilar). Pega {0} copias de este plano.',
  '退火排法排不出 {0}/分（{1}）': 'La distribución por recocido no llega a {0}/min ({1})',

  // src/fractionate/array.js
  '上半右组': 'grupo superior derecho',
  '上半左组': 'grupo superior izquierdo',
  '下半右组': 'grupo inferior derecho',
  '下半左组': 'grupo inferior izquierdo',
  '不喷': 'sin rociar',
  '宽度上限 {0} 格': 'un ancho máx. de {0} casillas',
  '长度上限 {0} 格': 'un largo máx. de {0} casillas',
  '长宽比上限 {0}': 'una proporción máx. de {0}',
  '要 {0} 座，这张图粘贴 {1} 份（每份 {2} 座）。': 'Se necesitan {0} fraccionadores: pega {1} copias de este plano ({2} en cada una).',
  '{0}内放不下一个氢循环（最小 {1}×{2}）。{3}': 'Dentro de {0} no cabe ni un bucle de hidrógeno (el mínimo es {1}×{2}). {3}',
  '{0}放不下 {1} 个循环（{2}×{3}），每份改用 {4} 个循环。{5}': 'Dentro de {0} no caben {1} bucles ({2}×{3}), así que cada copia usa {4} bucles. {5}',
  '一座物流站最多带 {0} 座塔（4 个循环）。{1}': 'Una estación logística atiende como máximo {0} fraccionadores (4 bucles). {1}',
  '「建设纬度」{0}的纬度带（{1}）': 'la franja de latitud de "Latitud de construcción: {0}" ({1})',
  '{0} 行高': '{0} filas de alto',
  '一圈 {0} 格': '{0} casillas por vuelta',
  '{0}内放不下一个氢循环（最小一份 {1} 座也要 {2}×{3}），换个纬度（赤道、中纬、高纬放得下）。这张按 1 个循环排，贴不进这一片。{4}': 'Dentro de {0} no cabe ni un bucle de hidrógeno (la copia más pequeña, de {1} fraccionadores, ya ocupa {2}×{3}); elige otra latitud (cabe en Ecuador, Latitud media y Latitud alta). Este plano usa 1 bucle y no se podrá pegar en esa zona. {4}',
  '{0}放不下 1 个循环 {1} 座（{2}×{3}），每份少放几座（{4}×{5}）。{6}': 'Dentro de {0} no cabe un bucle de {1} fraccionadores ({2}×{3}), así que cada copia lleva menos fraccionadores ({4}×{5}). {6}',
  '图高 {0} 格，「建设纬度」{1}的纬度带只有 {2} 行，贴不进去': 'El plano tiene {0} casillas de alto, pero con "Latitud de construcción: {1}" la franja de latitud solo tiene {2} filas: no se puede pegar ahí',
  '图宽 {0} 格，「建设纬度」{1}一圈只有 {2} 格': 'El plano tiene {0} casillas de ancho, pero con "Latitud de construcción: {1}" la franja solo tiene {2} casillas por vuelta',
  '「建设纬度」{0}的纬度带（{1} 行高）': 'la franja de latitud de "Latitud de construcción: {0}" ({1} filas de alto)',
  '最小一份也要 {0}×{1}': 'la copia más pequeña ya ocupa {0}×{1}',
  '排不出更小的': 'no se ha encontrado nada más pequeño',
  '{0}放不下一组氢循环（{1}），换个纬度（赤道、中纬、高纬放得下）。这张照不分纬度排，贴不进这一片。': 'Dentro de {0} no cabe ni un grupo de bucles de hidrógeno ({1}); elige otra latitud (cabe en Ecuador, Latitud media y Latitud alta). Este plano se distribuye sin tener en cuenta la latitud y no se podrá pegar en esa zona.',
  '每份 {0} 座': '{0} fraccionadores por copia',
  '一张 {0} 座': 'un plano de {0} fraccionadores',
  '{0}放不下{1}（{2}×{3}），每份少放几座（{4}×{5}），这张图粘贴 {6} 份（每份 {7} 座）。': 'Dentro de {0} no hay sitio para {1} ({2}×{3}), así que cada copia lleva menos fraccionadores ({4}×{5}): pega {6} copias de este plano ({7} fraccionadores en cada una).',
  '分馏阵列模板有 {0} 座建筑没归到循环里': 'La plantilla del conjunto de fraccionadores tiene {0} edificios sin asignar a ningún bucle',
  '{0}×{1} 格；分馏塔 {2} 座，{3} 个氢循环；按每座 {4}/分（集装 4 层，{5}）约 {6}/分。dsp-handcraft 生成': '{0}×{1} casillas; {2} fraccionadores, {3} bucles de hidrógeno; a {4}/min cada uno (pilas de 4, {5}), unos {6}/min. Generado por dsp-handcraft (dspbp.com)',
  '喷{0}': 'rociado con {0}',
  '不喷增产剂': 'sin Proliferador',
  '每座分馏塔按 {0}/分 估算：极速带集装 4 层的氢流过每座塔约 {1}/分，{2}时分馏概率 {3}。': 'Cada fraccionador se estima en {0}/min: el hidrógeno en pilas de 4 sobre una Cinta Transportadora Mk.III pasa por cada uno a unos {1}/min y, {2}, la probabilidad de fraccionamiento es {3}.',
  '氢从物流站出来先过喷涂机、再过两台自动集装机叠到 4 层；物流站要供氢和{0}（5 号口送去喷涂机），收重氢。': 'El hidrógeno sale de la estación logística, pasa primero por un Recubridor de Spray y luego por dos Apiladores Automáticos que lo apilan a 4; la estación debe suministrar Hidrógeno y {0} (el puerto 5 alimenta al Recubridor de Spray) y recibe el Deuterio.',
  '氢从物流站出来过两台自动集装机叠到 4 层；物流站要供氢，收重氢。': 'El hidrógeno sale de la estación logística y pasa por dos Apiladores Automáticos que lo apilan a 4; la estación debe suministrar Hidrógeno y recibe el Deuterio.',
  '有 {0} 个塔位换成了直带（氢照样流过）。': 'Se han cambiado {0} huecos de fraccionador por cinta recta (el hidrógeno pasa igual).',
  '这张横着放（整张转了 90°），只在赤道附近贴得上：离开赤道东西向格子变窄，循环两头最外面的带子先撞分馏塔，再往外塔和塔也撞。': 'Este plano va en horizontal (rotado 90° entero) y solo se puede pegar cerca del ecuador: al alejarse de él, las casillas se estrechan en sentido este-oeste; primero las cintas más exteriores de los extremos de los bucles chocan con los fraccionadores y, más lejos, los fraccionadores chocan entre sí.',
  '建筑 {0} 的 index 为 {1}': 'El edificio {0} tiene index {1}',
  '建筑 {0} 的 {1}={2} 越界': 'Edificio {0}: {1}={2} fuera de rango',
  '建筑 {0} 在 ({1},{2})，超出 {3}×{4} 的范围': 'El edificio {0} en ({1},{2}) está fuera del área de {3}×{4}',
  '传送带 {0} 和 {1} 重叠于 {2}': 'Las cintas {0} y {1} se superponen en {2}',
  '传送带 {0}→{1} 不相邻（{2} 格）': 'La cinta {0}→{1} no es contigua ({2} casillas)',
  '没有物流站': 'No hay estación logística',
  '分馏塔 {0} 有 {1} 条进料带': 'El Fraccionador {0} tiene {1} cintas de entrada',
  '分馏塔 {0} 的直通口（2 号）没接带子，氢会堵住': 'Fraccionador {0}: el puerto de paso (2) no tiene cinta; el hidrógeno se atascará',
  '分馏塔 {0} 的产物口（0 号）没接带子': 'Fraccionador {0}: el puerto de producto (0) no tiene cinta',
  '分馏塔 {0} 出来的重氢流不回物流站': 'El Deuterio del Fraccionador {0} no vuelve a la estación logística',
  '建筑 {0}（{1}）不在供电范围内': 'El edificio {0} ({1}) está fuera de la cobertura eléctrica',
  '电力感应塔没有连成一张网': 'Las Torres Tesla no forman una sola red',
  '，高 {0} 层': ', nivel {0}',
  '{0}和{1}中心不到 3.5 m': 'Los centros de {0} y {1} están a menos de 3.5 m',
  '{0}和{1}相撞': '{0} y {1} chocan',
  '{0}（赤道上就撞）': '{0} (incluso en el ecuador)',
  '{0}（贴到离赤道远的地方会撞：东西向格子最窄到赤道的 {1}%）': '{0} (si se pega lejos del ecuador: las casillas se estrechan en sentido este-oeste hasta el {1}% de las del ecuador)',

  // src/fractionate/flow.js
  '{0} 座塔的循环里没有集装机，回程的氢叠不回 4 层、新氢并不进去': 'El bucle de {0} fraccionadores no tiene apilador: el hidrógeno de vuelta no se puede volver a apilar a 4 y el hidrógeno nuevo no puede incorporarse',
  '{0} 座塔的循环没有新氢并进来': 'Al bucle de {0} fraccionadores no se incorpora hidrógeno nuevo',
  '{0} 座塔不在氢循环上': '{0} fraccionadores no están en ningún bucle de hidrógeno',
  '塔 {0} 的重氢流不回物流站': 'El Deuterio del Fraccionador {0} no vuelve a la estación logística',
  '收集带最重的一节 {0}/分，超过一条极速带单层 {1}/分': 'El tramo más cargado de la cinta colectora lleva {0}/min, más que una Cinta Transportadora Mk.III sin apilar ({1}/min)',

  // src/plan/addons.js
  '{0}（有一段单个物品 {1}/分）': '{0} (un tramo lleva {1}/min de un solo artículo)',
  '{0}带上放了 {1} 台自动集装机（带运力不够一条带时集装）': 'Cinta de {0}: se han colocado {1} Apiladores Automáticos (apilan donde una cinta no basta)',
  '{0}带上放不下够用的自动集装机，超过一条带的运力 {1}/分': 'Cinta de {0}: no caben los Apiladores Automáticos necesarios; supera la capacidad de una cinta, {1}/min',
  '产物「{0}」出线前没有能放自动集装机的直带，没集装': 'El producto "{0}" no tiene un tramo recto antes de salir de la línea donde poner un Apilador Automático, así que no se apila',
  '「{0}」那条带没地方放喷涂机，没喷': 'No hay sitio para un Recubridor de Spray en la cinta de "{0}", así que no se rocía',
  '物流站的空口、空的物品格不够用，或绕不过去': 'no hay suficientes puertos ni ranuras libres en la estación, o no hay forma de rodearla',
  '边缘没有空位': 'no hay sitio libre en el borde',
  '「{0}」的喷涂机接不上增产剂带（{1}），没喷': 'El Recubridor de Spray de "{0}" no llega a una cinta de Proliferador ({1}), así que no se rocía',

  // src/plan/graph.js
  '「{0}」需要{1}（{2}），目前只能排熔炉、制造台、化工厂、研究站、粒子对撞机和精炼厂的等离子精炼。可以把它设为外部供应。': '"{0}" necesita el edificio {1} ({2}). Por ahora solo se pueden distribuir hornos, ensambladores, plantas químicas, laboratorios, colisionadores y la Refinación de Plasma de la refinería. Puedes ponerlo como suministro externo.',
  '（副产）': ' (subproducto)',
  '物品「{0}」的生产组缺失': 'Falta el grupo de producción del artículo "{0}"',

  // src/plan/index.js
  '{0} 条进工厂的带没喷上增产剂（{1}）': '{0} cintas que entran en fábricas no van rociadas con Proliferador ({1})',
  '{0} 个工厂/分拣器不在{1}范围内': '{1}: {0} fábricas/clasificadores fuera de su cobertura',
  '选了不用原地升降，还有 {0} 处原地竖直升降（增产剂带等的接线还不会走坡）': 'Las elevaciones en el sitio están desactivadas, pero quedan {0} elevaciones verticales en el sitio (conexiones como las cintas de Proliferador aún no usan pendientes)',
  '宽': 'ancho',
  '长': 'largo',
  '接站、供电之后{0} {1} 格，超过上限 {2} 格': 'Tras añadir estaciones y energía, el {0} es de {1} casillas y supera el límite de {2}',
  '没重走': 'sin retrazar',
  '产物带要的自动集装机放不下，改成一条带最多按 {0} 台集装机排（超了拆带）': 'Los Apiladores Automáticos que necesitan las cintas de producto no cabían, así que cada cinta se planifica con {0} apiladores como máximo (si hacen falta más, se divide la cinta)',
  '产物带要的自动集装机放不下，改成产物带不放集装机、一条带不超过单条带运力（超了拆带）': 'Los Apiladores Automáticos que necesitan las cintas de producto no cabían, así que las cintas de producto van sin apiladores y cada una lleva como máximo la capacidad de una cinta (si hace falta más, se divide la cinta)',

  // src/plan/layout/belts.js
  '{0} 带上供给顺序不足 {1}/分': '{0}: el suministro a lo largo de la cinta se queda corto en {1}/min',
  '{0} 找不到能竖直穿过的空列': '{0}: no hay ninguna columna libre para cruzar en vertical',
  '{0} 的带子贴着站列，留不出喷涂机的直带空当': '{0}: la cinta va pegada a la columna de la estación y no queda un tramo recto libre para el Recubridor de Spray',

  // src/plan/layout/elevation.js
  '高架段太多（{0}）': 'Demasiados tramos elevados ({0})',
  '高架格 ({0},{1}) 超出归属表范围': 'La casilla elevada ({0},{1}) está fuera de la tabla de ocupación',
  '{0} 的高架段和别的高架段撞在一起（{1} 层都占满了，升到第 {2} 层）': '{0}: el tramo elevado choca con otro (los {1} niveles están ocupados; ha subido al nivel {2})',
  '{0} 的高架段无处可放': '{0}: no hay sitio para el tramo elevado',
  '这里只能原地升降': 'aquí solo cabe una elevación en el sitio',
  '喷涂机要骑在平的一截高架上': 'el Recubridor de Spray debe ir sobre un tramo elevado plano',
  '自己走回头路': 'vuelve sobre sí misma',
  '{0} 的高架段无处可放{1}': '{0}: no hay sitio para el tramo elevado{1}',

  // src/plan/layout/ports.js
  '{0} 的夹带在边缘找不到出口': '{0}: la cinta intermedia no encuentra salida en el borde',
  '物流站的站口不够用（{0} 条带没接上站）': 'No hay suficientes puertos de estación ({0} cintas sin conectar a una estación)',

  // src/plan/layout/positions.js
  '{0} 的块合计 {1} 台，应为 {2} 台': '{0}: los bloques suman {1} máquinas; deberían ser {2}',

  // src/plan/layout/score.js
  '储液罐「{0}」的罐口接不上：罐口那截带子只能拐进紧贴的那条带，罐要在那条带的上游头上': 'El Tanque de Almacenamiento "{0}" no se puede conectar: la cinta de su puerto solo puede girar hacia la cinta contigua, así que el tanque debe estar en el extremo inicial de esa cinta',
  '{0} 的「{1}」用 {2} 根 {3} 格长的分拣器也不够快（每台需 {4}/分），换更快的分拣器': '{0}: "{1}" va demasiado lento incluso con {2} clasificador(es) de longitud {3} (cada máquina necesita {4}/min). Usa clasificadores más rápidos',
  '{0} 的「{1}」要伸 {2} 格才够得着轨道，超过 3 格': '{0}: "{1}" tiene que llegar a {2} casillas para alcanzar el carril, más de 3',
  '{0} 的下侧要接 {1} 种物品，超过 {2} 个分拣器位': '{0}: el lado inferior necesita {1} artículos, más que sus {2} posiciones de clasificador',
  '{0} 的上侧要接 {1} 种物品，超过 {2} 个分拣器位': '{0}: el lado superior necesita {1} artículos, más que sus {2} posiciones de clasificador',
  '一条带叠 {0} 层的': 'una cinta en pilas de {0}',
  '一条带过 {0} 台集装机的': 'una cinta que pasa por {0} apiladores',
  '一条带叠 4 层的': 'una cinta en pilas de 4',
  '单条带': 'una sola cinta',
  '{0} 流量 {1}/分 超过{2}运力 {3}/分': '{0}: el flujo de {1}/min supera la capacidad de {2}, {3}/min',
  '宽 {0} 格，超过上限 {1} 格': 'Ancho de {0} casillas: supera el límite de {1}',
  '长 {0} 格，超过上限 {1} 格': 'Largo de {0} casillas: supera el límite de {1}',
  '长宽比 {0}:1 超过上限 {1}:1': 'Relación de aspecto {0}:1: supera el límite de {1}:1',
  '{0}带长 {1} 格，超过上限 {2} 格': 'La cinta de {0} mide {1} casillas y supera el límite de {2}',
  '行利用率 {0}%，低于 {1}%': 'Aprovechamiento de filas {0}%, por debajo del {1}%',
  '{0} 处上下两侧分拣器在同一列': '{0} sitios con clasificadores arriba y abajo en la misma columna',
  '{0}#{1} 的取料分拣器在所有出料点上游，拿不到货': '{0}#{1}: el clasificador de entrada está antes de todos los puntos de salida y no recibe nada',
  '{0} 的「{1}」从侧面出，1 根 1 格长的分拣器不够快（每台需 {2}/分），换更快的分拣器': '{0}: "{1}" sale por el lateral y un clasificador de longitud 1 es demasiado lento (cada máquina necesita {2}/min). Usa clasificadores más rápidos',
  '{0} 的喷涂空当被分拣器或工厂堵住': '{0}: el hueco para el Recubridor de Spray está bloqueado por un clasificador o una fábrica',
  '{0} 个工厂/分拣器离任何能放供电设施的地方都太远': '{0} fábricas/clasificadores están demasiado lejos de cualquier sitio donde poner una instalación eléctrica',

  // src/plan/layout/tracks.js
  '通道{0} 需要 {1} 条地面轨道，超过分拣器够得着的 {2} 条': 'Pasillo {0}: faltan carriles; necesita {1} carriles en el suelo y los clasificadores solo alcanzan {2}',
  '通道{0} 需要 {1} 条地面轨道，第 {2} 条有 {3} 根分拣器够不着': 'El pasillo {0} necesita {1} carriles en el suelo; {3} clasificadores no alcanzan el carril {2}',

  // src/plan/modules.js
  '等': ' etc.',
  '冶炼：{0}{1}': 'Fundición: {0}{1}',

  // src/plan/power.js
  '未知供电方式 {0}': 'Opción de energía desconocida {0}',
  '{0}分成了互不相连的几群，找不到放中继的空地，贴好后请手动补一座': '{0}: la red ha quedado dividida en grupos sin conexión y no hay sitio libre para un enlace; después de pegar, añade el enlace a mano',
  '有 {0} 个工厂/分拣器不在{1}范围内': '{1}: {0} fábricas/clasificadores fuera de su cobertura',

  // src/plan/reroute.js
  '重走：带子高到第 15 层以上': 'Retrazado: las cintas suben por encima del nivel 15',
  '撞顶盘 {0}→{1}': 'choques con discos superiores {0}→{1}',
  '不可行': 'inviable',
  '供电没覆盖': 'sin cobertura eléctrica',

  // src/plan/sorters.js
  '槽 {0} 超出 arena': 'Ranura {0} fuera de la arena',
  '槽 {0} 和前一条重叠': 'La ranura {0} se superpone a la anterior',
  '槽 {0} 和最早那条重叠': 'La ranura {0} se superpone a la más antigua',
  'top {0} 不在最新那条的末尾 {1}': 'top {0} no está al final de la más reciente {1}',
  'map 指向不在的槽 {0}': 'map apunta a una ranura inexistente {0}',
  'map 的哈希 {0} 和槽 {1} 的 {2} 不一样': 'el hash de map {0} no coincide con el de la ranura {1}, {2}',
  '未知分拣器 ID {0}': 'ID de clasificador desconocido {0}',

  // src/plan/stations.js
  '物流站 {0} 满了，放不下翘曲器格：它的运输船不用翘曲器（照样能跑，远路慢）': 'La estación logística {0} está llena y no tiene ranura para distorsionadores: sus naves viajan sin distorsionadores (funcionan igual, pero más lentas en trayectos largos)',

  // src/plan/storage.js
  '储液罐供货': 'Suministro desde tanque',
  '储物仓供货': 'Suministro desde depósito',
  '储物仓收货': 'Recogida en depósito',
  '宽度上限内放不下，或': 'no cabe dentro del ancho máx., o ',
  '送入': 'introduce',
  '送出': 'saca',
  '{0}的{1}没接上{2}（{3}接不上），照旧从边缘{4}': '{0} ({1}): sin conectar a {2} ({3}no se puede conectar); se {4} por el borde como antes',
  '{0}的{1}叠到 {2} 层也只够 {3} 分钟': '{1} de {0}: aun en pila de {2} solo dura {3} minutos',
  '接上储物仓之后长 {0} 格，超过上限 {1} 格': 'Con los depósitos conectados, el largo es de {0} casillas y supera el límite de {1}',
  '增产剂带的源头没接上储物仓，照旧从边缘送入': 'El origen de la cinta de Proliferador no se ha conectado a un depósito, así que entra por el borde como antes',

  // src/plan/tasks.js
  '未知任务 {0}': 'Tarea desconocida {0}',
};
