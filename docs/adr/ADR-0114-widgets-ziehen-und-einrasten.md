# ADR-0114 — Widgets ziehen: eine Vorschau, die beim Loslassen einrastet

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#176 («Dashboard (2/4)») um und ergänzt
  [ADR-0113](ADR-0113-uebersicht-als-raster-aus-widgets.md), dessen Regeln weiter gelten. Zieht nach
  dem Muster von [ADR-0078](ADR-0078-druckvorlagen-designer.md), Punkt 4 und 6. Das Backend ändert
  sich nicht.

## Kontext

Im Zustand «Anpassen» lassen sich Widgets bisher mit Pfeiltasten und Menü bewegen. Verlangt ist, dass
man ein Widget nimmt, hinlegt, wo man will, und es dort einrastet, und dass man es am Rand grösser
oder kleiner zieht. Maus, Stift und Finger, ohne Drag-Bibliothek.

Das Modell aus ADR-0113 rechnet schon in Zellen und gibt verdrängte Widgets zurück. Offen war, was
zwischen Drücken und Loslassen geschieht.

## Entscheidung

### 1. Ein Ziehen ist eine Vorschau, das Loslassen eine Änderung

Der Entwurf bleibt unberührt, solange gezogen wird. Jede Bewegung rechnet aus dem Entwurf beim
Drücken, was beim Loslassen daläge (`dragTo`), und erst das Loslassen übernimmt es. Nach Esc, nach
`pointercancel` und am Ausgangspunkt losgelassen ist der Entwurf **derselbe** wie davor; «Abbrechen»
fragt darum nicht nach Änderungen, die es nicht mehr gibt.

Es gilt die Regel aus ADR-0113: gerechnet wird vom Stand, bevor dieses Widget angefasst wurde.
Wer es ein zweites Mal nimmt, gibt den früher Verdrängten ihren Platz zurück.

### 2. Pixel werden an einer Stelle zu Zellen, und die Masse kommen vom Bildschirm

`src/dashboard/dragging.ts` rechnet ohne React. Das Widget rastet in der Zelle ein, deren Ecke seiner
eigenen am nächsten ist, ab der halben Zelle also in der nächsten. Spaltenbreite, Zeilenhöhe und
Abstand liest es bei jeder Bewegung vom gezeichneten Raster ab: Fensterbreite, Seitenleiste, Zoom und
Schriftgrösse des Browsers ändern sie. Gerechnet wird ab der Ecke des Rasters, damit Scrollen nichts
verschiebt. Liegen die Widgets nicht in zwölf Spalten (unter 1024 px), lässt sich nichts ziehen.

### 3. Das bewegte Widget schwebt, ein Platzhalter zeigt das Ziel

| | gezogen wird | zu sehen ist |
|---|---|---|
| verschieben | am ganzen Widget | es schwebt unter dem Zeiger, der Platzhalter springt von Zelle zu Zelle |
| Grösse | an Ecke, rechtem oder unterem Rand | das Widget selbst springt von Zelle zu Zelle |

Es schwebt mit `position: fixed`, gehört so lange nicht zum Raster und folgt dem Zeiger ohne Render.
Der Platzhalter steht rundum einen Viertel-rem vor, so ist er auch zu sehen, wenn das Widget genau
darüber schwebt.

**Den Zeiger fängt das Raster ein, nicht das Widget**, und die Widgets behalten im Baum ihre
Reihenfolge, bis losgelassen ist. Ein Element, das im Baum den Platz wechselt, verliert den Zeiger.
Danach steht die neue Lesereihenfolge da, und der Tabulator folgt ihr.

### 4. Bis zum Loslassen gehört die Tastatur dem Ziehen

Esc legt das Widget zurück und beendet nur das Ziehen. Jede andere Taste tut nichts: ein Schritt mit
der Pfeiltaste oder Strg+S mitten im Ziehen ginge sonst verloren oder speicherte einen Stand, den
niemand sieht. Nur die Haupttaste zieht, ein zweiter Finger übernimmt nichts, und ein Druck unter
vier Pixeln Bewegung ist ein Klick.

### 5. Am oberen und unteren Rand läuft die Seite mit

Ab 5rem vor dem Rand, schneller gegen den Rand. Wer ein Widget nimmt, das schon dort liegt, setzt
nichts in Gang: es beginnt erst, wenn der Zeiger zum Rand hin geht oder einmal weg war.

**Ein Ziehen endet in den zwei freien Zeilen, die beim Anfassen unter dem letzten Widget lagen.**
Ohne dieses Ende liefe ein Widget, das man am unteren Rand hält, immer weiter nach unten. Solange
gezogen wird, endet das Raster nie über dem unteren Fensterrand: sonst spränge die Seite hoch, unter
dem Zeiger läge eine andere Zelle, und die Anordnung schaukelte hin und her.

### 6. Griffe, die nichts verdecken

Der rechte Griff reicht vom Menüknopf bis zur Ecke, der untere vom linken Rand bis zur Ecke. Alle
ragen einen halben Abstand hinaus, genau bis zum Menüknopf des nächsten Widgets.

| | Maus | Finger | Finger, Widget eine Zeile hoch |
|---|---|---|---|
| Ecke | 24 px | 44 px | 36 px |
| Rand, quer dazu | 24 px | 44 px | 36 px |
| rechter Rand, Länge mindestens | 36 px | 104 px | 24 px |

Die Ecke ist immer zu sehen, die Ränder unter der Maus, mit dem Fokus und auf einem Gerät ohne Maus.
Für den Screenreader gibt es die Griffe nicht: er hat Umschalt mit Pfeiltaste und das Menü.

**Auf einem Widget zieht der Finger, überall sonst scrollt er** (`touch-action`).

### 7. Die anderen gleiten, mit der Web Animations API

`useGlide` misst die Plätze vor und nach einer Änderung und lässt jedes Widget von dort los, wo es
zuletzt zu sehen war, auch mitten in einem früheren Gleiten. Bei `prefers-reduced-motion` springen
sie. Nur beim Ziehen: ein Schritt mit der Tastatur scrollt das Widget ins Bild und muss es dafür an
seinem neuen Platz finden.

### 8. Gesagt wird es einmal, beim Loslassen

Mit demselben Satz wie nach einem Schritt. Der Name des gezogenen Widgets, der seinen Platz nennt,
ändert sich ebenfalls erst dann. Der Fokus liegt danach auf dem Widget, und die Pfeiltasten machen
dort weiter.

## Begründung

Die Vorschau macht aus Esc einen Fall ohne eigene Rechnung: es gibt nichts zurückzunehmen. Dieselbe
Überlegung trägt den Designer (ADR-0078).

Geteilt ist das Muster, nicht der Code. `useSheetGestures` rechnet in Millimetern auf einem
skalierten Blatt, mit Auswahl, Hilfslinien und sechs Arten zu ziehen, scrollt nicht und kennt keine
Zellen. Gemeinsam wären die Schwelle von vier Pixeln und der Umgang mit Esc.

## Verworfene Alternativen

- **Eine Bibliothek** (`dnd-kit`, `react-grid-layout`). Neue Abhängigkeit; die Regel, nach der
  Widgets ausweichen und zurückkehren, müsste trotzdem die eigene sein.
- **Drag-and-drop des Browsers** (`draggable`). Kein Finger, ein Geisterbild statt des Widgets, keine
  eigenen Cursor.
- **`drag` und `layout` von Motion.** `layout` animierte jede Änderung der Übersicht, auch die der
  Tastatur, und der Wechsel zwischen Raster und Schweben müsste ihm erklärt werden. Dazu kommt die
  Falle aus ADR-0113, Entscheidung 7.
- **Das bewegte Widget bleibt im Raster und wird nur verschoben** (`transform`). Am unteren Rand
  verlängerte es die Seite, die es gerade hinunterscrollt, und beim Scrollen hinkte es nach.
- **Ein durchscheinendes Widget** (erst mit 90 % gebaut). Im dunklen Theme hob es sich zu wenig vom
  Grund ab. Jetzt ist es deckend, mit Schatten und deutlicher Kante.
- **Die anderen weichen erst beim Loslassen aus.** Dann sieht man nicht, was man anrichtet.
- **Die Grösse folgt dem Zeiger stufenlos** und rastet am Schluss ein. Ein Widget zeichnet sich je
  Grösse anders; dazwischen gibt es keine.

## Konsequenzen

- **Kein Element über dem Raster darf `transform`, `filter` oder `contain` tragen**, solange
  angepasst wird. Es würde zum Bezug für `position: fixed`, und das Widget schwebte am falschen Ort.
- Wer Menüknopf, Abstand oder Zeilenhöhe ändert, prüft die Griffe an der kleinsten Kachel (2 × 1).
- Ein Widget, das sich je Grösse anders zeichnet (#177, #178), tut das schon während des Ziehens,
  und eine neue Anzahl Zeilen fragt den Server. Es behält, was dasteht, bis die Antwort da ist
  (`keepPreviousData`).
- Wer ein Widget weit hinunter legen will, zieht mehrmals oder nimmt die Pfeiltasten.

## Abweichungen vom Issue

- **«Aus dem Stand beim Anfassen»** gilt mit der Regel aus ADR-0113: wird dasselbe Widget zweimal
  nacheinander gezogen, ist es der Stand vor dem ersten Mal. Sonst käme ein Widget, das beim ersten
  Ziehen verdrängt wurde, beim zweiten nicht mehr zurück.

## Offen

Geprüft in Chrome mit Maus und mit emuliertem Finger. Nicht geprüft sind ein echtes Tablet, Safari
und Firefox.
