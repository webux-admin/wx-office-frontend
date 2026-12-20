# ADR-0115 — Ein eigener Diagramm-Baustein, und Statistiken, die sich nach ihrer Grösse richten

- **Status:** Angenommen; dass auch die offenen Posten `BarChart` nehmen (Konsequenzen), abgelöst
  durch [ADR-0117](ADR-0117-offene-posten-offerten-und-stunden-auf-der-uebersicht.md)
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#177 («Dashboard (3/4)») um, auf dem
  Backend-ADR-0202. Ergänzt [ADR-0113](ADR-0113-uebersicht-als-raster-aus-widgets.md) (Raster und
  Katalog) und [ADR-0114](ADR-0114-widgets-ziehen-und-einrasten.md) (Ziehen).

## Kontext

Die Übersicht bekommt ihre ersten Statistiken: «Fakturierter Umsatz» und «Umsatz nach Kunde». Das
Projekt hatte noch kein Diagramm und will keine neue Abhängigkeit. Mit #178 folgen Balken für offene
Posten nach Alter und Stunden je Woche, verrechenbar und übrige gestapelt; der Baustein soll das
tragen.

## Entscheidung

### 1. `BarChart` zeichnet Balken je Periode und weiss nicht, was sie bedeuten

`components/BarChart.tsx` bekommt Perioden mit Werten, deren Namen und zwei Funktionen, die Zahlen
schreiben. Jede Periode hat einen oder zwei Werte, die aufeinander stehen; was unter null liegt, hängt
unter der Linie. Dazu kommen auf Wunsch ein Vergleichswert, eine Bemerkung und «noch nicht zu Ende».

Die Geometrie rechnet `lib/chart.ts` ohne React: runde Werte der Skala, Höhe jedes Stücks, welche
Namen unter der Achse Platz haben. Die Balken beginnen immer bei null. Ein Wert, der nicht null ist,
ist mindestens 0.125rem hoch, damit ihn niemand für null hält, und der Vergleich bleibt so weit über der
Nulllinie, dass er auch einen so kleinen Balken nicht verdeckt.

Der Baustein füllt seinen Kasten und misst ihn (`useElementSize`). Unter 16rem Breite lässt er die
Beschriftung der Skala weg, vor den Namen der Perioden lässt er jeden zweiten weg; der letzte steht
immer da.

### 2. Der Vergleich ist ein Strich, das Unfertige eine Schraffur

| | Form | Farbe |
|---|---|---|
| Wert | Balken, aussen gerundet | `chart-1`, zweite Reihe `chart-2` |
| Vergleich (Vorjahr) | waagrechter Strich über der Breite des Balkens | `chart-comparison`, neutral |
| laufende Periode | schraffierter Balken | dieselbe wie der Wert |

Nichts hängt an der Farbe allein. Der Strich trägt einen Rand in der Farbe der Karte, sonst ginge er
im Balken unter: Balken und Strich sind gleich hell. Die Farben sind Tokens, hell und dunkel einzeln
gewählt und gegen die Karte geprüft (Kontrast mindestens 3:1, unterscheidbar bei Farbenblindheit).
Text trägt immer Textfarben.

**Auf und ab werden nicht als gut und schlecht gefärbt.** Pfeil und Vorzeichen sagen die Richtung;
Rot nennte einen Monat schlecht, in dem die Rechnungen nur später hinausgehen.

### 3. Der genaue Betrag ist auf drei Wegen da

- **Zeiger oder Finger** irgendwo über der Periode, nicht nur auf dem Balken. Ein Finger kann nicht
  verweilen: was er öffnet, bleibt, bis er anderswo tippt oder scrollt.
- **Tastatur:** das Diagramm ist ein Halt für Tab, darin gehen Pfeiltasten, Pos1 und Ende von Periode
  zu Periode, und jede wird angesagt. Esc schliesst nur den Kasten.
- **Screenreader:** dieselben Zahlen als Tabelle. Sie steht auch da, solange das Diagramm nichts zu
  zeichnen hat. Das Bild selbst ist für ihn verborgen.

Der Kasten mit den Zahlen hängt an `document.body`, damit kein Widget ihn abschneidet, und steht neben
der Periode (`lib/besidePlacement.ts`, bisher die Rechnung des Widget-Menüs).

### 4. Ein Widget zeigt, was in seine Grösse passt

Die Zahl steht immer da, das Diagramm kommt dazu (`statisticForm`):

| Grösse | «Fakturierter Umsatz» |
|---|---|
| vier und mehr Zeilen | Zahl oben, Diagramm darunter |
| zwei oder drei Zeilen, ab sechs Spalten | Zahl links, Diagramm rechts, sofern die Karte 31rem breit ist |
| sonst | die Zahl mit dem Vergleich |

Neben der Zahl entscheidet die gemessene Breite, nicht nur die Zahl der Spalten: sechs Spalten sind bei
1024 px halb so breit wie bei 1800.

«Umsatz nach Kunde» zeigt so viele Kunden, wie passen, höchstens zehn, dann die übrigen zusammen und
das Total. **Er fragt genau so viele an**, weil der Server die übrigen addiert. Beim Ziehen bleibt
stehen, was dasteht; die Zeile der übrigen verschwindet, bis sie wieder zu den Zeilen passt.

| | Anfang | kleinste | grösste |
|---|---|---|---|
| Fakturierter Umsatz | 6 × 4 | 4 × 2 | 12 × 8 |
| Umsatz nach Kunde | 6 × 4 | 4 × 3 | 12 × 6 |

Vier Spalten sind das Minimum, weil ein zehnstelliger Betrag bei 1024 px in drei keinen Platz hat.
Unter 1024 px steht eine Statistik über die ganze Breite; wo am grossen Bildschirm ein Diagramm liegt,
steht es dort unter der Zahl.

### 5. Beide sagen, was sie zählen

Der Titel heisst «Fakturierter Umsatz», nicht «Umsatz», und der Hinweis daneben sagt, dass es nicht der
Ertrag der Erfolgsrechnung ist. Unter der Zahl steht der Zeitraum, beim Vorjahr der Tag, bis zu dem
verglichen wird.

Hat ein Mandant die Buchführungswährung gewechselt, steht oben rechts ein Umschalter; gezeigt wird eine
Währung, zuerst die heutige. Alle anderen sehen ihn nie. Die Wahl wird nicht gespeichert.

### 6. Eine dritte Art von Widget, nicht im Standard

`kind: 'statistic'` im Katalog: im Dialog «Widget hinzufügen» eine eigene Gruppe, im Standard nicht
enthalten. Schlüssel `invoicedRevenue` und `revenueByCustomer`, Recht `INVOICE_READ`. Der Name eines
Kunden ist nur mit `PARTNER_READ` ein Link.

**Die Zahlen werden bei jedem Öffnen der Übersicht neu gefragt** (`staleTime: 0`). Zu viele Masken
stellen Rechnungen und Gutschriften aus oder stornieren sie, als dass jede daran denken könnte.

## Begründung

Ein Balkendiagramm sind zweihundert Zeilen Rechnung. Was eine Bibliothek nicht mitbrächte, ist der
grössere Teil der Arbeit: Tokens, Tastatur, Ansage, Tabelle, die Formen je Grösse.

Der Strich für das Vorjahr lässt jedem Monat einen Balken in voller Breite. Zwei Balken nebeneinander
wären bei vierundzwanzig Balken in einer halben Bildschirmbreite je sieben Pixel dünn, und #178 braucht
den Platz für die zweite Reihe.

## Verworfene Alternativen

- **Eine Bibliothek** (Recharts, visx, Chart.js). Neue Abhängigkeit für eine Form von Diagramm; Chart.js
  zeichnet auf ein Canvas, das weder Tokens noch Screenreader kennt.
- **Das Vorjahr als zweiter Balken** oder als blasser Balken dahinter. Zu dünn, oder zu schwach im
  Kontrast.
- **Das Vorjahr als Linie über alle Monate.** Sie verbände Monate, die nichts miteinander zu tun haben,
  und liefe durch die Balken.
- **Jeder Balken ein Halt für Tab.** Zwölf Halte je Widget auf dem Weg durch die Übersicht.
- **Die Skala bis zum nächsten runden Wert verlängern.** Sieht ruhiger aus, nimmt den Balken in einem
  kleinen Widget aber bis zu einem Drittel der Höhe.
- **Beide Währungen untereinander.** Für einen seltenen Fall bräuchte jedes Widget die doppelte Höhe.
- **Die Balken beim Erscheinen wachsen lassen.** Während des Ziehens zeichnet sich das Widget bei jedem
  Schritt neu und zappelte.

## Konsequenzen

- #178 nimmt `BarChart` mit zwei Reihen für die Stunden und einer für die offenen Posten. Eine dritte
  Reihe braucht eine dritte geprüfte Farbe.
- Wer die Masse von «Umsatz nach Kunde» ändert, ändert sie auch in `rankedCustomersThatFit`, wie bei den
  Listen.
- Eine Skala mit Nachkommastellen unter einem Rappen gibt es nicht; für Anteile bräuchte `formatTick`
  eine eigene Schreibweise.

## Abweichungen vom Issue

- **«So viele Zeilen wie passen» fragt beim Vergrössern neu.** Die zehn Kunden einmal zu laden und
  weniger zu zeigen hiesse, die übrigen im Browser zu addieren (Backend-ADR-0202).

## Offen

Geprüft in Chrome mit Maus, Tastatur und emuliertem Finger. Nicht geprüft sind ein echter Screenreader,
ein echtes Tablet, Safari und Firefox.
