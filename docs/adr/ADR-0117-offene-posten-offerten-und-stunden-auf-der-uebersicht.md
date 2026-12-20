# ADR-0117 — Offene Posten, Offerten und Stunden auf der Übersicht

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#178 («Dashboard (4/4)») um, auf dem
  Backend-ADR-0203. Baut auf
  [ADR-0115](ADR-0115-diagramm-baustein-und-statistik-widgets.md) auf und löst daraus einen Satz ab:
  die offenen Posten nehmen nicht `BarChart`.

## Kontext

Die Übersicht bekommt ihre letzten drei Statistiken. ADR-0115 hat Rahmen, Diagramm und die Form je
Grösse festgelegt. Offen blieb, was diese drei anders macht:

- Offene Posten haben **fünf feste Stufen** statt Perioden, und **mehrere Währungen** sind dort der
  Normalfall: sie stehen in der Währung der Rechnung.
- Bei den Offerten gehört neben jede Quote, aus wie vielen sie stammt.
- Stunden sagen etwas über Menschen. Sie dürfen nicht wie eine Kontrolle aussehen.

## Entscheidung

### 1. Drei Widgets im Katalog, keines im Standard

| | Offene Posten | Offene Offerten | Geleistete Stunden |
|---|---|---|---|
| Schlüssel | `openItems` | `offerStatistics` | `workedHours` |
| Recht | `INVOICE_READ` | `OFFER_READ` | `TIME_READ`, Modul Zeiterfassung |
| klein | offenes Total, davon überfällig | offene Summe, davon abgelaufen | laufende Woche, verrechenbar und nicht |
| gross | fünf Stufen als Balken | Erfolgsquote, angenommen und abgelehnt je Monat | zwölf Wochen |
| Anfang | 6 × 4 | 6 × 4 | 6 × 4 |
| kleinste | 4 × 2 | 4 × 2 | 4 × 2 |
| grösste | 12 × 6 | 12 × 8 | 12 × 8 |
| führt nach | `/offene-posten` | `/offerten` | `/zeiten-auswertung`, dieselben zwölf Wochen |

«Offene Offerten» und nicht «Offerten»: so heisst schon die Kachel mit den Entwürfen, und ihr Schlüssel
`offers` ist vergeben.

### 2. Die offenen Posten sind eine Tabelle mit Balken, kein `BarChart`

Jede Stufe ist eine Zeile: Name, liegender Balken, Betrag. Damit steht **jeder genaue Betrag schon da**,
und es braucht weder Kasten noch Pfeiltasten. Was man sieht und was der Screenreader liest, ist dieselbe
Tabelle.

- **Eine Farbe für alle fünf.** Die Reihenfolge ist die Skala, und der Name sagt die Stufe. Fünf Töne
  oder eine Ampel hiessen «alt ist schlimm», und der blasseste Ton wäre kaum zu sehen.
- **Überzahltes** steht unter einem Strich als eigene Zeile «Überzahlt · im Total abgezogen · -120.00».
  So ergibt die Spalte der Beträge genau die Zahl darüber.
- Unter 16rem Breite steht der Balken unter seiner Zeile statt daneben.

### 3. Mehrere Belegwährungen stehen untereinander

Anders als bei der Buchführungswährung (ADR-0115, Punkt 5) gibt es hier **keinen Umschalter**: eine
ausgeblendete Währung wäre ein überfälliger Betrag, den niemand sieht. Addiert wird nie.

`currenciesThatFit` teilt den Platz: so viele Währungen wie möglich mit ihren Balken, die anderen mit
Total und Überfälligem. **Was keinen Platz hat, wird genannt** («Weitere: GBP, SEK»), nie still
weggelassen. Die Balken messen sich an der grössten Stufe ihrer eigenen Währung.

### 4. Die Erfolgsquote steht nie allein

«Erfolgsquote 73.9 %» und darunter «17 von 23 entschiedenen». Ohne entschiedene Offerte steht «Keine
Erfolgsquote: noch nichts entschieden» und nicht 0 %. Die grosse Zahl des Widgets ist die offene Summe,
nicht die Quote. Wo nur für die Zahl Platz ist, fehlt die Quote ganz: ohne die Anzahl dahinter soll sie
nicht dastehen.

### 5. Stunden ohne Urteil

- **Immer alle zusammen, nie je Person.**
- Kein Ziel, kein Durchschnitt, kein Vergleich mit der Vorwoche, keine Farbe für viel oder wenig. Das ist
  Leistungserfassung, keine Kontrolle der Arbeitszeit (Backend ADR-0159, ADR-0171; ArGV 3 Art. 26).
- Eine Woche ohne Zeit steht mit 0:00 da. Der Server lässt sie weg, `workedWeeks` setzt sie ein.
- Die Woche ist die nach ISO 8601 und zählt im Jahr, in dem ihr Donnerstag liegt: nach KW 53 kommt KW 1.
- Die laufende Woche ist schraffiert, und unter der Zahl stehen ihre Tage.

### 6. Die ganze Karte führt zur Liste dahinter

Ein Link ist nur der Titel; seine Fläche liegt unter der ganzen Karte. Darüber liegen der Hinweis, das
Diagramm und der Umschalter der Währung, weil sie selbst auf den Zeiger antworten. Die Tabelle der
offenen Posten lässt ihn durch. Im Anpassen ist alles stumm (ADR-0113).

Offene Posten und Offerten lassen sich nicht über die Adresse filtern, darum führt der Link zur ganzen
Liste und nicht zu den überfälligen.

### 7. Gemeinsame Teile, auch für die zwei älteren

| | |
|---|---|
| `StatisticCard` | Titel, Hinweis, Link, «lädt», «liess sich nicht laden», nichts zu zählen |
| `CurrencyStatisticCard` | dasselbe mit Umschalter der Buchführungswährung |
| `FigureWithChart`, `MainFigure`, `ChartBox` | Zahl und Diagramm in der Form je Grösse |

`BarChart` bekommt `unit`, die kleinste Einheit seiner Werte: 1 für Offerten, damit keine Linie bei einer
halben steht, und 0.25 für Stunden, damit die Skala auf Viertelstunden bleibt.

## Begründung

Stehende Balken verlangten die Namen der Stufen unter der Achse. «Über 90 Tage» fünfmal nebeneinander
geht bei 1024 px in sechs Spalten nicht auf, und der Betrag stünde nur im Kasten. Liegend haben Name,
Balken und ein neunstelliger Betrag in einer Zeile Platz.

Zwei Währungen mit je fünf Balken brauchen genau die Anfangsgrösse 6 × 4. Der Fall, der vorkommt, geht
damit ohne Zutun auf.

## Verworfene Alternativen

- **`BarChart` auch für die offenen Posten**, wie in ADR-0115 vorgesehen. Siehe Begründung.
- **Ein Umschalter für die Belegwährung.** Versteckt, was überfällig ist.
- **Die Währungen umrechnen und addieren.** Der Kurs von heute ergäbe eine Zahl, die in keiner Liste
  steht.
- **Die Quote als grosse Zahl.** «100 %» aus einer einzigen Offerte stünde gross da.
- **Abgelaufene Offerten als dritte Reihe im Diagramm.** Sie sind nicht entschieden und haben keinen
  Monat.
- **Eine Linie für das Tagesziel oder den Durchschnitt der Stunden.** Läse sich als Sollzeit.
- **Auch das Diagramm als Link.** Ein Finger öffnet dort den Kasten mit den genauen Zahlen; beides
  zugleich geht nicht.

## Konsequenzen

- Wer das Aussehen der offenen Posten ändert, ändert auch die Masse in `currenciesThatFit`, wie bei der
  Rangliste der Kunden.
- `chart-2` steht für «abgelehnt» und «nicht verrechenbar». Das ist die zweite Reihe, kein Urteil.
- Kann die Liste der offenen Posten einmal über die Adresse gefiltert werden, führt das Widget besser
  gleich zu den überfälligen.
- Die Offertenliste zeigt unter «Offen» mehr Zeilen, als das Widget zählt (Backend ADR-0203).

## Abweichungen vom Issue

- Das Widget heisst «Offene Offerten» statt «Offerten».
- Verlangt waren dieselben Bausteine wie bei den ersten zwei Statistiken. Rahmen, Formen und `BarChart`
  sind es; die Stufen der offenen Posten zeichnet eine Tabelle (Punkt 2).

## Offen

Geprüft in Chrome mit Maus, Tastatur und emuliertem Finger, hell und dunkel, von 320 bis 1440 px. Nicht
geprüft sind ein echter Screenreader, ein echtes Tablet, Safari und Firefox.
