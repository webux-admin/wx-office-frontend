# ADR-0109 — «Verjährt frühestens am», Mitteilungen und Pflichtbemerkung beim Kundenguthaben

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Masken von Issue webux-admin/wx-office#166 um, auf Backend-ADR-0198
  «Verjährung und Auflösung des Kundenguthabens». Ergänzt die Seite «Guthaben»
  (`CustomerCreditPage.tsx`), den Dialog «Guthaben auflösen» (`CreditUseDialog.tsx`), das
  Register «Vereinnahmte Entgelte» (ADR-0106) und die Systemkonten.

## Kontext

Das Backend rechnet seit `V172` je Guthaben den Tag, an dem es frühestens verjährt
(`earliestLimitationDate`), und speichert ihn nicht: bei einer Überzahlung das frühere von
Mitteilung + 3 Jahre und Eingang + 10 Jahre (OR Art. 67 Abs. 1), bei einer Vorauszahlung
Fälligkeit + 10 Jahre (OR Art. 127, Art. 130 Abs. 1), ohne Fälligkeit keinen Tag. Die Grundlage
steht nur anhängend in `document_credit_notice` und kommt über zwei Endpunkte:

- `GET /api/tenants/{tenantId}/customer-credits/{receiptId}/notices` mit `INVOICE_READ`;
- `POST` an denselben Pfad mit `CUSTOMER_CREDIT_RECORD`, Art `NOTICE` oder `REPAYMENT_DUE`, Tag
  und **Pflichtnachweis**; die Antwort ist das Guthaben mit dem neuen Tag.

Eine Auflösung bis und mit diesem Tag weist das Backend ohne Bemerkung am Feld `note` ab, für
beide Gründe. Sie bucht auf den neuen Systemschlüssel `GUTHABEN_AUFLOESUNG` und trägt die Steuer
ihrer Herkunft; `GET /vat/collected` liefert sie in `releasedGross`, `releasedNet` und
`releasedVat`. Der Dialog sagte bisher, die Auflösung buche gegen «Übrige Erlöse» ohne
Steuercode und die MWST-Folge sei offen — beides stimmt nicht mehr.

## Entscheidung

### 1. Eine Spalte «Verjährt frühestens am» neben «Alter»

In der Sicht «Eingänge» steht neben dem Alter der Tag des Servers, darunter klein die Grundlage
(`limitationBasisOf`): «informiert am 01.06.2026» oder «Kunde nicht informiert», bei einer
Vorauszahlung «fällig seit 31.12.2026» oder «Fälligkeit nicht erfasst». Ohne Tag steht «nicht
bestimmt». Der Tag ist **nur eine Anzeige**: keine Farbe, kein Abzeichen «verjährt», kein Filter
— die Verjährung ist eine Einrede (OR Art. 142).

### 2. «Mitteilung erfassen» und «Fälligkeit nennen» in der Zeile

Mit `CUSTOMER_CREDIT_RECORD` trägt jede Zeile mit Rest «Mitteilung erfassen», eine Vorauszahlung
zusätzlich «Fälligkeit nennen». Beide öffnen denselben Dialog `pages/payment/CreditNoticeDialog.tsx`
mit Tag und Nachweis; darunter steht, was zu diesem Guthaben bisher erfasst ist. Der Dialog prüft
vorher, was der Server prüft (`creditNoticeComplaint`): ein Tag, nicht vor dem Eingang, eine
Mitteilung nie in der Zukunft — eine Fälligkeit darf es sein —, und ein Nachweis von höchstens
500 Zeichen.

### 3. Die Pflichtbemerkung steht schon vor dem Senden

Der Dialog «Guthaben auflösen» fragt `releaseNoteReason`: bis und mit dem Tag — und bei einer
Vorauszahlung ohne Fälligkeit immer — ist «Bemerkung» Pflicht, und solange sie fehlt, sagt der
Dialog «Bis und mit 01.06.2029 ist dieses Guthaben nicht verjährt …» und hält «Auflösen» zurück.
Weist der Server trotzdem am Feld `note` ab, steht die Meldung am Feld.

### 4. Der Dialog sagt die Steuer der Herkunft an

Statt «Übrige Erlöse, ohne Steuercode» steht das Konto der Auflösung (Klasse 8, etwa 8510) und
ein Satz aus `releaseTaxSentence`: bei einer Vorauszahlung «ohne Steuer», beim Rest eines
Eingangs, der Rechnungen beglich (`applied > 0`), «mit der Steuer der Rechnungen … zu ihren
Sätzen», bei einem Eingang ohne Rechnung der Hinweis auf MWSTG Art. 69. Entscheiden tut der
Server; der Satz sagt nur vorher, was er tun wird.

### 5. «Aufgelöst» im Register «Vereinnahmte Entgelte»

Zwischen «Einbehalten» und «Total inkl. MWST» steht die Spalte «Aufgelöst» mit `releasedGross`.
Total und Steuer kommen wie bisher vom Server und schliessen sie ein.

### 6. Die Systemkonten brauchen keinen Code

Die Fragen kommen aus `GET /accounts/system-keys`; der neue Schlüssel erscheint mit seiner Frage
und bietet nur Ertragskonten an. Geändert sind nur Kommentare («sechsundzwanzig») und die Tests.

## Begründung

**Der Tag gehört neben das Alter.** Wer die Liste nach alten Guthaben durchgeht, sieht dort, ob
eines schon aufgelöst werden darf und was ihm dafür fehlt. Die Grundlage in der zweiten Zeile
sagt, was als Nächstes zu erfassen ist.

**Mitteilung und Fälligkeit hängen am Recht, das Geld erfasst.** Sie fügen eine Tatsache hinzu
und verfügen über nichts; so hält es auch das Backend.

**Prüfen vor dem Senden, entscheiden auf dem Server.** Die Regeln stehen im Dialog nur, damit
die Meldung deutsch und vor dem Klick kommt. Tag und Steuer rechnet der Server; die Maske rechnet
nichts nach.

## Verworfene Alternativen

**Ein Abzeichen «verjährt» oder ein Filter «auflösbar».** Verworfen. Beides läse sich als Urteil
der Software; ob der Mandant die Einrede erhebt, ist seine Entscheidung (OR Art. 142).

**Den Tag im Browser rechnen.** Verworfen. Die Regel hat Randfälle (späteste Mitteilung,
Neubeginn bei einer Vorauszahlung, 29. Februar); eine zweite Fassung würde abweichen.

**Mitteilungen in einer eigenen Detailseite des Guthabens.** Verworfen. Es gibt keine Detailseite,
und für zwei Felder und eine kurze Liste reicht der Dialog.

**Eine Aktion «Verjährung …» mit Auswahl der Art im Dialog.** Verworfen. Das Issue nennt zwei
Aktionen, und «Fälligkeit nennen» gibt es nur bei einer Vorauszahlung; eine Auswahl, deren
zweite Hälfte oft fehlt, wäre umständlicher als zwei Knöpfe.

## Konsequenzen

- Die Aktionsspalte ist breiter und bricht um, wenn eine Zeile alle fünf Knöpfe trägt.
- Ohne `CUSTOMER_CREDIT_RECORD` lässt sich keine Mitteilung erfassen; der Hinweis unter der Liste
  nennt das.
- Ein Guthaben ohne Rest trägt keine Aktion, auch keine Mitteilung.

## Abweichungen vom Issue

- **Die Pflichtbemerkung gilt auch bei einer Vorauszahlung ohne Fälligkeit.** Ohne Tag lässt sich
  «nach dem Tag» nie sagen; so hält es auch das Backend (Backend-ADR-0198).
- **Das bisher Erfasste steht im Dialog.** Das Issue nennt nur die zwei Aktionen.

## Offen

Nichts.
