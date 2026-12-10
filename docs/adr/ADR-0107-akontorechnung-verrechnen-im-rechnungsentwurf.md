# ADR-0107 — «Akontorechnung verrechnen» im Rechnungsentwurf und der Hinweis an der Vorauszahlung

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Masken von Issue webux-admin/wx-office#165 um, auf Backend-ADR-0196
  «Die Schlussrechnung verrechnet Akontorechnungen netto je Satz». Ergänzt
  [ADR-0038](ADR-0038-guthaben-als-register-mit-eigenen-summen.md) um den Hinweis im Dialog
  «Guthaben verrechnen».

## Kontext

Das Backend zieht eine Akontorechnung jetzt als Positionen von der Schlussrechnung ab: ohne MWST,
je Kategorie, Satz und Ertragskonto eine Position mit Menge −1 und dem Verweis
`settlesDocumentId` auf die Akontorechnung. Ihr Preis ist, was die Akontorechnung noch belastet,
**inklusive MWST** (`priceIncludesVat`), der Betrag `lineNet` derselbe ohne MWST.
`GET …/invoices/{id}/advance-deductions/candidates` (`INVOICE_READ`) nennt, was sich verrechnen
lässt — je Akontorechnung Nummer, Datum, Total und den Rest je Satz, netto und Steuer —,
`POST …/invoices/{id}/advance-deductions` mit `{advanceInvoiceId}` (`INVOICE_WRITE`) schreibt die
Positionen und antwortet mit dem Entwurf. Eine solche Position nimmt keine Änderung an; sie wird
entfernt und neu verrechnet.

Der Dialog «Guthaben verrechnen» setzt ein Kundenguthaben gegen eine Rechnung. Bei einem Mandanten,
der die Mehrwertsteuer abrechnet, ist für Geld vor der Leistung die Akontorechnung der Regelweg;
ein Guthaben der Art «Vorauszahlung» kann es dort nur noch aus der Zeit vor der Anmeldung geben.
Ob der Mandant steuerpflichtig ist, sagt `GET /api/tenants/{id}` — unter `TENANT_READ`, das wer
Guthaben verrechnet nicht haben muss.

## Entscheidung

### 1. Ein Knopf neben «Zeiten übernehmen», nur wo es etwas zu verrechnen gibt

`AdvanceDeductionTakeover` steht im Kopf der Positionen eines Rechnungsentwurfs, im selben Platz
`moreWays` wie «Zeiten übernehmen». Er fragt die Kandidaten, sobald der Entwurf bearbeitbar ist,
und zeigt «Akontorechnung verrechnen» nur, wenn das Backend mindestens eine nennt. Der Schlüssel der
Abfrage trägt die Akontorechnungen, die der Entwurf schon verrechnet (`takenOffIds`): wird eine
Position entfernt oder geschrieben, fragt der Knopf neu.

### 2. Ein Dialog mit einer Wahl und den Zahlen des Servers

Der Dialog nennt die Regel in zwei Sätzen (netto je Satz, MWSTG Art. 27 Abs. 2; die Zahlung bleibt
auf der Akontorechnung) und je Akontorechnung «RE-2026-0041 vom 02.03.2026» mit Total, je Satz
«20’000.00 CHF ohne MWST zu 8.1 %» und die Zusammenfassung «Eine Position über −20’000.00 CHF ohne
MWST (21’620.00 mit MWST).» Gewählt wird eine Akontorechnung mit einem Radioknopf; steht nur eine
zur Wahl, ist sie vorgewählt. «Verrechnen» sendet nur die Id. Eine Abweisung steht im Dialog.

### 3. Die Position hat keinen Stift und nennt ihre Akontorechnung

In der Positionstabelle fehlt einer Verrechnungsposition der Knopf «bearbeiten»; «entfernen» bleibt.
Unter der Bezeichnung steht «Preis mit MWST, Betrag ohne MWST, aus der Akontorechnung», das
letzte Wort ein Link auf `/rechnungen/{settlesDocumentId}` — der Satz erklärt, warum Preis
(21’620.00) und Betrag (−20’000.00) auseinandergehen. Auf einem Beleg ohne MWST-Ausweis, wo der
Preis der Betrag selbst ist, steht nur «Betrag aus der Akontorechnung».

### 4. Der Hinweis an der Vorauszahlung liest den Mandanten nur mit Recht

Der Dialog «Guthaben verrechnen» liest bei einem Guthaben der Art `ADVANCE` den Mandanten, wo die
Sitzung `TENANT_READ` hat. Rechnet der Mandant die MWST ab, steht oben: «Dieser Mandant rechnet die
Mehrwertsteuer ab. Der reguläre Weg ist die Akontorechnung: …». Ohne das Recht steht der Satz
bedingt: «Rechnet der Mandant die Mehrwertsteuer ab, ist der reguläre Weg die Akontorechnung: …».
Ein Mandant ohne MWST-Pflicht und jede andere Art von Guthaben bekommen keinen Hinweis. Der Hinweis
hält nichts auf.

### 5. Der Dialog «Vorauszahlung erfassen» nennt den neuen Weg

Der Satz unter der Vorauszahlung versprach, die Zahlung auf eine Akontorechnung werde «wie bisher
als Kundenguthaben geführt». Er sagt jetzt: die Zahlung wird auf die Akontorechnung verbucht, und
die Schlussrechnung verrechnet sie später netto je Steuersatz — wie die Abweisung des Servers.

## Begründung

**Der Knopf zeigt sich nur, wo er etwas tut.** Ein Knopf, der in jedem Rechnungsentwurf steht und
meist «Keine Akontorechnung» antwortet, wird übersehen, sobald er einmal zählt. «Zeiten
übernehmen» hält es seit Frontend-ADR-0085 so.

**Die Zahlen kommen vom Server.** Was eine Akontorechnung noch verlangt, hängt an Gutschriften,
Ausbuchungen und Belegrabatt; im Browser nachgerechnet, stünde neben der Position ein zweiter,
womöglich anderer Betrag.

**Ein Hinweis ohne Recht ist besser als keiner.** Wer Guthaben verrechnet, ist selten der, der den
Mandanten einrichtet. Den Hinweis bei fehlendem `TENANT_READ` wegzulassen, hiesse ihn gerade dort
zu verschweigen, wo er gebraucht wird; der bedingte Satz ist wahr, ohne etwas zu wissen.

## Verworfene Alternativen

**Den Knopf immer zeigen und im Dialog «nichts zu verrechnen» sagen.** Ein Klick mehr in jeder
Rechnung ohne Akontorechnung, und dieselbe Abfrage. Verworfen wie bei «Zeiten übernehmen».

**Mehrere Akontorechnungen in einem Schritt.** Der Endpunkt nimmt eine; jede Wahl ist eine eigene
Prüfung mit eigener Abweisung. Zwei Akontorechnungen sind zwei Klicks, und eine abgewiesene hält
die andere nicht auf.

**Die Verrechnungsposition im Positionsdialog sperren statt den Stift wegzunehmen.** Ein Dialog,
der sich öffnet und nichts erlaubt, ist ein Umweg; das Backend weist die Änderung ohnehin ab.

**`vatLiable` am Guthaben mitschicken.** Eine Angabe über den Mandanten an jedem Guthaben, nur für
einen Hinweis; die Antwortform des Registers hätte sich dafür geändert. Verworfen zugunsten der
Lesung des Mandanten mit Recht und des bedingten Satzes ohne.

**Den Hinweis als Sperre.** Ein altes Guthaben aus der Zeit vor der Anmeldung muss sich erledigen
lassen (Backend-ADR-0104, «der Riegel trifft genau einen Weg hinein»). Der Hinweis rät, er hält
nichts auf.

## Konsequenzen

- Jeder bearbeitbare Rechnungsentwurf fragt einmal die Kandidaten; ohne `INVOICE_WRITE` und auf
  anderen Belegarten fragt er nichts.
- Wer die Position entfernt, sieht den Knopf wieder, sobald die Akontorechnung frei ist.
- Ohne `TENANT_READ` steht der Hinweis bedingt, auch bei einem Mandanten ohne MWST-Pflicht.

## Abweichungen vom Issue

- Der Knopf erscheint nur, wenn es etwas zu verrechnen gibt; das Issue nennt nur «im Entwurf».
- Ohne `TENANT_READ` steht der Hinweis bedingt; das Issue nennt ihn für den steuerpflichtigen
  Mandanten.
- Zusätzlich zum Issue: der Satz im Dialog «Vorauszahlung erfassen» ist auf den Nettoweg
  umgestellt, weil er die alte Abweisung wiedergab.

## Offen

Nichts.
