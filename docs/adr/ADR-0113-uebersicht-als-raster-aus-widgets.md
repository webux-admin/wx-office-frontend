# ADR-0113 — Die Übersicht ist ein Raster aus Widgets, und «Anpassen» ist ein eigener Zustand

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#175 («Dashboard (1/4)») um, auf dem
  Backend-ADR-0201; Übersicht der Reihe in #174. Das Modell ohne React folgt ADR-0078, die
  Einstellung je Benutzer ADR-0100, der Weg hinaus ADR-0048.

## Kontext

Die Übersicht bestand aus neun Kacheln und drei Listen, fest verdrahtet in `DashboardPage`. Jeder
sah dasselbe, gefiltert nur nach Recht und Modulschalter.

Verlangt ist: jeder Benutzer legt seine Widgets hin, wo er will, macht sie grösser oder kleiner,
nimmt welche weg und holt sie zurück, auch ohne Maus. Ohne eigene Anordnung sieht die Seite aus wie
bisher. Was jetzt entsteht, muss das Ziehen mit der Maus (#176) und Widgets tragen, die grösser mehr
zeigen (#177, #178). Das Backend speichert Schlüssel, Platz und Grösse und prüft das Raster, kennt
die Widgets aber nicht (Backend-ADR-0201).

## Entscheidung

### 1. Ein Raster von zwölf Spalten, gerechnet ohne React

`src/dashboard/` hält das Modell: Plätze in Zellen, Überlappung, Verdrängen, der erste freie Platz,
der Standard. Eine Zeile ist 4.5rem hoch, der Abstand 1rem (`ROW_HEIGHT_REM`, `GRID_GAP_REM`); das
Raster gibt beides als CSS-Variable weiter, damit Modell und Stylesheet nie auseinanderlaufen.

**Verdrängt wird nach unten, nur so weit wie nötig.** Wer verdrängt wird, nimmt mit, worauf er
landet. Nichts rückt von selbst nach oben oder zur Seite: eine Lücke gehört zur Anordnung.

**Ein Schritt rechnet vom Stand, bevor dieses Widget angefasst wurde** (`Draft.held`), nicht vom
letzten Schritt. So kehrt ein verdrängtes Widget an seinen Platz zurück, sobald das bewegte
vorbei ist, und «nach unten» kommt am Nachbarn vorbei, statt ihn vor sich herzuschieben. Arbeitet
der Benutzer an einem anderen Widget weiter, gilt der Stand von dann. Das Ziehen mit der Maus
braucht dieselbe Regel.

### 2. Ein Katalog, und jedes Widget zeichnet sich in seiner Grösse

`pages/dashboard/catalogue.tsx` ist die eine Stelle, an der ein Widget steht: Schlüssel, Name,
Beschreibung, Recht, Modul, Anfangsgrösse, kleinste und grösste Grösse und wie es sich zeichnet.

| | Anfang | kleinste | grösste | zeigt |
|---|---|---|---|---|
| Kachel | 3 × 2 | 2 × 1 | 6 × 4 | eine Zeile hoch: Symbol, Name, Zahl nebeneinander; ab zwei das Quadrat von bisher; ab drei dasselbe gross |
| Liste | 6 × 4 | 4 × 2 | 12 × 12 | so viele Zeilen, wie in die Höhe passen (`listRowsThatFit`) |

**Nur was gezeichnet wird, fragt den Server.** Jedes Widget hält seine Abfrage selbst; fehlt Recht
oder Modul oder liegt es nicht auf der Übersicht, entsteht die Komponente nicht, und keine Anfrage
geht hinaus. Eine Liste fragt genau so viele Zeilen an, wie sie zeigt. Sind mehr Erinnerungen fällig,
als Platz haben, sagt es die Überschrift («6 von 10»).

**Ein Schlüssel wird nie umbenannt.** Er steht in gespeicherten Anordnungen.

### 3. Der Standard ist die Übersicht von bisher, gerechnet aus dem, was erlaubt ist

Vier Kacheln nebeneinander, darunter zwei Listen, lückenlos auch dort, wo ein Recht fehlt. Eine
Liste ohne Zeilen bleibt weg, wie bisher, und «Nachfassen» wird so hoch, wie es fällige
Erinnerungen hat.

**«Anpassen» beginnt mit dem, was dasteht, und hängt die leeren Listen hinten an.** Ohne sie fehlte
eine gerade leere Liste in der gespeicherten Anordnung für immer, und die Erinnerungen von nächster
Woche erschienen nie. In einer eigenen Anordnung behält eine leere Liste ihren Platz und sagt, dass
nichts da ist.

### 4. «Anpassen» ist ein Zustand, und darin geht alles ohne Maus

Nur dort lassen sich Widgets bewegen, und nur dort sind ihre Links stumm (`inert`). Im Seitenkopf
stehen dann «Auf Standard zurücksetzen», «Widget hinzufügen», «Abbrechen» und «Fertig». Alles ist
ein Entwurf, bis «Fertig» ihn in einer Anfrage speichert; Esc und «Abbrechen» verwerfen und fragen,
wenn sich etwas geändert hat (`useLeaveGuard`, neu mit `leave` für den Knopf).

| | bewegen | Grösse |
|---|---|---|
| Tastatur, Fokus auf dem Widget | Pfeiltasten | Umschalt und Pfeiltasten |
| Menü am Widget | «Nach links» … «Nach unten» | «Breiter», «Schmaler», «Höher», «Niedriger» |

Das Menü bleibt nach einem Schritt offen und an seiner Stelle, neben dem Widget statt darüber. Ein
Schritt, der nirgends hinführt, ist grau, behält aber den Fokus (`aria-disabled`). Jede Änderung
wird angesagt («Rechnungen: Spalte 1, Zeile 1, 3 breit, 2 hoch. 2 andere Widgets sind verschoben.»),
und nach jeder steht der Fokus an einem brauchbaren Ort: nach dem Entfernen auf dem nächsten Widget,
nach dem Hinzufügen auf dem neuen.

**«Fertig» ohne Änderung speichert nichts**, sonst fröre der erste Blick in «Anpassen» den Standard
ein. «Auf Standard zurücksetzen» ändert nur den Entwurf; «Fertig» löscht dann die Anordnung. Bei
`409` bleibt der Entwurf stehen, und der nächste Versuch geht auf dem neuen Stand hinaus (wie
ADR-0100).

### 5. Was der Benutzer nicht sieht, geht nicht verloren

Ein gespeichertes Widget, dessen Recht oder Modul fehlt, und ein unbekannter Schlüssel werden nicht
gezeichnet und fragen nichts. Beim Speichern gehen sie mit: an ihren Platz, oder weiter nach unten,
wo jetzt etwas anderes liegt. Kommt das Recht zurück, liegt das Widget wieder da.

### 6. Unter 1024 px dieselben Widgets in Lesereihenfolge

Nach Zeile, dann Spalte: Kacheln zu zweit nebeneinander, Listen über die ganze Breite. Das macht das
Stylesheet aus demselben Baum, ohne die Fensterbreite zu beobachten. «Anpassen» gibt es dort nicht;
wird das Fenster während des Anpassens schmal, bleiben «Abbrechen» und «Fertig».

**Jede Kachel steht dort in ihrer Anfangsgrösse**, auch eine kleine oder grosse. Zwei nebeneinander
teilen sich eine Höhe, und eine einzeilige neben einer grossen stünde verloren in einem leeren
Kasten. Eine Liste behält ihre Zahl Zeilen.

### 7. Die Kacheln erscheinen per Stylesheet, nicht mit Motion

Sie kommen beim Öffnen der Seite nacheinander herein wie bisher (`dashboard-enter` in `index.css`),
und nur, bis jemand «Anpassen» wählt. Mit `motion.div` blieb eine verdrängte Kachel auf dem
Entwicklungsserver unsichtbar: React ruft unter `StrictMode` die Effekte eines Elements, das in der
Reihenfolge nur seinen Platz wechselt, noch einmal auf, und Motion setzt es dabei auf `initial`
zurück, also auf durchsichtig. Das Produktionspaket betrifft es nicht.

## Begründung

Zellen statt Pixel machen jede Bewegung zu einer Rechnung mit ganzen Zahlen, die sich ohne Browser
testen lässt, und das Einrasten ist kein eigener Schritt. Zwölf Spalten teilen sich durch zwei, drei,
vier und sechs.

Der eigene Zustand schützt die häufigste Handlung: jemand klickt eine Kachel an, um dorthin zu
gehen. Liesse sie sich dabei bewegen, verschöbe sich die Übersicht aus Versehen.

## Verworfene Alternativen

- **Eine Bibliothek** (`react-grid-layout`, `gridstack`). Neue Abhängigkeit für etwa zweihundert
  Zeilen Rechnung; die Bedienung ohne Maus, die Ansage und die Tokens müssten trotzdem dazu.
- **Lücken schliessen sich von selbst.** Dann liegt ein Widget nicht, wo man es hingelegt hat, und
  eine Lücke als Trennung ist nicht möglich.
- **Jeder Schritt rechnet vom letzten.** Fünf Schritte nach rechts schöben auf ihrem Weg alles nach
  unten, und nichts käme zurück.
- **Beim Standard die leeren Listen zeigen.** Die Übersicht sähe anders aus als bisher, und wer neu
  beginnt, sähe drei leere Kästen.
- **Jede Änderung sofort speichern.** Keine Möglichkeit, es sich anders zu überlegen, und eine
  Anfrage je Tastendruck.
- **`dense` im CSS-Raster unter 1024 px.** Es füllte Löcher, indem es die Reihenfolge änderte: Auge
  und Tabulator gingen verschiedene Wege.
- **Ein gesperrtes Widget mit Schloss**, wo das Recht fehlt. Es sagte, was der Benutzer nicht darf,
  ohne dass er etwas damit anfangen könnte.

## Konsequenzen

- Ein neues Widget ist ein Eintrag im Katalog und seine Komponente. Eines, das nicht zum Standard
  gehören soll (#177), braucht dafür ein Feld im Katalog.
- **Wer das Aussehen einer Liste ändert, ändert auch die Masse in `dashboard/listRows.ts`.** Das
  Modell kennt die Höhe einer Zeile, nicht die Komponente. Zeilen mit einer Marke sind höher und
  haben ihr eigenes Mass (`BADGE_ROW_REM`).
- **Wer Widgets gleiten lässt (#176), prüft es auf dem Entwicklungsserver.** Ein Motion-Element mit
  `initial` fällt beim Umordnen in die Falle aus Entscheidung 7.
- Ein Klick in die Seitenleiste verlässt das Anpassen ohne Rückfrage, wie jede Maske (ADR-0048,
  Entscheid 4).
- Ein später dazugekommenes Widget erscheint bei Benutzern mit eigener Anordnung nicht von selbst.
  Sie holen es über «Widget hinzufügen».
- Die Seite wartet auf die gespeicherte Anordnung, bevor sie etwas zeichnet. Ist sie nicht lesbar,
  steht der Standard da, mit einem Hinweis und ohne «Anpassen».
- Scheitert eine Zahl, steht «Nicht geladen» statt wie bisher «0 Entwürfe»: eine Null, die niemand
  gezählt hat, ist falsch.

## Abweichungen vom Issue

- **Der Standard weicht um wenige Pixel von bisher ab**, weil alles auf dem Raster liegt: eine Kachel
  ist 160 statt 162 px hoch, und eine zweite Reihe von Listen beginnt 32 px tiefer, weil eine Liste
  vier Zeilen belegt.
- **In einer einzeiligen Kachel von zwei Spalten steht die Zahl unter dem Namen**, weil beides
  nebeneinander nicht passt; in einem schmalen Fenster weicht dazu das Symbol.
- **Die Grösse einer Kachel gilt erst ab 1024 px** (Entscheidung 6). Das Issue sagt darunter nur «zu
  zweit».

## Offen

Nichts.
