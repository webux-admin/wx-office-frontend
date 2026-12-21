# ADR-0123 — Statistik: Ranglisten «Kunden» und «Produkte»

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#184 («Statistik (3/4)») um, auf dem
  Backend-ADR-0209. Baut auf
  [ADR-0121](ADR-0121-statistik-bildschirm-zeitraumwaehler-und-verkaufsuebersicht.md) (Bildschirm,
  Zeitraumwähler, Register als Links) und
  [ADR-0122](ADR-0122-statistik-register-rechnungen-nach-zustand.md) (Liste in der Adresse,
  Kundenfilter des Registers «Rechnungen») auf. Der Export von #185 nimmt beide Listen.

## Kontext

Die Verkaufsübersicht sagt, wie viel fakturiert wurde, das Register «Rechnungen», was davon bezahlt
ist. Mit wem und womit der Umsatz gemacht wurde, sagt noch nichts. Das Backend gibt dafür zwei
Endpunkte (Backend ADR-0209): `GET /statistics/customers` und `GET /statistics/products`, je mit dem
Zeitraum und seinem Vergleich, dem Total je Buchführungswährung, einer Seite der Rangliste in einer
Währung, und bei den Produkten den Zeilen, die zu keinem Produkt gehören.

Offen war auf dieser Seite:

- wo die zwei Register stehen und was sie mit den anderen teilen,
- wo Suche, Seite, Sortierung und Währung gehalten werden,
- wie ein Anteil dasteht — bei 0 %, bei 100 %, bei einer negativen Zeile und ohne Total,
- wo die Zeilen ohne Produkt und das Total stehen, wenn die Liste Seiten hat,
- und wohin ein Klick führt, wenn eine Zeile zwei Ziele hat.

## Entscheidung

### 1. Zwei Register mit eigener Adresse, ein gemeinsamer Rahmen

| Register | Adresse | Inhalt |
|---|---|---|
| «Kunden» | `/statistik/kunden` (`STATISTICS_CUSTOMERS_PATH`) | `pages/statistics/CustomersRegister.tsx` |
| «Produkte» | `/statistik/produkte` (`STATISTICS_PRODUCTS_PATH`) | `pages/statistics/ProductsRegister.tsx` |

Modul und Rechte wie der Bildschirm: `STATISTICS`, `REPORT_VIEW` **und** `INVOICE_READ`. Die Register
stehen nach «Übersicht» und «Rechnungen» (`statisticsRegisters`), und ihre Links tragen wie bisher
**nur den Zeitraum** weiter — ein Suchbegriff für Kunden sagt den Produkten nichts.

Was beide gleich brauchen, steht in `pages/statistics/RankingParts.tsx`:

| Baustein | Aufgabe |
|---|---|
| `RankingFrame` | Zeitraumwähler, die Zustände ohne Rangliste (Zeitraum unvollständig, Eingabe prüfen, Fehler, Laden, noch nie fakturiert) und der Umschalter der Buchführungswährung |
| `ShareCell` | der Anteil als Balken und Zahl |
| `ChangeCell` | die Abweichung in einer Zelle |
| `RankingSummary` | die Abschlusszeilen unter der Liste |

Die Abweichung zeichnet `ChangeMark`, herausgezogen aus `ComparedTile`: Pfeil, Vorzeichen und ein
Wort für den Screenreader, Prozent nur, wo der Server eine schickt. Kachel und Tabellenzelle zeigen
sie damit gleich, und es gibt eine Stelle dafür.

### 2. Suche, Seite, Sortierung und Währung stehen in der Adresse

| Parameter | Werte | Vorgabe (weggelassen) |
|---|---|---|
| `suche` | Text, höchstens 100 Zeichen | keine Suche |
| `seite` | ab 1 | 1 |
| `sortierung` Kunden | `umsatz`, `name`, `rechnungen`, `abweichung`, je mit `-auf` oder `-ab` | `umsatz-ab` |
| `sortierung` Produkte | `umsatz`, `name`, `nummer`, `menge`, `abweichung`, je mit `-auf` oder `-ab` | `umsatz-ab` |
| `waehrung` | drei Buchstaben | die erste der Antwort |

`useRankingStatisticsAddress(kind)` liest und schreibt sie zusammen mit dem Zeitraum
(`rankingChoiceOf`, `rankingSearchOf` in `lib/statistics.ts`), wie das Register «Rechnungen» seine
Liste hält (ADR-0122). Gelesen wird nachsichtig: ein unbekanntes Wort, ein Sortierwort des anderen
Registers, eine Seite unter 1 oder eine Währung, die keine drei Buchstaben hat, heisst «nichts
gewählt» — eine von Hand getippte Adresse endet nie in einer Abweisung des Servers. Ein Suchbegriff
wird beschnitten und bei 100 Zeichen gekappt, wo der Server ihn abweisen würde.

**Jede Änderung ausser dem Blättern geht auf die erste Seite zurück.** Der Suchbegriff geht mit
200 ms Verzögerung in die Adresse (`useRankingSearch` über `useQuickSearch`), nicht mit jedem
Tastendruck; die Zeilen der vorigen Frage bleiben abgeblendet stehen, bis die Antwort da ist
(`keepPreviousData`, `aria-busy`). Das Feld führt, aber es folgt der Adresse, wo sie sich ohne das
Feld ändert — der Link des Registers lässt den Begriff zurück —: es zeigt nie einen Begriff, nach dem
die Zeilen nicht eingegrenzt sind, und schreibt ihn nicht zurück.

### 3. Die Rangliste rechnet nichts

Umsatz, Vergleich, Abweichung, Anteil, Menge, Durchschnittspreis und Total kommen vom Server. Der
Browser sortiert nicht, sucht nicht, blättert nicht und addiert keine Zeile. Sortierbar sind nur die
Spalten, die der Endpunkt sortiert; «Anteil» und «Vergleich» tragen darum keinen Sortierknopf.

| Register | Spalten |
|---|---|
| Kunden | Kunde (Name, Nummer) · Umsatz · Anteil · Vergleich · Abweichung · Rechnungen |
| Produkte | Produkt · Nummer · Menge · Ø Preis · Umsatz · Anteil · Vergleich · Abweichung |

Die Währung steht einmal in der Spaltenüberschrift («Umsatz CHF»): die Liste hält eine Währung.
«Vergleich» und «Abweichung» gibt es nur, wenn die Antwort einen Vergleichszeitraum nennt
(`isRangeCompared`). Menge steht mit ihrer Einheit («17.5 Std.»); ein Produkt, das im Zeitraum in
zwei Einheiten verkauft wurde, hat vom Server weder Menge noch Durchschnittspreis und zeigt einen
Strich — keine Summe über Stück und Stunden.

### 4. Der Anteil: Balken fürs Auge, Zahl zum Lesen

`ShareCell` zeichnet eine Spur fester Breite und darin einen Balken, so lang wie der Anteil
(`shareBarWidth`), daneben die Zahl mit einer Nachkommastelle (`shareText`).

| Anteil | Balken | Zahl |
|---|---|---|
| 0 % | keiner, die Spur bleibt | «0.0 %» |
| dazwischen | so breit wie der Anteil | «72.1 %» |
| 100 % | die ganze Spur | «100.0 %» |
| über 100 % | die ganze Spur, nicht mehr | «104.2 %» |
| unter 0 % | keiner | «-4.2 %» |
| keiner (Total nicht über 0.00) | keiner | «-» |

Der Balken ist Dekoration (`aria-hidden`); gelesen wird die Zahl. Eine negative Zeile — ein Kunde,
dem mehr gutgeschrieben als fakturiert wurde — trägt ihr Minus in Umsatz und Anteil und keinen
Balken: ein Balken nach links würde eine Achse verlangen, die die Liste sonst nicht braucht. Wo der
Server keinen Anteil schickt, steht ein Strich und **kein «0 %»**.

### 5. Total und Zeilen ohne Produkt stehen unter der Liste, in einer eigenen Tabelle

`RankingSummary` ist eine zweite Tabelle unter der Rangliste, mit denselben Zahlenspalten
(Umsatz · Anteil · Vergleich · Abweichung).

- **Kunden:** eine Zeile «Total aller Kunden». Mit einem Suchbegriff heisst sie «Total aller Kunden,
  auch der nicht gefundenen» — das Total bleibt das der Übersicht, und das soll dastehen.
- **Produkte:** unter dem Titel «Ohne Produkt» die Zeilen, die der Server unter `withoutProduct`
  nennt, und zuletzt «Total: alle Produkte und was kein Produkt hat».

| `kind` | Bezeichnung |
|---|---|
| `FREE_POSITIONS` | Freie Positionen |
| `MODULE_POSITIONS` | Abo- und Zeitpositionen |
| `ADVANCE_DEDUCTIONS` | Verrechnete Akontorechnungen |
| `DISCOUNT_AND_ROUNDING` | Belegrabatt und Rundung |

Jede dieser Zeilen trägt einen `Tooltip`, der sagt, was sie enthält (`WITHOUT_PRODUCT_HINTS`); der
von «Belegrabatt und Rundung»: je Beleg sein Nettototal abzüglich der Summe seiner Positionen — der
Rabatt auf dem ganzen Beleg und der Rappen, den das Umrechnen einer Fremdwährung verschiebt, auf kein
Produkt verteilt. Der Text steht auch für den Screenreader da (`aria-describedby`). Die Zeilen sind
**kein Link und keine klickbare Zeile** und auf jeder Seite und bei jeder Suche dieselben. Ihren
Anteil am Total zeigen sie wie ein Produkt, mit Balken und Zahl; das Total selbst zeigt keinen.

Eine eigene Tabelle und nicht der Fuss der Rangliste, weil `DataTable` ohne Zeilen nur den
Leerzustand zeigt: ein Mandant, der nur Abo- und Zeitpositionen fakturiert, oder eine Suche ohne
Treffer hätte sonst weder die Zeilen ohne Produkt noch das Total vor sich.

Unter beiden Listen steht in einem Satz, was «fakturierter Umsatz» heisst (der Text des Widgets,
`REVENUE_EXPLANATION`), dass das Total der Umsatz des Registers «Übersicht» ist, und bei den
Produkten, dass ihr Umsatz vor dem Rabatt auf dem ganzen Beleg steht.

### 6. Wohin ein Klick führt

| Wo | Ziel | Bedingung |
|---|---|---|
| Kunden: Zeile | Register «Rechnungen» mit `kunde=<partnerId>`, demselben Zeitraum und der Währung der Liste (`invoicesOfCustomerPath`) | immer |
| Kunden: Zahl der Rechnungen | dasselbe Ziel, als Link mit ausgeschriebenem Namen («7 Rechnungen an … im Zeitraum ansehen») | immer |
| Kunden: Name | `/kunden/{id}` | `PARTNER_READ` |
| Produkte: Zeile und Name | `/produkte/{id}` | `PRODUCT_READ` |
| Zeilen ohne Produkt, Total | nirgends | — |

Die Zeile ist für die Maus, der Link in der Zeile für die Tastatur: eine klickbare Zeile allein
erreicht niemand mit Tab. Ohne das Recht ist ein Name ein Name, und eine Produktzeile führt
nirgends hin. Kunde und Produkt bekommen das Register samt Adresse als Herkunft (`originState`),
damit «Zurück» in dieselbe Rangliste führt. Der Sprung ins Register «Rechnungen» nimmt Suche, Seite
und Sortierung der Rangliste nicht mit — sie sagen der Rechnungsliste nichts.

### 7. Mehrere Buchführungswährungen: ein Umschalter, nie eine gemischte Rangliste

Der Server nennt das Total jeder Währung und listet eine. Bei mehr als einer Währung steht der
Umschalter «Buchführungswährung» über der Liste; die Wahl geht als `waehrung` in die Adresse und an
den Server. Eine Währung aus einem Link, in der der Mandant nichts fakturiert hat, listet der Server
leer: dann steht der Umschalter auch bei nur einer Währung da — der Weg zurück zu der mit Umsatz.

### 8. Laden, leer, Fehler

| Zustand | Was dasteht |
|---|---|
| erste Antwort unterwegs | «Kunden werden geladen» / «Produkte werden geladen» |
| nächste Antwort unterwegs | die Zeilen der vorigen Frage, abgeblendet, `aria-busy` |
| Zeitraum unvollständig | «Zeitraum unvollständig», keine Anfrage |
| Abweisung an einem Feld des Zeitraums | die Meldung am Feld, daneben «Eingabe prüfen» |
| andere Abweisung, Fehler des Servers | die Meldung des Servers (`ErrorNotice`), keine leere Liste |
| noch nie fakturiert | «Noch keine Rechnung ausgestellt» |
| im Zeitraum nichts | «Im Zeitraum wurde nichts fakturiert», das Total 0.00 darunter |
| Suche ohne Treffer | «Kein Kunde gefunden» / «Kein Produkt gefunden» mit dem Begriff; Total und Zeilen ohne Produkt bleiben |
| Umsatz, aber kein Produkt | «Kein Umsatz mit Produkten», die Zeilen ohne Produkt darunter |

## Begründung

- **Die Summe muss stimmen, und zwar sichtbar.** Das Backend garantiert, dass Rangliste und Zeilen
  ohne Produkt auf den Rappen den Umsatz der Übersicht ergeben. Das nützt nur, wenn das Total und
  jede Zeile ohne Produkt auf jeder Seite und bei jeder Suche dastehen — darum die eigene Tabelle.
- **Nichts im Browser rechnen** hält die Zahl an einer Stelle. Ein Total aus den Zeilen der Seite
  wäre das Total der Seite, und ein Anteil aus dem Browser hätte seine eigene Rundung.
- **Die Adresse trägt die Frage**, wie im Register «Rechnungen»: ein Link reicht eine gefilterte,
  sortierte Rangliste weiter, und «Zurück» aus dem Kunden führt in dieselbe.
- **Nie Farbe allein:** die Abweichung ist Pfeil, Vorzeichen und Wort, der Anteil eine Zahl neben dem
  Balken, die negative Zeile trägt ihr Minus.

## Verworfene Alternativen

- **Die Zeilen ohne Produkt in der Rangliste, nach Umsatz einsortiert.** Verworfen: sie sind keine
  Produkte, stünden bei jeder Sortierung woanders und bei jeder Suche gar nicht, und die Summe ginge
  auf einer anderen Seite verloren. Das Backend führt sie aus demselben Grund getrennt.
- **Total und Zeilen ohne Produkt im Fuss der `DataTable`.** Verworfen: ohne Zeilen zeigt sie nur
  den Leerzustand (siehe 5). `DataTable` dafür zu ändern, träfe jede Liste der Anwendung.
- **Ein Kreisdiagramm der Anteile.** Verworfen: bei fünfzig Kunden unlesbar, mit negativen Zeilen
  nicht zeichenbar, und der Balken in der Zeile sagt dasselbe dort, wo die Zahl steht. Keine neue
  Bibliothek.
- **Der Balken bezogen auf die grösste Zeile statt auf das Total.** Verworfen: er hiesse «Anteil»
  und zeigte keinen; auf Seite zwei wäre der längste Balken ein anderer.
- **Ein negativer Balken nach links.** Verworfen (siehe 4).
- **Klick auf die Kundenzeile öffnet den Kunden.** Verworfen: das Issue verlangt den Sprung ins
  Register «Rechnungen», und die Frage hinter einer Rangliste ist «welche Rechnungen sind das?». Der
  Name führt zum Kunden.
- **Die Währung des Kunden beim Sprung weglassen.** Verworfen: das Register «Rechnungen» zählt je
  **Belegwährung**, die Rangliste je Buchführungswährung; ohne `waehrung` stünde zuerst der erste
  Block da. Mit ihr steht der Block der Währung da, wenn der Kunde in ihr fakturiert wurde, sonst
  der erste (ADR-0122, Entscheidung 6). Ganz deckungsgleich sind die zwei Zahlen nicht — siehe
  «Offen».
- **Getrennte Bezeichnungen «Abo-Positionen» und «Zeitpositionen».** Nicht möglich: das Backend
  nennt beide als `MODULE_POSITIONS`, weil `document` die Module nicht kennt (Backend ADR-0209).
- **Suche im Browser über die geladene Seite.** Verworfen: sie fände nur, was auf der Seite steht.

## Konsequenzen

- Neu: `CustomersRegister`, `ProductsRegister`, `RankingParts` und `rankingTesting` (nur für Tests)
  unter `pages/statistics/`; `useRankingStatisticsAddress` und `useRankingSearch`; in `lib/statistics.ts` die Pfade, die
  Adress- und Abfragefunktionen der Ranglisten, `shareText`, `shareBarWidth`, `quantityText`,
  `isRangeCompared`, `rankingTotalOf` und die Bezeichnungen und Erklärungen der Zeilen ohne Produkt;
  in `lib/types.ts` die Antworttypen.
- Geändert: `statisticsRegisters` nennt vier Register; `sortOf`/`sortParamOf` nehmen die Wörter des
  Registers; `ComparedTile` zeichnet die Abweichung über `ChangeMark`; `StatisticsPage` kennt
  `customers` und `products`; zwei Routen in `App.tsx`.
- Unverändert: `pages/dashboard/catalogue.tsx`, `AddWidgetDialog.tsx`, `Dashboard.tsx`,
  `CountTile.tsx`, `DataTable`. Keine neue Bibliothek.
- Ein neuer `kind` des Servers bräuchte eine Bezeichnung in `WITHOUT_PRODUCT_LABELS`; der Typ
  `RevenueWithoutProductKind` erzwingt sie beim Übersetzen.
- Der Export von #185 kann Suche, Sortierung und Währung aus derselben Adresse lesen
  (`rankingChoiceOf`).

## Abweichungen vom Issue

- **«Ein Klick auf ein Produkt führt auf das Produkt»** gilt für Zeile und Name, beide nur mit
  `PRODUCT_READ`. Ohne das Recht führt die Zeile nirgends hin, statt auf eine Maske, die abweist.
- **Abo- und Zeitpositionen stehen in einer Zeile**, nicht in zweien (Backend ADR-0209).
- Die Zahl der Rechnungen ist zusätzlich ein Link ins Register «Rechnungen» — der Weg für die
  Tastatur, im Issue nicht verlangt.

## Offen

- **Rangliste und Register «Rechnungen» zählen nicht dasselbe.** Die Rangliste zeigt Umsatz ohne
  MWST in der Buchführungswährung, Gutschriften abgezogen; das Register «Rechnungen» zeigt
  Rechnungsbeträge inkl. MWST in der Belegwährung. Nach dem Sprung steht darum eine andere Zahl da
  als in der Zeile. Beide Bildschirme sagen, was sie zählen; ein Satz am Sprungziel, der den
  Unterschied nennt, fehlt.
- **Im Browser angesehen wurde das Register nicht.** Geprüft ist es mit den Tests in jsdom; Breiten,
  Umbruch auf schmalem Bildschirm und der Balken im dunklen Schema sind nicht in einem echten
  Browser kontrolliert.
- Kein E2E-Test für die zwei Register.
- Der Export beider Listen folgt mit #185.
