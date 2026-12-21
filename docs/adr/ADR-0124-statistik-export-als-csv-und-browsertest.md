# ADR-0124 — Statistik: Export als CSV und der Browsertest über den ganzen Bildschirm

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#185 («Statistik (4/4)») um, auf dem
  Backend-ADR-0210. Schliesst die Reihe aus
  [ADR-0121](ADR-0121-statistik-bildschirm-zeitraumwaehler-und-verkaufsuebersicht.md),
  [ADR-0122](ADR-0122-statistik-register-rechnungen-nach-zustand.md) und
  [ADR-0123](ADR-0123-statistik-ranglisten-kunden-und-produkte.md) ab. Der Weg der Datei ist der
  des Zeitexports ([ADR-0086](ADR-0086-auswertung-der-zeiten-filter-in-der-adresse.md)),
  der Test steht auf [ADR-0112](ADR-0112-e2e-tests-mit-playwright.md).

## Kontext

Die vier Register der Statistik zeigen ihre Zahlen am Bildschirm. Wer sie dem Treuhänder schickt
oder in einer Tabelle weiterrechnet, tippt sie heute ab. Das Backend gibt dafür vier Dateien
(Backend ADR-0210): `sales.csv`, `invoices.csv`, `customers.csv` und `products.csv` unter
`/api/tenants/{t}/statistics/`, je mit den Parametern der Statistik daneben, hinter einem dritten
Recht `DATA_EXPORT`, und mit `422`, wo eine Datei mehr als 50'000 Zeilen hielte.

Offen war auf dieser Seite:

- wo der Knopf steht und was die Datei vom Bildschirm übernimmt,
- was ohne das Recht, während des Ladens und bei einer Abweisung zu sehen ist,
- und wie ein Browsertest einen Bildschirm prüft, dessen Zahlen von allem abhängen, was im
  Mandanten je ausgestellt wurde.

## Entscheidung

### 1. Ein Baustein für alle vier Register

`pages/statistics/StatisticsExport.tsx` ist der Knopf «Als CSV exportieren» mit allem, was dazu
gehört. Jedes Register reicht ihm **eine Adresse**; mehr weiss der Baustein vom Register nicht.

| Register | Adresse | gebaut von |
|---|---|---|
| «Übersicht» | `sales.csv` | `salesExportUrl` |
| «Rechnungen» | `invoices.csv` | `invoiceExportUrl` |
| «Kunden» | `customers.csv` | `rankingExportUrl('customers', …)` |
| «Produkte» | `products.csv` | `rankingExportUrl('products', …)` |

Die drei Funktionen stehen in `lib/statistics.ts` neben denen der Abfragen und bauen auf denselben
Teilen (`statisticsRangeQuery`, `invoiceFilterQuery`): Datei und Bildschirm können nicht
auseinanderlaufen, weil sie dieselbe Frage aus derselben Stelle lesen.

Geholt wird wie beim Zeitexport: `api.file` liest Bytes und den Dateinamen aus
`Content-Disposition`, `downloadFile` übergibt sie dem Download-Ordner. Den Namen
`statistik-<auswertung>-<von>-<bis>.csv` setzt der Server — er kennt die Tage des Zeitraums, die
Maske bei einer Vorgabe wie «Dieses Geschäftsjahr» nicht.

### 2. Die Datei ist die Frage am Bildschirm, ohne die Seite

| Was am Bildschirm gewählt ist | in der Adresse der Datei |
|---|---|
| Zeitraum und Vergleich | `period`, `from`, `to`, `compare`, `compareFrom`, `compareTo` wie die Abfrage |
| Einteilung des Verlaufs («Übersicht») | `groupBy`, nur wenn gewählt — sonst wählt der Server wie am Bildschirm |
| Zustand und Kunde («Rechnungen») | `state`, `partnerId` |
| Suchbegriff («Kunden», «Produkte») | `search` |
| Sortierung | `sort` |
| Währung der Liste | `currency` — die, die der Bildschirm zeigt, wie der Server sie genannt hat |

**Die Seite reist nicht mit.** Am Bildschirm stehen 50 Zeilen, in der Datei alle. Das ist der Sinn
des Exports und steht darum nicht zur Wahl.

Die Datei der «Übersicht» hält **jede** Buchführungswährung, welcher Block auch gezeigt wird: sie
hat eine Spalte «Währung», und der Umschalter am Bildschirm wählt nur, was man sieht, nicht was
gefragt wurde.

### 3. Der Knopf steht, wo es etwas zu exportieren gibt

Er steht als eigene Zeile rechts über den Zahlen des Registers, in jedem an derselben Stelle. Er
steht **nur im beantworteten Zustand**: nicht bei unvollständigem Zeitraum, nicht während des
ersten Ladens, nicht neben einem Fehler der Abfrage und nicht, wo noch nie fakturiert wurde. Dort
gäbe es eine Datei mit einer Kopfzeile oder dieselbe Abweisung noch einmal.

Bei «Rechnungen» steht er über der Liste und nicht über den Kacheln: die Datei hält die Liste, die
Kacheln hält sie nicht.

### 4. Vier Zustände

| Zustand | Was zu sehen ist |
|---|---|
| ohne `DATA_EXPORT` | kein Knopf; alles andere wie zuvor (`STATISTICS_RIGHTS.export`) |
| unterwegs | der Knopf ist `busy` und nimmt keinen zweiten Klick |
| gelungen | «Heruntergeladen: ‹Dateiname›» als `role="status"` neben dem Knopf |
| abgewiesen | der Satz des Servers als `ErrorNotice` unter dem Knopf — bei `422` «… höchstens 50'000 … Zeitraum einschränken», bei `409` das abgeschaltete Modul |

**Eine Antwort gehört zu ihrer Frage.** Der Dateiname und der Satz einer Abweisung stehen nur,
solange die Adresse der Datei die ist, zu der sie gehören (`exporting.variables === url`). Wer nach
einem `422` den Zeitraum kürzt, sieht den Satz über den längeren nicht mehr — dieselbe Regel wie
beim Zeitexport.

Die Maske zählt nichts vor: ob eine Datei zu gross wird, sagt allein der Server. Eine Vorprüfung
im Browser wäre eine zweite Stelle für die Grenze.

### 5. Der Browsertest H1 läuft in einem eigenen Mandanten

`e2e/statistics.e2e.ts`, beschrieben in
[e2e-testszenarien.md](../e2e-testszenarien.md) als H1. Er geht in einem Zug durch den Bildschirm:
Modul einschalten, zwei Rechnungen in zwei Monaten ausstellen, eine bezahlen, alle vier Register
prüfen, die Datei herunterladen und lesen, und zuletzt zwei Benutzer ohne die Rechte.

- **Ein dritter Mandant der Welt** («E2E Statistik GmbH»), in dem nur dieses Szenario Rechnungen
  ausstellt. Die Statistik summiert alles, was im Mandanten ausgestellt ist: im Mandanten der
  übrigen Szenarien hinge jede Zahl davon ab, welche davor liefen. So ist der Umsatz genau
  2'500.00, und der Test prüft Zahlen statt «irgendetwas steht da».
- **Das Modul schaltet der Test selbst ein**, an der Maske *Systemeinstellungen → Module*, und
  prüft davor, dass der Menüeintrag fehlt.
- **Zwei Monate ohne Uhr im Test:** die erste Rechnung trägt den 15. des Vormonats als
  Belegdatum, die zweite heute, der Zeitraum ist «Letzte 12 Monate» — beide Monate liegen immer
  darin, auch im Januar. Dafür bekommt der dritte Mandant im Januar einen Nummernkreis RE für das
  Vorjahr.
- **Die Datei wird gelesen, nicht nur ausgelöst:** Name, BOM, Kopfzeile und die eine Zeile der
  bezahlten Rechnung — mit dem Zustand «Bezahlt» gewählt, damit der Test merkt, wenn die Datei
  nicht dem Bildschirm folgt.
- **Beträge werden Zelle für Zelle gelesen** (`expectAmount` mit `useInnerText`): der blosse Text
  einer Tabellenzeile hängt ihre Zellen ohne Abstand aneinander, und «…2026» direkt vor «1'250.00»
  ist für den Vergleich kein Betrag mehr.
- **Zwischen zwei Wahlen im Zeitraumwähler wartet der Test auf die Adresse.** Die Wahl steht in
  der Adresse, und die zweite baut auf dem auf, was die erste dort geschrieben hat (siehe «Offen»).
- **Die Rechte am Backend vorbei an der Maske**, wie in E3: «Nur lesen» bekommt die Liste (`200`)
  und für die Datei `403`; die Rolle ohne `REPORT_VIEW` hat keinen Menüeintrag und für die
  Übersicht `403`.

Ein Szenario und nicht vier: jedes Register braucht dieselben zwei Rechnungen, und der Aufbau
dauert länger als die Prüfung.

## Begründung

- **Eine Adresse als einzige Schnittstelle** hält den Baustein klein und die vier Register gleich.
  Was die Datei hält, entscheidet die Stelle, die auch die Abfrage baut.
- **Kein Knopf ohne Recht** statt eines gesperrten: die Maske blendet aus, was ohnehin scheitert,
  wie überall sonst. Der Schutz ist das Backend, und H1 prüft ihn.
- **Der Dateiname kommt vom Server**, weil nur er die Tage einer Vorgabe kennt; die Maske würde
  «Dieses Geschäftsjahr» noch einmal ausrechnen.
- **Ein eigener Mandant für H1** kostet einige Aufrufe im Setup und macht die Zahlen fest. Ein
  Test, der nur «grösser als null» prüft, bemerkt einen doppelt gezählten Beleg nicht.

## Verworfene Alternativen

- **Ein Knopf im Seitenkopf für alle Register.** Verworfen: er müsste wissen, welches Register
  welche Frage stellt, und stünde auch da, wo es nichts zu exportieren gibt.
- **Die Datei im Browser aus den geladenen Zeilen bauen.** Verworfen: der Bildschirm hält eine
  Seite, die Datei alle Zeilen; und das Format (BOM, Semikolon, Schutz vor Formeln) stünde ein
  zweites Mal.
- **Die Seite mitgeben und «nur diese Seite» exportieren.** Verworfen: niemand will 50 von 400
  Kunden in einer Tabelle, und zwei Arten Export sind eine Frage mehr.
- **Vorher zählen und den Knopf bei über 50'000 Zeilen sperren.** Verworfen: eine zweite Stelle
  für die Grenze, und ein zusätzlicher Aufruf für einen Fall, den fast niemand erreicht.
- **Ein Dialog mit Spaltenwahl.** Verworfen: nicht verlangt; die Spalten stehen im Backend fest.
- **H1 im Mandanten der übrigen Szenarien, mit Zahlen «mindestens».** Verworfen: siehe oben.
- **Das Modul über die API einschalten.** Verworfen, obwohl das Issue es erlaubt: die Maske ist der
  Weg des Benutzers, und der Menüeintrag danach ist Teil der Prüfung.
- **Rechnungen über die API anlegen.** Verworfen: es gibt den Weg über die Masken schon
  (`addProduct`, `issueDraft`), und das Belegdatum an der Maske «Rechnung erfassen» ist so
  mitgeprüft.

## Konsequenzen

- `STATISTICS_RIGHTS` hat einen dritten Eintrag `export`; die Navigation und der Bildschirm fragen
  weiter nur die zwei bisherigen.
- Die Welt eines e2e-Laufs hat einen dritten Mandanten und drei Benutzer mehr (`World.statistics`,
  `users.statistics`, `users.statisticsReader`, `users.statisticsWithout`), dazu eine eigene Rolle
  «Ohne Statistik». Das Setup dauert dadurch etwas länger.
- Ein neues Register der Statistik bekommt seinen Export mit einer Adressfunktion und einer Zeile
  `<StatisticsExport url={…} />`.
- Der Spinner des Knopfs sagt einem Screenreader «Wird gesendet» — die Wortwahl von `Button` für
  jeden beschäftigten Knopf, auch beim Zeitexport. Nicht geändert, siehe «Offen».

## Abweichungen vom Issue

- Keine. Das Modul schaltet der Test an der Maske ein; das Issue lässt Maske oder
  `PUT …/modules` zu.
- Über das Issue hinaus prüft H1 auch den Benutzer **mit** `REPORT_VIEW` und **ohne**
  `DATA_EXPORT`: es ist die Grenze, die dieser Schritt neu zieht.

## Offen

- Zwei Wahlen im Zeitraumwähler **im selben Bild** — nur ein Automat ist so schnell — verlieren
  die erste: `useStatisticsAddress` schreibt die Adresse aus der Wahl, die zuletzt gezeichnet
  wurde. Aufgefallen im Browsertest, der darum auf die Adresse wartet. Am Code von #182 nicht
  geändert; robuster wäre, aus der Adresse des Augenblicks zu schreiben.
- Der Wortlaut «Wird gesendet» am beschäftigten Knopf passt zu einem Download nicht genau. Das
  betrifft `Button` und jeden Download der Anwendung, nicht dieses Issue.
- Ein Export als XLSX ist nicht verlangt und nicht gebaut (Backend ADR-0210, «Offen»).
