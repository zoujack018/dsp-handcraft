// 公开网站西班牙文入口的简介和常见问题（ABOUT_ES）、网站标题和简介（SITE_ES）：结构同 web/faq-ja.js，但没有游戏机制页（没有 TIPS_ES，生成器那份也不带 tipsTitle、tipsLead、tipsAll），
// 内容以中文为准，用词照 web/src/i18n/es/glossary.md 和游戏西班牙文版（西班牙的西班牙文，对玩家用 tú）。

const DSQ = 'https://github.com/122474363/DSQ';

export const ABOUT_ES = {
  // 蓝图生成器
  gen: {
    title: 'Generador de planos de líneas de producción para Dyson Sphere Program',
    lead: [
      'Elige un producto objetivo e indica cuántos quieres por minuto, y el generador distribuye toda la línea de producción en un solo plano: calcula cuántos hornos y ensambladores hacen falta desde el mineral hasta el producto final, coloca las cintas, los clasificadores y la red eléctrica, y te da un código de plano que solo tienes que copiar y pegar en el juego para construirla.',
      'La distribución sigue la forma en que los jugadores construyen a mano: cada artículo va por su propia cinta, las fábricas se colocan en filas con pasillos de cintas entre una fila y otra, y cada clasificador queda justo al lado de su fábrica. Es gratis y funciona en el navegador, sin instalar nada ni registrarse.',
    ],
    faqTitle: 'Preguntas frecuentes',
    faq: [
      {
        q: '¿Cómo pego el plano generado en el juego?',
        a: [
          'Cuando la distribución esté lista, haz clic en "Copiar plano" y el código del plano quedará en el portapapeles. En el juego, pulsa Ctrl+V para entrar en el modo pegado de planos, haz clic en "Pegar Código de plano" en el panel del plano y elige dónde construirlo.',
          'También puedes crear un plano nuevo en la Biblioteca de planos, pegar ahí el código y guardarlo para usarlo cuando quieras. Para poder usar planos en el juego, antes tienes que investigar la tecnología "Construcción en Masa".',
        ],
      },
      {
        q: '¿Qué líneas de producción puede distribuir?',
        a: [
          'Casi todo lo que se produce en las fábricas del juego puede ser un objetivo: desde el Lingote de Hierro, la Placa de Circuito o el Procesador hasta las seis matrices (Matriz Electromagnética, Matriz de Energía, Matriz Estructural, Matriz de Información, Matriz Gravitacional y Matriz Universal; por colores, de la azul a la blanca). Puedes añadir varios objetivos a la vez y se distribuyen todos en el mismo plano.',
          'También distribuye conjuntos de Fraccionadores para producir Deuterio.',
        ],
      },
      {
        q: 'Aún no he desbloqueado algunos edificios del plano. ¿Puedo cambiarlos?',
        a: ['Sí. Con la fila de botones que hay encima del dibujo del plano puedes cambiar el modelo de cinta, clasificador, horno, ensamblador, planta química y laboratorio, elegir si rociar o no con Proliferador, si la energía se reparte con Torres Tesla o con Subestaciones Satélite, y si las materias primas y los productos finales entran y salen por cinta, por depósito o por estación logística. Elige lo que ya tengas desbloqueado en tu partida.'],
      },
      {
        q: '¿Se puede rociar con Proliferador?',
        a: ['Sí. Con el último de los botones que hay encima del dibujo del plano eliges el Proliferador (Mk.I, Mk.II o Mk.III), y el plano incluye los Recubridores de Spray y las cintas que les llevan el Proliferador.'],
      },
      {
        q: '¿En qué parte del planeta puedo pegar el plano?',
        a: ['Usa "Ecuador" cerca del ecuador. Con "Latitud alta", el ancho y el alto del plano determinan el límite, hasta 64,8° al norte o al sur. Una línea alta con estaciones puede cruzar el paralelo de 46,8°. Sigue las indicaciones bajo el plano.'],
      },
      {
        q: 'Al pegar el plano, el juego dice "La cantidad de instalaciones supera el límite tecnológico". ¿Qué hago?',
        a: ['Cuántas instalaciones puede construir un plano de una vez depende del nivel de la tecnología "Construcción en Masa", así que con niveles bajos un plano grande no se puede pegar. Investiga más niveles de esa tecnología, o reduce la producción por minuto y reparte la línea en varios planos.'],
      },
      {
        q: '¿Cuánto tarda en generar un plano?',
        a: ['Una línea pequeña, de unas decenas de edificios, tarda desde unos segundos hasta algunas decenas de segundos; una grande, de varios cientos, tarda varios minutos. En "Línea completa", el botón de generación muestra el tiempo estimado cuando está disponible. Si en "Intensidad de búsqueda" eliges "Pulido", tardará algo más e intentará que el plano quede apaisado, con una forma parecida a la de la pantalla.'],
      },
      {
        q: '¿Me puedo fiar de los planos generados?',
        a: ['Cada plano, una vez generado, se comprueba de forma independiente: choques entre edificios, conexiones de las cintas, alcance de los clasificadores y cobertura eléctrica. Mira los avisos bajo el plano. En "Sin cintas", abre "Pasos de construcción". Se omiten los avisos de clasificadores que se resuelven al pegar de nuevo.'],
      },
      {
        q: '¿En qué se diferencia de descargar un plano ya hecho de una web de planos?',
        a: ['En un plano ya hecho, la producción y los edificios los ha decidido otra persona. Aquí se distribuye uno al momento con la producción por minuto que tú quieras y los edificios que ya tengas desbloqueados, ni más ni menos.'],
      },
      {
        q: 'Solo quiero calcular las proporciones, sin plano',
        a: ['Usa la [calculadora de producción](calc/): elige los objetivos y la producción por minuto, y verás cuántos edificios de cada tipo hacen falta, cuántas materias primas y el consumo eléctrico aproximado. Cuando tengas la línea calculada, "Generar plano" la trae de vuelta aquí para distribuirla.'],
      },
      {
        q: '¿Por qué el número de edificios no coincide con la calculadora de producción?',
        a: ['La calculadora de producción sigue las recetas, así que el número es el justo.', 'Cuando varios productos compiten por el mismo material, el plano añade unas cuantas máquinas para que ninguno se quede sin él.', 'Con un solo producto a veces usa una máquina menos. La producción baja menos de un 1 %.'],
      },
      {
        q: '¿Las máquinas adicionales gastan más mineral?',
        a: ['Depende de cuánto retires.', 'Cuando los productos se acumulan, las máquinas se detienen y no gastan nada más.', 'Si lo retiras todo sin parar, lo que se produce de más también gasta mineral.'],
      },
      {
        q: '¿Recopilan mis datos?',
        a: [
          'Para mejorar el sitio, registramos los intentos de generar planos, incluidos los fallidos, las copias, los «me gusta» y los enlaces compartidos. Estos registros no incluyen direcciones IP.',
          'Al abrir una página, también registramos desde qué sitio llegas, cuántos días la has visitado, el tamaño de la pantalla y de la ventana, y un intervalo aproximado del número de hilos del procesador. Los registros de generación incluyen los objetivos y los ajustes elegidos.',
          'Cuando se puede calcular, el registro de generación incluye el porcentaje de la superficie del plano que ocupan los edificios, sin contar las cintas.',
          'El generador mide el rendimiento en tu dispositivo para estimar el tiempo de generación. Solo envía un intervalo aproximado del multiplicador de tiempo. La duración exacta de la prueba en milisegundos se queda en tu dispositivo. Solo usamos el intervalo para mejorar las estimaciones y analizar el rendimiento. No lo usamos para identificar a los jugadores.',
          'Si se bloquea toda la página del generador, la próxima vez que lo abras se envía en qué paso ocurrió y qué se estaba generando, junto con el nombre y la versión del navegador y el nombre del sistema operativo.',
        ],
      },
    ],
  },
  // 量产计算器
  calc: {
    title: 'Calculadora de producción para Dyson Sphere Program',
    lead: ['Elige qué artículos quieres producir y cuántos por minuto, y verás cuántos edificios de cada tipo necesita toda la línea, cuánta materia prima de cada tipo hace falta por minuto y el consumo eléctrico aproximado. La línea calculada se puede pasar directamente al generador de planos, que la distribuye en un plano listo para pegar en el juego. Es gratis y funciona en el navegador, sin instalar nada ni registrarse.'],
    faqTitle: 'Preguntas frecuentes',
    faq: [
      {
        q: '¿Cómo se usa?',
        a: ['Añade a la izquierda los artículos objetivo e indica la producción por minuto; a la derecha aparece la lista de producción, con cuánto hace falta por minuto de cada producto intermedio y cuántos edificios lo fabrican. Con los botones que hay encima de la lista cambias el modelo de cinta, horno, ensamblador y demás edificios, y el Proliferador; los números se recalculan al momento.'],
      },
      {
        q: '¿Qué significa "Suministro externo"?',
        a: ['Si hay algo en la lista que no quieres fabricar tú, abre el desplegable de receta de esa fila y elige "Suministro externo": pasará a traerse de fuera y ya no se contarán los edificios ni las materias primas de los pasos anteriores. El Proliferador viene de fuera por defecto. Añade el mismo nivel como objetivo para fabricarlo en esta línea.'],
      },
      {
        q: '¿Cómo convierto la línea calculada en un plano?',
        a: ['En la lista, haz clic en los artículos que quieres fabricar (puedes elegir varios; también se fabrica lo que necesitan) y luego en "Generar plano": el [generador de planos](../) se abre en una pestaña nueva con la línea ya cargada. Con "Generar plano sin cintas" obtienes en cambio un plano sin cintas.'],
      },
      {
        q: '¿De dónde salen los datos de las recetas?',
        a: [`Los datos de las recetas y la interfaz vienen de [DSQ](${DSQ}), una calculadora de código abierto (GPL-3.0) para Dyson Sphere Program.`],
      },
      {
        q: '¿Recopilan mis datos?',
        a: [
          'Para mejorar el sitio, registramos los intentos de generar planos, incluidos los fallidos, las copias, los «me gusta» y los enlaces compartidos. Estos registros no incluyen direcciones IP.',
          'Al abrir una página, también registramos desde qué sitio llegas, cuántos días la has visitado, el tamaño de la pantalla y de la ventana, y un intervalo aproximado del número de hilos del procesador. Los registros de generación incluyen los objetivos y los ajustes elegidos.',
          'Cuando se puede calcular, el registro de generación incluye el porcentaje de la superficie del plano que ocupan los edificios, sin contar las cintas.',
          'El generador mide el rendimiento en tu dispositivo para estimar el tiempo de generación. Solo envía un intervalo aproximado del multiplicador de tiempo. La duración exacta de la prueba en milisegundos se queda en tu dispositivo. Solo usamos el intervalo para mejorar las estimaciones y analizar el rendimiento. No lo usamos para identificar a los jugadores.',
          'Si se bloquea toda la página del generador, la próxima vez que lo abras se envía en qué paso ocurrió y qué se estaba generando, junto con el nombre y la versión del navegador y el nombre del sistema operativo.',
        ],
      },
    ],
  },
  // 蓝图预览器
  view: {
    title: 'Visor de planos para Dyson Sphere Program',
    lead: [
      'Pega el código de plano que copiaste en el juego y verás su planta al instante.',
      'Verás qué produce el plano por minuto, qué materias primas necesita, qué edificios hay que preparar y cuánta electricidad consume.',
      'Puedes cambiar de nivel hornos, ensambladores y cintas de todo el plano a la vez, y luego copiarlo de vuelta al juego.',
      'Es gratis y funciona en el navegador, sin instalar nada ni registrarse.',
    ],
    faqTitle: 'Preguntas frecuentes',
    faq: [
      {
        q: '¿De dónde saco el código del plano?',
        a: ['En el juego, abre el plano y haz clic en "Copiar Código de plano". También puedes pegar directamente un código que te haya pasado otra persona.'],
      },
      {
        q: '¿Qué puedo ver?',
        a: [
          'La producción, las materias primas, la lista de edificios y la electricidad.',
          'Haz clic en una fábrica para ver su receta y su producción por minuto; haz clic en una estación logística para ver qué hay en cada ranura.',
        ],
      },
      {
        q: '¿Qué puedo cambiar?',
        a: [
          'Estaciones logísticas, cintas, clasificadores, hornos, ensambladores, plantas químicas, laboratorios y Proliferador: se cambia el nivel de todo el plano a la vez.',
          '"Ajuste rápido" tiene tres niveles: Máximo (Niebla Oscura), Máximo y Mínimo. Cuando termines, haz clic en "Copiar plano".',
        ],
      },
      {
        q: '¿Cómo se calcula la producción?',
        a: [
          'Se calcula con cada fábrica a pleno rendimiento, sin tener en cuenta si las cintas llegan a abastecerla.',
          'Si falta algún artículo, se indica dónde se queda limitado.',
        ],
      },
      {
        q: '¿Qué comprueba "Comprobaciones"?',
        a: [
          'Solo lo que daría error al pegar en el juego: edificios que chocan, estaciones logísticas demasiado juntas, instalaciones eléctricas demasiado juntas, cintas sin conectar y clasificadores demasiado torcidos.',
          'Los planos grandes que cruzan latitudes no se comprueban.',
        ],
      },
      {
        q: '¿Se sube mi plano a algún sitio?',
        a: ['No, todo se calcula en tu propio navegador.'],
      },
      {
        q: '¿Cómo se lo enseño a otra persona?',
        a: ['Haz clic en el botón redondo de arriba a la derecha del dibujo para copiar una imagen de la planta.'],
      },
      {
        q: 'Quiero un plano nuevo',
        a: ['Usa el [Generador de planos](../): elige el objetivo y la producción, y te distribuye uno al momento.'],
      },
    ],
  },
  // 种子查找器
  sphere: {
    title: 'Generador de Esferas de Dyson para Dyson Sphere Program',
    lead: [
      'Obtén una tanda de esferas de Dyson al azar, elige la que te guste, copia el plano y pégalo en el juego.',
      'Hay diseños hechos con Caparazones Dyson y otros con velas solares. Puedes cambiar los colores, escribir tu propio texto o poner tus imágenes.',
      'En cada una se indica cuántas velas solares y cohetes necesita y cuánta energía genera.',
      'Es gratis y funciona en el navegador, sin instalar nada ni registrarse.',
    ],
    faqTitle: 'Preguntas frecuentes',
    faq: [
      {
        q: '¿Cómo pego el plano en el juego?',
        a: [
          'Haz clic en "Copiar plano". En el juego, abre el panel de Esfera de Dyson, elige una estrella y, en "Todas", haz clic en "Pegar Código de plano". La esfera no debe tener nodos.',
          'Para un diseño de una capa, añade antes una capa vacía y pon el radio y los ángulos como indica "Cómo pegarlo", a la derecha. Después selecciona esa capa y haz clic en "Pegar Código de plano".',
          'Para un diseño de velas solares, haz clic en "Pegar Código de plano" en "Enjambre de Dyson". Sustituye las órbitas actuales. Después elige una órbita en cada Catapulta Electromagnética de Riel.',
        ],
      },
      {
        q: '¿Puedo pegar solo una capa?',
        a: ['Sí. A la derecha, en "Cada capa", haz clic en "Copiar". En el juego, selecciona una capa vacía y haz clic en su "Pegar Código de plano".'],
      },
      {
        q: '¿Qué diseños hay?',
        a: [
          'Decenas de diseños de Caparazón Dyson: flores, frutas, edificios, figuras geométricas e incluso "Noche estrellada".',
          '"Velas" usa solo velas solares, "Franjas" rodea únicamente el ecuador, y "Una capa" y "Multicapa" se separan por el número de capas.',
          'Si no te gusta ninguno, haz clic en "Ver otros": las formas y los colores se vuelven a sortear.',
        ],
      },
      {
        q: '¿Puedo escribir mi texto o poner mis imágenes?',
        a: [
          'Sí, haz clic en "A medida". El texto admite 16 caracteres como máximo.',
          'Puedes poner una o dos imágenes. Con dos, una va en el frente y otra en el dorso. Una imagen alargada también puede dar la vuelta entera a la esfera.',
        ],
      },
      {
        q: '¿Puedo cambiar los colores?',
        a: [
          'Sí. Elige abajo una combinación de colores o haz clic en una muestra de color para elegirlo tú.',
          'Diseños como "Calabaza tallada" y "Sandía" tienen algunos colores fijos que no cambian.',
        ],
      },
      {
        q: '¿Qué nivel de "Sistema de Estrés de Esfera de Dyson" necesito?',
        a: [
          'A la derecha se indica el nivel que pide la esfera.',
          'Cada nivel permite poner nodos 15° más lejos del ecuador. El nivel 6 llega a los polos.',
          'Con un nivel bajo, elige "Franjas": basta el nivel 1 o 2. Los diseños de velas solares no necesitan esta tecnología.',
        ],
      },
      {
        q: '¿Cómo se calcula la energía generada?',
        a: [
          'Se calcula con todos los cohetes y velas solares ya en su sitio.',
          'Pon arriba a la izquierda la luminosidad de tu estrella y la energía cambiará con ella. La luminosidad aparece en la información de la estrella en el juego.',
          'Parte se pierde al bajar al suelo. Lo que puedes usar está a la derecha, en "Llega a la red".',
        ],
      },
      {
        q: '¿Cabe en mi estrella?',
        a: [
          'El tamaño está pensado por defecto para el sistema inicial. "Faro", "Copa dorada" y "Jarrón" son demasiado grandes para él y están hechos para una estrella tipo A.',
          'A la derecha se indica con qué estrella se ha calculado y cuál es el radio máximo.',
          'Si un radio no vale, el juego lo mueve solo.',
        ],
      },
      {
        q: '¿Por qué los colores se ven más oscuros en el juego?',
        a: [
          'El Caparazón Dyson solo muestra color en las líneas del dibujo, por eso se ve más oscuro que en la página. Los colores guardados en el plano ya están aclarados.',
          'Mientras los paneles no estén construidos, el diseño no se ve.',
        ],
      },
      {
        q: '¿En qué se diferencian los diseños de velas solares y los de Caparazón Dyson?',
        a: [
          'Los diseños de velas solares no necesitan cohetes. Una vela solo dura en órbita 90–150 minutos, así que hay que reponerlas sin parar. A la derecha se indica cuántas por minuto.',
          'En el Caparazón Dyson, primero hay que construir con cohetes los nodos y los marcos. Las velas solares absorbidas por los paneles no desaparecen.',
        ],
      },
      {
        q: '¿Cómo fabrico cohetes y velas solares en masa?',
        a: ['Usa el [Generador de planos](../): elige como objetivo Cohete Portador Pequeño o Vela Solar, indica cuántos por minuto y te distribuye un plano.'],
      },
      {
        q: '¿Puedo ver el plano de esfera de otra persona?',
        a: ['Sí. Pega el código en el [Visor de planos](../viewer/). Puedes girar la esfera y ver cuántos cohetes y velas solares necesita.'],
      },
      {
        q: '¿Recopilan mis datos?',
        a: [
          'Registramos qué diseños han salido al azar, y el diseño, los colores y los ajustes de cada plano que copias. Cuando guardas un diseño, sumamos uno a la cuenta de veces que se ha guardado ese diseño. El texto que escribes y tus imágenes no se suben.',
          'Al abrir la página, registramos también desde qué sitio llegas, cuántos días nos has visitado, el tamaño de la pantalla y de la ventana, un intervalo aproximado del número de hilos del procesador y los errores de la página. Estos registros no incluyen direcciones IP.',
        ],
      },
    ],
  },
  seed: {
    title: 'Buscador de semillas para Dyson Sphere Program',
    lead: [
      'Escribe una semilla de cúmulo y verás todo el cúmulo sin entrar en el juego.',
      'Mapa Estelar, planetas del sistema inicial, y dónde están la estrella de tipo O y el agujero negro más cercanos, de un vistazo.',
      'También te dice a qué distancia del sistema inicial están los ocho recursos raros.',
      'Y al revés: marca las condiciones que quieres y busca hacia delante las semillas que las cumplen.',
      'Es gratis y funciona en el navegador, sin instalar nada ni registrarse.',
    ],
    faqTitle: 'Preguntas frecuentes',
    faq: [
      {
        q: '¿Cómo uso la semilla que he encontrado?',
        a: ['Al empezar una partida nueva, pon estas 8 cifras como semilla y rellena el número de estrellas y el multiplicador de recursos igual que aquí.'],
      },
      {
        q: '¿Qué puedo ver?',
        a: [
          'El tipo y la distancia de cada estrella, y el tipo de cada planeta y si tiene bloqueo tidal.',
          'La estrella de tipo O, la gigante azul, el agujero negro, la estrella de neutrones y la enana blanca más cercanos.',
          'En qué estrella está más cerca cada uno de los ocho recursos raros.',
        ],
      },
      {
        q: '¿Cuáles son los ocho recursos raros?',
        a: ['Hielo de Fuego, Mineral de Kimberlita, Silicio Fractal, Cristal Orgánico, Cristal de Rejilla, Cristal Estalagmita, Imán Unipolar y Ácido Sulfúrico.'],
      },
      {
        q: '¿Cómo busco la semilla que quiero?',
        a: [
          'En "Buscar semillas", marca las condiciones y haz clic en "Buscar".',
          'Prueba una a una las semillas siguientes a la actual; las que cumplen salen en la lista de abajo, y con un clic las ves.',
          'Muestra hasta 10 de una vez; haz clic otra vez para seguir.',
        ],
      },
      {
        q: '¿Coincide con el juego?',
        a: [
          'Estrellas, planetas y recursos raros salen igual que en el juego.',
          'No se calcula la cantidad de mineral ni la Niebla Oscura.',
        ],
      },
      {
        q: '¿Cómo se lo paso a otra persona?',
        a: ['Copia la dirección de la barra del navegador y envíala; quien la abra verá el mismo cúmulo.'],
      },
      {
        q: '¿Se suben mis datos a algún sitio?',
        a: ['Tu ordenador calcula el cúmulo. No se suben las semillas ni los filtros. Contamos las aperturas de la página y las copias. Registramos desde qué sitio llegas, cuántos días nos has visitado, el tamaño de la pantalla y de la ventana, un intervalo aproximado del número de hilos del procesador y los errores de la página. Estos registros no incluyen direcciones IP.'],
      },
    ],
  },
};

// 网站标题、简介、分享卡片的图说：同 web/site.js 的 GEN.en、CALC.en
export const SITE_ES = {
  gen: {
    name: 'Generador de planos DSP',
    title: 'Generador de planos DSP · Dyson Sphere Program',
    description: 'Elige un producto y cuántos por minuto, y obtén un plano de Dyson Sphere Program con la línea de producción distribuida como a mano. Gratis, en tu navegador.',
    imageAlt: 'El generador de planos con una línea de Matriz Gravitacional de 60/min',
  },
  calc: {
    name: 'Calculadora de producción DSP',
    title: 'Calculadora de producción DSP · Dyson Sphere Program',
    description: 'Calculadora de producción de Dyson Sphere Program: elige artículos y cuántos por minuto, calcula edificios y materias primas, y convierte la línea en un plano.',
    imageAlt: 'La calculadora con una lista de producción de Matriz Gravitacional de 60/min',
  },
  view: {
    name: 'Visor de planos DSP',
    title: 'Visor de planos DSP · Dyson Sphere Program',
    description: 'Pega un código de plano de Dyson Sphere Program y míralo dibujado en planta, con su producción, las materias primas que necesita, los edificios y el consumo. Cambia el nivel de hornos, ensambladores y cintas de todo el plano y cópialo de vuelta al juego. Gratis, en tu navegador.',
  },
  sphere: {
    name: 'Generador de esferas DSP',
    title: 'Generador de esferas DSP · Dyson Sphere Program',
    description: 'Planos de Esfera de Dyson para Dyson Sphere Program: diseños al azar con paneles o velas solares, colores, texto e imágenes, con los cohetes, velas y energía de cada uno. Cópialo y pégalo en el juego. En tu navegador, sin instalar nada.',
  },
  seed: {
    name: 'Buscador de semillas DSP',
    title: 'Buscador de semillas DSP · Dyson Sphere Program',
    description: 'Escribe una semilla de Dyson Sphere Program y mira su Mapa Estelar, el sistema inicial, la estrella O y el agujero negro más cercanos y dónde están los minerales raros. Marca unas condiciones y busca las semillas que las cumplan. Gratis, en tu navegador.',
  },
};
