# ADR-0119 — Jedes Modul lässt sich auf die Übersicht legen, und was fehlt, ist unsichtbar

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Ergänzt [ADR-0113](ADR-0113-uebersicht-als-raster-aus-widgets.md), dessen
  Entscheidung 5 (was der Benutzer nicht sieht, geht nicht verloren) hier für alle Kacheln gilt.

## Kontext

Auf die Übersicht liessen sich neun Kacheln, drei Listen und fünf Statistiken legen. Wer mit
Bankauszügen, Projekten oder dem Journal arbeitet, fand dort nichts davon.

Verlangt ist: alle Module sind wählbar, für die man das Recht hat und die der Mandant betreibt. Liegt
ein Modul auf der Übersicht, für das das Recht fehlt, soll es versteckt oder deaktiviert sein, «was
Best Practice ist».

## Entscheidung

### 1. Für jeden Bildschirm des Menüs gibt es eine Kachel

Wählbar ist jeder Eintrag der Seitenleiste ausser der Übersicht selbst. Wo es schon eine Kachel mit
Zahl gibt, bleibt sie die eine; alle übrigen bekommen eine Kachel, die dorthin führt (Art
`shortcut`): Symbol, Name und darunter der Ordner oder die Gruppe im Menü. Zeigt das Menü neben dem
Eintrag eine Zahl — Klärung, Entwürfe der Buchhaltung, Hinweise des Abo-Laufs —, steht sie auch auf
der Kachel, aus derselben Abfrage. Eine andere Zahl erfindet sie nicht.

### 2. Gerechnet aus dem Menü, nicht ein zweites Mal aufgeschrieben

`shortcutWidgets` liest `visibleNavGroups`, dieselbe Funktion wie die Seitenleiste. Damit gilt für
beide **eine** Regel: das Recht, der Modulschalter des Mandanten, `anyOf` bei den Monatsrechnungen
und der Superuser bei «Sicherheit». Was im Menü steht, ist wählbar, und sonst nichts; ein Test hält
beides für jedes Recht nebeneinander.

Dazu schreibt jemand nur den **Schlüssel**, unter dem die Kachel gespeichert wird
(`SHORTCUT_KEYS`). Er hängt an der Adresse, wird nie umbenannt und bleibt, wenn sich die Adresse
ändert oder der Bildschirm später eine Kachel mit Zahl bekommt. **Ein neuer Menüeintrag braucht einen
Schlüssel**; fehlt er, schlägt `shortcuts.test.ts` fehl.

Drei Bildschirme heissen «Einstellungen», zwei «Postausgang». Ihr Name trägt darum den Ordner:
«Einstellungen (Mahnwesen)» — im Dialog und auf einer Kachel, die nur eine Zeile hoch ist; auf einer
höheren steht der Ordner ohnehin darunter.

### 3. Was fehlt, ist versteckt, nicht ausgegraut

Fehlt das Recht oder ist das Modul abgeschaltet, wird die Kachel weder angeboten noch gezeichnet, und
sie fragt den Server nichts. Ihr Platz bleibt gespeichert: kommt das Recht zurück, liegt sie wieder
da, wo sie lag. Die übrigen Widgets rücken nicht nach.

Wer die Übersicht in der Zwischenzeit selbst ändert, dessen Änderung geht vor, wie in ADR-0113: legt
jemand ein Widget in die Lücke, kommt die Kachel an die nächste freie Stelle, und «Auf Standard
zurücksetzen» nimmt auch die unsichtbaren mit.

### 4. Der Standard bleibt, wie er ist

Niemandem erscheinen auf einmal sechzig Kacheln. Wer nur Rechte hat, zu denen der Standard nichts
zeigt — ein Treuhänder mit `ACCOUNTING_READ` —, liest statt «Hier gibt es für Sie nichts zu zeigen»
jetzt «Mit «Anpassen» wählen Sie, welche Module hier stehen.» Unter 1024 px, wo es den Knopf nicht
gibt, steht der Grund dabei.

### 5. Der Dialog ist nach dem Menü geordnet und hat eine Suche

Zuerst Statistiken und Listen, dann die Gruppen des Menüs in seiner Reihenfolge, Kacheln mit und ohne
Zahl gemischt. Die Suche findet Name und Ordner, die Gruppe nur von ihrem Anfang her — sonst brächte
«Einstellungen» alles unter «Systemeinstellungen» —, ausser es passt sonst nichts. Der Fokus liegt beim
Öffnen darin.

### 6. Höchstens sechzig Widgets, gesagt, bevor jemand eines wählt

Der Katalog ist jetzt länger, als eine Übersicht fasst (`MAX_WIDGETS`, Backend-ADR-0201). Ist sie
voll, sagt es der Dialog, statt eine Liste zu zeigen, die nichts tut. Die unsichtbaren Widgets zählen
mit, weil sie mitgespeichert werden.

## Begründung

**Verstecken statt ausgrauen.** Ein graues Element ist richtig, wo der Benutzer den Grund selbst
beheben kann: ein Feld ausfüllen, eine Zeile wählen. Ein fehlendes Recht gehört nicht dazu. Eine
graue Kachel stünde auf der ersten Seite jeden Tag im Weg, ohne dass sich etwas tun liesse, und sie
verriete, was es in der Anwendung gibt und einem vorenthalten ist. Dazu kommt die Einheitlichkeit:
die Seitenleiste daneben versteckt denselben Eintrag (ADR-0018). Der Schutz liegt ohnehin beim
Backend.

**Aus dem Menü gerechnet**, weil zwei Listen mit Rechten auseinanderlaufen. Dann stünde eine Kachel
da, die auf «Keine Berechtigung» führt.

## Verworfene Alternativen

- **Graue, nicht klickbare Kacheln**, wie als zweite Möglichkeit genannt. Siehe oben.
- **Die Kachel beim Verlust des Rechts löschen.** Ein für einen Nachmittag abgeschaltetes Modul räumte
  allen die Übersicht um, unwiederbringlich.
- **Eine Kachel je Modul statt je Bildschirm.** «Bank» hat fünf Bildschirme und keinen Eingang; eine
  Kachel «Bank» müsste einen davon wählen, und wer täglich klärt, wollte einen anderen.
- **Den Schlüssel aus der Adresse ableiten.** Ohne Tabelle, aber eine geänderte Adresse nähme die
  Kachel still von jeder Übersicht.
- **Die Kacheln in den Standard aufnehmen.** Der Standard zeigt, was täglich gebraucht wird; alles
  ist dasselbe wie die Seitenleiste.
- **Mehrere auf einmal wählen.** Dann sähe man nicht, wo ein Widget landet (ADR-0113).

## Konsequenzen

- Wer einen Menüeintrag hinzufügt, trägt seinen Schlüssel ein. Wer einen Bildschirm mit einer Zahl
  auszeichnet, nimmt für das neue Widget in `catalogue.tsx` den Schlüssel der bisherigen Kachel und
  streicht die Zeile in `SHORTCUT_KEYS`.
- Der Dialog fragt nichts, solange er offen ist; erst eine hingelegte Kachel tut es, und nur die mit
  Zahl.
- `CountTile` und die neue `ShortcutTile` zeichnen sich über dieselbe `ModuleTile`.
- Geprüft mit Unit-Tests und im Browser mit dem Szenario G1.

## Abweichungen vom Auftrag

Keine.

## Offen

Nichts.
