# ADR-0125 — Tickets: Liste, Dialog, Maske und Register am Projekt

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Neu. Setzt das Frontend von Issue webux-admin/wx-office#189 um, auf den
  Backend-ADR-0213 und ADR-0214. Der Filter in der Adresse folgt
  [ADR-0086](ADR-0086-auswertung-der-zeiten-filter-in-der-adresse.md), die Kachel auf der Übersicht
  [ADR-0119](ADR-0119-jedes-modul-als-kachel-auf-der-uebersicht.md).

## Kontext

Tickets werden mehrmals am Tag angefasst, oft nur kurz: drei Dinge notieren, zwei davon jemandem
geben, eines auf «Erledigt» setzen. Eine Maske, die für einen Vertrag richtig ist, ist dafür zu
schwer.

Dieselben Tickets erscheinen an zwei Orten — über alle Projekte und an einem —, und das Board (#190)
und «Meine Tickets» (#191) folgen. Was diese Stufe baut, wird dort gebraucht.

## Entscheidung

### 1. Ein Ordner «Tickets» gleich nach «Projekte»

Mit «Alle Tickets» (`/tickets`) als vorläufig einzigem Kind, hinter `TICKET` und `TICKET_READ`. Als
Kachel auf der Übersicht heisst er `allTickets`; `myTickets` bleibt für #191 frei.

### 2. «Neues Ticket» ist ein Dialog, der offen bleiben kann

Der Titel hat den Fokus, dann Projekt, zugewiesen, Priorität, Termin, darunter Art und Beschreibung.
**«Speichern und nächstes»** behält Projekt und Person, leert den Rest, setzt den Fokus wieder in den
Titel und sagt, was gespeichert ist. Was von selbst stehen bleibt, gilt nicht als Änderung: wer nach dem
dritten Ticket schliesst, wird nicht gefragt.

Danach steht neben dem Knopf «T-00012 «Logo ersetzen» ist erfasst.» mit Link, weil ein neues Ticket
unter einem Filter oder auf einer anderen Seite stehen kann. Der Dialog gehört der Seite
(`useNewTicket`) und nicht dem Knopf im leeren Zustand: der verschwindet mit dem ersten Ticket.

### 3. Der Filter steht in der Adresse, mit deutschen Namen

`suche`, `status`, `person`, `prioritaet`, `art`, `projekt`, `ueberfaellig=ja`. **Die Namen sind ein
Vertrag**: ein weitergegebener Link muss auch nächstes Jahr stimmen. `status=alle` und
`person=niemand` sind Wörter; was die Adresse Unbekanntes nennt, zählt nicht. Personen und Projekte
stehen nur mit ihrer Id darin.

Ohne Filter zeigt die Liste, was nicht abgeschlossen ist; das Feld nennt es («Nicht abgeschlossen»).
Am Projekt hält das Register seinen Filter für sich, denn die Adresse gehört dort dem Projekt.

### 4. Die Reihenfolge ist fest, und «überfällig» kommt vom Server

Kein Spaltenkopf sortiert. Priorität und Status stehen als Wort, Zeichen und Farbe helfen nur beim
Überfliegen; «überfällig» steht ausgeschrieben neben dem Termin.

### 5. «Zuweisen an …» für alle angekreuzten Zeilen

Angekreuzt wird über Seiten hinweg. Ein anderer Filter nimmt die Häkchen weg: was niemand mehr sieht,
soll niemand weitergeben. Im Dialog muss eine Person **oder** «Niemand» gewählt werden, denn «Niemand»
nimmt jemandem die Arbeit weg und ist keine Vorgabe. Weist der Server ab, bleibt alles angekreuzt.

### 6. Auf der Maske speichert «Speichern» — ausser «Mir zuweisen»

Links Titel und Beschreibung, rechts Stand und Zuständigkeit. Auch der **Status** gehört zum Formular
und geht beim Speichern als eigener Schritt mit `from` und `to`. Nach dem Speichern führt die Maske
dorthin zurück, woher das Ticket geöffnet wurde: Liste mit Filter oder Register am Projekt.

**«Mir zuweisen»** speichert sofort, mit einem Klick, und lässt die Maske mit allem Getippten offen.

### 7. Wer schneller war, nimmt niemandem die Arbeit weg

Kommt ein neuerer Stand, legt `rebaseTicketForm` das Getippte darauf. Nur wo beide **dasselbe** Feld
geändert haben, bleibt der alte Stand die Grundlage, das Speichern wird mit `409` abgewiesen, und
«Verwerfen und neu laden» ist eine bewusste Handlung.

### 8. Wer nur liest, bekommt nichts angeboten

Mit `TICKET_READ` allein fehlen «Neues Ticket», Häkchen, «Zuweisen an …», «Mir zuweisen», «Speichern»
und «Löschen»; die Beschreibung steht gesetzt da statt in einem gesperrten Editor. Auf einem
archivierten Projekt gilt dasselbe für alle, und der Satz des Servers sagt, warum.

### 9. Das Register «Tickets» am Projekt

Zwischen «Stammdaten» und «Zeiten», mit eigenem Schalter und Recht: es erscheint auch ohne
Zeiterfassung. `?register=tickets` öffnet es bei der Ankunft, damit ein Ticket dorthin zurückführt. Neue
Tickets gibt es dort, solange das Projekt offen oder aktiv ist.

## Begründung

**Zu 2:** Wer nach einer Besprechung fünf Punkte notiert, will fünf Titel tippen. Eine eigene Adresse
`/tickets/neu` wäre ein Bildschirmwechsel je Punkt.

**Zu 6:** Ein `select` meldet jede Pfeiltaste. Würde der Status sofort gespeichert, hätte, wer mit der
Tastatur von «Offen» zu «Erledigt» geht, zwei Schritte gespeichert, die niemand wollte. Ein einzelner
Klick auf «Mir zuweisen» hat dieses Problem nicht. Das schnelle Verschieben ist die Aufgabe des Boards.

**Zu 7:** Bei Datensätzen, die mehrere am selben Tag anfassen, ist «neu laden und wiederholen» für jede
fremde Änderung zu viel: meistens betrifft sie ein anderes Feld.

## Verworfene Alternativen

**Mehrere Status auf einmal filtern.** Der Server kann es. Ein Feld mit «Nicht abgeschlossen», jedem
Status und «Alle» beantwortet die Fragen, die jemand hat, und die Gruppen zeigt das Board.

**Die Häkchen über einen Filterwechsel behalten.** So liesse sich eine Auswahl zusammensuchen. Wer
«Zuweisen» drückt, sähe aber nicht, welche Tickets er weitergibt.

**Der Status als Reihe von Knöpfen auf der Maske.** Fünf Knöpfe für etwas, das das Board besser kann.

**Eigene Spaltenwahl (`listview`).** Sieben Spalten brauchen keine; siehe Backend-ADR-0214.

**«Überfällig» oder die Reihenfolge im Browser rechnen.** Zwei Uhren, zwei Antworten.

## Konsequenzen

- **Für die nächsten Stufen gebaut:** `TicketTable`, `TicketFilters`, `useNewTicket`, `TicketFields`
  und die Zeichen in `TicketMarks` nehmen Filter, Herkunft und leeren Zustand von aussen.
- **Alles unter einem Schlüssel:** `ticketsKey(tenantId)` ist der Anfang jeder Abfrage der Tickets; eine
  Änderung erneuert sie alle. Speichern und Statusschritt am Projekt tun es auch.
- **Zwei Anfragen beim Speichern von Text und Status.** Scheitert die zweite, ist die erste gespeichert,
  und die Maske steht auf dem neuen Stand.
- `navGroupsPutTheTimesBesideTheProjectsTest` erwartet «Zeiten» jetzt eine Stelle weiter hinten.
- Geprüft mit Unit-Tests in jsdom, nicht in einem Browser.

## Abweichungen vom Issue

Keine.

## Offen

- Umschalter Board/Liste (#190), «Meine Tickets» vor «Alle Tickets» (#191), Kommentare, Checkliste und
  Verlauf (#192), Phase (#193), Zeiten (#194), Anhänge (#195).
- Szenarien in `docs/e2e-testszenarien.md`: mit dem Board, wenn der Ablauf vollständig ist.
