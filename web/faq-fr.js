// 公开网站法文入口的简介和常见问题（ABOUT_FR）、网站标题和简介（SITE_FR）：结构同 web/faq-ja.js，但没有游戏机制页（没有 TIPS_FR，生成器那份也不带 tipsTitle、tipsLead、tipsAll），
// 内容以中文为准，用词照 web/src/i18n/fr/glossary.md 和游戏法文版（对玩家用 vous；冒号、问号前不空格，同页面上别的字；« » 里面两边是不换行空格）。

const DSQ = 'https://github.com/122474363/DSQ';

export const ABOUT_FR = {
  // 蓝图生成器
  gen: {
    title: 'Générateur de plans de lignes de production pour Dyson Sphere Program',
    lead: [
      "Choisissez un produit cible et indiquez combien vous en voulez par minute: l'outil dispose toute la ligne de production sur un seul plan. Il calcule combien de fours et d'assembleurs il faut, du minerai jusqu'au produit fini, et place aussi les convoyeurs, les trieurs et l'alimentation électrique. Il ne vous reste qu'à copier le code du plan et à le coller dans le jeu pour construire.",
      "La disposition suit les habitudes des joueurs qui construisent à la main: chaque type d'objet circule sur son propre convoyeur, les machines sont alignées en rangées avec des allées de convoyeurs entre elles, et chaque trieur est placé juste à côté de sa machine. Gratuit et utilisable directement dans le navigateur, sans installation ni inscription.",
    ],
    faqTitle: 'Questions fréquentes',
    faq: [
      {
        q: 'Comment coller le plan généré dans le jeu?',
        a: [
          "Une fois la disposition terminée, cliquez sur «\u00a0Copier le plan\u00a0»: le code du plan est copié dans le presse-papiers. Dans le jeu, appuyez sur Ctrl+V pour activer le mode coller le plan, cliquez sur «\u00a0Coller le code du plan\u00a0» dans le panneau du plan qui s'affiche, puis choisissez l'emplacement et construisez.",
          "Vous pouvez aussi créer un nouveau plan dans la Bibliothèque de plans, y coller le code et l'enregistrer pour vous en resservir à tout moment. Dans le jeu, les plans ne sont disponibles qu'une fois la technologie «\u00a0Construction en lot\u00a0» recherchée.",
        ],
      },
      {
        q: 'Quelles lignes de production peut-on générer?',
        a: [
          "Presque tout ce qui se fabrique dans une machine du jeu peut servir de cible: Lingot de fer, Circuit imprimé, Processeur, et ainsi de suite jusqu'aux six matrices (Matrice électromagnétique, Matrice énergétique, Matrice structurelle, Matrice informationnelle, Matrice gravitationnelle et Matrice universelle, autrement dit les matrices bleue, rouge, jaune, violette, verte et blanche). Vous pouvez ajouter plusieurs cibles à la fois et les réunir sur un même plan.",
          'Il sait aussi générer des réseaux de Machines à fractionnement pour produire du Deutérium.',
        ],
      },
      {
        q: "Je n'ai pas encore déverrouillé certains bâtiments du plan. Puis-je les changer?",
        a: ["Oui. Les boutons au-dessus du schéma permettent de choisir le modèle de convoyeur, de trieur, de four, d'assembleur, d'usine chimique et de labo, de pulvériser ou non du multiplicateur, d'alimenter le tout avec des Tours de Tesla ou des Stations satellites, et de faire entrer et sortir les matières premières et les produits finis par convoyeur, par entrepôt ou par station logistique. Choisissez simplement ce que vous avez déjà déverrouillé dans votre partie."],
      },
      {
        q: 'Peut-on pulvériser du multiplicateur?',
        a: ['Oui. Le dernier bouton au-dessus du schéma sert à choisir le multiplicateur (MK I, MK II ou MK III); le plan inclut alors les pulvérisateurs et les convoyeurs qui leur apportent le multiplicateur.'],
      },
      {
        q: 'Où peut-on coller le plan sur la planète?',
        a: ["«\u00a0Équateur\u00a0» convient près de l’équateur. Avec «\u00a0Haute latitude\u00a0», la limite dépend de la largeur et de la hauteur du plan, jusqu’à 64,8° nord ou sud. Une ligne haute avec des stations peut chevaucher la limite de 46,8°. Suivez les indications sous le plan."],
      },
      {
        q: "Au collage, le jeu affiche «\u00a0Trop d'installations pour la limite technologique\u00a0». Que faire?",
        a: ["Le nombre d'installations qu'un plan peut construire en une fois dépend du niveau de la technologie «\u00a0Construction en lot\u00a0»: à bas niveau, un grand plan ne passe pas. Recherchez les niveaux suivants de cette technologie, ou baissez la production par minute et répartissez la ligne sur plusieurs plans."],
      },
      {
        q: 'Combien de temps faut-il pour générer un plan?',
        a: ["Une petite ligne de quelques dizaines de machines prend de quelques secondes à quelques dizaines de secondes, une grande ligne de plusieurs centaines de machines quelques minutes. En mode «\u00a0Ligne complète\u00a0», le bouton de génération affiche la durée si elle peut être estimée. Choisir «\u00a0Soigné\u00a0» dans «\u00a0Effort de recherche\u00a0» prend un peu plus de temps, mais le plan est alors disposé autant que possible en largeur, dans une forme proche de celle de l'écran."],
      },
      {
        q: 'Peut-on se fier au plan généré?',
        a: ['Chaque plan est vérifié une seconde fois, indépendamment, après sa génération: collisions entre bâtiments, raccordement des convoyeurs, portée des trieurs et alimentation électrique. Consultez les alertes sous le plan. En mode «\u00a0Sans convoyeur\u00a0», ouvrez «\u00a0Étapes de construction\u00a0». Les alertes de trieurs que le second collage résout sont masquées.'],
      },
      {
        q: 'Quelle différence avec un plan tout fait téléchargé sur un site de plans?',
        a: ["Un plan tout fait vient avec une production et des bâtiments choisis par quelqu'un d'autre. Ici, le plan est disposé sur mesure pour la production par minute que vous demandez, ni plus ni moins, avec les bâtiments que vous avez déjà déverrouillés."],
      },
      {
        q: 'Je veux seulement calculer les ratios, sans plan',
        a: ['Utilisez le [calculateur de production](calc/): choisissez les cibles et la production par minute, et il indique le nombre de machines de chaque type, la quantité de matières premières et la consommation électrique approximative. Une fois la ligne calculée, «\u00a0Générer le plan\u00a0» la ramène ici pour la disposer.'],
      },
      {
        q: 'Pourquoi le nombre de machines diffère-t-il du calculateur de production?',
        a: ['Le calculateur de production suit les recettes: le nombre est juste suffisant.', 'Quand plusieurs produits se disputent le même matériau, le plan ajoute quelques machines pour qu’aucun n’en manque.', 'Avec un seul produit, il en met parfois une de moins. La production baisse alors de moins de 1\u00a0%.'],
      },
      {
        q: 'Les machines en plus consomment-elles plus de minerai?',
        a: ['Cela dépend de ce que vous prélevez.', 'Quand les produits s’accumulent, les machines s’arrêtent et ne consomment rien de plus.', 'Si vous prélevez tout en continu, la production en plus consomme aussi du minerai.'],
      },
      {
        q: 'Collectez-vous mes données?',
        a: [
          'Pour améliorer le site, nous enregistrons les tentatives de génération de plans, y compris les échecs, les copies, les mentions « j’aime » et les partages. Ces relevés ne contiennent pas d’adresse IP.',
          'À l’ouverture d’une page, nous enregistrons aussi le site d’où vous venez, le nombre de jours où vous êtes venu, la taille de l’écran et de la fenêtre, et une fourchette approximative du nombre de threads du processeur. Les relevés de génération contiennent les objectifs et les réglages choisis.',
          'Quand le calcul est possible, le relevé de génération indique aussi le pourcentage de la surface du plan occupé par les bâtiments, hors convoyeurs.',
          'Le générateur teste les performances de votre appareil pour estimer le temps de génération. Il transmet uniquement une fourchette approximative du coefficient utilisé pour cette estimation. La durée exacte du test en millisecondes reste sur votre appareil. Cette fourchette sert uniquement à affiner les estimations et à analyser les performances. Elle ne sert pas à identifier les joueurs.',
          'Si toute la page du générateur plante, sa prochaine ouverture signale à quelle étape cela s’est produit et ce qui était en cours de génération, avec le nom et la version de votre navigateur et le nom de votre système d’exploitation.',
        ],
      },
    ],
  },
  // 量产计算器
  calc: {
    title: 'Calculateur de production pour Dyson Sphere Program',
    lead: ['Choisissez les objets cibles et la production par minute: vous obtenez, pour toute la ligne, le nombre de machines de chaque type, la quantité de chaque matière première par minute et la consommation électrique approximative. La ligne calculée peut être envoyée directement au générateur de plans, qui en fait un plan à coller dans le jeu. Gratuit et utilisable directement dans le navigateur, sans installation ni inscription.'],
    faqTitle: 'Questions fréquentes',
    faq: [
      {
        q: "Comment l'utiliser?",
        a: ['Ajoutez les objets cibles à gauche et indiquez la production par minute: la liste de production apparaît à droite, avec pour chaque produit intermédiaire la quantité nécessaire par minute et le nombre de machines. Les boutons au-dessus de la liste changent le modèle des convoyeurs, des fours, des assembleurs et des autres machines, ainsi que le multiplicateur, et les chiffres suivent.'],
      },
      {
        q: 'Que signifie «\u00a0Approvisionnement externe\u00a0»?',
        a: ["Si vous ne voulez pas fabriquer vous-même un objet de la liste, ouvrez le menu déroulant de sa recette et choisissez «\u00a0Approvisionnement externe\u00a0»: l'objet est alors fourni de l'extérieur, et les machines et matières premières en amont ne sont plus comptées. Par défaut, le multiplicateur vient de l’extérieur. Ajoutez le même niveau aux objectifs pour le fabriquer sur place."],
      },
      {
        q: 'Comment transformer le résultat en plan?',
        a: ["Dans la liste, cliquez sur les objets à fabriquer (vous pouvez en choisir plusieurs; ce qu'ils utilisent est fabriqué avec eux), puis sur «\u00a0Générer le plan\u00a0»: le [générateur de plans](../) s'ouvre dans un nouvel onglet, avec la ligne déjà remplie. «\u00a0Générer le plan sans convoyeur\u00a0» donne à la place un plan sans convoyeur."],
      },
      {
        q: "D'où viennent les données des recettes?",
        a: [`Les données des recettes et l'interface viennent de [DSQ](${DSQ}), un calculateur open source (GPL-3.0) pour Dyson Sphere Program.`],
      },
      {
        q: 'Collectez-vous mes données?',
        a: [
          'Pour améliorer le site, nous enregistrons les tentatives de génération de plans, y compris les échecs, les copies, les mentions « j’aime » et les partages. Ces relevés ne contiennent pas d’adresse IP.',
          'À l’ouverture d’une page, nous enregistrons aussi le site d’où vous venez, le nombre de jours où vous êtes venu, la taille de l’écran et de la fenêtre, et une fourchette approximative du nombre de threads du processeur. Les relevés de génération contiennent les objectifs et les réglages choisis.',
          'Quand le calcul est possible, le relevé de génération indique aussi le pourcentage de la surface du plan occupé par les bâtiments, hors convoyeurs.',
          'Le générateur teste les performances de votre appareil pour estimer le temps de génération. Il transmet uniquement une fourchette approximative du coefficient utilisé pour cette estimation. La durée exacte du test en millisecondes reste sur votre appareil. Cette fourchette sert uniquement à affiner les estimations et à analyser les performances. Elle ne sert pas à identifier les joueurs.',
          'Si toute la page du générateur plante, sa prochaine ouverture signale à quelle étape cela s’est produit et ce qui était en cours de génération, avec le nom et la version de votre navigateur et le nom de votre système d’exploitation.',
        ],
      },
    ],
  },
  // 蓝图预览器
  view: {
    title: 'Visionneuse de plans pour Dyson Sphere Program',
    lead: [
      'Collez un code de plan copié dans le jeu: le plan s\'affiche tout de suite à plat.',
      'Vous voyez ce que le plan produit par minute, les matières à apporter, les bâtiments à préparer et la consommation électrique.',
      'Fours, assembleurs, convoyeurs et le reste peuvent passer d\'un coup au niveau voulu sur tout le plan, puis se recopier dans le jeu.',
      'Gratuit et utilisable directement dans le navigateur, sans installation ni inscription.',
    ],
    faqTitle: 'Questions fréquentes',
    faq: [
      { q: 'D\'où vient le code du plan?', a: ['Dans le jeu, ouvrez un plan et cliquez sur « Copier le code du plan ». Un code qu\'on vous a envoyé fonctionne aussi.'] },
      { q: 'Que peut-on y voir?', a: ['La production, les matières à apporter, la liste des bâtiments et la consommation électrique.', 'Cliquez sur une usine pour voir sa recette et sa production par minute, sur une station logistique pour voir ce que contient chaque emplacement.'] },
      { q: 'Que peut-on changer?', a: ['Stations logistiques, convoyeurs, trieurs, fours, assembleurs, usines chimiques, labos et multiplicateur: le niveau change sur tout le plan.', '« Tout régler » propose trois réglages: Maximum (Nuée), Maximum, Minimum. Ensuite, cliquez sur « Copier le plan ».'] },
      { q: 'Comment la production est-elle calculée?', a: ['Chaque usine est comptée à pleine vitesse, que les convoyeurs suivent ou non.', 'Si quelque chose manque, la page indique où la ligne est bloquée.'] },
      { q: 'Que vérifient les « Vérifications »?', a: ['Seulement ce qui pose problème au collage dans le jeu: bâtiments qui se chevauchent, stations logistiques trop proches, installations électriques trop proches, convoyeurs non raccordés, trieurs trop inclinés.', 'Les grands plans qui franchissent des bandes de latitude ne sont pas vérifiés.'] },
      { q: 'Mon plan est-il envoyé quelque part?', a: ['Non, tout est calculé dans votre navigateur.'] },
      { q: 'Comment le montrer à quelqu\'un?', a: ['Cliquez sur le bouton rond en haut à droite du schéma pour copier une image du plan.'] },
      { q: 'Je veux un nouveau plan', a: ['Utilisez le [Générateur de plans](../): choisissez la cible et la production, et il en dispose un pour vous.'] },
    ],
  },
  // 种子查找器
  sphere: {
    title: 'Générateur de sphères de Dyson pour Dyson Sphere Program',
    lead: [
      'Obtenez une série de sphères de Dyson au hasard, choisissez celle qui vous plaît, copiez le plan et collez-le dans le jeu.',
      'Certains motifs sont faits de boucliers de Dyson, d’autres de voiles solaires. Vous pouvez changer les couleurs, écrire votre texte ou mettre vos images.',
      'Chacune indique le nombre de voiles solaires et de fusées nécessaires, et l’énergie produite.',
      'Gratuit et utilisable directement dans le navigateur, sans installation ni inscription.',
    ],
    faqTitle: 'Questions fréquentes',
    faq: [
      { q: 'Comment coller le plan dans le jeu?', a: ['Cliquez sur «\u00a0Copier le plan\u00a0». Dans le jeu, ouvrez la fenêtre de la sphère de Dyson, choisissez une étoile et cliquez sur «\u00a0Coller le code du plan\u00a0» sous «\u00a0Toutes les couches\u00a0». La sphère ne doit contenir aucun nœud.', 'Pour un motif à une couche, ajoutez d’abord une couche vide et réglez son rayon et ses angles comme indiqué sous «\u00a0Comment coller\u00a0» à droite. Sélectionnez ensuite cette couche et cliquez sur «\u00a0Coller le code du plan\u00a0».', 'Pour un motif en voiles solaires, cliquez sur «\u00a0Coller le code du plan\u00a0» sous «\u00a0Nuée de Dyson\u00a0». Les orbites actuelles sont remplacées. Donnez ensuite une orbite à chaque Déployeur EM.'] },
      { q: 'Peut-on coller une seule couche?', a: ['Oui. Sous «\u00a0Chaque couche\u00a0» à droite, cliquez sur «\u00a0Copier\u00a0». Dans le jeu, sélectionnez une couche vide et cliquez sur son bouton «\u00a0Coller le code du plan\u00a0».'] },
      { q: 'Quels motifs y a-t-il?', a: ['Des dizaines de motifs en boucliers de Dyson: fleurs, fruits, bâtiments, formes géométriques et même «\u00a0Nuit étoilée\u00a0».', '«\u00a0Voiles\u00a0» n’utilise que des voiles solaires, «\u00a0Bandes\u00a0» fait seulement le tour de l’équateur, «\u00a01 couche\u00a0» et «\u00a0Multicouche\u00a0» se distinguent par le nombre de couches.', 'Aucun ne vous plaît? Cliquez sur «\u00a0Autre série\u00a0»: les formes et les couleurs sont retirées au hasard.'] },
      { q: 'Peut-on écrire son texte ou mettre ses images?', a: ['Oui, cliquez sur «\u00a0Perso\u00a0». Le texte compte 16 caractères au plus.', 'Vous pouvez mettre une ou deux images. Avec deux, l’une va devant et l’autre derrière. Une image longue peut aussi faire tout le tour de la sphère.'] },
      { q: 'Peut-on changer les couleurs?', a: ['Oui. Choisissez une palette en bas, ou cliquez sur une pastille pour choisir vous-même.', 'Des motifs comme «\u00a0Lanterne citrouille\u00a0» et «\u00a0Pastèque\u00a0» ont des couleurs fixes, qui ne changent pas.'] },
      { q: 'Quel niveau de «\u00a0Système contr. sphère de Dyson\u00a0» faut-il?', a: ['Le niveau requis pour la sphère est indiqué à droite.', 'Chaque niveau permet de placer des nœuds 15° plus loin de l’équateur. Au niveau 6, on atteint les pôles.', 'Avec un niveau bas, choisissez «\u00a0Bandes\u00a0»: le niveau 1 ou 2 suffit. Les motifs en voiles solaires n’ont pas besoin de cette technologie.'] },
      { q: 'Comment la production d’énergie est-elle calculée?', a: ['Elle suppose que toutes les fusées et les voiles solaires sont en place.', 'Saisissez la luminosité de votre étoile en haut à gauche, et la production suit. La luminosité figure dans les informations de l’étoile dans le jeu.', 'Il y a des pertes en route vers le sol. «\u00a0Reçu par le réseau\u00a0» à droite indique ce que vous pouvez utiliser.'] },
      { q: 'La sphère tient-elle autour de mon étoile?', a: ["Par défaut, la taille est prévue pour le système natal. «\u00a0Phare\u00a0», «\u00a0Coupe d'or\u00a0» et «\u00a0Vase\u00a0» sont trop grands pour lui et sont prévus pour une étoile de type A.", 'La partie droite indique l’étoile utilisée pour le calcul et le rayon maximal.', 'Si un rayon ne convient pas, le jeu le déplace lui-même.'] },
      { q: 'Pourquoi les couleurs sont-elles plus sombres dans le jeu?', a: ['Un bouclier de Dyson n’affiche la couleur que sur ses lignes de motif, il paraît donc plus sombre que sur la page. Les couleurs inscrites dans le plan sont déjà éclaircies.', 'Le motif ne se voit pas tant que le bouclier n’est pas construit.'] },
      { q: 'Quelle différence entre les motifs en voiles solaires et en boucliers?', a: ['Les motifs en voiles solaires ne demandent aucune fusée. Une voile ne tient que 90–150 minutes en orbite: il faut en relancer sans cesse. Le nombre par minute est indiqué à droite.', 'Pour un bouclier de Dyson, il faut d’abord des fusées pour construire les nœuds et les cadres. Les voiles solaires absorbées par le bouclier ne disparaissent pas.'] },
      { q: 'Comment produire en masse les fusées et les voiles?', a: ['Avec le [Générateur de plans](../): choisissez Petite fusée de transport ou Voile solaire comme cible, indiquez la quantité par minute, et il dispose un plan.'] },
      { q: 'Peut-on voir le plan de sphère de quelqu’un d’autre?', a: ['Oui. Collez le code dans la [Visionneuse de plans](../viewer/). Vous pouvez faire tourner la sphère et voir combien de fusées et de voiles solaires il faut.'] },
      { q: 'Collectez-vous mes données?', a: ['Nous enregistrons les motifs apparus au tirage, ainsi que le motif, les couleurs et les réglages de chaque plan que vous copiez. Quand vous enregistrez un motif, nous ajoutons un au compteur d’enregistrements de ce motif. Le texte que vous saisissez et vos images ne sont pas envoyés.', 'À l’ouverture de la page, nous enregistrons aussi le site d’origine, le nombre de jours de visite, la taille de l’écran et de la fenêtre, une fourchette approximative du nombre de threads du processeur et les erreurs de la page. Ces relevés ne contiennent pas d’adresse IP.'] },
    ],
  },
  seed: {
    title: 'Chercheur de graines pour Dyson Sphere Program',
    lead: [
      'Entrez une graine d\'amas et voyez tout l\'amas sans lancer le jeu.',
      'La carte, les planètes du système natal, l\'étoile de type O et le trou noir les plus proches: tout se voit d\'un coup d\'œil.',
      'Il indique aussi à quelle distance du système natal se trouvent les huit ressources rares.',
      'Ou l\'inverse: cochez les critères voulus, et il cherche les graines qui correspondent.',
      'Gratuit et utilisable directement dans le navigateur, sans installation ni inscription.',
    ],
    faqTitle: 'Questions fréquentes',
    faq: [
      { q: 'Comment utiliser une graine trouvée?', a: ['Pour une nouvelle partie, mettez ces 8 chiffres comme graine, avec le même nombre d\'étoiles et le même multiplicateur de ressources qu\'ici.'] },
      { q: 'Que peut-on voir?', a: ['Le type et la distance de chaque étoile, et pour chaque planète son type et si elle est en rotation synchrone.', 'L\'étoile de type O, la géante bleue, le trou noir, l\'étoile à neutrons et la naine blanche les plus proches.', 'Pour chacune des huit ressources rares, l\'étoile la plus proche qui en a.'] },
      { q: 'Quelles sont les huit ressources rares?', a: ['Glace ardente, Kimberlite, Silicium fractal, Cristal organique, Cristal de diffraction, Cristal stalagmite, Aimant unipolaire et Acide sulfurique.'] },
      { q: 'Comment trouver la graine que je veux?', a: ['Cochez les critères dans « Chercher une graine » et cliquez sur « Lancer la recherche ».', 'La recherche commence à la graine suivante. Cliquez sur un résultat pour le voir.', 'Chaque clic en liste 10 au plus. Cliquez encore pour continuer.'] },
      { q: 'Est-ce pareil que dans le jeu?', a: ['Les étoiles, les planètes et les ressources rares présentes sont les mêmes que celles que génère le jeu.', 'La quantité des gisements et la Nuée des ombres ne sont pas calculées.'] },
      { q: 'Comment l\'envoyer à quelqu\'un?', a: ['Copiez l\'adresse affichée dans la barre du navigateur et envoyez-la. Celui qui l\'ouvre voit le même amas.'] },
      { q: 'Des données sont-elles envoyées quelque part?', a: ['Votre ordinateur calcule l’amas. Les graines et les critères de recherche ne sont pas envoyés. Nous comptons les ouvertures de la page et les copies. Nous enregistrons le site d’origine, le nombre de jours de visite, la taille de l’écran et de la fenêtre, une fourchette approximative du nombre de threads du processeur et les erreurs de la page. Ces relevés ne contiennent pas d’adresse IP.'] },
    ],
  },
};

// 网站标题、简介、分享卡片的图说：同 web/site.js 的 GEN.en、CALC.en
export const SITE_FR = {
  gen: {
    name: 'Générateur de plans DSP',
    title: 'Générateur de plans DSP · Dyson Sphere Program',
    description: 'Choisissez un produit et une production par minute pour obtenir un plan de ligne de production Dyson Sphere Program disposé comme à la main. Gratuit, en ligne.',
    imageAlt: 'Le générateur avec une ligne de Matrice gravitationnelle à 60/min',
  },
  calc: {
    name: 'Calculateur de production DSP',
    title: 'Calculateur de production DSP · Dyson Sphere Program',
    description: 'Calculateur de production Dyson Sphere Program: les machines et matières premières pour une production par minute, puis un plan à coller dans le jeu. Gratuit.',
    imageAlt: 'Le calculateur avec une liste de production de Matrice gravitationnelle à 60/min',
  },
  view: {
    name: 'Visionneuse de plans DSP',
    title: 'Visionneuse de plans DSP · Dyson Sphere Program',
    description: "Collez un code de plan Dyson Sphere Program pour voir son plan au sol, sa production, ses matériaux, ses bâtiments et sa consommation. Changez le niveau des fours, assembleurs et convoyeurs de tout le plan, puis copiez-le. Gratuit, en ligne.",
  },
  sphere: {
    name: 'Générateur de sphères DSP',
    title: 'Générateur de sphères DSP · Dyson Sphere Program',
    description: 'Générateur de plans de sphère de Dyson pour Dyson Sphere Program: motifs au hasard en boucliers ou voiles solaires, couleurs, texte, images, fusées, voiles et énergie affichées. Copiez et collez en jeu. Dans le navigateur, sans installation.',
  },
  seed: {
    name: 'Chercheur de graines DSP',
    title: 'Chercheur de graines DSP · Dyson Sphere Program',
    description: "Entrez une graine Dyson Sphere Program pour voir sa carte, son système natal, l'étoile O et le trou noir les plus proches, et où se trouvent les ressources rares. Cochez des critères pour chercher les graines qui correspondent. Gratuit, en ligne.",
  },
};
