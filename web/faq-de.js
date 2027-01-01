// 公开网站德文入口的简介和常见问题（ABOUT_DE）、网站标题和简介（SITE_DE）：结构同 web/faq.js、web/site.js 里英文那份，内容以中文为准，用词照 web/src/i18n/de/glossary.md 和游戏德文版。
// 德文没有游戏机制小知识那一页（不写 TIPS_DE），生成器的简介也就不带 tipsTitle、tipsLead、tipsAll（页面底下不放那张卡片）。

const DSQ = 'https://github.com/122474363/DSQ';

export const ABOUT_DE = {
  // 蓝图生成器
  gen: {
    title: 'Dyson Sphere Program: Bauplan-Generator für Produktionslinien',
    lead: [
      'Wähle ein Zielprodukt, gib an, wie viel du pro Minute brauchst, und der Generator ordnet die ganze Produktionslinie in einem einzigen Bauplan an: Er rechnet aus, wie viele Schmelzöfen und Assemblierer vom Erz bis zum Endprodukt nötig sind, und plant Fließbänder, Sorter und Stromversorgung gleich mit ein. Kopiere den Bauplan-Code, füge ihn im Spiel ein und baue los.',
      'Die Anordnung folgt der Art, wie Spieler von Hand bauen: Jeder Gegenstand läuft auf einem eigenen Band, die Anlagen stehen in Reihen mit Gängen für die Fließbänder dazwischen, und jeder Sorter sitzt direkt neben seiner Anlage. Kostenlos, läuft im Browser, ohne Installation und ohne Registrierung.',
    ],
    faqTitle: 'Häufige Fragen',
    faq: [
      {
        q: 'Wie füge ich den erstellten Bauplan im Spiel ein?',
        a: [
          'Wenn die Anordnung fertig ist, klicke auf „Bauplan kopieren“; der Bauplan-Code liegt dann in der Zwischenablage. Drücke im Spiel Ctrl+V, um in den Bauplan-Einfügemodus zu wechseln, klicke im Bauplan-Fenster auf „Bauplan-Code einfügen“ und wähle dann einen Platz zum Bauen.',
          'Du kannst auch in der Bauplanbibliothek einen neuen Bauplan anlegen, den Code dort einfügen und speichern, um ihn später jederzeit zu verwenden. Baupläne gibt es im Spiel erst, wenn du die Technologie „Massenkonstruktion“ erforscht hast.',
        ],
      },
      {
        q: 'Welche Produktionslinien kann der Generator anordnen?',
        a: [
          'Fast alles, was im Spiel in einer Anlage hergestellt wird, kann ein Ziel sein: Eisenbarren, Leiterplatten, Prozessoren bis hin zu den sechs Matrizen (Elektromagnetische Matrix, Energiematrix, Strukturmatrix, Informationsmatrix, Gravitationsmatrix und Universumsmatrix, farblich von Blau bis Weiß). Du kannst mehrere Ziele auf einmal hinzufügen und bekommst sie alle in einem Bauplan.',
          'Auch Fraktionierer-Arrays für Deuterium sind möglich.',
        ],
      },
      {
        q: 'Manche Gebäude im Bauplan habe ich noch nicht freigeschaltet. Kann ich sie austauschen?',
        a: ['Ja. Mit den Schaltflächen über der Zeichnung legst du fest, welche Fließbänder, Sorter, Schmelzöfen, Assemblierer, Chemiefabriken und Labore zum Einsatz kommen, ob mit Proliferator besprüht wird, ob Tesla-Türme oder Satelliten-Substationen den Strom liefern und ob Rohstoffe und Endprodukte über Fließbänder, Depots oder Logistikstationen kommen und gehen. Wähle einfach, was in deinem Spielstand schon freigeschaltet ist.'],
      },
      {
        q: 'Kann ich mit Proliferator besprühen?',
        a: ['Ja. Mit der letzten Schaltfläche über der Zeichnung wählst du den Proliferator-Typ; der Bauplan enthält dann die Sprühbeschichter und die Fließbänder, die sie mit Proliferator versorgen.'],
      },
      {
        q: 'Wo auf dem Planeten kann ich den Bauplan einfügen?',
        a: ['„Äquator“ passt nur in Äquatornähe. Bei „Hohe Breiten“ bestimmen Breite und Höhe des Bauplans die Grenze, höchstens 64,8° Nord oder Süd. Hohe Linien mit Stationen können über die 46,8°-Grenze reichen. Beachte die Hinweise unter dem Bauplan.'],
      },
      {
        q: 'Beim Einfügen meldet das Spiel „Anzahl der Anlagen übersteigt die technologische Grenze“. Was tun?',
        a: ['Wie viele Anlagen ein Bauplan auf einmal bauen kann, hängt von der Stufe der Technologie „Massenkonstruktion“ ab; auf niedrigen Stufen lassen sich große Baupläne nicht einfügen. Erforsche diese Technologie weiter oder senke die Menge pro Minute und teile die Linie auf mehrere Baupläne auf.'],
      },
      {
        q: 'Wie lange dauert das Erstellen?',
        a: ['Eine kleine Linie mit ein paar Dutzend Anlagen ist in wenigen Sekunden bis einigen Dutzend Sekunden fertig, eine große mit einigen Hundert Anlagen braucht mehrere Minuten. Bei „Ganze Linie“ zeigt die Schaltfläche zum Erstellen die Dauer an, wenn sie sich schätzen lässt. Stellst du „Suchaufwand“ auf „Feinschliff“, dauert es etwas länger; dafür ordnet der Generator den Bauplan möglichst im Querformat an, ähnlich der Form deines Bildschirms.'],
      },
      {
        q: 'Kann ich mich auf den Bauplan verlassen?',
        a: ['Jeder Bauplan wird nach dem Erstellen noch einmal unabhängig geprüft: ob Gebäude kollidieren, ob die Fließbänder angeschlossen sind, ob die Sorter weit genug reichen und ob überall Strom ankommt. Warnungen stehen unter dem Bauplan. Öffne bei „Bandlos“ die „Bauschritte“. Sorterwarnungen, die sich durch erneutes Einfügen erledigen, werden ausgeblendet.'],
      },
      {
        q: 'Was ist der Unterschied zu fertigen Bauplänen von Bauplan-Websites?',
        a: ['Bei einem fertigen Bauplan hat jemand anderes die Produktionsmenge und die Gebäude festgelegt. Hier wird für genau deine Menge pro Minute und mit den Gebäuden, die du schon freigeschaltet hast, ein Bauplan neu angeordnet – nicht mehr und nicht weniger.'],
      },
      {
        q: 'Ich brauche nur die Mengenverhältnisse, keinen Bauplan',
        a: ['Nimm den [Produktionsrechner](calc/): Wähle Ziele und Mengen pro Minute, und er listet auf, wie viele Anlagen jeder Art, welche Mengen an Rohstoffen und ungefähr wie viel Strom du brauchst. Mit „Bauplan erstellen“ kommt die berechnete Linie zum Anordnen hierher zurück.'],
      },
      {
        q: 'Warum weicht die Anzahl der Anlagen vom Produktionsrechner ab?',
        a: ['Der Produktionsrechner rechnet nach Rezept, die Anzahl reicht also genau aus.', 'Brauchen mehrere Produkte dasselbe Material, stellt der Bauplan ein paar Anlagen mehr auf, damit keinem das Material ausgeht.', 'Bei nur einem Produkt ist es manchmal eine Anlage weniger. Die Produktion sinkt dann um weniger als 1 %.'],
      },
      {
        q: 'Verbrauchen die zusätzlichen Anlagen mehr Erz?',
        a: ['Das hängt davon ab, wie viel du abnimmst.', 'Stauen sich die Produkte, halten die Anlagen an und verbrauchen nichts zusätzlich.', 'Nimmst du ständig alles ab, braucht auch die Mehrproduktion Erz.'],
      },
      {
        q: 'Sammelt ihr meine Daten?',
        a: [
          'Um die Seite zu verbessern, erfassen wir, ob die Erstellung eines Bauplans gelingt. Wir erfassen auch Kopien, Likes und geteilte Links. Diese Einträge enthalten keine IP-Adressen.',
          'Beim Öffnen einer Seite erfassen wir außerdem, von welcher Website du kommst, an wie vielen Tagen du schon hier warst, die Größe von Bildschirm und Fenster und ungefähr, wie viele Threads dein Prozessor hat. Einträge zur Erstellung enthalten die gewählten Ziele und Einstellungen.',
          'Wenn möglich, erfassen wir dabei auch, wie viel Prozent der Bauplanfläche die Gebäude ohne Fließbänder belegen.',
          'Der Generator misst die Leistung auf deinem Gerät, um die Dauer der Erstellung zu schätzen. Er sendet nur den ungefähren Bereich des Zeitfaktors. Die genaue Messdauer in Millisekunden bleibt auf deinem Gerät. Wir verwenden den Bereich nur für bessere Zeitschätzungen und Leistungsanalysen. Wir identifizieren damit keine Spieler.',
          'Stürzt die ganze Generatorseite ab, wird beim nächsten Öffnen gemeldet, bei welchem Schritt es passiert ist und was gerade erstellt wurde, dazu Name und Version deines Browsers und dein Betriebssystem.',
        ],
      },
    ],
  },
  // 量产计算器
  calc: {
    title: 'Dyson Sphere Program: Produktionsrechner',
    lead: ['Wähle Zielprodukte und eine Menge pro Minute, und der Rechner ermittelt, wie viele Anlagen jeder Art die ganze Linie braucht, wie viel von jedem Rohstoff pro Minute nötig ist und ungefähr wie viel Strom. Die berechnete Linie kannst du direkt an den Bauplan-Generator übergeben und daraus einen Bauplan machen lassen, den du im Spiel einfügen kannst. Kostenlos, läuft im Browser, ohne Installation und ohne Registrierung.'],
    faqTitle: 'Häufige Fragen',
    faq: [
      {
        q: 'Wie benutze ich den Rechner?',
        a: ['Füge links Zielprodukte hinzu und gib die Menge pro Minute ein; rechts erscheint dann die Produktionsliste: wie viel du von jedem Zwischenprodukt pro Minute brauchst und wie viele Anlagen dafür nötig sind. Mit den Schaltflächen über der Liste wechselst du die Typen von Fließbändern, Schmelzöfen, Assemblierern und anderen Anlagen sowie den Proliferator, und die Zahlen passen sich an.'],
      },
      {
        q: 'Was bedeutet „Externe Zufuhr“?',
        a: ['Wenn du etwas aus der Liste nicht selbst herstellen willst, öffne in seiner Zeile das Dropdown-Menü für den Entwurf und wähle „Externe Zufuhr“. Dann wird es von woanders angeliefert, und die vorgelagerten Anlagen und Rohstoffe werden nicht mehr mitgerechnet. Der Proliferator kommt normalerweise von außen. Wähle dieselbe Stufe als Zielprodukt, um ihn vor Ort herzustellen.'],
      },
      {
        q: 'Wie mache ich aus dem Ergebnis einen Bauplan?',
        a: ['Klicke in der Liste die Gegenstände an, die du herstellen willst (mehrere sind möglich; was sie brauchen, wird mit hergestellt), und dann auf „Bauplan erstellen“. Der [Bauplan-Generator](../) öffnet sich in einem neuen Tab, mit der Linie schon eingetragen. „Bandlosen Bauplan erstellen“ liefert stattdessen einen bandlosen Bauplan.'],
      },
      {
        q: 'Woher stammen die Entwurfsdaten?',
        a: [`Die Entwurfsdaten und die Oberfläche stammen von [DSQ](${DSQ}), einem Open-Source-Produktionsrechner für Dyson Sphere Program (GPL-3.0).`],
      },
      {
        q: 'Sammelt ihr meine Daten?',
        a: [
          'Um die Seite zu verbessern, erfassen wir, ob die Erstellung eines Bauplans gelingt. Wir erfassen auch Kopien, Likes und geteilte Links. Diese Einträge enthalten keine IP-Adressen.',
          'Beim Öffnen einer Seite erfassen wir außerdem, von welcher Website du kommst, an wie vielen Tagen du schon hier warst, die Größe von Bildschirm und Fenster und ungefähr, wie viele Threads dein Prozessor hat. Einträge zur Erstellung enthalten die gewählten Ziele und Einstellungen.',
          'Wenn möglich, erfassen wir dabei auch, wie viel Prozent der Bauplanfläche die Gebäude ohne Fließbänder belegen.',
          'Der Generator misst die Leistung auf deinem Gerät, um die Dauer der Erstellung zu schätzen. Er sendet nur den ungefähren Bereich des Zeitfaktors. Die genaue Messdauer in Millisekunden bleibt auf deinem Gerät. Wir verwenden den Bereich nur für bessere Zeitschätzungen und Leistungsanalysen. Wir identifizieren damit keine Spieler.',
          'Stürzt die ganze Generatorseite ab, wird beim nächsten Öffnen gemeldet, bei welchem Schritt es passiert ist und was gerade erstellt wurde, dazu Name und Version deines Browsers und dein Betriebssystem.',
        ],
      },
    ],
  },
  // 蓝图预览器
  view: {
    title: 'Dyson Sphere Program: Bauplan-Vorschau',
    lead: [
      'Füge einen Bauplan-Code aus dem Spiel ein, und der Grundriss erscheint sofort.',
      'Du siehst, was der Bauplan pro Minute herstellt, welche Rohstoffe angeliefert werden müssen, welche Gebäude du bereithalten musst und wie viel Strom er braucht.',
      'Schmelzöfen, Assemblierer, Fließbänder und mehr lassen sich im ganzen Bauplan auf eine andere Stufe tauschen; danach kopierst du ihn zurück ins Spiel.',
      'Kostenlos, läuft im Browser, ohne Installation und ohne Registrierung.',
    ],
    faqTitle: 'Häufige Fragen',
    faq: [
      {
        q: 'Woher bekomme ich einen Bauplan-Code?',
        a: ['Öffne im Spiel einen Bauplan und klicke auf „Bauplan-Code kopieren“. Ein Code, den dir jemand geschickt hat, funktioniert auch.'],
      },
      {
        q: 'Was kann ich sehen?',
        a: ['Ausgabe, Rohstoffe, Gebäudeliste und Stromverbrauch.', 'Klicke auf eine Fabrik für Rezept und Menge pro Minute, auf eine Logistikstation, um zu sehen, was in jedem Slot liegt.'],
      },
      {
        q: 'Was kann ich ändern?',
        a: ['Logistikstationen, Fließbänder, Sorter, Schmelzöfen, Assemblierer, Chemiefabriken, Labore und Proliferator: Die Stufe wird im ganzen Bauplan getauscht.', '„Schnell anpassen“ hat drei Stufen: Höchste (Dunkelnebel), Höchste, Niedrigste. Danach klickst du auf „Bauplan kopieren“.'],
      },
      {
        q: 'Wie wird die Ausgabe berechnet?',
        a: ['Jede Fabrik läuft mit voller Geschwindigkeit, egal ob die Fließbänder mitkommen.', 'Wenn etwas nicht geliefert werden kann, steht dort, wo es hakt.'],
      },
      {
        q: 'Was prüft „Prüfung“?',
        a: ['Nur das, was beim Einfügen ins Spiel schiefgeht: überlappende Gebäude, zu nahe Logistikstationen, zu nahe Stromanlagen, nicht angeschlossene Fließbänder, zu schräge Sorter.', 'Große Baupläne über mehrere Breitenzonen werden nicht geprüft.'],
      },
      {
        q: 'Wird mein Bauplan hochgeladen?',
        a: ['Nein. Alles wird in deinem eigenen Browser berechnet.'],
      },
      {
        q: 'Wie zeige ich ihn jemand anderem?',
        a: ['Klicke auf den runden Knopf oben rechts an der Zeichnung, um ein Bild des Grundrisses zu kopieren.'],
      },
      {
        q: 'Ich möchte einen neuen Bauplan',
        a: ['Nimm den [Bauplan-Generator](../): Wähle Ziel und Menge, und er ordnet einen neuen an.'],
      },
    ],
  },
  // 种子查找器
  sphere: {
    title: 'Dyson Sphere Program: Sphären-Generator',
    lead: [
      'Lass dir eine Reihe zufälliger Dyson-Sphären anzeigen, wähle eine aus, kopiere den Bauplan und füge ihn ins Spiel ein.',
      'Manche Muster bestehen aus Dyson-Hüllen, andere aus Solarsegeln. Du kannst die Farben ändern, eigenen Text schreiben oder eigene Bilder verwenden.',
      'Bei jeder steht, wie viele Solarsegel und Raketen sie braucht und wie viel Strom sie erzeugt.',
      'Kostenlos, läuft im Browser, ohne Installation und ohne Registrierung.',
    ],
    faqTitle: 'Häufige Fragen',
    faq: [
      {
        q: 'Wie füge ich den Bauplan ins Spiel ein?',
        a: [
          'Klicke auf „Bauplan kopieren“. Öffne im Spiel das Dyson-Sphären-Fenster, wähle den Stern und klicke bei „Alle Schichten“ auf „Bauplan-Code einfügen“. Die Sphäre darf keine Module haben.',
          'Für ein einlagiges Muster füge zuerst eine leere Schicht hinzu und stelle Radius und Winkel so ein, wie rechts unter „So fügst du ein“ steht. Wähle dann diese Schicht und klicke auf „Bauplan-Code einfügen“.',
          'Für ein Solarsegel-Muster klicke bei „Dyson-Schwarm“ auf „Bauplan-Code einfügen“. Das ersetzt die bisherigen Umlaufbahnen. Gib danach jedem EM-Werfer eine Umlaufbahn.',
        ],
      },
      {
        q: 'Kann ich nur eine Schicht einfügen?',
        a: ['Ja. Klicke rechts unter „Jede Schicht“ auf „Kopieren“. Wähle im Spiel eine leere Schicht und klicke dort auf „Bauplan-Code einfügen“.'],
      },
      {
        q: 'Welche Muster gibt es?',
        a: [
          'Dutzende Muster aus Dyson-Hüllen: Blumen, Früchte, Bauwerke, geometrische Formen und sogar „Sternennacht“.',
          '„Solarsegel“ nutzt nur Solarsegel, „Bänder“ läuft nur um den Äquator, „Einlagig“ und „Mehrlagig“ richten sich nach der Zahl der Schichten.',
          'Gefällt dir keines, klicke auf „Neu mischen“: Formen und Farben werden neu ausgewürfelt.',
        ],
      },
      {
        q: 'Kann ich eigenen Text oder eigene Bilder verwenden?',
        a: [
          'Ja, klicke auf „Eigene“. Der Text darf höchstens 16 Zeichen lang sein.',
          'Du kannst ein oder zwei Bilder verwenden. Bei zweien kommt eines nach vorne und eines nach hinten. Ein langes Bild kann auch einmal rund um die Sphäre laufen.',
        ],
      },
      {
        q: 'Kann ich die Farben ändern?',
        a: [
          'Ja. Wähle unten eine Farbkombination oder klicke auf ein Farbfeld, um selbst zu wählen.',
          'Muster wie „Kürbislaterne“ und „Wassermelone“ haben einige feste Farben, die sich nicht mitändern.',
        ],
      },
      {
        q: 'Welche Stufe von „Dyson-Sphären-Belastung“ brauche ich?',
        a: [
          'Rechts steht, welche Stufe die Sphäre braucht.',
          'Jede Stufe erlaubt Module 15° weiter vom Äquator entfernt. Stufe 6 reicht bis zu den Polen.',
          'Bei niedriger Stufe wähle „Bänder“: Stufe 1 oder 2 genügt. Solarsegel-Muster brauchen diese Technologie nicht.',
        ],
      },
      {
        q: 'Wie wird die Stromerzeugung berechnet?',
        a: [
          'Sie geht davon aus, dass alle Raketen und Solarsegel an ihrem Platz sind.',
          'Trage oben links die Leuchtkraft deines Sterns ein, dann ändert sich die Leistung mit. Die Leuchtkraft steht in den Sterninfos im Spiel.',
          'Auf dem Weg zum Boden geht Energie verloren. Was du nutzen kannst, steht rechts unter „Kommt im Netz an“.',
        ],
      },
      {
        q: 'Passt die Sphäre zu meinem Stern?',
        a: [
          'Die Größe ist standardmäßig für das Heimatsystem ausgelegt. „Leuchtturm“, „Goldkelch“ und „Vase“ sind dafür zu groß und für einen Stern vom Typ A ausgelegt.',
          'Rechts steht, für welchen Stern gerechnet wurde und wie groß der maximale Radius ist.',
          'Passt ein Radius nicht, verschiebt ihn das Spiel selbst.',
        ],
      },
      {
        q: 'Warum sind die Farben im Spiel dunkler?',
        a: [
          'Dyson-Hüllen zeigen Farbe nur auf ihren Musterlinien, deshalb wirken sie dunkler als auf der Seite. Die Farben im Bauplan sind schon aufgehellt.',
          'Solange die Hüllen nicht gebaut sind, sieht man das Muster noch nicht.',
        ],
      },
      {
        q: 'Wie unterscheiden sich Muster aus Solarsegeln und aus Dyson-Hüllen?',
        a: [
          'Solarsegel-Muster brauchen keine Raketen. Segel halten in der Umlaufbahn nur 90–150 Minuten, du musst also ständig nachliefern. Wie viele pro Minute, steht rechts.',
          'Für Dyson-Hüllen müssen zuerst Raketen die Module und Rahmen bauen. Solarsegel, die in die Hülle aufgenommen werden, verschwinden nicht.',
        ],
      },
      {
        q: 'Wie stelle ich Raketen und Solarsegel in Massen her?',
        a: ['Mit dem [Bauplan-Generator](../): Wähle als Ziel Kleine Trägerrakete oder Solarsegel, gib die Menge pro Minute an, und er ordnet einen Bauplan an.'],
      },
      {
        q: 'Kann ich den Sphären-Bauplan von jemand anderem ansehen?',
        a: ['Ja. Füge den Code in die [Bauplan-Vorschau](../viewer/) ein. Du kannst die Sphäre drehen und siehst, wie viele Raketen und Solarsegel sie braucht.'],
      },
      {
        q: 'Sammelt ihr meine Daten?',
        a: [
          'Wir erfassen, welche Muster beim Würfeln erschienen sind, sowie Muster, Farben und Einstellungen jedes Bauplans, den du kopierst. Wenn du dir ein Muster merkst, erhöhen wir den Merk-Zähler dieses Musters um eins. Dein Text und deine Bilder werden nicht hochgeladen.',
          'Beim Öffnen der Seite erfassen wir außerdem die Herkunftsseite, die Zahl der Besuchstage, Bildschirm- und Fenstergröße, den ungefähren Bereich der Prozessor-Threadzahl und Fehler auf der Seite. Diese Einträge enthalten keine IP-Adressen.',
        ],
      },
    ],
  },
  seed: {
    title: 'Dyson Sphere Program: Seed-Finder',
    lead: [
      'Gib einen Sektor-Seed ein und sieh den ganzen Sektor, ohne das Spiel zu starten.',
      'Sternenkarte, die Planeten des Heimatsystems, der nächste O-Stern und das nächste Schwarze Loch: alles auf einen Blick.',
      'Auch die Entfernung der acht seltenen Erze zum Heimatstern wird aufgelistet.',
      'Es geht auch andersherum: Setze Haken bei den gewünschten Bedingungen, und die Suche geht weiter zu passenden Seeds.',
      'Kostenlos, läuft im Browser, ohne Installation und ohne Registrierung.',
    ],
    faqTitle: 'Häufige Fragen',
    faq: [
      {
        q: 'Wie benutze ich einen gefundenen Seed?',
        a: ['Setze beim Start eines neuen Spiels den Seed auf diese 8 Ziffern und stelle Anzahl an Sternen und Ressourcen-Multiplikator genauso ein wie hier.'],
      },
      {
        q: 'Was kann ich sehen?',
        a: ['Typ und Entfernung jedes Sterns, von jedem Planeten den Typ und ob er eine Gebundene Rotation hat.', 'Den nächsten O-Stern, Blauen Riesen, das nächste Schwarze Loch, den nächsten Neutronenstern und Weißen Zwerg.', 'Bei welchem Stern jedes der acht seltenen Erze am nächsten liegt.'],
      },
      {
        q: 'Welche sind die acht seltenen Erze?',
        a: ['Brennbareis, Kimberliterz, Fraktalsilizium, Organischer Kristall, Gitterkristall, Stalagmitkristall, Monopolmagnet und Schwefelsäure.'],
      },
      {
        q: 'Wie finde ich den gewünschten Seed?',
        a: ['Setze unter „Seeds suchen“ Haken bei den Bedingungen und klicke auf „Suche starten“.', 'Die Suche beginnt beim nächsten Seed. Klicke auf einen Treffer, um ihn anzusehen.', 'Pro Klick werden bis zu 10 aufgelistet. Klicke noch einmal, um weiterzusuchen.'],
      },
      {
        q: 'Ist es dasselbe wie im Spiel?',
        a: ['Sterne, Planeten und die seltenen Erze stimmen mit dem überein, was das Spiel erzeugt.', 'Die Erzmengen und der Dunkelnebel sind nicht berechnet.'],
      },
      {
        q: 'Wie schicke ich es jemand anderem?',
        a: ['Kopiere die Adresse aus der Adressleiste und schicke sie weiter. Wer sie öffnet, sieht denselben Sektor.'],
      },
      {
        q: 'Wird etwas hochgeladen?',
        a: ['Dein Rechner berechnet den Sektor. Seeds und Suchbedingungen werden nicht hochgeladen. Wir zählen Seitenaufrufe und Kopiervorgänge. Wir erfassen die Herkunftsseite, die Zahl der Besuchstage, Bildschirm- und Fenstergröße, den ungefähren Bereich der Prozessor-Threadzahl und Fehler auf der Seite. Diese Einträge enthalten keine IP-Adressen.'],
      },
    ],
  },
};

// 网站标题、简介、分享卡片的图说：同 web/site.js 的 GEN.en、CALC.en
export const SITE_DE = {
  gen: {
    name: 'DSP-Bauplan-Generator',
    title: 'DSP-Bauplan-Generator · Dyson Sphere Program',
    description: 'Wähle ein Produkt und die Menge pro Minute und erhalte die ganze Produktionslinie als Bauplan für Dyson Sphere Program, wie von Hand gebaut. Kostenlos, im Browser.',
    imageAlt: 'Der Bauplan-Generator mit einer Linie für Gravitationsmatrix, 60/min',
  },
  calc: {
    name: 'DSP-Produktionsrechner',
    title: 'DSP-Produktionsrechner · Dyson Sphere Program',
    description: 'Produktionsrechner für Dyson Sphere Program: Er zeigt, wie viele Anlagen und Rohstoffe deine Linie braucht, und macht daraus einen Bauplan. Kostenlos, im Browser.',
    imageAlt: 'Der Produktionsrechner mit der Produktionsliste für Gravitationsmatrix, 60/min',
  },
  view: {
    name: 'DSP-Bauplan-Vorschau',
    title: 'DSP-Bauplan-Vorschau · Dyson Sphere Program',
    description: 'Füge einen Bauplan-Code aus Dyson Sphere Program ein und sieh den Grundriss mit Ausgabe, Materialien, Gebäudeliste und Stromverbrauch. Tausche Schmelzöfen, Assemblierer und Fließbänder für den ganzen Bauplan gegen andere Stufen und kopiere ihn zurück ins Spiel. Kostenlos, im Browser.',
  },
  sphere: {
    name: 'DSP-Sphären-Generator',
    title: 'DSP-Sphären-Generator · Dyson Sphere Program',
    description: 'Dyson-Sphären-Baupläne für Dyson Sphere Program: Zufallsmuster aus Hüllen oder Solarsegeln, eigene Farben, Text und Bilder, mit Bedarf an Raketen und Segeln und der Leistung. Kopieren und ins Spiel einfügen. Läuft im Browser, ohne Installation.',
  },
  seed: {
    name: 'DSP-Seed-Finder',
    title: 'DSP-Seed-Finder · Dyson Sphere Program',
    description: 'Gib einen Seed für Dyson Sphere Program ein und sieh die Sternenkarte, das Heimatsystem, den nächsten O-Stern und das nächste Schwarze Loch und wo die seltenen Erze liegen. Setze ein paar Haken und suche nach passenden Seeds. Kostenlos, im Browser.',
  },
};
