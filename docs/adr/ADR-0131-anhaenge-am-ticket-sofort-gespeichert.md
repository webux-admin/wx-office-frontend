# ADR-0131 — Anhänge am Ticket: sofort gespeichert, nie im Browser geöffnet

- **Status:** Angenommen
- **Datum:** 2026-12-24
- **Verhältnis:** Setzt das Frontend von Issue webux-admin/wx-office#195 um, auf dem Backend-ADR-0219.
  Ergänzt [ADR-0128](ADR-0128-kommentare-checkliste-und-verlauf-in-der-ticketmaske.md) um ein drittes Stück
  der Maske, das sich selbst speichert.

## Kontext

Der häufigste Anhang ist ein Screenshot, und er liegt in der Zwischenablage, nicht als Datei auf der Platte.
Wer ihn anhängt, tippt meistens gerade an der Beschreibung. Das Anhängen darf weder das Getippte verlieren
noch das Einfügen von Text stören, und eine Datei, die nicht ankam, darf niemand für angehängt halten.

## Entscheidung

### 1. Drei Wege, und Strg+V gilt auf der ganzen Maske

Hineinziehen auf das Panel, «Dateien wählen» und Einfügen. Eingefügt wird irgendwo auf der Maske, auch aus dem
Feld «Beschreibung» heraus. **Liegt in der Zwischenablage auch Text, und der Fokus steht in einem Textfeld, so
bleibt es ein gewöhnliches Einfügen**: Word und Excel legen zu ihrem Text ein Bild dazu. Unter einem offenen
Dialog gilt der Griff nicht.

Ein Screenshot heisst im Browser immer `image.png`. Er bekommt den Namen «Screenshot 2026-12-24 14-05-09.png»
in Zürcher Zeit, damit zwei davon zu unterscheiden sind.

Eine Datei, die neben das Panel fällt, tut nichts. Ohne diese Regel öffnete der Browser sie und verliesse die
Maske samt dem Getippten (`useDropGuard`).

### 2. Jede Datei geht sofort hinaus, eine nach der anderen

Unabhängig von «Speichern», mit Balken und «Abbrechen». Nacheinander, damit sie in der gegebenen Reihenfolge
stehen; eine abgewiesene hält die nächste nicht auf. Zu gross, leer, falsche Endung und «schon zwanzig» sagt
die Maske, bevor etwas hinausgeht. Über den Inhalt entscheidet das Backend, und sein Satz steht an der Datei.

`api.uploadTracked` benützt `XMLHttpRequest`: `fetch` nennt keinen Fortschritt beim Hochladen.

«Erneut versuchen» gibt es nur nach einem Verbindungsfehler oder `5xx`. Was das Backend abgewiesen hat, wird
beim zweiten Mal nicht besser.

### 3. Was nicht angekommen ist, zählt als ungespeichert

Eine Datei unterwegs oder gescheitert gehört zur einen Frage beim Weggehen. «Speichern» sichert das Ticket und
bleibt offen: «Das Ticket ist gespeichert, diese Datei noch nicht.» «Verwerfen» bricht die Übertragung ab
(`FormMask.onDiscard`). Beim Schliessen des Tabs fragt der Browser.

### 4. Bilder werden gezeichnet, alles andere nur heruntergeladen

Ein Bild wird mit der Anmeldung geladen und aus seinen Bytes in ein `<img>` gesetzt; die Adresse dafür wird
wieder freigegeben. Kein `<iframe>`, kein neuer Tab, keine PDF-Vorschau.

Von selbst lädt die Maske Bilder nur, **bis zusammen 10 MB** erreicht sind, die ältesten zuerst. Die übrigen
zeigen ein Zeichen und laden beim Öffnen. Die Bytes liegen im Cache neben den Tickets, nicht darunter
(`['ticket-files', …]`), sonst lüde jeder Haken in der Checkliste alle Bilder neu.

### 5. Löschen fragt, und die Maske sagt, was nicht hierher gehört

«Anhang löschen?» nennt Datei und Person. Neben dem Feld steht, dass Rechnungen und Verträge nicht hierher
gehören. Hängen Dateien von anderen am Ticket, bietet die Maske «Löschen» am Ticket nicht an. Karte und Liste
zeigen die Büroklammer mit der Zahl nur, wo es etwas zu zählen gibt. Wer nur liest und keine Dateien vorfindet,
sieht kein Panel.

## Begründung

**Zu 1:** Den Griff nur im Panel anzubieten hiesse, vorher dorthin zu klicken. Niemand täte das, und das Bild
verschwände ohne ein Wort, weil ein Textfeld keine Bilder nimmt.

**Zu 2:** Eine Datei mit dem Formular zu sammeln hiesse, bei «Speichern» auf 10 MB zu warten und bei einem
`409` nicht zu wissen, was davon angekommen ist. Kommentar und Checkliste speichern sich auch selbst.

**Zu 4:** Die Bytes kommen von fremden Leuten. In einem `<img>` läuft kein Skript.

## Verworfene Alternativen

**Eine Bibliothek zum Hochladen oder für die Bildergalerie.** Verworfen: es sind ein Feld, ein Balken und ein
bestehender Dialog.

**Alle Bilder von selbst laden.** Verworfen: zwanzig Bilder zu 10 MB sind 200 MB beim Öffnen eines Tickets.

**Bei jedem Weg aus der Maske fragen**, auch über die Seitenleiste. Verworfen: die Seitenleiste fragt in der
ganzen Anwendung nicht (ADR-0048). Die Übertragung läuft dort weiter.

**Dateien schon beim Dialog «Neues Ticket».** Nicht gebaut: vor dem Speichern gibt es kein Ticket, an dem sie
hängen könnten.

## Konsequenzen

- **Wer die Maske über die Seitenleiste verlässt, erfährt nicht, wenn die Datei danach scheitert.** Sie fehlt
  dann am Ticket.
- Wer eine Übertragung im letzten Augenblick abbricht, findet die Datei unter Umständen trotzdem am Ticket. Die
  Liste wird danach neu gelesen und zeigt es.
- Ein beschädigtes Bild mit richtiger Signatur nimmt das Backend an. Die Vorschau zeigt dann ein Zeichen, der
  Download bleibt.
- Die Arten stehen zweimal, hier als Endungen und im Backend als `AttachmentKind`. Wer eine hinzufügt, ändert
  beide.
