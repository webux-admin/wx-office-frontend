# ADR-0132 — Kunde und Projekt am Ticket: zwei Felder, eine Angabe

- **Status:** Angenommen
- **Datum:** 2026-12-28
- **Verhältnis:** Setzt das Frontend von Issue webux-admin/wx-office#199 um, auf dem Backend-ADR-0222.
  Ergänzt [ADR-0125](ADR-0125-tickets-liste-dialog-und-maske.md) um das Feld «Kunde» und den
  Filter `kunde` und [ADR-0130](ADR-0130-zeit-am-ticket-titel-als-vorschlag-im-feld.md) um Tickets ohne
  Projekt.

## Kontext

Ein Ticket ist für einen Kunden, das Projekt ist freiwillig. Mit Projekt ist der Kunde immer der des
Projekts, und ein internes Projekt hat keinen. Zwei Felder nebeneinander, die voneinander abhängen, dürfen
niemandem etwas wegnehmen, ohne dass er es sieht.

## Entscheidung

### 1. Ein Baustein für beide Felder: `TicketTargetFields`

Dialog, Schnellzeile und Maske zeigen «Kunde» und «Projekt» aus derselben Komponente.

| Handlung | Folge |
|---|---|
| Projekt wählen | «Kunde» zeigt dessen Kunden |
| anderen Kunden wählen | «Projekt» und «Phase» werden leer |
| Kunden wählen | «Projekt» bietet nur noch seine Projekte an |
| Projekt leeren | der Kunde bleibt stehen |
| internes Projekt | «Kunde» sagt «Internes Projekt, kein Kunde» und ist nicht mehr Pflicht |

Das Formular hält **entweder** den Kunden **oder** das Projekt, wie das Backend. Der Kunde eines Projekts
kommt aus dem gespeicherten Ticket oder aus der Antwort zum gewählten Projekt, nie aus einer zweiten Angabe im
Formular.

### 2. Ohne Projektmodul fehlt das Feld «Projekt»

«Neues Ticket» steht trotzdem da. An einem Ticket, das schon ein Projekt hat, bleibt das Feld, damit es sich
wegnehmen lässt.

### 3. Eine Spalte «Kunde und Projekt»

Der Kunde steht oben, das Projekt leiser darunter, die Phase wie bisher am Schluss. Karte und Übersicht haben
eine Zeile: «Muster AG · Website».

### 4. Der Filter «Kunde» steht in der Adresse

`kunde` neben `projekt`. Wer den Kunden wechselt, nimmt das Projekt aus dem Filter. Im Register eines Projekts
fehlen beide. In der Liste von «Alle Tickets» stehen die Felder auf breiten Bildschirmen in
zwei Reihen zu vier; sieben in einer Reihe schnitten schon bei 1280 Pixeln die Namen ab.

### 5. Zeit

Die Uhr startet auf einem Ticket ohne Projekt auch bei abgeschaltetem Projektmodul. Leistung und
«verrechenbar» fragt die Oberfläche dann zum Kunden. Ein Chip «Zuletzt» mit dem Kunden des Tickets lässt das
Ticket stehen.

## Begründung

**Zu 1:** Hielte das Formular beides, müsste es beide abgleichen, und eine langsame Antwort zum Projekt
überschriebe einen Kunden, den jemand inzwischen gewählt hat.

**Zu 3:** Eine zehnte Spalte hätte auf einem Laptop den Titel zusammengedrückt, und Kunde und Projekt liest
man zusammen.

## Verworfene Alternativen

- **Ein Feld «Projekt oder Kunde»** wie bei der Zeit. Dort muss die Eingabe schnell gehen und darf leer
  bleiben. Hier ist der Kunde Pflicht, und in einem gemeinsamen Feld sähe man nicht, dass das Projekt fehlt.
- **«Kunde» sperren, sobald ein Projekt gewählt ist.** Um den Kunden zu wechseln, müsste man zuerst das
  Projekt leeren, und niemand sagt einem das.
- **Beim Wechsel des Kunden nachfragen.** Beide Felder stehen nebeneinander, und gespeichert ist noch nichts.
- **Ein Schalter «Internes Ticket».** Ob etwas intern ist, sagt das Projekt.

## Konsequenzen

- Wer ein internes Projekt vom Ticket nimmt, muss einen Kunden wählen; das Feld sagt es beim Speichern.
- Eine gespeicherte Adresse mit `projekt` gilt weiter.

## Abweichungen vom Issue

Keine.

## Offen

Nichts.
