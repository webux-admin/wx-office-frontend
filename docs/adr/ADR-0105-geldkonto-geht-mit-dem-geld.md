# ADR-0105 — Das Geldkonto geht mit dem Geld: Pflicht, wo gebucht wird, und «Geldkonto nachtragen»

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Masken von Issue webux-admin/wx-office#163 um, auf Backend-ADR-0194
  «Ein Zahlungseingang bucht sich ganz auf 2030». Ergänzt
  [ADR-0037](ADR-0037-zahlungen-als-eigener-menuepunkt.md) (die Zahlungseingänge) und
  [ADR-0038](ADR-0038-guthaben-als-register-mit-eigenen-summen.md) (Vorauszahlung und
  Rückzahlung). Ergänzt Entscheidung 3 von [ADR-0080](ADR-0080-gutschrift-nach-der-gegenlese.md):
  die Summe im Dialog «Nachbuchen» steht je Sammelkonto.

## Kontext

Das Backend bucht ab dem Stichtag jeden Zahlungseingang in der Buchführungswährung ganz auf 2030
«Erhaltene Anzahlungen» — Soll Geldkonto, Haben 2030 —, und jede Zuweisung gibt von 2030 an die
Debitoren weiter (Backend-ADR-0194). Dort ist das **Geldkonto Pflicht**, sonst `400` am Feld
`ledgerAccount`; dieselbe Pflicht gilt für die Vorauszahlung und für die Rückzahlung, bei der
Rückzahlung nur, wo 2030 ein Konto hat.

Ein Zahlungseingang trägt dafür `ledgerAccount` und `posting`: `POSTED`, `UNPOSTED` (gehört auf
2030 und fehlt dort) oder `NOT_KEPT` (ausserhalb der Bücher). Ein Eingang `UNPOSTED` hält
Zuweisung, Auflösung und Rückzahlung auf, bis er gebucht ist; `POST …/payment-receipts/{id}/posting`
bucht ihn nach, unter `ACCOUNTING_POST` wie der Nachbuchungslauf. Der Nachbuchungslauf listet
Zahlungseingänge neben den Belegen.

Bisher kannte der Dialog «Zahlungseingang erfassen» kein Geldkonto. Vorauszahlung und
Rückzahlung boten das Feld nur, wer den Kontenplan lesen darf, mit «– nicht buchen –» als
leerer Wahl. Die Einstellungen der Buchhaltung (`GET …/accounting/settings`) und die
Systemkonten (`GET …/accounting/accounts/system-keys`) liest nur, wer `ACCOUNTING_READ` hat;
Zahlungen erfassen braucht dieses Recht nicht.

## Entscheidung

### 1. Ein Feld «Geldkonto» in allen drei Dialogen — gewählt oder getippt

`MoneyAccountField` steht im Zahlungseingang, in der Vorauszahlung und bei der Rückzahlung, wo
die Buchhaltung für den Mandanten läuft. Wer den Kontenplan lesen darf, wählt aus ihm
(`AccountField`, Aktivkonten). **Wer ihn nicht lesen darf, tippt die Nummer** (`TextField`,
höchstens 20 Zeichen, dasselbe Muster wie das Backend), und der Server sagt, ob es das Konto
gibt. «– nicht buchen –» steht nur noch, wo ohnehin nichts gebucht wird.

### 2. Die Pflicht sagt die Maske, die die Bücher kennt — sonst der Server

`moneyAccountRequired(day, currency, books)` hält die Bedingungen von
`ReceiptPosting.needsAccount`: ein bestätigter Stichtag, der Tag ab dem Stichtag, die Währung der
Bücher, und Bücher, die nicht gesperrt sind (`blocker`). `useBooksKept` liest die Einstellungen
dafür nur mit `ACCOUNTING_READ` und nur, wo das Modul läuft.

Die Rückzahlung verlangt dazu ein Konto auf 2030 (`refundAccountRequired`, `useAdvancesAssigned`
über die Systemkonten). Sie bewahrt kein Konto für später auf — der Nachbuchungslauf bucht
Eingänge, nicht ihre Verwendungen —, darum verlangt das Backend dort keines, wo 2030 fehlt, etwa
im Kontenrahmen `OR_MINIMAL`. Zahlungseingang und Vorauszahlung verlangen es auch dann, weil der
Nachbuchungslauf später aus dem gespeicherten Konto bucht.

Wo die Maske die Bücher nicht kennt, sperrt sie nichts. Ein `400` am Feld steht unter dem Feld
und nicht ein zweites Mal als Meldung über dem Formular (`isToldByFields`).

### 3. Ein fehlender Eingang ist in der Liste markiert und wird im Eingang nachgetragen

- **Liste:** neben dem Zustand das Zeichen «fehlt auf 2030» (Ton `danger`), unter der Tabelle ein
  Satz, warum der Eingang aufgehalten ist und wer ihn heilt.
- **Eingang:** die Angaben «Geldkonto» und «Buchung». Bei `UNPOSTED` und mit `ACCOUNTING_POST` ein
  Feld und der Knopf **«Geldkonto nachtragen»** → `POST …/posting` mit `{ ledgerAccount }`. Ein
  beim Erfassen genanntes Konto steht im Feld, fest (`locked` und `disabled`) und wird so
  gesendet. Ohne das Recht steht der Satz «Das Geldkonto trägt nach, wer das Recht «Verbuchen»
  hat.»
- Nach jedem Speichern frischt die Liste auch die vier Abfragen der Buchhaltung auf — «Nicht
  gebucht», die Aufmerksamkeit, die Abstimmung und das Journal —, dieselben wie der
  Nachbuchungslauf.

### 4. «Nicht gebucht» und die Abstimmung kennen Zahlungseingänge

- Das Register heisst «Belege und Zahlungseingänge ohne Buchung». Ein Eingang ohne Geldkonto steht
  mit dem Grund des Servers und ohne Häkchen; der Hilfetext nennt die Valuta als Buchungsdatum und
  die Zuweisungen, die mitgebucht werden.
- Der Dialog «Nachbuchen» sagt **eine Zeile je Sammelkonto** (`chosenGroups`): «2 Belege,
  zusammen … auf dem Sammelkonto der Debitoren.» und «1 Zahlungseingang, zusammen … auf dem Konto
  der erhaltenen Anzahlungen.» — nie eine Summe über beide.
- Bei abgeschalteter Buchhaltung liest das Register beide Nebenbücher, die sich selbst buchen
  (`DEBITOR_SAMMEL` und `ERHALTENE_ANZAHLUNGEN`).
- Die Aufklappung «Belege ohne Buchung» unter 2030 sagt ohne Stichtag «… jeder Zahlungseingang in
  der Buchführungswährung steht hier»; warten Eingänge, sagt sie, dass das Geldkonto im Eingang
  nachgetragen wird, und führt mit `INVOICE_READ` zu den Zahlungseingängen.
- Der Schlusssatz der Abstimmung sagt statt «ein Kundenguthaben ohne genanntes Geldkonto erreicht
  das Hauptbuch gar nicht» jetzt: «ein Zahlungseingang ohne Geldkonto fehlt auf den erhaltenen
  Anzahlungen, bis sein Geldkonto im Eingang nachgetragen ist».

## Begründung

**Die Pflicht sagen, wo man sie kennt.** Ein «Speichern», das erst der Server abweist, kostet
einen Umweg. Eine Pflicht, die die Maske ohne die Bücher riete, sperrte aber falsch — vor dem
Stichtag und in Fremdwährung bucht nichts.

**Tippen statt verstecken.** Wer Zahlungen erfasst, ist oft nicht der Buchhalter. Ohne das Feld
könnte er ab dem Stichtag gar nichts mehr erfassen, denn das Backend verlangt das Konto. Das
Backend-ADR-0194 nennt diesen Weg ausdrücklich.

**Nachtragen im Eingang.** Aufgehalten ist der Eingang, und der Server bucht ihn dort mit den
Zuweisungen, die auf ihn gewartet haben. Die Liste hat keine Aktionen je Zeile (`DataTable` kennt
nur `onRowOpen`); der Eingang öffnet sich mit einem Klick auf die Zeile.

**Je Sammelkonto summieren.** Ein Beleg bewegt 1100 im Soll, ein Eingang 2030 im Haben. Eine
Summe über beide beschreibt kein Konto.

## Verworfene Alternativen

**Das Konto immer verlangen, sobald die Buchhaltung läuft.** Verworfen. Vor dem Stichtag und in
Fremdwährung bucht nichts, und das Backend verlangt dort auch nichts.

**Ohne `ACCOUNTING_READ` die Pflicht über einen eigenen Endpunkt holen.** Verworfen. Ein Endpunkt
nur für die Pflicht wäre ein Teil der Einstellungen unter einem zweiten Recht; der Server sagt
es beim Speichern am Feld.

**Das Feld ohne `ACCOUNTING_READ` weglassen**, wie bisher bei der Vorauszahlung. Verworfen, siehe
Begründung.

**Für die Rückzahlung dieselbe Regel wie für den Eingang.** Verworfen. Ohne Konto auf 2030
verlangte die Maske eine Nummer, die der Server nicht verlangt und nirgends aufbewahrt.

**«Geldkonto nachtragen» als Häkchen im Register «Nicht gebucht».** Verworfen. Ein Eingang ohne
Konto braucht eine Eingabe, kein Häkchen; der Nachbuchungslauf bucht, was sein Konto schon hat.

**Eine Summe über alle angehakten Zeilen, wie bisher.** Verworfen, siehe Begründung.

## Konsequenzen

- Wer ohne `ACCOUNTING_READ` erfasst, erfährt die Pflicht erst nach «Speichern», am Feld.
- Eine getippte Nummer, die es im Kontenplan nicht gibt, weist der Server ab; die Maske prüft
  nur das Muster.
- Bei abgeschalteter Buchhaltung gibt es kein Feld. Ein so erfasster Eingang ab dem Stichtag
  fehlt nach dem Einschalten auf 2030 und wird nachgetragen.
- Die Rückzahlung fragt einmal die Systemkonten, nur wer den Kontenplan lesen darf.

## Abweichungen vom Issue

- **Das Feld auch ohne `ACCOUNTING_READ`**, als getippte Nummer. Das Issue nennt `AccountField`
  wie in der Vorauszahlung, die das Feld ohne das Recht versteckte.
- **Die Pflicht schon in der Maske**, wo die Bücher bekannt sind, und auch in Vorauszahlung und
  Rückzahlung — das Backend verlangt das Konto dort ebenfalls (Backend-ADR-0194, Abweichung 3).
- **«Geldkonto nachtragen» im Eingang** statt in der Zeile der Liste; die Zeile trägt das Zeichen
  «fehlt auf 2030».
- **Register und Dialog «Nachbuchen»** sprechen von Zahlungseingängen und summieren je
  Sammelkonto; abgeschaltet liest das Register beide Nebenbücher.
- **Gesperrte Bücher** verlangen kein Konto; ein **gespeichertes Konto** ist im Nachtrag fest.

## Offen

- Der Klärungskorb (Bankweg) bucht einen Eingang weiterhin nicht über 2030; dafür gibt es noch
  kein Issue (Backend-ADR-0194, «Offen»).
