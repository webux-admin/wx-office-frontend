# ADR-0110 — Ausgleich mit Bankspesen im Klärungskorb: ein Knopf, nur mit Beleg

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Maske von Issue webux-admin/wx-office#168 um, auf Backend-ADR-0199
  «Bankspesen werden nur mit Beleg aus dem Auszug ausgeglichen». Ergänzt den Klärungskorb
  ([ADR-0043](ADR-0043-klaerungskorb-ein-grid-statt-einer-tabelle.md)) und die Begründung eines
  Vorschlags ([ADR-0042](ADR-0042-konfidenz-als-wort-nicht-als-zahl.md)).

## Kontext

Das Backend liefert an einer Zeile des Korbs (`GET …/banking/worklist`) und an einem Vorschlag
(`GET …/bank-matches`) neu `chargeProof: { amount, source }` — `source` ist `CHRGS` oder
`INSTD_AMT`. Das Feld steht **nur**, wenn der camt-Auszug die Spesen einer Bank belegt und sie
genau der Rest sind, den der beste Vorschlag auf seiner Rechnung offen lässt; sonst fehlt es (die
Antwort lässt `null` weg).

Neu ist `POST …/banking/transactions/{id}/assignment-with-charges` mit `{ documentId }`: Zahlung
und Ausbuchung «Bankspesen» in einer Transaktion, Antwort `201` mit den zwei Ausgleichszeilen.
Verlangt `INVOICE_PAYMENT_RECORD` **und** `INVOICE_WRITE_OFF`; erklären die Spesen den Rest nicht
mehr, `409` mit einem Satz.

Der Korb kennt bisher «Buchen» — bei einer Restdifferenz nur mit «Rest bewusst offen lassen» —
und «Später klären». `MatchReason` nennt Konfidenz, Chips und den Satz eines Vorschlags.

## Entscheidung

### 1. Ein zweiter Knopf im Feld «Zuordnung», nicht ein Ersatz für «Buchen»

Unter den Knöpfen der Zuordnung steht ein eigener Block (`pages/banking/ChargesSettlement`): der
Satz, wo der Beleg im Auszug steht, ein Satz, was gebucht wird, und der Knopf **«Ausgleich mit
Bankspesen CHF 5.00»** (`chargesSettlementLabel`). Ein Klick schickt die Rechnung des besten
Vorschlags; danach schliesst die Zeile, der Korb und sein Zähler laden neu, und die Ansage nennt
«2 Ausgleichszeilen gebucht, Bankspesen ausgebucht». Ein `409` steht als Fehler im Block, mit dem
Satz des Backends; die Zeile bleibt offen.

### 2. Gezeigt nur mit Beleg, beiden Rechten und einem Vorschlag

`offersChargesSettlement(row, mayAssign, mayWriteOff)`: `chargeProof` und `bestDocumentId`
stehen, die Zeile ist `NEW`, beide Rechte sind da (`CLEARING_RIGHTS.writeOff` ist
`INVOICE_WRITE_OFF`) und es gibt **genau einen** Vorschlag. Sonst bleibt der Korb, wie er war.

### 3. Der Beleg wird genannt, mit seinem camt-Element

`ChargeProofLine` in `MatchReason.tsx` schreibt einen Satz je Quelle
(`chargeProofSentence`): «Der Bankauszug weist CHF 5.00 Bankspesen aus, im Betrag enthalten
(Chrgs).» oder «Der Auftrag lautete auf CHF 5.00 mehr, als gutgeschrieben wurde (InstdAmt): so
viel haben die Banken behalten.» `MatchReason` zeigt ihn unter dem Satz des Vorschlags, und der
Chip heisst «Bankspesen laut Chrgs» statt «Restbetrag offen» (`reasonChips`). Im Korb steht
derselbe Satz unter «Vorschläge» — für jeden, der den Korb lesen darf, auch ohne die Rechte zum
Ausgleichen.

## Begründung

**Der Unterschied steht nur im Auszug, also muss die Maske ihn nennen.** 103.10 auf 108.10 sieht
bei einer Bankgebühr und bei einem eigenmächtigen Abzug gleich aus; das eine ist Aufwand, das
andere eine Forderung. Wer «Ausgleich mit Bankspesen» drückt, soll lesen, worauf er sich stützt —
und es im Auszug wiederfinden können. Darum das Element `Chrgs` oder `InstdAmt`, nicht nur
«belegt».

**Ein eigener Knopf statt einer Restbehandlung im Feld.** «Rest bewusst offen lassen» bleibt, was
es war; der Ausgleich mit Spesen ist ein anderer Vorgang mit einem anderen Recht und einem anderen
Endpunkt. Beides in eine Auswahl zu legen hiesse, den einen Weg vom Recht des anderen abhängig zu
machen.

**Nur bei einem Vorschlag**, weil der Korb bei mehreren nichts vorwählt (ADR-0043). Ein Klick, der
die Rechnung des besten Vorschlags ausgleicht, wählte doch etwas aus — und dazu noch eine
Ausbuchung.

**Nichts gerechnet im Browser.** Ob die Spesen den Rest erklären, sagt das Backend mit
`chargeProof`, und es prüft beim Schreiben noch einmal unter Sperre. Die Maske zeigt den Knopf
nur, wo das Feld steht.

## Verworfene Alternativen

**Den Knopf auch ohne Beleg anbieten, mit einer Warnung.** Genau das verbietet der Entscheid des
Treuhänders: ohne Beleg ist die Differenz eine Unterzahlung. Ein Knopf mit Warnung wird gedrückt.

**Den Knopf auch ohne `INVOICE_WRITE_OFF` zeigen, gesperrt mit Hinweis.** Wer nicht ausbuchen
darf, hat mit dem Knopf nichts zu tun; der Beleg steht für ihn unter «Vorschläge», und «Buchen» mit
offenem Rest bleibt sein Weg. Ein gesperrter Knopf je Zeile wäre Rauschen in einer Maske, die
zweihundert Zeilen an einem Vormittag schafft.

**Den Ausgleich in den Sammellauf «Alle sicheren übernehmen» aufnehmen.** Vom Treuhänder
ausgeschlossen; ein Spesenvorschlag ist ohnehin nie sicher.

**Die Spesen als zweite Zeile in die Liste der gesetzten Ausgleichszeilen legen** und über
«Buchen» schicken. `assignment` kennt nur Zahlungen; die Ausbuchung bräuchte dort einen zweiten
Zeilentyp, ein zweites Recht und eine Prüfung, die das Backend nur in `assignment-with-charges`
macht.

**Den Satz zum Beleg aus `bestReason` lesen.** Der Satz nennt die Spesen nur in Stufe 5; ein
Vorschlag einer anderen Stufe mit demselben Rest trägt `chargeProof` ebenfalls. Der eigene Satz
hängt am Feld, nicht am Wortlaut eines anderen.

## Konsequenzen

- `WorklistRow` und `MatchProposal` tragen `chargeProof?: ChargeProof` (`lib/types.ts`).
- `lib/clearing.ts`: `CLEARING_RIGHTS.writeOff`, `offersChargesSettlement`,
  `chargesSettlementLabel`, `chargeProofSentence`, `assignWithCharges`; `lib/matching.ts`:
  `CHARGE_SOURCE_ELEMENTS` und der Chip in `reasonChips`.
- `ClearingPage` bindet `ChargesSettlement` und `ChargeProofLine` ein; die bestehende Zuordnung
  bleibt unverändert.
- Erste Tests der Maske selbst: `ClearingPage.test.tsx` öffnet eine Zeile und prüft Knopf, Rechte
  und den Aufruf, gegen ein gestubbtes `fetch`.

## Abweichungen vom Issue

- **Nur bei genau einem Vorschlag.** Das Issue nennt «nur bei `chargeProof` und mit beiden
  Rechten»; die dritte Bedingung folgt aus ADR-0043, wonach bei mehreren Vorschlägen nichts
  vorgewählt wird.
- **Der Beleg steht auch unter «Vorschläge»**, nicht nur in `MatchReason`: der Korb zeigt den
  Satz der Zeile, nicht `MatchReason`, und wer nur liest, soll den Beleg ebenfalls sehen.
- **Der Chip** «Bankspesen laut Chrgs» ersetzt «Restbetrag offen», wo ein Beleg steht.

## Offen

- **Rücknahme im Korb.** «Zuordnung zurücknehmen» kennt nur die Zeilen eines Sammellaufs; ein
  Ausgleich mit Spesen wird wie jede Zuordnung von Hand über die Rechnung zurückgenommen
  (Backend-ADR-0199, «Offen»).
