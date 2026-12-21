# ADR-0128 — Kommentare, Checkliste und Verlauf in der Ticketmaske

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Setzt das Frontend von Issue webux-admin/wx-office#192 um, auf
  [ADR-0125](ADR-0125-tickets-liste-dialog-und-maske.md) und dem Backend-ADR-0216. Ergänzt die sieben
  Angaben der Karte aus
  [ADR-0126](ADR-0126-ticket-board-ohne-bibliothek-und-ohne-reihenfolge-von-hand.md) um zwei Zahlen.

## Kontext

Die Ticketmaske hatte bisher einen Knopf, der alles speichert, und eine Frage, wenn jemand mit
Ungespeichertem weggeht. Jetzt kommen Dinge dazu, die sich anders verhalten: ein Haken gilt sofort, ein
Kommentar wird gesendet und nicht gespeichert, und beides darf das Getippte in den übrigen Feldern nicht
anrühren.

## Entscheidung

### 1. Reihenfolge der Maske

Beschreibung, **Checkliste**, **Kommentare und Verlauf**, darunter das Feld für den nächsten Kommentar.
«Stand und Zuständigkeit» bleibt daneben; auf dem Telefon steht es vor der Checkliste, damit Status und
Person nicht unter dem ganzen Gespräch liegen. Wer nur liest, sieht keine leere Checkliste.

### 2. Haken und Liste speichern sich selbst

Ein Haken, ein neuer Punkt, ein neuer Name und eine neue Reihenfolge gehen sofort hinaus
(`useChecklist`), ohne «Speichern». Enter fügt an und lässt den Fokus im Feld. Geordnet wird mit
`RowOrderButtons`, umbenannt und gelöscht über das Menü der Zeile.

Die Schritte laufen **nacheinander**, und jeder wird erst dann aus dem gelesenen Ticket gerechnet, wenn er
an der Reihe ist. So trägt er immer die neueste `lockVersion`, auch bei drei Punkten in drei Sekunden. Die
Antwort ist das ganze Ticket; die Maske legt es um das Getippte (`rebaseTicketForm`), und das nächste
«Speichern» gelingt. «Speichern» steht in **derselben Reihe** (`ticketWriteScope`): wer einen Punkt anfügt
und gleich speichert, schickte sonst beides auf demselben Stand, und ein abgewiesener Schritt verschwände
mit der Maske, ohne dass es jemand sieht.

Der Haken steht sofort da und fällt zurück, wenn der Server ablehnt.

### 3. Angefangenes geht nicht still verloren, und gefragt wird einmal

Ein angefangener Kommentar, ein offener Punkt und ein bearbeiteter Kommentar gehören zur selben Frage wie
die Felder der Maske: eine Frage beim Weggehen, nicht zwei (`ticketDrafts`, `useLeaveGuard`).

**«Speichern» sendet keinen Kommentar.** Es speichert das Ticket, bleibt offen, setzt den Fokus in das
angefangene Feld und sagt daran: «Das Ticket ist gespeichert, dieser Text noch nicht.»

### 4. Strg+Enter sendet, und nur den Kommentar

In der Maske speichern dieselben Tasten das Ticket. Im Kommentarfeld bleibt der Druck dort. Ein
Doppelklick sendet einmal; scheitert es, bleibt der Text stehen.

### 5. Der Verlauf ist ein Satz, kleiner als ein Kommentar

Eine Liste (`<ol>`), die ältesten oben. Ein Kommentar trägt Initialen, Namen und Zeit; eine Änderung ist
eine kleine Zeile mit einem Punkt: «Anna Meier hat den Termin vom 24.12.2026 auf den 31.12.2026
verschoben». **Die Sätze entstehen hier** (`ticketHistoryText`), der Server liefert Codes und Namen. Jede
Kombination hat ihren eigenen: zugewiesen, übernommen, weitergegeben, abgegeben, aufgehoben. Fehlt ein
Name, bleibt es ein Satz: «aus einem gelöschten Projekt».

Tag und Uhrzeit stehen in Zürcher Zeit (`formatZurichDateTime`), auch am Fuss der Maske.

Der eigene Kommentar hat ein Menü mit «Bearbeiten» und «Löschen», ein fremder keines.

### 6. Zwei Zahlen auf der Karte

«3/5» und die Zahl der Kommentare stehen auf der Karte und in der Liste hinter dem Titel, **nur wenn es
etwas zu zählen gibt**, mit Worten für Vorleseprogramme: «Checkliste: 3 von 5 erledigt», «2 Kommentare».
Eine eigene Spalte bekommen sie nicht, und «Meine Tickets» zeigt sie nicht.

### 7. Namen statt Anmeldenamen

Der Fuss der Maske und die Meldung nach einem `409` auf dem Board nennen, wer zuletzt geändert hat, mit
Namen. Bei älteren Tickets kennt der Server nur den Anmeldenamen; dann steht der.

## Begründung

**Zu 2:** Wer abhakt, ist fertig damit. Ein Haken, der erst mit «Speichern» gilt, ginge verloren, sobald
jemand die Maske schliesst — und genau so benutzt man eine Checkliste. Weil der Aufbau der Liste die
Version des Tickets bewegt, müssen seine Schritte warten, bis der vorige geantwortet hat; sonst bekäme der
zweite schnelle Enter ein `409` von sich selbst.

**Zu 3:** «Speichern» könnte den Kommentar mitschicken. Dann stünde ein halber Satz unter fremden Augen,
und zurücknehmen lässt sich nicht, was jemand gelesen hat. Ihn stumm wegzuwerfen ist schlimmer.

**Zu 5:** Der Server müsste sonst die Sprache kennen und jede Formulierung mit einem Test belegen, die der
Bildschirm vielleicht anders braucht.

**Zu 6:** Beide Zahlen sagen, ob sich das Öffnen lohnt. Eine «0» sagt das nicht.

## Verworfene Alternativen

**Die Checkliste mit «Speichern» sichern, wie die Felder.** Verworfen: siehe zu 2.

**Kommentare und Verlauf in zwei Registern.** Verworfen: die Frage «warum steht es wieder auf Offen»
beantworten erst beide zusammen.

**Neueste zuoberst.** Verworfen: ein Gespräch liest sich von oben, und das Feld für die Antwort steht
unten.

**Den Verlauf hinter «Alles anzeigen» verstecken.** Verworfen: er ist klein und leise genug, und zwölf
Zeilen sind keine Last.

**Punkte mit der Maus ziehen.** Verworfen: `RowOrderButtons` gibt es, sie gehen mit Tastatur und Finger,
und eine Checkliste hat fünf Zeilen.

**Eine Fortschrittsleiste.** Verworfen: «3 von 5» sagt dasselbe und verspricht nicht, dass bei 100 % etwas
geschieht.

**Eine Meldung nach jedem Haken.** Verworfen: der Haken ist die Meldung. Vorgelesen wird er ohnehin.

**Getipptes im Browser aufbewahren**, damit es ein Neuladen übersteht. Verworfen: die Frage beim Weggehen
genügt, und ein alter Entwurf, der Tage später dasteht, verwirrt.

## Konsequenzen

- **Ein neues Feld im Verlauf** (die Phase, #193) braucht den Wert in `TicketField` und einen Zweig in
  `changeText` (`src/lib/ticketTimeline.ts`).
- **Eine dritte Zahl auf der Karte** (Anhänge, #195) gehört in `TicketCountMarks`. Die Zahlen bleiben
  beieinander, auch wenn die Zeile umbricht.
- `TicketPersonInitials` und `TicketTime` stehen in `TicketMarks.tsx` und sind wiederverwendbar.
- Was andere schreiben, steht nach dem nächsten eigenen Schritt da oder beim nächsten Öffnen der Maske.
  Live ist es nicht, und wer ins Fenster zurückkommt, sieht den alten Stand, wie auf jeder Maske.
- Mit «Strg+S» im Kommentarfeld wird weiter das Ticket gespeichert, mit dem Hinweis aus 3.
- **Bestehende Tests, die sich mit der Regel geändert haben:** `ticketOvertakenTextTest` erwartet den
  Namen, wo er bekannt ist; der Fall mit dem Anmeldenamen bleibt daneben.
- Geprüft in Chromium bei 1440 und 390 px, hell und dunkel. Szenario I3 in `docs/e2e-testszenarien.md`.

## Abweichungen vom Issue

- Die beiden Zahlen stehen auch in der Liste, hinter dem Titel. Das Issue nennt nur die Karte.

## Offen

- Phase (#193), Zeiten (#194), Anhänge (#195).
- Nicht geprüft: ein echtes Vorleseprogramm.
