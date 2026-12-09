# ADR-0104 — Einbehalt: Buchungsdatum aus der Valuta, Warnung über einen Quartalswechsel

- **Status:** Angenommen
- **Datum:** 2026-12-09
- **Verhältnis:** Ergänzt [ADR-0039](ADR-0039-ueberzahlung-warnen-statt-sperren.md) (drei
  Ausgänge nach dem Erfassen, der Ausbuchungsdialog mit Obergrenze) um das Buchungsdatum des
  Einbehalts. Setzt die Maske von Issue webux-admin/wx-office#162 um, auf dem Backend-ADR-0193
  «Ein Einbehalt trägt seine Steuer bei beiden Abrechnungsarten».

## Kontext

«Einbehalten» öffnet den Ausbuchungsdialog mit dem Grund «Überzahlung einbehalten» und dem
Überschuss als Betrag (ADR-0039). Das Buchungsdatum war **heute**, wie bei jeder Ausbuchung
(`proposedWriteOff`).

Das Backend versteuert den Einbehalt jetzt bei beiden Abrechnungsarten, in der Periode seines
Buchungsdatums (Backend-ADR-0193). Die ESTV kann die Steuer aber schon dem Eingang des Geldes
zuordnen. Das schadet nicht, solange Eingang und Einbehalt in derselben Periode liegen. Wer den
Einbehalt Wochen später bestätigt, landet womöglich in der nächsten.

Die MWST-Periode des Mandanten kennt das Frontend nicht; das Backend führt keine. Die Zahlungen
der Rechnung lädt das Register «Zahlungen» ohnehin (`GET …/invoices/{id}/payments`).

## Entscheidung

### 1. Der Einbehalt beginnt auf der Valuta der jüngsten Zahlung

`latestPaymentValueDate` sucht in den Zahlungen der Rechnung die jüngste Valuta einer Zeile der
Art `PAYMENT`, die noch zählt (`stillCounts`) und einen positiven Betrag hat. Gutschrift, Skonto
und Gutschein bewegen kein Geld; eine zurückgenommene Zahlung und ihre Gegenzeile auch nicht.

`proposedWriteOff` nimmt diese Valuta als viertes Argument und setzt sie beim Grund
`UEBERZAHLUNG` als Buchungsdatum — nie nach heute, denn ein Buchungsdatum in der Zukunft weist
das Backend ab. Jeder andere Grund bleibt bei heute.

Das Register reicht die Valuta als `paidOn` an den `WriteOffDialog`. Der Dialog nimmt sie in den
Schlüssel, mit dem er beim Öffnen neu vorbelegt: kommt die Valuta erst nach dem Öffnen an, wird
noch einmal vorbelegt.

### 2. Ein anderes Kalenderquartal ergibt eine Warnung, keine Sperre

`keepPeriodWarning` vergleicht beim Grund `UEBERZAHLUNG` das Kalenderquartal des
Buchungsdatums mit dem der Valuta. Weichen sie ab, steht über der Beanstandung eine
`WarningNotice`:

> Das Geld ist am 25.08.2026 eingegangen, im 3. Quartal 2026; gebucht wird im 4. Quartal 2026.
> Die Steuer auf den Einbehalt fällt in die MWST-Periode des Buchungsdatums.

«Ausbuchen» bleibt möglich. Das Quartal ist die ordentliche Periode der effektiven Methode
(MWSTG Art. 35 Abs. 1 Bst. a).

### 3. Ohne Zahlungen keine Vorbelegung und keine Warnung

Die Liste offener Posten öffnet den Dialog ohne `paidOn`: sie lädt keine Zahlungen, und ein
Einbehalt beginnt dort nicht. Dort gilt heute, ohne Warnung.

## Begründung

**Die Valuta ist der Tag, an dem das Geld kam.** Bucht der Einbehalt auf diesen Tag, liegen
Eingang und Einbehalt in derselben Periode, und es ist gleich, welchem der beiden die ESTV die
Steuer zuordnet.

**Warnen, nicht sperren.** Ein späterer Einbehalt kann gewollt sein, etwa nach einer Rückfrage
beim Kunden. Und ohne die Periode des Mandanten wäre jede Sperre geraten.

**Rechnen im Frontend, weil es zwei Daten sind, die auf dem Bildschirm stehen.** Die Regel dahinter
— Steuer mit der Buchung, bei beiden Abrechnungsarten — rechnet das Backend; die Maske sagt nur,
was man an zwei Daten sieht.

## Verworfene Alternativen

**Die Valuta im Dialog selbst laden.** Verworfen. Das Register hat die Zahlungen schon; ein
zweiter Aufruf im Dialog wäre derselbe Inhalt unter einem zweiten Cache-Schlüssel, und die Liste
offener Posten müsste dafür einen Aufruf mehr machen, den sie nicht braucht.

**Die Warnung als Sperre** (`writeOffComplaint`). Verworfen, siehe Begründung.

**Beim Wechsel des Grundes auf «Überzahlung einbehalten» neu vorbelegen.** Verworfen. Auch der
Betrag wird nur beim Öffnen vorbelegt; ein Datum, das sich unter den Händen ändert, überschreibt,
was jemand getippt hat. Die Warnung gilt trotzdem für jeden Einbehalt mit bekannter Valuta.

**Die Valuta der Zahlung, die den Überschuss verursacht hat.** Verworfen. Bei mehreren
Teilzahlungen lässt sich das nicht sagen; die jüngste ist im Normalfall die, die über den offenen
Betrag hinausging.

## Konsequenzen

- Wer im Semester abrechnet (Saldosteuersatz), sieht die Warnung auch innerhalb seiner Periode.
  Eine Einstellung der Periode am Mandanten gibt es nicht.
- Im Dialog der Liste offener Posten gibt es weder Vorbelegung noch Warnung. Der Weg zum
  Einbehalt führt über das Register «Zahlungen» der Rechnung.

## Abweichungen vom Issue

- **«Jüngste Zahlung» genauer gefasst:** nur eine Zeile, die noch zählt, mit positivem Betrag,
  und nie nach heute.
- **Vorbelegung nur beim Öffnen auf dem Einbehalt**, nicht beim Wechsel des Grundes.
- **Ein Komponententest zusätzlich**: `documentReceivablePanelKeepsOnTheValueDateOfThePaymentTest`
  öffnet «Einbehalten» im Register und prüft Vorbelegung und Warnung im Dialog.

## Offen

Nichts.
