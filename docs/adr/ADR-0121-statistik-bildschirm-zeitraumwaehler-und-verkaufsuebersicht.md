# ADR-0121 — Statistik: Bildschirm, Zeitraumwähler und Verkaufsübersicht

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#182 («Statistik (1/4)») um, auf dem
  Backend-ADR-0207. Baut auf [ADR-0115](ADR-0115-diagramm-baustein-und-statistik-widgets.md) auf
  (`BarChart`, der Satz zum fakturierten Umsatz). Die Register von #183 und #184 und der Export von
  #185 setzen auf den Zeitraumwähler dieses ADR.

## Kontext

Die Übersicht zeigt den fakturierten Umsatz als Widget: das Jahr bis heute neben dem Vorjahr, fest.
Wer wissen will, wie das letzte Quartal neben dem davor stand, hat keinen Bildschirm dafür. Das Backend
bekommt dafür das schaltbare Modul `statistics` mit einem Endpunkt, der Zeitraum, Vergleich und
Einteilung selbst auflöst (Backend ADR-0207).

Offen war auf dieser Seite:

- wo der Bildschirm steht, und wer ihn sieht — das Backend verlangt **zwei** Rechte,
- wie der Zeitraum gewählt wird, ohne dass der Browser Daten rechnet,
- wie Vergleich und Abweichung dastehen, ohne ein Urteil in Farbe,
- und was davon die nächsten drei Schritte der Reihe wiederverwenden.

## Entscheidung

### 1. Ein Bildschirm `/statistik` mit Registern, im Menü unter «Übersicht»

| | |
|---|---|
| Menü | «Statistik», Gruppe «Übersicht», gleich unter «Dashboard» |
| Adresse | `/statistik` (`STATISTICS_PATH`) |
| Modul | `STATISTICS` |
| Rechte | `REPORT_VIEW` **und** `INVOICE_READ` |
| Bildschirm | `pages/StatisticsPage.tsx`, die Teile in `pages/statistics/` |

Der Menüeintrag steht über `anyOf` mit **einem** Weg (`STATISTICS_ACCESS`: beide Rechte und das Modul),
weil `permission` am Eintrag nur ein Recht kennt. Der Bildschirm fragt zuerst das Modul und
`REPORT_VIEW` (`RequireTenant`), dann `INVOICE_READ` (`RequirePermission`): ein Mandant ohne das Modul
liest «nicht eingeschaltet» und sucht kein Recht.

Die Register sind Links (`RegisterNav`, `statisticsRegisters`), heute nur «Übersicht». **Jeder Link trägt
die Adresse mit ihrem Zeitraum weiter**, damit ein Wechsel des Registers die Frage behält.

Die Rechtegruppe `REPORT` heisst «Statistik» statt «Auswertungen», und unter beiden Rechten steht, dass
sie nur zusammen mit «Rechnungen: Lesen» etwas öffnen (`PERMISSION_HINTS`).

### 2. Der Zeitraumwähler ist ein eigener Baustein und rechnet kein Datum

`pages/statistics/PeriodChooser.tsx`, darunter `lib/statistics.ts` ohne React.

- **Zeitraum** als Auswahl: Dieser Monat, Letzter Monat, Dieses Quartal, Letztes Quartal, Dieses
  Geschäftsjahr, Letztes Geschäftsjahr, Letzte 12 Monate, Frei. «Frei» öffnet «Von» und «Bis».
- **Vergleichen mit**: Kein Vergleich, Vorperiode, Vorjahr, Frei. «Frei» öffnet «Vergleich von» und
  «Vergleich bis»; das Bis darf leer bleiben, dann ist der Vergleich so lang wie der Zeitraum.
- Darunter stehen **beide Zeiträume ausgeschrieben, mit den Tagen, die der Server nennt**
  (`StatisticsRange`): «01.01.2026 – 20.12.2026, verglichen mit 01.01.2025 – 20.12.2025». Der Browser
  weiss nicht, wann das Geschäftsjahr beginnt und welcher Tag in Zürich heute ist, und er rät es nicht.
- Wer auf «Frei» wechselt, bekommt die Tage vorbelegt, die gerade dastehen. So ändert man ein Feld
  statt zwei.
- Jede Änderung fragt sofort; es gibt keinen Knopf «Anwenden». Fehlt bei «Frei» ein Tag, wird nicht
  gefragt, und das Feld sagt «Einen Tag wählen.».
- Was der Server abweist, steht **an seinem Feld** (`errors` im `ProblemDetail`, Backend ADR-0132):
  `from`, `to`, `compareFrom`, `compareTo`, `period`, `compare`, `groupBy`.
- Die **Einteilung des Verlaufs** (Tag, Woche, Monat, Quartal, Jahr) ist ein freiwilliges Feld des
  Wählers (`grouping`). Ohne Wahl entscheidet der Server, und die Auswahl nennt, was er genommen hat:
  «Automatisch (Monat)». Ein Register ohne Verlauf lässt das Feld weg.

### 3. Die Wahl steht in der Adresse

`useStatisticsAddress` liest und schreibt sie, mit `replace`, wie die Auswertung der Zeiten:

| Parameter | Werte |
|---|---|
| `zeitraum` | `dieser-monat`, `letzter-monat`, `dieses-quartal`, `letztes-quartal`, `dieses-geschaeftsjahr`, `letztes-geschaeftsjahr`, `letzte-12-monate`, `frei` |
| `von`, `bis` | Tag als `2026-03-10`, nur bei `frei` |
| `vergleich` | `kein`, `vorperiode`, `vorjahr`, `frei` |
| `vergleichVon`, `vergleichBis` | Tag, nur bei `frei` |
| `einteilung` | `tag`, `woche`, `monat`, `quartal`, `jahr` |

Was der Vorgabe entspricht — dieses Geschäftsjahr gegen das Vorjahr, Einteilung automatisch —, steht
nicht in der Adresse: der Menüeintrag führt auf `/statistik`. Ein unbekanntes Wort ist keine Wahl. Ein
neuer Zeitraum **setzt die Einteilung auf automatisch zurück**: «Tag» für einen Monat wäre für ein Jahr
mehr, als der Server zeichnet, und ein Klick auf «Dieses Geschäftsjahr» soll nicht mit einer Abweisung
antworten.

### 4. Vier Kacheln, jede mit Vergleich und Abweichung

Umsatz, Anzahl Rechnungen, Durchschnitt je Rechnung, Gutschriften (`ComparedTile`).

- **Die Richtung ist ein Pfeil, ein Vorzeichen und für den Screenreader ein Wort** («Mehr als im
  Vergleich»). Keine Farbe für gut oder schlecht: mehr Gutschriften sind nicht besser, und ein laufender
  Monat ist kein Einbruch (wie ADR-0115).
- Die Abweichung in Prozent steht nur da, wo der Server eine schickt. Gegen 0.00 gibt es keine, dann
  steht der Betrag allein.
- Unter dem Umsatz stehen Total inkl. MWST und die MWST, unter den Gutschriften ihre Anzahl. Der
  Durchschnitt ohne Rechnung heisst «Keine Rechnung», nicht 0.00.
- Darunter der Satz, was «fakturierter Umsatz» heisst — `REVENUE_EXPLANATION` des Widgets, Wort für
  Wort, weil es dieselbe Zahl ist (Backend ADR-0202).

### 5. Der Verlauf ist ein Diagramm und dieselben Zahlen als Tabelle

`SalesTrend`: `BarChart` mit dem Vergleich als Linie über jedem Balken, darunter eine Tabelle mit
Abschnitt, Umsatz und Rechnungen, bei einem Vergleich dazu dessen Abschnitt, Umsatz und Rechnungen.

- Die **Summenzeile sind die Zahlen der Kacheln**, wie der Server sie schickt. Addiert wird hier nichts.
- Der **laufende Abschnitt** ist im Diagramm schraffiert und trägt in der Tabelle «laufend».
- Ein Abschnitt heisst nach seiner Einteilung: «03.11.2026», «KW 48 2026», «November 2026»,
  «4. Quartal 2026», «2026»; daneben stehen seine Tage, weil ein Abschnitt am Rand des Zeitraums
  abgeschnitten sein kann.
- Hat der Vergleich mehr Abschnitte als der Zeitraum, bleibt seine Zeile stehen («Kein Abschnitt» links,
  im Diagramm «Nur Vergleich: …»); hat er weniger, bleibt seine Seite leer.
- Die Tabelle zeigt **keine Abweichung je Abschnitt**: der Server schickt keine, und der Browser rechnet
  keine.

### 6. Mehrere Buchführungswährungen: ein Block je Währung, mit Umschalter

Wie bei den Widgets des Umsatzes (ADR-0115, Punkt 5): nie addiert, `SegmentedControl` über den Kacheln,
bei einer Währung kein Umschalter. Die Wahl der Währung steht nicht in der Adresse.

### 7. Leer ist nicht gleich leer

| Zustand | Was dasteht |
|---|---|
| lädt | «Statistik wird geladen»; bei einer neuen Frage bleiben die alten Zahlen blass stehen |
| nie fakturiert (`currencies` leer) | «Noch keine Rechnung ausgestellt» |
| im Zeitraum und im Vergleich nichts | «Im Zeitraum wurde nichts fakturiert» |
| im Zeitraum nichts, im Vergleich schon | der Satz, und die Kacheln bleiben — das ist die Nachricht |
| bei «Frei» fehlt ein Tag | «Zeitraum unvollständig», keine alten Zahlen |
| Abweisung an einem Feld | die Meldung am Feld, darunter «Eingabe prüfen» |
| anderer Fehler | die Meldung des Servers |

## Begründung

Der Wähler steht **über** den Zahlen und nicht in einem Dialog: Zeitraum und Vergleich sind die Frage,
und die Antwort darunter soll sich lesen lassen, während man sie ändert. Eine Auswahl statt acht Knöpfen,
weil acht Vorgaben und «Frei» auf einem Telefon sonst drei Zeilen füllen.

Die ausgeschriebenen Tage vom Server sind der einzige Weg, auf dem sicher dasteht, was gezählt wurde.
«Dieses Geschäftsjahr» ist bei einem Geschäftsjahr ab Juli etwas anderes als im Kalender, und der
Vergleich eines laufenden Zeitraums endet am selben Tag des Vorjahrs, nicht am Jahresende.

## Verworfene Alternativen

- **Die Zeiträume im Browser rechnen** und nur `from`/`to` schicken. Dann gäbe es zwei Stellen, die
  wissen müssten, was ein Geschäftsjahr und was «heute» ist — und sie wären sich an Silvester uneinig.
- **Die Codes des Backends in der Adresse** (`period=LAST_QUARTER`). Die Adressen dieser Anwendung sind
  deutsch, und ein Code dort wäre ein Versprechen, ihn nie umzubenennen.
- **Ein Knopf «Anwenden».** Die Abfrage ist eine Lesung; ein Knopf mehr bei jeder Änderung bringt nichts.
- **Die Abweichung grün und rot.** Siehe Punkt 4.
- **Abweichung je Abschnitt in der Tabelle.** Der Server schickt sie nicht; sie hier zu rechnen, bräche
  die Regel, dass das Frontend keine Beträge nachrechnet.
- **Die Statistik als weiteres Widget der Übersicht.** Ein Widget hat keinen Platz für einen Zeitraum,
  und der Katalog der Übersicht bleibt, wie er ist.
- **Ein eigenes Recht für den Bildschirm.** Im Backend entschieden: `REPORT_VIEW` und `INVOICE_READ`.
- **Tabs statt Links als Register.** Ein Register soll eine Adresse haben, die man weitergeben kann.

## Konsequenzen

- #183 und #184 setzen `PeriodChooser`, `useStatisticsAddress`, `statisticsRangeQuery` und
  `StatisticsRange` ein und tragen ihr Register in `statisticsRegisters` ein. Ein Register mit eigener
  Adresse braucht dort einen eigenen Pfad.
- Die Worte der Adresse sind von nun an fest: ein gespeicherter Link soll weiter gehen.
- `DATA_EXPORT` trägt schon seinen Hinweis in der Rechtematrix; der Export selbst kommt mit #185.
- Kommt eine neunte Vorgabe im Backend dazu, braucht sie hier einen Namen und ein Wort der Adresse;
  bis dahin fiele die Adresse auf die Vorgabe zurück.

## Abweichungen vom Issue

- Die Einteilung des Verlaufs steht im Zeitraumwähler statt am Diagramm, damit eine Abweisung des
  Servers («mehr als 120 Abschnitte») an ihrem Feld steht.
- Die Tabelle des Verlaufs zeigt Vergleich, aber keine Abweichung je Abschnitt (Punkt 5).

## Offen

Geprüft mit den Tests in jsdom (`npm run check`). **Nicht** geprüft im Browser: hell und dunkel, schmal
und breit, Tastatur und Screenreader — in dieser Sitzung lief kein Dev-Server. Die Bausteine
(`Panel`, `SelectField`, `TextField`, `DataTable`, `BarChart`) sind die der anderen Masken und nehmen
nur Tokens; angesehen hat es noch niemand.
