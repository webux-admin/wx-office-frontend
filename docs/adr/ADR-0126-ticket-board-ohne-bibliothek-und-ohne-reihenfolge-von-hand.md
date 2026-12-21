# ADR-0126 — Ticket-Board ohne Bibliothek und ohne Reihenfolge von Hand

- **Status:** Angenommen
- **Datum:** 2026-12-21
- **Verhältnis:** Neu. Setzt das Frontend von Issue webux-admin/wx-office#190 um, auf
  [ADR-0125](ADR-0125-tickets-liste-dialog-und-maske.md) und den Backend-ADR-0213
  und ADR-0214. Das Ziehen übernimmt die Grundlage aus
  [ADR-0114](ADR-0114-widgets-ziehen-und-einrasten.md).

## Kontext

Die Liste beantwortet, was zu tun ist. Wo die Arbeit steht, sieht man ihr nicht an: vier Status stehen
untereinander als Wort. Und der häufigste Schritt überhaupt — ein Ticket einen Status weiter — kostet
dort drei Klicks und einen Bildschirmwechsel.

Das Issue verlangt vier Spalten, durch die man Tickets zieht, für ein Projekt und über alle. Es verlangt
dasselbe ohne Maus, und es verlangt eine Antwort darauf, dass zwei Leute dasselbe Ticket bewegen.

## Entscheidung

### 1. Vier feste Spalten, eine feste Reihenfolge

Offen, In Arbeit, Zu prüfen, Erledigt. «Verworfen» hat keine Spalte und steht darum auch nicht im Menü
der Karte. «Erledigt» trägt den Zusatz «letzte 14 Tage», und «Ältere in der Liste» führt zum Rest; jede
andere Spalte sagt «100 von 1’284 Tickets» mit einem Link, sobald der Server sie abschneidet.

**Ziehen ändert den Status und nichts anderes.** In der Spalte gilt die Reihenfolge jeder Liste:
Priorität, Termin, Nummer. Solange jemand eine Karte hält, steht an dem Platz, an dem sie landen wird,
ein gestricheltes Feld in ihrer Höhe, und die Spalte ist getönt. Wohin man innerhalb der Spalte zeigt,
spielt keine Rolle.

### 2. Board ist die Vorgabe, und die Wahl steht in der Adresse

`ansicht=board` oder `ansicht=liste`, bei «Alle Tickets» neben den Filtern, am Projekt neben
`register=tickets`. Wer umschaltet, dessen Wahl merkt sich der Browser (`webux.tickets.view`), für beide
Orte dieselbe. Fehlt der Parameter, gilt in dieser Reihenfolge:

1. Nennt die Adresse einen **Status**, ist es die Liste: der Link von gestern (`?status=DONE`) zeigt
   weiter, was er meinte.
2. Was der Browser sich gemerkt hat.
3. Das Board.

### 3. Der Filter Status gehört der Liste

Auf dem Board **ist** die Spalte der Status. Wer von der Liste zum Board wechselt, verliert darum
diesen einen Filter; alle anderen gehen mit, in beide Richtungen. «Ältere in der Liste» öffnet die Liste
mit gesetztem Status als neuen Schritt im Verlauf — «Zurück» führt zum Board —, und dieser Ausflug
ändert die gemerkte Wahl nicht.

Das Board zeigt vier Schnellfilter: Suche, Zugewiesen, Priorität, «Nur meine». Projekt, Art und «Nur
überfällige» stehen nur da, wo sie gerade einschränken: ein Filter, der wirkt und nicht zu sehen ist,
sieht aus wie ein leeres Board.

### 4. Die Karte trägt sieben Angaben

Nummer, Projekt (nicht im Projekt selbst), Titel über höchstens drei Zeilen, Priorität, Art, Termin,
Initialen. Priorität und «überfällig» stehen als Wort. Die Spalten sind durch Linien getrennt und nicht
gefüllt; es gibt keine Karte in einer Karte.

Der Titel ist der Link und reicht über die ganze Karte. Was auf ihr handelt — Griff, Menü —, liegt
darüber und kommt im Dokument **danach**, damit Tab vom Ticket zu seinem eigenen Menü geht.

### 5. Ziehen über `followPointer`, jetzt in `src/lib`

Der Baustein der Übersicht zieht um und lernt zwei Dinge, beide abgeschaltet, wo niemand sie verlangt:
`sideways` rollt einen Behälter seitlich, wenn die Karte an seinen Rand kommt, `clickable` lässt einen
Druck ohne Bewegung ein Klick bleiben. Für die Übersicht ändert sich nichts.

- **Maus:** überall auf der Karte. **Finger und Stift:** nur am Griff, der nur dort erscheint, wo es
  einen Finger gibt. Überall sonst rollt der Finger die Seite.
- **Escape** gibt auf. Ein Klick nach dem Loslassen öffnet nichts.
- **Vom ersten Zug an steht das Board still**, wie es beim Druck war. Eine Antwort, die in dieser Zeit
  eintrifft, wartet; sonst nähme sie jemandem die Karte aus der Hand.
- Losgelassen gleitet die Karte in 200 ms an ihren Platz, ohne Bewegung bei `prefers-reduced-motion`.

### 6. Die Karte liegt sofort am neuen Ort

Ein Zug wird **über** das gelesene Board gelegt, bis der Server geantwortet hat, statt in den Cache
geschrieben zu werden. Weist er ab, wird er weggenommen, und die Karte ist von selbst zurück; ein
Rückbau, der etwas vergessen könnte, entfällt. Züge gehen der Reihe nach hinaus: wer eine Karte
weiterschickt, bevor der erste Schritt beantwortet ist, nennt als `from`, wo sie nach ihm steht.

Bei `409` liest das Board das Ticket und sagt, was es weiss: «Jemand war schneller: T-00007 steht auf
«Erledigt», zuletzt geändert von keller.» Steht das Ticket noch, wo es stand, lag es an etwas anderem —
einem inzwischen archivierten Projekt —, und der Satz des Servers gilt.

Kommt jemand ins Fenster zurück, lädt das Board neu, auch wenn die Daten jung sind. Live wird nichts.

### 7. Alles geht ohne Maus

Jede Karte ist mit Tab erreichbar, Enter öffnet, ihr Menü bietet «Verschieben nach» mit den drei
anderen Spalten und «Zuweisen an …». Nach einem Schritt **bleibt der Fokus bei der Karte**, auch wenn sie
zurückspringt. Jeder Schritt wird genau einmal angesagt, über eine einzige Zeile `role="status"`; eine
Absage kommt über die Meldung und nicht noch einmal über diese Zeile.

Das Menü ist ein neuer Baustein, `ActionMenu`: drei Punkte, Pfeiltasten, Pos1 und Ende, Escape.

### 8. Unter 1024 px eine Spalte

Darüber steht ein Umschalter mit den vier Spalten. Verschoben wird über das Menü; gezogen wird nicht,
weil es kein Ziel gibt. Geht eine Karte fort, steht der Fokus auf der Nachbarkarte, und die Zeile sagt
sichtbar, wohin sie ging.

### 9. «+» im Kopf von «Offen»: Titel und Enter

Über alle Projekte kommt das Projekt dazu, vorbelegt aus dem Filter. Das Feld bleibt für das nächste
Ticket offen, wie der Dialog mit «Speichern und nächstes». Alles andere behält seine Vorgabe.

### 10. Wer nicht bewegen darf, bekommt nichts angeboten

Ohne `TICKET_WRITE` fehlen Menü, Griff und «+», und die Maus hebt nichts auf. Eine Karte eines
archivierten Projekts trägt ein kleines Schloss mit dem Satz «Nur lesen, das Projekt ist archiviert».
Ist das Ticketmodul aus, gibt es die Seite nicht. Ist nur das **Projektmodul** aus, nimmt der Server
keine neuen Tickets: dann fehlen «+» und «Neues Ticket», in der Liste wie auf dem Board, und was da ist,
lässt sich weiter bewegen.

## Begründung

**Zu 1:** Eine Reihenfolge von Hand bräuchte einen Rang je Ticket, der bei jedem Zug mehrere Zeilen
ändert, und sie wäre bei zwanzig Leuten die Reihenfolge des Letzten. Priorität und Termin sagen
dasselbe, und jeder kann sie begründen.

**Zu 2:** Wer das Board nicht mag, sieht es einmal. Umgekehrt fände, wer die Liste vorfindet, das Board
vielleicht nie.

**Zu 5:** Die Übersicht hat Zeigererfassung, Bildtakt, Rand und Abbruch schon gelöst. Es fehlten zwei
Schalter, keine Bibliothek.

**Zu 6:** Mit einer Schicht über den Daten kann ein Neuladen mitten im Zug die Karte nicht für einen
Moment zurückwerfen. Mit einem Schreiben in den Cache müsste jedes Neuladen angehalten werden.

## Verworfene Alternativen

**Eine Bibliothek** (dnd-kit, Pragmatic drag and drop). Sie bringen Sortieren in der Spalte mit, das es
hier nicht gibt, und eine eigene Bedienung mit der Tastatur, die neben dem Menü eine zweite wäre.

**HTML5 Drag and Drop.** Kein Finger, kein eigenes Aussehen der gehaltenen Karte.

**Mit den Pfeiltasten ziehen** (Leertaste nimmt auf, Pfeile bewegen). Niemand findet es ohne
Anleitung, und es belegt Tasten, mit denen ein Vorleseprogramm liest. Ein Menü nennt die Spalten beim
Namen.

**Den Status mitnehmen und die anderen Spalten leeren.** Ein Board mit drei leeren Spalten beantwortet
keine Frage.

**Mit dem Finger lange drücken statt eines Griffs.** Das System des Telefons und das Rollen der Seite
streiten sich darum.

**Den Namen dessen, der schneller war, auflösen.** Der Server gibt `changedBy` als Benutzernamen; der
Name bräuchte eine weitere Anfrage. Genannt wird, was da ist.

**Laufend aktualisieren.** Ausdrücklich nicht Teil des Issues.

## Konsequenzen

- **Die Reihenfolge steht jetzt zweimal**: `TicketQueries.DEFAULT_ORDER` und `compareTickets`. Der
  Browser braucht sie nur für den Augenblick zwischen Loslassen und Antwort; danach gilt der Server. Wer
  die eine ändert, ändert die andere.
- `ticketBoardsKey` beginnt mit `ticketsKey(tenantId)`: jede Änderung an Tickets erneuert auch das Board.
- `ActionMenu` könnte die Menüs in `SplitButton`, in den Widgets und bei den Geschäftsjahren ablösen.
  Hier wurde nichts davon angefasst.
- **Bestehende Tests, die die Liste meinen, sagen es jetzt**: `TicketListPage.test.tsx`,
  `ProjectTickets.test.tsx` und `ProjectPage.test.tsx` rufen vorher `rememberTicketView('liste')`, weil
  die Vorgabe gewechselt hat. Ihre Aussagen sind unverändert.
- Geprüft in Chromium bei 1440, 1180, 1024 und 390 px, hell und dunkel, mit Maus, Tastatur und
  nachgestelltem Finger. Szenario I1 in `docs/e2e-testszenarien.md`.

## Abweichungen vom Issue

Keine. Was es offen liess, steht oben unter 2, 3, 5 (Griff) und 9 (bleibt offen).

## Offen

- «Meine Tickets» (#191), Kommentare, Checkliste und Verlauf (#192), Phase (#193), Zeiten (#194),
  Anhänge (#195). Keines davon gehört ohne eigenen Grund auf die Karte.
- Nicht geprüft: ein echtes Tablet und ein echtes Vorleseprogramm.
