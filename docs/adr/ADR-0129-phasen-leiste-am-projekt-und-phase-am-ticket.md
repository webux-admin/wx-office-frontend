# ADR-0129 — Die Leiste «Phasen» am Projekt und die Phase am Ticket

- **Status:** Angenommen
- **Datum:** 2026-12-23
- **Verhältnis:** Setzt das Frontend von Issue webux-admin/wx-office#193 um, auf dem Backend-ADR-0217.
  Ergänzt [ADR-0125](ADR-0125-tickets-liste-dialog-und-maske.md) um den Filter «Phase» und
  [ADR-0128](ADR-0128-kommentare-checkliste-und-verlauf-in-der-ticketmaske.md) um eine zweite Stelle,
  an der Getipptes zur einen Frage der Maske gehört. Die Karte aus
  [ADR-0126](ADR-0126-ticket-board-ohne-bibliothek-und-ohne-reihenfolge-von-hand.md) bleibt, wie sie
  ist.

## Kontext

Ein Projekt bekommt Phasen: Konzept, Umsetzung, Einführung. Wer das Projekt öffnet, soll sehen, wo es
steht, und wer daran arbeitet, die Phasen dort pflegen, wo er sie sieht. Jan will ein schlichtes,
klares Werkzeug, ein viel kleineres Jira: keine Assistenten, kein Gantt, kein Ziehen, wo die Pfeile der
Checkliste genügen. Die Phase eines Tickets ist ein Filter und ein Feld, keine neue Ansicht.

Das Backend rechnet, welche Phase die aktuelle und welche überfällig ist; das Frontend zeigt es.

## Entscheidung

### 1. Die Leiste steht über den Stammdaten, und nur dort

Gespeichert ist ein Projekt ohne Phasen wie bisher. Hat es Phasen, steht über «Projekt» und
«Beteiligte» das Panel **«Phasen»**: im Kopf «Aktuell: Umsetzung · 1 von 3 abgeschlossen», darunter die
Leiste. Ein neues Projekt hat noch keine; die Register «Tickets» und «Zeiten» zeigen sie nicht.

Ohne Phasen sieht **wer nur liest nichts**. Wer schreiben darf, findet an derselben Stelle einen
leisen Knopf «Phasen einteilen».

### 2. Die Leiste bricht um, bis sie eine Liste ist

Eine echte geordnete Liste (`<ol aria-label="Phasen">`) in einem Raster, das so viele Spalten nimmt, wie
Phasen von gut zehn Zeichen nebeneinander passen, und sonst umbricht; wenige Phasen teilen sich die ganze
Breite. Auf 1440 px stehen sechs in einer Reihe, acht in zwei und dreissig in fünf. Auf dem Telefon steht
eine Phase je Zeile ohne die Linie darüber, kurz wie eine Liste von oben nach unten. Kein waagrechtes
Rollen. Der Zeitraum nennt das Jahr einmal, wo beide Tage es teilen: «08.11. – 03.12.2026».

Jede Phase hat oben eine Linie, ein Zeichen, ihren Namen und darunter, wo sie steht:

| | Linie | Zeichen | Wort |
|---|---|---|---|
| abgeschlossen | grün | Haken | «Abgeschlossen» |
| aktuell | Akzent, Fläche getönt | Punkt im Kreis | «Aktuell», Name fett, `aria-current="step"` |
| überfällig | rot | Warnzeichen | «Überfällig» oder «Aktuell, überfällig» |
| offen | grau | Kreis | «Offen», nur für den Screenreader |

**Nichts hängt an der Farbe allein**: Zeichen und Wort sagen dasselbe. «Offen» wird nicht gezeigt, weil
es die meisten Phasen sind und nichts unterscheidet.

### 3. «Bearbeiten» macht aus der Leiste eine Liste, und jeder Schritt gilt sofort

Wie «Anpassen» auf der Übersicht ein eigener Zustand: «Bearbeiten» zeigt die Phasen untereinander, je
mit `RowOrderButtons`, Zeichen, Name und Zeitraum, «Abschliessen» oder «Wieder öffnen» und einem Menü mit
«Bearbeiten» und «Löschen». Darunter «Neue Phase» mit Beginn und Ende; Enter fügt an und lässt den Fokus
im leeren Feld. «Fertig» zeigt wieder die Leiste.

Jeder Schritt geht sofort hinaus, **nacheinander** (`projectPhaseWriteScope`), und erst wenn er an der
Reihe ist, wird er aus der letzten Antwort gerechnet: zwei Pfeile hintereinander verschieben um zwei
Plätze, «Abschliessen» nach einer Änderung trägt deren `lockVersion`. Wer eine Phase ändert, ändert sie auf
dem Stand, den er beim Öffnen gelesen hat (`PhaseEdit`); war jemand schneller, sagt es der `409`, und das
Getippte bleibt stehen.

Löschen fragt zuerst. Hängen Tickets an der Phase, steht der Satz des Servers in derselben Rückfrage.

### 4. Getipptes gehört zur einen Frage der Maske

Name und Daten einer neuen oder geänderten Phase liegen in der Maske (`PhaseDrafts`), wie die Entwürfe der
Ticketmaske. Wer weggeht, wird **einmal** gefragt, für Projekt und Phasen zusammen. «Speichern» speichert
das Projekt und bleibt offen: «Das Projekt ist gespeichert, diese Phase noch nicht.», der Fokus im Feld.
«Fertig» ebenso: «Diese Phase ist noch nicht gespeichert.»

### 5. Tickets nur, wo man sie sehen darf

Mit dem Modul Tickets und `TICKET_READ` fragt die Leiste einmal `GET /tickets/totals/by/phase`: jede Phase
nennt «3 von 5 erledigt» mit einer schmalen Linie, unten steht «7 von 12 Tickets erledigt» und, wo es
welche gibt, «2 Tickets ohne Phase». Hat das Projekt noch gar kein Ticket, steht nichts davon da, und nicht
achtmal «Keine Tickets». Der Name einer Phase führt auf **«Alle Tickets» als Board**,
eingeschränkt auf Projekt und Phase (`/tickets?projekt=…&phase=…&ansicht=board`); dort steht der Filter in
der Adresse, im Register des Projekts nicht.

Ohne Modul oder Recht wird nichts zu Tickets gefragt, und die Phasen funktionieren gleich.

Wer eine Phase mit offenen Tickets abschliesst, liest danach «… 2 Tickets darin sind noch nicht
erledigt.» Nichts wird aufgehalten.

### 6. Der Filter «Phase» braucht ein Projekt

In Liste und Board, mit «Alle», jeder Phase — abgeschlossene als «Konzept (abgeschlossen)», die aktuelle
als «Umsetzung (aktuell)» — und «Ohne Phase». Er steht nur, wo ein Projekt gewählt ist oder das Register
es gibt, und ein anderes Projekt nimmt ihn weg. In der Adresse heisst er `phase`, «Ohne Phase» `ohne`; ohne
`projekt` liest die Adresse ihn nicht.

### 7. Neue Tickets beginnen in der aktuellen Phase

«Neues Ticket» setzt die aktuelle Phase des Projekts, sobald die Phasen gelesen sind, **einmal je
Projekt**: wer «Ohne Phase» wählt, behält es, auch bei «Speichern und nächstes». Geöffnet aus dem Projekt
ist die gesetzte Phase keine Änderung, nach der beim Schliessen gefragt wird.

Das **schnelle Ticket** auf einem Board, das auf eine Phase eingeschränkt ist, kommt in diese Phase, und
die Zeile unter dem Titel sagt es: «Kommt in die Phase «Umsetzung».» So bleibt es auf dem Board, auf dem
es geschrieben wurde. Auf «Ohne Phase» kommt es in keine. Auf einer **abgeschlossenen** Phase bietet das
Board keines an: sie nimmt keine neuen Tickets.

### 8. Die Phase am Ticket

In der Maske unter dem Projekt und im Dialog neben ihm, nur bei einem Projekt mit Phasen
(`TicketPhaseField`). Eine abgeschlossene Phase ist keine Wahl, ausser das Ticket steht schon darin. Ein
anderes Projekt nimmt die Phase weg.

In der Liste steht die Phase klein **unter dem Projekt**; wo die Liste kein Projekt zeigt, im Register, in
einer Spalte «Phase», solange eine Zeile der Seite eine hat. Die Karte des Boards bleibt bei ihren Angaben.
«Meine Tickets» und sein Widget ändern sich nicht.

### 9. Mehrere Tickets in eine Phase

Neben «Zuweisen an …» steht **«In Phase verschieben …»**, sobald die Liste auf ein Projekt mit Phasen
eingeschränkt ist: im Register immer, in «Alle Tickets» mit dem Filter «Projekt». Dieselben angekreuzten
Zeilen, ein Dialog mit «Phase» und «Ohne Phase», alle oder keine (`POST /tickets/phase`).

### 10. Die Projektliste

Die Spalte **«Phase»** steht, wo ein Projekt der Seite Phasen hat, mit der aktuellen Phase und leiser
«1/3»; sind alle abgeschlossen, «Alle abgeschlossen». Eine Seite ohne Phasen sieht aus wie bisher.

## Begründung

**Zu 1:** Die Phasen sagen, wo das Projekt steht, und gehören zu dem, was man beim Öffnen liest. In jedem
Register wären sie im Weg, und das Register «Tickets» hat seinen Filter.

**Zu 2:** Ein Stepper mit festen Abständen trägt drei bis sechs Phasen. Mit dreissig wird er
unleserlich oder rollt, und Rollen versteckt genau, wo das Projekt steht. Ein Raster, das umbricht, liest
sich in Zeilen von links nach rechts, und auf dem Telefon ist es eine Liste, ohne eigenen Code dafür.

**Zu 3:** Eine Phase ist eine Zeile mit drei Feldern. Ein Dialog dafür wäre ein Assistent, und Felder in
der Leiste selbst passen nicht in eine Zelle von zehn Zeichen. Der eigene Zustand hält die Leiste ruhig
für alle, die nur schauen.

**Zu 4:** Zwei Fragen beim Weggehen wären eine zu viel, und eine Phase, die still verloren geht, ist
schlimmer als ein Knopf, der nicht wegführt.

**Zu 5:** Die Tickets gehören ihrem Modul (Backend ADR-0213). Eine Anfrage, die abgewiesen würde, wäre
Lärm im Protokoll und ein Fehler auf dem Bildschirm.

**Zu 7:** Wer auf dem Board der Phase «Umsetzung» ein Ticket schreibt, meint diese Phase. Landete es ohne
Phase, verschwände es vom Board, auf dem es eben noch getippt wurde. Ein schnelles Ticket, das der Server
abweist, ist schlechter als keins.

**Zu 8:** Eine Spalte, die für alle leer steht, ist Rauschen; unter dem Projekt ist Platz.

## Verworfene Alternativen

**Die Leiste waagrecht rollen lassen.** Verworfen: siehe zu 2.

**Phasen in der Leiste selbst bearbeiten**, mit Feldern in der Zelle. Verworfen: zu eng, und wer nur
schaut, sähe Knöpfe.

**Ein Dialog je Phase.** Verworfen: ein Fenster für drei Felder, und fünf Phasen hintereinander wären fünf
Dialoge.

**Ziehen zum Ordnen.** Verworfen: die Pfeile genügen, und Ziehen braucht für die Tastatur ohnehin einen
zweiten Weg.

**Die Phase auf der Karte.** Verworfen: ADR-0126 hält die Karte bei sieben Angaben; auf dem Board ist die
Phase ein Filter.

**Der Link der Phase auf das Register «Tickets» des Projekts.** Verworfen: dessen Filter steht nicht in
der Adresse, ein Link könnte ihn nicht setzen.

**Das schnelle Ticket auf einer abgeschlossenen Phase ohne Phase anlegen.** Verworfen: es fiele sofort aus
dem Board, und niemand wüsste warum.

## Konsequenzen

- Das Projekt fragt seine Phasen einmal (`useProjectPhases`); Maske und Leiste teilen die Antwort. Jeder
  Schritt der Phasen frischt die Projektliste und alle Ticketabfragen auf.
- `TicketForm`, `TicketRequest` und `TicketRow` tragen die Phase; `TICKET_FORM_FIELDS` nennt `phaseId`. Die
  Tests, die einen ganzen Request vergleichen, nennen jetzt `phaseId: null`.
- Wer die Leiste auf einer weiteren Seite zeigen will, nimmt `ProjectPhases` mit seinen Entwürfen; die
  Wörter stehen in `lib/projectPhase`.

## Abweichungen vom Issue

Keine in der Sache. Die Summe über alle Tickets («7 von 12 Tickets erledigt») steht unter der Leiste, je
Phase steht dieselbe Angabe ohne das Wort «Tickets».

## Offen

- Ob eine Phase im Verlauf eines Tickets stehen soll, entscheidet ein späteres Issue (Backend ADR-0217).
