# ADR-0130 — Zeit am Ticket: der Titel als Vorschlag im Feld, eine Uhr, ein Feld zum Anhalten

- **Status:** Angenommen
- **Datum:** 2026-12-23
- **Verhältnis:** Setzt das Frontend von Issue webux-admin/wx-office#194 um, auf dem Backend-ADR-0218.
  Ergänzt [ADR-0083](ADR-0083-stoppuhr-in-der-kopfzeile.md) um eine zweite Stelle, die das Feld der
  Stoppuhr öffnet, [ADR-0126](ADR-0126-ticket-board-ohne-bibliothek-und-ohne-reihenfolge-von-hand.md) um ein
  Zeichen auf der Karte und [ADR-0086](ADR-0086-auswertung-der-zeiten-filter-in-der-adresse.md) um den
  Parameter `ticket`.

## Kontext

Wer an einem Ticket arbeitet, startet dort die Uhr. Der Titel des Tickets ist ein guter Vorschlag für den
Text der Zeit, aber der Text steht auf der Rechnung des Kunden, und ein Titel ist oft intern gemeint. Es
darf keinen Weg geben, auf dem ein Titel ungelesen verrechnet wird.

Eine Uhr wird auf zwei Arten angehalten: von Hand im Feld der Stoppuhr, oder nebenbei, weil eine andere
startet. Im zweiten Fall sieht niemand den Text.

## Entscheidung

### 1. Der Titel steht nur in einem Feld, das jemand liest

Vorgeschlagen wird in der Schnellzeile, im Dialog «Zeit erfassen» und im Feld der Stoppuhr, sobald ein
Ticket gewählt und der Text leer ist. **Ein Start mit einem Klick schickt keinen Text.** Erst wer die Uhr
öffnet, um sie anzuhalten, sieht den Titel im Feld «Text», und «Stopp» speichert ihn mit, wenn er
stehen bleibt. Wird die Uhr angehalten, weil eine andere startet, bleibt der Eintrag ohne Text.

Solange der Vorschlag unverändert ist, steht darunter: «Vorschlag aus dem Titel des Tickets. So steht er auf
der Rechnung.», ohne den zweiten Satz, wo die Zeit nicht verrechenbar ist. Ein anderes Ziel ersetzt oder
leert einen unveränderten Titel, einen getippten Text nie, und das gilt auch für einen Titel, der schon am
Eintrag oder an der Uhr gespeichert ist. Der Vorschlag gilt nicht als Eingabe: Escape fragt
seinetwegen nicht. Zeichen wie `*` im Titel werden maskiert (`fromPlainText`).

**Ein geleerter Titel kommt nicht zurück.** Dem gespeicherten leeren Text sieht man nicht an, ob ihn jemand
wollte. Darum schlägt das Feld der Stoppuhr den Titel nur vor, wenn beides gilt (`suggestsTitle`): die Uhr
wurde **in diesem Tab mit einem Klick auf einem Ticket gestartet** — gemerkt wird ihre Id im `sessionStorage`,
sie übersteht das Neuladen —, und sie wurde **seither nie gespeichert** (`lockVersion` 0), hier oder auf einem
anderen Gerät. Jedes Speichern beendet den Vorschlag, auch eines vor einem abgewiesenen «Stopp». In jedem
anderen Fall bleibt das Feld leer: lieber kein Vorschlag als einer, den jemand schon gelöscht hat. Auch
innerhalb eines Formulars wird der Titel eines Tickets, dessen Text jemand geleert hat, kein zweites Mal
vorgeschlagen.

### 2. Eine Uhr, ein Feld zum Anhalten

`useTimerField` öffnet das Feld der Stoppuhr aus der Seitenleiste, vom Ticket und aus dem Menü einer Karte;
«Zeit anhalten …» hält also nie blind an. `useTicketClock` ist die eine Schicht für Maske, Board und «Meine
Tickets»: worauf die eigene Uhr läuft, der Start und die Einträge im Menü. Sie liest dieselbe Abfrage wie der
Knopf der Seitenleiste, **eine je Bildschirm und keine je Ticket**. «Stoppuhr läuft: …» steht nur, solange
genau diese Uhr läuft; wird sie anderswo angehalten, geht der Satz weg. Ohne das Projektmodul bietet kein Menü
«Zeit starten» an, weil der Server jeden Start abwiese; anhalten lässt sich, was läuft.

Ein Chip «Zuletzt» nennt nie ein Ticket. Nennt er das Projekt des gewählten Tickets, bleibt das Ticket; mit
einem anderen Ziel sagt das Feld der laufenden Uhr noch vor dem Speichern «Nicht mehr auf T-00042.».

### 3. Die Maske verliert nichts

Das Panel «Zeit» steht rechts unter «Stand und Zuständigkeit»: die Summe, daneben in Worten, wessen Zeit sie
ist, darunter «Zeit starten» und «Zeit erfassen». «Zeit erfassen» ist ein **Dialog** und nicht der Weg nach
«Meine Zeiten» wie beim Projekt, weil die Ticketmaske ein Formular ist. Nimmt das Projekt keine Zeit, stehen
beide Knöpfe still, und der Satz des Backends steht darunter, für Screenreader mit ihnen verbunden.

Der vorgeschlagene Titel ist der des gespeicherten Tickets. Was von seinem Projekt abhängt — ob es Zeit nimmt,
Leistung, «verrechenbar» —, hängt im Zwischenspeicher am Projekt und wird nach dem Speichern der Maske neu
gelesen. Die Leistung im Dialog wartet auf die frische Antwort und ersetzt nie eine gewählte.

### 4. Die Karte sagt «läuft»

Ein Zeichen und das Wort, für Screenreader «Ihre Stoppuhr läuft auf diesem Ticket». Nur die eigene, nie die
einer Kollegin. Dasselbe in «Meine Tickets» unter dem Titel. Sonst bleibt die Karte, wie sie war. Eine Karte
kann jetzt ein Menü haben, ohne ziehbar zu sein: für jemanden, der Zeit erfasst und Tickets nur liest.

### 5. Suche, Woche, Auswertung

Treffer für Tickets stehen in der Suche zuletzt, auf zwei Zeilen: der Titel, darunter «Ticket · Projekt», wo
nötig mit «abgeschlossen». Das Feld heisst weiter «Projekt oder Kunde»; der Tooltip nennt die Tickets, wo sie
zu finden sind. Unter dem Projekt eines Eintrags steht das Ticket als leise zweite Zeile (`EntryTicket`), mit
Link nur, wo die Person es öffnen darf — in der Woche ausserhalb des Knopfs der Zeile, in dem kein Link leben
kann. Verlässt ein geänderter Eintrag sein Ticket, sagt die Zeile danach «Nicht mehr auf T-00042.».

Die Auswertung bekommt das Feld «Ticket», den Reiter «nach Ticket» und den Parameter `ticket` (Id oder
`ohne`), nur wo Projekte und Tickets eingeschaltet sind.

## Verworfene Alternativen

**Den Titel schon beim Start mitschicken.** Verworfen: die nächste gestartete Uhr schriebe ihn ungelesen in
den Eintrag.

**Am Server merken, dass jemand den Titel gelöscht hat.** Verworfen: eine Spalte und ein Feld in der
Schnittstelle für einen Vorschlag. Der Preis ist klein: auf einem anderen Gerät als dem des Starts gibt es
keinen.

**«Zeit erfassen» führt nach «Meine Zeiten».** Verworfen: Getipptes auf der Maske ginge verloren, oder eine
Rückfrage stünde vor jedem Erfassen.

**Je Ticket fragen, ob sein Projekt Zeit nimmt**, um den Eintrag im Menü zu sperren. Verworfen: eine Abfrage
je Karte. Die Ablehnung des Servers nennt den Grund und den Ausweg.

**Den laufenden Stand auf der Karte.** Verworfen: die Zeit steht schon in der Seitenleiste, und jede Karte
müsste jede Minute neu gezeichnet werden.

## Konsequenzen

- Wer die Uhr wechselt, ohne sie zu öffnen, hat einen Eintrag ohne Text. Das Ticket steht daran, und der Text
  lässt sich nachtragen, solange er nicht abgerechnet ist.
- Wer am Computer startet und am Telefon anhält, findet das Feld «Text» leer.
- Wurde das Ticket umbenannt, gilt der alte Titel an einem gespeicherten Eintrag als eigener Text und bleibt
  bei einem Wechsel des Tickets stehen.
- Ein weiterer Bildschirm mit Tickets nimmt `useTicketClock` und zeigt dessen `dialog` einmal.
