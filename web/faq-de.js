// 公开网站德文入口的简介和常见问题（ABOUT_DE）、网站标题和简介（SITE_DE）：结构同 web/faq.js、web/site.js 里英文那份，内容以中文为准，用词照 web/src/i18n/de/glossary.md 和游戏德文版。
// 德文没有游戏机制小知识那一页（不写 TIPS_DE），生成器的简介也就不带 tipsTitle、tipsLead、tipsAll（页面底下不放那张卡片）。

const REPO = 'https://github.com/zoujack018/dsp-handcraft';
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
        a: ['In der linken Leiste steht „Breitenzone“ anfangs auf „Äquator“; die Abstände passen dann nur bis 23.4° nördlicher oder südlicher Breite. Für andere Breiten wähle vor dem Erstellen „Hohe Breiten“: Dann passt der Bauplan überall bis 64.8° nördlicher oder südlicher Breite, nur nicht in die Polargebiete. Ein Bauplan, der in Nord-Süd-Richtung länger ist als ein Breitenstreifen, kann keine Trennlinie überqueren, an der sich die Zahl der Felder ändert.'],
      },
      {
        q: 'Beim Einfügen meldet das Spiel „Anzahl der Anlagen übersteigt die technologische Grenze“. Was tun?',
        a: ['Wie viele Anlagen ein Bauplan auf einmal bauen kann, hängt von der Stufe der Technologie „Massenkonstruktion“ ab; auf niedrigen Stufen lassen sich große Baupläne nicht einfügen. Erforsche diese Technologie weiter oder senke die Menge pro Minute und teile die Linie auf mehrere Baupläne auf.'],
      },
      {
        q: 'Wie lange dauert das Erstellen?',
        a: ['Eine kleine Linie mit ein paar Dutzend Anlagen ist in wenigen Sekunden bis einigen Dutzend Sekunden fertig, eine große mit einigen Hundert Anlagen braucht mehrere Minuten. Bevor du auf „Bauplan erstellen“ klickst, steht die voraussichtliche Dauer unter der Schaltfläche. Stellst du „Suchaufwand“ auf „Feinschliff“, dauert es etwas länger; dafür ordnet der Generator den Bauplan möglichst im Querformat an, ähnlich der Form deines Bildschirms.'],
      },
      {
        q: 'Kann ich mich auf den Bauplan verlassen?',
        a: ['Jeder Bauplan wird nach dem Erstellen noch einmal unabhängig geprüft: ob Gebäude kollidieren, ob die Fließbänder angeschlossen sind, ob die Sorter weit genug reichen und ob überall Strom ankommt. Das Ergebnis steht unter „Prüfung“. Besteht ein Bauplan die Prüfung nicht, weist die Seite deutlich darauf hin; einfügen solltest du ihn dann nicht.'],
      },
      {
        q: 'Was ist der Unterschied zu fertigen Bauplänen von Bauplan-Websites?',
        a: ['Bei einem fertigen Bauplan hat jemand anderes die Produktionsmenge und die Gebäude festgelegt. Hier wird für genau deine Menge pro Minute und mit den Gebäuden, die du schon freigeschaltet hast, ein Bauplan neu angeordnet – nicht mehr und nicht weniger.'],
      },
      {
        q: 'Ist das kostenlos? Brauche ich eine Internetverbindung?',
        a: [
          `Kostenlos und Open Source (GPL-3.0). Die Anordnung wird komplett in deinem eigenen Browser berechnet. Für die Offline-Nutzung lade das komplette Paket von [GitHub](${REPO}) herunter, entpacke es und öffne de/index.html.`,
          'Nur wenn das Erstellen fehlschlägt (keine Anordnung gefunden, Anordnung nicht umsetzbar oder Prüfung nicht bestanden), schickt die Seite uns die Einstellungen dieser Linie, die Fehlermeldung und die Version der Seite, damit wir auswerten können, welche Linien noch repariert werden müssen. Ohne IP-Adresse und ohne persönliche Daten; für Linien, die funktionieren, und bei offline geöffneter Seite wird nichts gesendet.',
        ],
      },
      {
        q: 'Ich brauche nur die Mengenverhältnisse, keinen Bauplan',
        a: ['Nimm den [Produktionsrechner](calc/): Wähle Ziele und Mengen pro Minute, und er listet auf, wie viele Anlagen jeder Art, welche Mengen an Rohstoffen und ungefähr wie viel Strom du brauchst. Mit „Bauplan erstellen“ kommt die berechnete Linie zum Anordnen hierher zurück.'],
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
        a: ['Wenn du etwas aus der Liste nicht selbst herstellen willst, öffne in seiner Zeile das Dropdown-Menü für den Entwurf und wähle „Externe Zufuhr“. Dann wird es von woanders angeliefert, und die vorgelagerten Anlagen und Rohstoffe werden nicht mehr mitgerechnet. Auch der Proliferator zum Besprühen gilt als extern zugeführt und wird nicht in dieser Linie hergestellt.'],
      },
      {
        q: 'Wie mache ich aus dem Ergebnis einen Bauplan?',
        a: ['Klicke in der Liste die Gegenstände an, die du herstellen willst (mehrere sind möglich; was sie brauchen, wird mit hergestellt), und dann auf „Bauplan erstellen“. Der [Bauplan-Generator](../) öffnet sich über dieser Seite, mit der Linie schon eingetragen. „Bandlosen Bauplan erstellen“ liefert stattdessen einen bandlosen Bauplan.'],
      },
      {
        q: 'Woher stammen die Entwurfsdaten?',
        a: [`Die Entwurfsdaten und die Oberfläche stammen von [DSQ](${DSQ}), einem Open-Source-Produktionsrechner für Dyson Sphere Program (GPL-3.0).`],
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
};
