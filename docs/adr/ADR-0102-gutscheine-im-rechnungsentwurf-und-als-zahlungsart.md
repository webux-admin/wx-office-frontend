# ADR-0102 — Gutscheine im Rechnungsentwurf und als Zahlungsart «Gutschein»

- **Status:** Angenommen
- **Datum:** 2026-12-09
- **Verhältnis:** Neu. Setzt die Masken von Issue webux-admin/wx-office#159 um, auf dem
  Backend-ADR-0190 «Wertgutschein als Zahlungsmittel». Das Feld folgt dem Belegrabatt
  (`DocumentDiscountPanel`), der Zahlungsdialog bleibt der aus dem offenen Posten.

## Kontext

Ein Wertgutschein bezahlt die Rechnung, er mindert sie nicht (Backend-ADR-0190). Das Backend hält
die Gutscheine eines Rechnungsentwurfs in einer eigenen Liste und schreibt beim Ausstellen je
Gutschein eine Ausgleichszeile der Art `VOUCHER`. Dafür gibt es drei Wege:

- `PUT …/invoices/{id}/vouchers` mit `{vouchers: [{voucherNumber, amount}]}` unter `INVOICE_WRITE`.
  Die Liste wird ganz ersetzt, eine leere nimmt alle weg. Die Antwort trägt `vouchers` und
  `amountDue`, den Rest nach den Gutscheinen.
- `POST …/invoices/{id}/payments` nimmt `kind: VOUCHER` mit `voucherNumber`, ohne `ledgerAccount`,
  in der Währung der Rechnung und höchstens bis zum offenen Betrag.
- Jede Ausgleichszeile trägt `voucherNumber`, die Gegenzeile auch.

Einen Gutschein gibt es nur auf einer Rechnung in der Buchführungswährung. Das Papier druckt unter
dem Total «Bezahlt mit Gutschein Nr. …» und «Zu zahlen». Die zwei Summenzeilen kommen als
`SETTLED` und `DUE`.

## Entscheidung

### 1. Ein Feld «Gutscheine» neben dem Belegrabatt, nur an der Rechnung in der Buchführungswährung

`DocumentVoucherPanel` steht in der rechten Spalte der Belegmaske, unter «Rabatt auf den Beleg».
Es erscheint an einem Rechnungsentwurf, dessen Währung die Buchführungswährung ist. An einer
ausgestellten Rechnung erscheint es nur, wenn ein Gutschein sie bezahlt hat, und dann nur lesend.

Je Gutschein gibt es eine Zeile mit «Gutschein-Nr.» und «Betrag», dazu «Entfernen» und darunter
«Gutschein hinzufügen». «Übernehmen» schickt die ganze Liste. Eine Zeile, in die niemand etwas
getippt hat, fällt weg. Ist keine Zeile mehr übrig, geht eine leere Liste hinaus, und alle
Gutscheine sind weg. Der Hinweis unter dem Titel unterscheidet die drei Arten: «Wertgutschein: hier
einlösen. Leistungsgutschein: als negative Position zum Satz der Leistung. Rabattgutschein: als
Rabatt.»

Darunter steht, was gespeichert ist, so wie es das Papier druckt: je Gutschein «Bezahlt mit
Gutschein Nr. 2026-0042» mit Minus, dann «Zu zahlen». **«Zu zahlen» ist der Wert `amountDue` des
Servers.** Der Browser rechnet ihn nicht nach, auch nicht während der Eingabe.

### 2. Der Browser prüft je Zeile, das Total prüft der Server

`voucherComplaint` sagt sofort, was einer Zeile fehlt:

- eine Nummer, oder mehr als 40 Zeichen;
- ein Betrag, der eine Zahl über 0.00 mit höchstens zwei Nachkommastellen ist.

Ob die Gutscheine zusammen mehr als das Total bezahlen, sagt nur der Server: «Die Gutscheine
(150.00) übersteigen das Total der Rechnung (108.10).» Er fragt es beim Ausstellen noch einmal,
weil sich die Positionen dazwischen ändern können. Eine zweite Summe im Browser könnte davon nur
abweichen.

### 3. «Gutschein» ist eine Zahlungsart, und «Gutschein-Nr.» ersetzt Geldkonto und Währung

Im Dialog «Zahlung erfassen» steht «Gutschein» gleich nach «Zahlung». Bei dieser Art gilt:

- «Gutschein-Nr.» steht an der Stelle der Währung.
- Das «Geldkonto» fehlt, auch wo die Buchhaltung geführt wird. Ein Gutschein bucht auf das
  Gutscheinkonto.
- Die Kursfelder bleiben zu. Hinaus geht die Währung der Rechnung, ohne `ledgerAccount`, mit der
  Nummer ohne Leerzeichen am Rand.
- Statt des Hinweises zur Überzahlung steht «Höchstens der offene Betrag, 58.10 CHF. Was übrig
  bleibt, bleibt auf dem Gutschein.» Die Vorschau der Überzahlung wird gar nicht erst gefragt.
- «Erfassen» bleibt zu ohne Nummer oder mit einem Betrag von 0.00 oder darunter.

Auf einer Rechnung in anderer Währung bietet die Auswahl «Gutschein» nicht an
(`offeredPaymentKinds`).

In der Liste der Zahlungen heisst eine solche Zeile «Gutschein 2026-0042», die Gegenzeile «Gutschein
2026-0042 (Storno)» (`paymentLabel`). Zurückgenommen wird sie mit «Stornieren» wie jede andere
Zeile.

### 4. Der Formular-Designer kennt die zwei neuen Summenzeilen

`PrintoutSampleTotal.kind` nimmt `SETTLED` und `DUE` auf, und `normalizeCatalogue` behält sie,
statt sie auf `NET` fallen zu lassen. `DUE` wird gezeichnet wie das Total, mit Linie und fett, so
wie `TotalsRow.emphasised()` im Backend.

## Begründung

**Wie der Belegrabatt, weil es dieselbe Handlung ist.** Etwas am ganzen Entwurf festhalten,
übernehmen und sehen, was daraus wird: wer den Rabatt kennt, kennt das Feld schon. Eine Position
wäre der alte, falsche Weg (Backend-ADR-0190). Ein eigener Dialog beim Ausstellen käme zu spät,
denn der Kunde legt den Gutschein vor, bevor die Rechnung hinausgeht.

**Die Zahlen kommen vom Server.** «Zu zahlen» entscheidet über QR-Zahlteil, Referenz und Skonto.
Rechnete der Browser ihn selbst, stünde in der Maske eine Zahl, die das Papier nicht druckt, sobald
sich eine Position ändert.

**Die Auswahl zeigt nur, was der Server annimmt.** Ein «Gutschein» auf einer Euro-Rechnung würde
abgewiesen. Ihn gar nicht anzubieten, erspart den Umweg über die Fehlermeldung.

## Verworfene Alternativen

- **«Zu zahlen» schon während der Eingabe rechnen.** Beim Rabatt rechnet der Browser eine Vorschau
  auf der rabattfähigen Basis, die der Server nennt. Für Gutscheine wäre das Total minus Summe zwar
  leicht gerechnet. Es wäre aber eine zweite Rechnung neben der des Servers, und ein Tippfehler
  zeigte einen Rest, den es nie gibt. Nach «Übernehmen» steht die Zahl des Servers da.
- **Die Summe gegen das Total im Browser prüfen.** Die Prüfung gehört an den Ort, der beim
  Ausstellen noch einmal prüft. Siehe Entscheidung 2.
- **Das Geldkonto bei «Gutschein» stehen lassen und leer schicken.** Ein Feld, das nichts tun darf,
  lädt zum Ausfüllen ein, und der Server weist dann ab: «Ein Gutschein bucht auf das Gutscheinkonto,
  nicht auf ein Geldkonto».
- **«Gutschein» im Dialog nur anzeigen, wenn die Buchhaltung geführt wird.** Auch ohne Buchhaltung
  bezahlt ein Gutschein die Rechnung. Es wird dann nur nichts gebucht.
- **Die Gutscheine im Kopf des Belegs.** Der Kopf hält Kunde, Datum, Sprache und Währung, und sein
  Speichern ändert vieles auf einmal. Gutscheine haben ihren eigenen Endpunkt wie der Rabatt und
  brauchen ihr eigenes «Übernehmen».

## Konsequenzen

- Eine Belegmaske einer Rechnung hat jetzt zwei Knöpfe «Übernehmen» in der rechten Spalte: für den
  Rabatt und für die Gutscheine. Jeder sitzt im Kopf seines eigenen Panels.
- Die Felder `vouchers` und `amountDue` sind im Typ `SalesDocument` freiwillig. Fehlen sie, heisst
  das «kein Gutschein» und «Zu zahlen gleich Total». So bleiben die bestehenden Testdaten gültig.
- Die Zahl der Systemkonten heisst in den Kommentaren jetzt fünfundzwanzig. Frage und Hinweis des
  neuen Schlüssels kommen wie alle anderen aus dem Backend; die Maske «Systemkonten» ändert sich
  nicht.

## Abweichungen vom Issue

- Das Issue nennt für den Dialog nur «Gutschein-Nr. statt Geldkonto». Gebaut ist mehr: auch die
  Währung weicht der Nummer, und die Kursfelder bleiben zu. Ein Gutschein in Fremdwährung ist im
  Backend ausgeschlossen.
- Der Formular-Designer (Entscheidung 4) steht nicht im Issue. Er spiegelt nur die zwei neuen Arten
  des Backends. Die Musterdaten des Designers enthalten heute keinen Gutschein.

## Offen

Nichts.
