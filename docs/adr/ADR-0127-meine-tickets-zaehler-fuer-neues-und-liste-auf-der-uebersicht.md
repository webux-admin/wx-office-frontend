# ADR-0127 — «Meine Tickets»: Zähler für Neues, Liste auf der Übersicht

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Setzt das Frontend von Issue webux-admin/wx-office#191 um, auf
  [ADR-0125](ADR-0125-tickets-liste-dialog-und-maske.md),
  [ADR-0126](ADR-0126-ticket-board-ohne-bibliothek-und-ohne-reihenfolge-von-hand.md) und den
  Backend-ADR-0215. Ergänzt den Zähler aus
  [ADR-0043](ADR-0043-klaerungskorb-ein-grid-statt-einer-tabelle.md) um zugeklappte Ordner.

## Kontext

Wer ein Ticket zugewiesen bekommt, soll es ohne E-Mail merken: an einer Zahl im Menü und an einer Liste
auf der Übersicht. Und wer morgens anfängt, soll auf einer Seite sehen, was heute dran ist.

Zwei Dinge gab es dafür noch nicht. Die Zähler im Menü stehen an Einträgen, die Einträge der Tickets aber
in einem Ordner, der auf jedem anderen Bildschirm zugeklappt ist. Und der Status eines Tickets liess sich
nur auf dem Board oder in der Maske ändern, nicht in einer Zeile.

## Entscheidung

### 1. Der Zähler zählt nur Neues, und ein zugeklappter Ordner zeigt ihn

`MY_TICKETS` in `useNavCounters` zeigt `unseen`: was jemand anderes zugewiesen hat und noch nicht
geöffnet wurde. Vorgelesen und auf der Kachel heisst er «3 neu», nicht «3 offen» (`navCountText`).

**Ein zugeklappter Ordner trägt die Zahlen seiner Einträge.** Aufgeklappt steht die Zahl nur am Eintrag.
Das gilt für alle Ordner, also auch für «Klärung» unter «Bank».

Die Zahl steht weiss auf Grün, in der schmalen Leiste ist der Punkt hell. Bisher trug sie das Grün für
helle Flächen und war im hellen Erscheinungsbild auf der dunklen Seitenleiste nicht zu lesen.

Aufgefrischt wird er wie die übrigen: nach 60 Sekunden, und wenn jemand ins Fenster zurückkommt. Dazu bei
jeder Änderung an einem Ticket und beim Öffnen, weil sein Schlüssel mit `ticketsKey(tenantId)` beginnt.

### 2. Die Maske meldet jedes Öffnen

`useTicketSeen` schickt beim Öffnen von `/tickets/:id` einmal `POST …/seen`, für jeden, und erneuert
danach nur die Abfragen von «Meine Tickets». Scheitert es, bleibt das Ticket neu, und niemand liest eine
Fehlermeldung dazu.

### 3. Die Seite: fünf Gruppen, eine Tabelle

`/meine-tickets`, erster Eintrag im Ordner «Tickets». Gruppe, Reihenfolge und «überfällig» kommen vom
Server. Die Überschrift einer Gruppe steht als Zeile in der Tabelle (`sectionTitle`). Gefiltert und
sortiert wird hier nicht; das kann «Alle Tickets».

Der Titel ist der Link, wie auf der Karte des Boards. Auf dem Telefon fallen Nummer, Projekt und
Priorität weg, damit der Status, den man hier ändert, zu sehen ist. Der Termin steht dort unter dem
Titel, weil die Gruppen nach ihm geordnet sind.

Kommt jemand ins Fenster zurück, lädt die Seite neu, wie das Board.

### 4. Der Status in der Zeile ist ein Knopf

Der Status ist dasselbe Abzeichen wie überall, mit einem kleinen Pfeil: es öffnet «Status ändern auf» mit
den vier anderen, auch «Verworfen» (`TicketStatusMenu` auf `ActionMenu`). Ohne `TICKET_WRITE` und auf
einem archivierten Projekt ist es nur das Abzeichen.

Geändert wird mit `from`, wie auf dem Board, und mit derselben Schicht über den Daten; sie heisst jetzt
`useTicketMoves` und dient beiden. Der neue Status steht sofort da. **Ein abgeschlossenes Ticket verlässt
die Liste erst, wenn der Server es bestätigt hat.** Dann steht der Fokus auf der Zeile, die nachrückt, bei
der letzten auf der davor, und ist die Liste leer, auf «Alle Tickets». Angesagt wird der Schritt einmal.

### 5. Das Widget ist eine Liste und heisst `myTickets`

Es zeigt so viele Zeilen, wie seine Höhe erlaubt (`listRowsThatFit`, wie «Nachfassen»), und sagt im Kopf
«5 von 12». Je Zeile Priorität, Titel, Projekt und Termin; ein langer Titel wird gekürzt, bevor das
Projekt weichen muss. Der Titel des Widgets führt zur Seite;
`WidgetList` nimmt dafür `to`.

Im Standard steht es vor den anderen Listen und wie sie nur, wenn es etwas zu zeigen hat. Eine
gespeicherte Anordnung bleibt, wie sie ist.

Dazu kommt die Kachel, die jeder Menüeintrag bekommt: `myTicketList`, mit dem Zähler.

### 6. Neu ist ein Punkt und ein Wort

Der Punkt steht vor dem Titel, und davor liest ein Vorleseprogramm «Neu: ». Der Titel ist dazu halbfett.
In der schmalen Zeile des Widgets stehen für Priorität und «überfällig» nur die Zeichen, das Datum
daneben in der Farbe der Warnung; die Wörter bleiben für das Vorleseprogramm.

## Begründung

**Zu 1:** Eine Zahl, die nie weggeht, liest nach einer Woche niemand mehr. Offene Tickets hat jeder
immer. Und ohne die Zahl am Ordner sähe sie nur, wer schon bei den Tickets ist — dann braucht sie
niemand.

**Zu 2:** Die Maske weiss nicht sicher, wem das Ticket gerade gehört: was sie zeigt, kann aus dem Cache
und von vor der Zuweisung sein. Der Server weiss es und antwortet allen gleich.

**Zu 4:** Verschwände die Zeile beim Klick und käme bei einer Absage zurück, spränge die Liste zweimal.
Eine Sekunde «Erledigt» an ihrem Platz sagt ausserdem, was geschehen ist.

**Zu 5:** Eine Kachel mit einer Zahl sagt nicht, was zu tun ist. Die Liste schon.

## Verworfene Alternativen

**Den Ordner «Tickets» immer aufgeklappt lassen**, damit die Zahl am Eintrag steht. Verworfen: das Menü
würde für alle länger, wegen einer Zahl, die meistens null ist.

**Die Zahl in der Kopfzeile, mit einer Glocke.** Verworfen: ein zweiter Ort für Hinweise, der eine eigene
Liste, ein «alle gelesen» und bald Einstellungen verlangt.

**Den Status mit einem Auswahlfeld in der Zeile ändern.** Verworfen: ein `select` ändert mit den
Pfeiltasten bei jedem Schritt, und zwölf Felder untereinander sehen aus wie ein Formular.

**Ein Häkchen «Erledigt» in der Zeile.** Verworfen: es gibt fünf Status, und «Zu prüfen» ist für die
meisten der richtige nächste.

**`seen` nur schicken, wenn die Maske die Person für zuständig hält.** Verworfen: siehe Begründung zu 2.

**Die Kachel `myTicketList` weglassen, weil es das Widget gibt.** Verworfen: die Regel «jeder Menüeintrag
hat eine Kachel» wäre die erste mit einer Ausnahme, und wer nur die Zahl will, bekommt sie so.

## Konsequenzen

- **`ActionMenu` nimmt ein Abzeichen als Auslöser** und hält Klicks auf sein Menü von der Zeile fern.
- **Alle Zähler im Menü sind jetzt lesbar**, nicht nur dieser.
- **«Klärung» zeigt ihre Zahl jetzt auch am zugeklappten Ordner «Bank».** Die übrigen Zähler stehen an
  Einträgen ohne Ordner. Gefragt wird nur, wo der Eintrag sichtbar ist: Recht und Modul sind vorher
  geprüft.
- Die Übersicht fragt für den Standard einmal mehr: ob es ein eigenes Ticket gibt.
- **Bestehende Tests, die sich mit der Regel geändert haben:** in `navigation.test.ts` hat der Ordner
  «Tickets» jetzt zwei Einträge.
- Geprüft in Chromium bei 1440 und 390 px, hell und dunkel. Szenario I2 in `docs/e2e-testszenarien.md`,
  mit einer neuen Benutzerin «Nora Nachbar». `Api.signIn` der Browsertests beginnt seither ohne Cookies:
  in einem Szenario meldete es sich sonst über die Sitzung der offenen Seite an und beendete sie.

## Abweichungen vom Issue

- **Die Zahl steht auch am zugeklappten Ordner.** Das Issue nennt nur den Eintrag; dort allein sähe sie
  auf der Übersicht niemand.

## Offen

- Kommentare, Checkliste und Verlauf (#192), Phase (#193), Zeiten (#194), Anhänge (#195).
- Nicht geprüft: ein echtes Vorleseprogramm.
