# ADR-0122 — Statistik: Register «Rechnungen» nach Zustand

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#183 («Statistik (2/4)») um, auf dem
  Backend-ADR-0208. Baut auf
  [ADR-0121](ADR-0121-statistik-bildschirm-zeitraumwaehler-und-verkaufsuebersicht.md) auf
  (Bildschirm, Zeitraumwähler, `ComparedTile`, Register als Links). Die Rangliste «Kunden» von #184
  springt in dieses Register, der Export von #185 nimmt seine Liste.

## Kontext

Die Verkaufsübersicht sagt, was fakturiert wurde. Sie sagt nicht, was davon bezahlt ist. Das Backend
gibt dafür zwei Endpunkte (Backend ADR-0208): `GET /statistics/invoices/summary` mit jeder Zahl neben
ihrem Vergleich, je Belegwährung, und `GET /statistics/invoices` mit der Liste, seitenweise, gefiltert
nach Zustand, Kunde und Währung.

Offen war auf dieser Seite:

- wo das Register steht und was beim Wechsel mitgeht,
- wo Zustandswahl, Seite, Sortierung, Währung und Kunde gehalten werden,
- wie Kacheln und Liste zusammenpassen, wenn ein Mandant in zwei Währungen fakturiert,
- und wie ein Zustand dasteht, ohne dass ihn nur eine Farbe sagt.

## Entscheidung

### 1. Ein zweites Register mit eigener Adresse

| | |
|---|---|
| Register | «Rechnungen», nach «Übersicht» |
| Adresse | `/statistik/rechnungen` (`STATISTICS_INVOICES_PATH`) |
| Modul und Rechte | wie der Bildschirm: `STATISTICS`, `REPORT_VIEW` **und** `INVOICE_READ` |
| Bildschirm | `StatisticsPage` mit `register="invoices"`, der Inhalt in `pages/statistics/InvoicesRegister.tsx` |

Die Register sind Links (`statisticsRegisters`, ADR-0121). **Mit geht nur der Zeitraum mit seinem
Vergleich** — `zeitraum`, `von`, `bis`, `vergleich`, `vergleichVon`, `vergleichBis`. Was ein Register
für sich gewählt hat, bleibt zurück: die Einteilung des Verlaufs sagt der Liste nichts, und Zustand,
Seite oder Währung sagen dem Verlauf nichts. Bisher trug der eine Link den ganzen Suchteil; mit zwei
Registern hätte «Übersicht» sonst `?zustand=offen&seite=3` in der Adresse.

Im Menü bleibt «Statistik» ein Eintrag; er ist auch unter `/statistik/rechnungen` markiert, weil die
Seitenleiste nach dem Pfadanfang vergleicht.

### 2. Alles, was die Liste eingrenzt, steht in der Adresse

| Parameter | Werte | Vorgabe (weggelassen) |
|---|---|---|
| `zustand` | `offen`, `teilbezahlt`, `ueberfaellig`, `bezahlt` | alle |
| `seite` | ab 1 | 1 |
| `sortierung` | `datum`, `nummer`, `kunde`, `betrag`, `offen`, `faellig`, je mit `-auf` oder `-ab` | `datum-ab` |
| `waehrung` | drei Buchstaben | die erste der Antwort |
| `kunde` | Id des Partners | kein Kunde |

`useInvoiceStatisticsAddress` liest und schreibt sie zusammen mit dem Zeitraum
(`invoiceListChoiceOf`, `invoiceSearchOf` in `lib/statistics.ts`). Deutsch wie der Bildschirm und wie
die Parameter von ADR-0121; die Seite zählt in der Adresse ab 1, an den Server geht sie ab 0.

**Jede Änderung ausser dem Blättern geht auf die erste Seite zurück** — Zustand, Sortierung, Währung,
Kunde und Zeitraum. Seite drei der offenen Rechnungen ist nicht Seite drei der überfälligen.

Gelesen wird **nachsichtig**: ein Wort, das der Bildschirm nicht kennt, gilt als nicht gewählt. Eine von
Hand getippte Adresse endet so nie in einer Abweisung des Servers für `state`, `sort` oder `page`.

Jede Änderung ersetzt die Adresse, statt eine neue anzuhängen (ADR-0121): die Zurück-Taste gehört dem
Bildschirm, von dem jemand kam.

### 3. Fünf Kacheln, jede Zahl vom Server

| Kachel | Zahl | Darunter |
|---|---|---|
| Fakturiert | `gross` | Anzahl Rechnungen, mit Vergleich und Abweichung |
| Bezahlt | `settled` | ganz bezahlte Rechnungen mit Vergleich, dazu die teilbezahlten; die drei Arten des Ausgleichs |
| Offen | `open` | Rechnungen mit offenem Betrag; Überzahltes als eigener Satz, wo es welches gibt |
| Überfällig | `overdue` | Anzahl überfälliger Rechnungen |
| Zahlungsdauer im Durchschnitt | `paymentDays.average` in Tagen | Median, Anzahl bezahlter Rechnungen, Anteil bis zur Fälligkeit |

Es ist `ComparedTile` aus ADR-0121, unverändert: Pfeil, Vorzeichen und ein Wort, nie Farbe allein, und
keine Farbe für gut oder schlecht.

**«Bezahlt» ist alles, was eine Rechnung ausgleicht** — `settled`, nicht nur das Geld. So gehen die
Kacheln auf: fakturiert = bezahlt + offen (+ überzahlt). Die Zeile darunter sagt, womit: «Zahlung,
Gutschein und Guthaben … · gutgeschrieben … · ausgebucht …», und der Hinweis unter den Kacheln sagt es
in einem Satz. Der Browser addiert die drei nicht; er schreibt sie hin.

Ohne bezahlte Rechnung schickt der Server keine Zahlungsdauer. Die Kachel schreibt dann «Keine bezahlte
Rechnung» und keine 0 Tage.

### 4. «Zustand von heute» steht auf dem Bildschirm

Unter den Kacheln: «Zustand von heute: Bezahlt, offen und überfällig gelten am 20.12.2026 — auch für
den Vergleichszeitraum. Wer denselben Zeitraum später ansieht, sieht, was bis dahin bezahlt wurde.» Der
Tag ist `range.today` des Servers. Ohne den Satz läse jemand «offen im letzten Quartal» als Stand vom
Quartalsende, und das ist es nicht (Backend ADR-0208).

### 5. Die Zustandswahl nennt je Zustand die Anzahl, und die Liste hält, was sie zählt

Alle · Offen · Teilbezahlt · Überfällig · Bezahlt, als `Tabs` mit der Anzahl daneben
(`invoiceCountOf`). Die Anzahl ist die Zahl des Servers aus der Summe, **nicht** `totalElements` einer
zweiten Anfrage und nichts Gezähltes: der Server zählt mit dem Ausdruck, nach dem die Liste filtert.

Die Liste (`DataTable`, 50 je Seite): Nummer, Datum, Kunde, Fällig, Betrag, Offen, Zustand, Bezahlt am.
Sortiert wird auf dem Server, in den sechs Spalten, die der Endpunkt anbietet. Ein Klick auf die Zeile
öffnet die Rechnung (`/rechnungen/{id}`), die Nummer ist dazu ein Link für Tastatur und mittlere
Maustaste. Die Maske bekommt als Herkunft das Register **samt seiner Adresse**, so führt «Zurück» zur
selben Frage.

### 6. Mehrere Währungen: ein Block je Währung, und die Liste folgt dem Block

Wie in der Übersicht (ADR-0121) ein Umschalter, hier über die **Belegwährungen**. Die Liste fragt
**immer** mit `currency` des Blocks, der auf dem Bildschirm steht — auch bei einer einzigen Währung.
Darum wartet sie auf die Summe: erst deren Antwort sagt, welche Währung zuerst steht.

So ist die Anzahl neben einem Zustand die Anzahl der Zeilen dahinter, und die Beträge einer Spalte
stehen in einer Währung, die einmal in der Überschrift steht. Der Browser addiert nichts über zwei
Währungen.

Eine Währung in der Adresse, die der Zeitraum nicht hat, fällt auf den ersten Block zurück.

### 7. Ein Zustand ist ein Wort und ein Symbol

| Zustand | Symbol | Wort |
|---|---|---|
| Bezahlt | Kreis mit Haken | «Bezahlt» |
| Teilbezahlt | Kreis mit Punkt | «Teilbezahlt» |
| Offen | leerer Kreis | «Offen» |
| überfällig (daneben) | Kreis mit Ausrufezeichen | «Überfällig» |

Die Tönung des `Badge` wiederholt nur, was Wort und Symbol schon sagen. «Überfällig» ist kein vierter
Zustand, sondern steht **neben** «Offen» oder «Teilbezahlt» — wie im Backend ein Schnitt quer dazu.

### 8. Der Kundenfilter ist sichtbar und mit einem Klick weg

`?kunde=42` grenzt Summe und Liste ein (`partnerId`). Über den Kacheln steht «Nur Rechnungen an
Druckerei Meier AG» mit «Kundenfilter entfernen». Den Namen schickt der Server (`partner.name`, der
Name auf der jüngsten Rechnung); der Bildschirm fragt den Partner nicht und braucht `PARTNER_READ`
nicht. Ohne Rechnung an den Kunden steht «einen Kunden ohne Rechnung», und der Filter bleibt
entfernbar.

Gesetzt wird der Filter nur über die Adresse — von der Rangliste «Kunden» in #184. Eine Kundensuche in
diesem Register gibt es nicht.

### 9. Laden, leer, Fehler

| Lage | Anzeige |
|---|---|
| Summe unterwegs | «Rechnungen werden geladen», keine Liste angefragt |
| Liste unterwegs | Kacheln und Zustandswahl stehen, die Tabelle lädt |
| Neue Frage unterwegs | die Zahlen davor bleiben gedämpft stehen (`keepPreviousData`), für Summe und Liste |
| Keine Rechnung, auch im Vergleich nicht | «Im Zeitraum wurde keine Rechnung ausgestellt», keine Liste angefragt |
| Keine im Zeitraum, aber im Vergleich | ein Satz, die Kacheln mit dem Vergleich, die Liste leer |
| Kein Treffer im Zustand | «Keine Rechnung des Zeitraums ist überfällig», die Zustandswahl bleibt |
| Abweisung am Zeitraum | am Feld des Zeitraumwählers, wie in ADR-0121 |
| Fehler der Summe | Meldung statt der Kacheln |
| Fehler der Liste | Meldung, wo die Zeilen stünden; die Kacheln bleiben |

## Begründung

- **Die Adresse hält die ganze Frage.** Ein Link auf «überfällige Rechnungen des letzten Quartals in
  EUR» ist weitergebbar, ein Neuladen behält ihn, und #184 springt mit einem Link herein.
- **Eine Quelle je Zahl.** Kacheln und Anzahl je Zustand kommen aus der Summe, die Zeilen aus der
  Liste, und der Server hält beide gegeneinander (Backend-Test «Anzahl je Zustand = Zeilen mit diesem
  Filter»). Der Browser rechnet nichts nach.
- **Die Liste folgt der Währung des Blocks**, weil eine Liste über zwei Währungen eine Betragsspalte
  hätte, die niemand addieren darf, und eine Anzahl daneben, die nicht zu den Zeilen passt.

## Verworfene Alternativen

- **Zustand, Seite und Sortierung als Zustand des Bildschirms (`useState`).** So halten es die
  Beleglisten. Verworfen, weil der Auftrag die Adresse verlangt und #184 hereinspringt; ein Neuladen
  verlöre sonst die Frage.
- **Der Register-Link trägt den ganzen Suchteil weiter.** Einfacher, aber `zustand` und `seite`
  stünden dann in der Adresse der Übersicht und kämen beim Zurückwechseln veraltet wieder.
- **Die Liste ohne `currency`, solange es nur eine Währung gibt.** Spart einen Parameter. Verworfen:
  zwei Wege für dieselbe Liste, und der zweite würde erst beim ersten Mandanten mit Euro geprüft.
- **Summe und Liste gleichzeitig anfragen.** Schneller um eine Anfrage. Verworfen: ohne die Summe ist
  die Währung des ersten Blocks nicht bekannt, und die Liste zeigte kurz alle Währungen gemischt.
- **Kachel «Bezahlt» nur mit dem Geld (`settledByMoney`).** Dann gingen die Kacheln nicht auf, und eine
  ganz gutgeschriebene Rechnung stünde weder unter bezahlt noch unter offen.
- **Die Anzahl je Zustand aus `totalElements` von fünf Listenanfragen.** Fünf Anfragen für Zahlen, die
  die Summe schon trägt.
- **Zeile farbig hinterlegen, wenn überfällig.** Farbe allein, und in einer Liste voller Überfälliger
  ein roter Bildschirm ohne Aussage.
- **Ein eigener Baustein für die Zustandswahl.** `Tabs` kann die Anzahl schon.

## Konsequenzen

- `statisticsRegisters` trägt nur noch den Zeitraum weiter. Wer von «Übersicht» nach «Rechnungen» und
  zurück wechselt, bekommt die Einteilung des Verlaufs wieder vom Server gewählt.
- `PARAM` in `lib/statistics.ts` kennt jetzt fünf Wörter mehr. Ein neues Register, das einen Kunden
  oder eine Währung in der Adresse hält, nimmt dieselben.
- Für #184: der Link in dieses Register ist
  `/statistik/rechnungen?<Zeitraum>&kunde=<partnerId>`; `invoiceSearchOf` schreibt ihn.
- Für #185: der Export nimmt Zustand, Kunde, Währung und Sortierung aus `invoiceListChoiceOf` — dieselbe
  Frage, die auf dem Bildschirm steht, ohne Seite.
- Keine neue Bibliothek, kein neuer Baustein in `components/`.

## Abweichungen vom Issue

- Das Issue nennt vier Kacheln «plus die Zahlungsdauer». Die Zahlungsdauer ist die fünfte Kachel in
  derselben Reihe, mit Median und Anteil darunter, statt eines eigenen Blocks.
- «Bezahlt (Betrag und Anzahl)»: der Betrag ist alles Ausgeglichene, die Anzahl die ganz bezahlten
  Rechnungen; die teilbezahlten stehen daneben. Ein Betrag «nur der ganz bezahlten Rechnungen» liesse
  die Teilzahlungen in keiner Kachel.

## Offen

- Nicht im Browser angesehen: in dieser Sitzung lief kein Dev-Server. Geprüft ist das Register mit
  Tests in jsdom; Abstände und Umbruch der fünf Kacheln sind am Bildschirm nachzusehen.
- Kein Playwright-Szenario für das Register; `docs/e2e-testszenarien.md` ist nicht ergänzt.
- Die Kachel für den Menüeintrag auf der Übersicht (`pages/dashboard/shortcuts.tsx`, ADR-0119) gibt es
  auf diesem Stand noch nicht; sie kommt beim Zusammenführen der Reihe.
