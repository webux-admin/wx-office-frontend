# ADR-0111 — Die Detailauflösung im Kontodialog und die wartende Sammelbuchung auf vier Bildschirmen

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Masken von Issue webux-admin/wx-office#169 um, auf Backend-ADR-0200
  «Die Detailauflösung steht am Bankkonto, und eine Sammelbuchung ohne Einzelposten wartet
  sichtbar». Ergänzt die Bankmasken ([ADR-0041](ADR-0041-bankauszug-drei-bildschirme-und-ein-upload.md))
  und den Klärungskorb ([ADR-0043](ADR-0043-klaerungskorb-ein-grid-statt-einer-tabelle.md)).

## Kontext

Das Backend führt am Bankkonto die **Detailauflösung** (`INTERNAL`, `EXTERNAL`, `SINGLE`), nimmt
sie im `PUT …/bank-accounts` als `detailResolution` und behält den gespeicherten Wert, wenn das
Feld fehlt. Eine gebuchte Gutschrift ohne Einzelposten zählt, bis ein camt.054 sie auflöst:

- `WorklistCount` trägt `awaitingDetail`, `awaitingDetailUnexpected` (davon auf einem Konto, das
  nicht extern auflöst), `awaitingDetailAmount` und `awaitingDetailCurrencyCode`;
- ein Auszug trägt `detailResolution` (die heutige Einstellung des Kontos), `awaitingDetailCount`
  und `awaitingDetailAmount`.

Zähler am Menüeintrag und Mahnhinweis lesen schon heute eine Quelle, `WorklistCount` (ADR-0043).

## Entscheidung

### 1. Eine Auswahl im Kontodialog, mit der Vorgabe im Tooltip

Der Dialog eines Bankkontos hat das Feld **«Detailauflösung»** als `SelectField` mit den drei
Werten in der Reihenfolge der Vorgabe: «Intern — Einzelposten im camt.053», «Extern — Einzelposten
im separaten camt.054», «Einzelbuchung — keine Sammelbuchung». Ein neues Konto beginnt mit
«Intern». Der Wert geht **bei jedem Speichern** mit, auch unverändert.

Das Tooltip nennt die Vorgabe der Einrichtung aus #79. Ist «Auf dieses Konto wird mit
QR-Referenz fakturiert» angekreuzt, steht darin zusätzlich: «QR-Konto: verlangen Sie bei der Bank
zusätzlich «Einzelbuchung». …». Die Texte stehen in `lib/banking.ts`
(`DETAIL_RESOLUTIONS`, `DETAIL_RESOLUTION_HINT`, `QR_SINGLE_BOOKING_HINT`).

### 2. Auszugsliste und Auszug sagen es mit Betrag

`awaitingDetailSummary` in `lib/banking.ts` macht aus einem gelesenen Auszug den Satz:

- extern: «1 Sammelbuchung wartet auf camt.054 · 48’000.00 CHF», mehrere «… warten …»;
- intern oder Einzelbuchung: «1 Sammelbuchung ohne Einzelposten — Detailauflösung bei der Bank
  prüfen · 48’000.00 CHF».

Die Liste zeigt ihn unter der Datei wie die Lücke in den Auszugsnummern, in der Farbe der Warnung.
Der Auszug zeigt ihn als `WarningNotice` mit einem Rat (`awaitingDetailAdvice`): bei extern den
camt.054 einlesen, sonst die Vereinbarung mit der Bank klären. Ohne wartende Buchung oder bei
einem Auszug, der nicht gelesen ist, erscheint nichts.

### 3. Der Zähler zählt beides

`useNavCounters` zeigt am Menüeintrag «Klärung» `open + awaitingDetail`. Die Zahl wird nicht im
Browser aus Auszügen gezählt; sie kommt aus `GET /banking/worklist/count` wie bisher.

### 4. Der Korb sagt, warum die Zahl höher ist als die Liste

Über der Liste des Klärungskorbs steht `AwaitingDetailNotice` (`pages/banking/`), solange etwas
wartet: der Satz aus `awaitingDetailSentence` in `lib/clearing.ts`, «Ihre Einzelposten stehen erst
in dieser Liste, wenn der camt.054 eingelesen ist.» und ein Link zu den Bankauszügen.

### 5. Der Mahnhinweis nennt sie sofort

`dunningNotice` in `lib/clearing.ts` setzt den Hinweis im Mahnvorschlag zusammen: den bisherigen
Satz zu den nicht zugeordneten Eingängen (weiter erst nach fünf Tagen), den Satz zu den wartenden
Sammelbuchungen (**sofort**) und einmal «Darunter kann Geld eines Kunden sein, den diese Liste
mahnen will.» Steht nichts an, erscheint kein Hinweis.

## Begründung

**Eine Quelle für Zähler, Korb und Mahnhinweis.** Alle drei lesen `WorklistCount`; wer im Korb
eine Zahl liest, findet dieselbe am Menüeintrag und im Mahnwesen. Im Browser aus der Liste der
Auszüge gezählt, liefe die Zahl beim Blättern oder bei der zweiten Datei auseinander.

**Der Korb muss die höhere Zahl erklären.** Der Zähler führt in den Korb; zeigt die Liste dort zwei
Posten und der Zähler drei, sieht es nach einem Fehler aus. Der Hinweis nennt den dritten und den
Weg zu ihm.

**Sofort im Mahnhinweis**, weil eine Sammelbuchung sich nicht zuordnen lässt, bevor der camt.054 da
ist, und in ihr die Zahlungen vieler Kunden stecken. Die fünf Tage schützen vor einer Warnung über
den Import von gestern, der noch zugeordnet wird — das trifft hier nicht zu.

**Die Vorgabe im Tooltip**, weil ein Hinweis zu einem Feld ein `tooltip` ist und kein Satz darunter
(ADR-0050). Der Rat zur QR-IBAN gehört zum selben Feld; er hängt am Kreuz «QR-Referenz», weil er
nur dort etwas sagt.

**Der Wert geht immer mit.** Ein Dialog, der das Feld nur bei einer Änderung schickt, müsste sich
merken, was geladen wurde; das Backend behält ohnehin den Wert, wenn ein anderer Aufrufer ihn
weglässt.

## Verworfene Alternativen

**Den QR-Rat als Satz unter dem Feld.** Verworfen: ADR-0050.

**Eine Spalte «Detailauflösung» in der Kontenliste.** Verworfen: die Einstellung wird einmal bei
der Einrichtung gesetzt; wer sie sucht, öffnet das Konto. Was sie bewirkt, zeigen Auszüge und Korb.

**Die wartenden Sammelbuchungen als Zeilen im Korb**, mit eigener Art. Verworfen: der Korb ist ein
Grid über Posten mit Zuordnung (ADR-0043); eine Zeile, die sich nicht zuordnen lässt, bräche Tastatur
und Sammelschritt. Ein Hinweis darüber genügt.

**Einen eigenen Zähler am Menüeintrag «Bankauszüge».** Verworfen: der Zähler steht, wo die Arbeit
anfällt — beim Klären —, und ein zweiter Zähler wäre eine zweite Quelle.

**Den Mahnhinweis zweiteilen** (zwei `WarningNotice` untereinander). Verworfen: der Schlusssatz
«Darunter kann Geld eines Kunden sein …» gilt für beide und stünde sonst zweimal.

## Konsequenzen

- `BankAccount` trägt `detailResolution`, `BankAccountRequest` freiwillig, `BankStatementImport`
  `detailResolution`, `awaitingDetailCount` und `awaitingDetailAmount`, `WorklistCount` die vier
  neuen Felder. Neuer Typ `DetailResolution`.
- `DunningWorklistPage` ruft `dunningNotice` statt `shouldWarnDunning`; der bisherige Satz bleibt
  Wort für Wort.
- `ClearingPage` bekommt eine Zeile (`AwaitingDetailNotice`), sonst nichts.
- Tests: `BankAccountPage.test.tsx` (Auswahl, gesendeter Wert, Vorgabe, QR-Rat),
  `BankStatementDetailPage.test.tsx`, `AwaitingDetailNotice.test.tsx`, `lib/banking.test.ts`,
  `lib/clearing.test.ts`, `useNavCounters.test.ts`.

## Abweichungen vom Issue

- **Der QR-Hinweis steht im Tooltip** des Felds, nicht als Satz darunter (ADR-0050).
- **Der Mahnhinweis nennt die wartenden Sammelbuchungen sofort**, nicht erst nach fünf Tagen.
- **Der Klärungskorb verlinkt die Bankauszüge** im Hinweis; das Issue nennt nur den Hinweis.

## Offen

- Eine Gutschrift ohne Posten lässt sich nicht als erledigt markieren (Backend ADR-0200, Offen).
