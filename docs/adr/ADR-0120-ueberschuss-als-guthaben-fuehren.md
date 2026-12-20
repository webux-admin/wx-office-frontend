# ADR-0120 — «Als Guthaben führen» statt eines Links, der ins Leere führt

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#180 um, auf dem Backend-ADR-0206. Löst den
  Ausgang «Zurückzahlen» aus [ADR-0039](ADR-0039-ueberzahlung-warnen-statt-sperren.md) und
  [ADR-0081](ADR-0081-gemischter-ueberschuss-nach-gutschrift.md) ab; die beiden anderen Ausgänge —
  stehen lassen, einbehalten — bleiben.

## Kontext

Eine überzahlte Rechnung bot «Zurückzahlen» als Link auf `/guthaben`. Dort stand der Betrag nie: ein
Kundenguthaben ist der Rest eines Zahlungseingangs, und eine Zahlung auf der Rechnung hat keinen. Wer
dem Link folgte, sah eine leere Liste und keinen Hinweis, was zu tun ist.

Das Backend macht aus dem Überschuss jetzt in einem Schritt einen Zahlungseingang
(`POST /invoices/{id}/surplus-credit`).

## Entscheidung

### 1. Der Link wird ein Schritt mit Bestätigung

«Als Guthaben führen» öffnet einen kurzen Dialog (`SurplusCreditDialog`). Er nennt den Betrag, sagt,
wo das Guthaben danach steht, und dass die Zahlung dafür storniert und neu erfasst wird — sonst
überraschen die drei Zeilen, die danach statt einer in der Liste stehen. Der Betrag ist der ganze
überzahlte Teil und nicht änderbar.

Der Knopf steht nur mit `INVOICE_PAYMENT_RECORD`.

### 2. Danach zeigt die Maske den Weg

«200.00 CHF stehen jetzt als Guthaben des Kunden. Zum Guthaben». Der Link führt erst dann dorthin,
wenn dort etwas steht. Der Fokus geht auf ihn, weil der Knopf mit dem Überschuss verschwindet, und der
Satz steht, bis sich an den Zahlungen wieder etwas ändert.

### 3. Das Geldkonto erscheint erst, wenn der Server danach fragt

War die Zahlung gebucht, kennt der Server das Konto aus ihrer Buchung. Die Maske sieht das nicht.
Sie fragt darum zuerst nicht; antwortet der Server mit `400` am Feld `ledgerAccount`, erscheint das
Feld mit seinem Satz, und der zweite Versuch trägt das Konto.

### 4. Nach einer Gutschrift ist der Knopf gesperrt, mit dem Grund

Hat eine Gutschrift eine schon bezahlte Rechnung gemindert und ist seither nichts zurückbezahlt, weist
der Server ab. Die Maske weiss das im Voraus (`creditedAfterTheMoney`): der Knopf ist gesperrt, und der
Satz darunter sagt, dass zuerst die Gutschrift zurückbezahlt wird. Eine Gutschrift, die **vor** der
Zahlung kam, sperrt nichts.

Alles andere, was der Server abweist — ein Skonto seit der Zahlung, eine andere Währung, eine Zahlung
vor dem Stichtag, eine abgeschlossene Periode —, sieht die Maske nicht voraus. Der Dialog zeigt den
Satz des Servers; er nennt auch, was stattdessen zu tun ist.

## Begründung

Der Überschuss gehört dem Kunden, und der Weg zurück darf nicht an einer Unterscheidung scheitern,
die nur das Datenmodell kennt — ob das Geld auf der Rechnung oder auf einem Eingang erfasst wurde.

## Verworfene Alternativen

**Den Link behalten und `/guthaben` einen Hinweis zeigen lassen.** Der Hinweis könnte nur sagen, dass
man die Zahlung stornieren, als Eingang erfassen und zuweisen soll. Das sind drei Masken für etwas,
das ein Knopf tut.

**Ohne Dialog, auf einen Klick.** Der Schritt schreibt Buchungen und lässt sich nicht mit einem Klick
zurücknehmen.

**Das Geldkonto immer anzeigen.** Im Alltag ist es bekannt; ein Pflichtfeld, dessen Antwort das System
schon hat, lädt zu einer falschen ein.

**Den Betrag wählbar machen.** Der Server kann Teile. Kein bekannter Fall braucht es: wer einen Teil
einbehalten will, behält zuerst ein und führt dann den Rest.

**Nach dem Schritt direkt zur Rückzahlung springen.** Nicht jeder will zurückzahlen; anrechnen auf
eine andere Rechnung ist der zweite Grund.

## Konsequenzen

- Der Satz auf der Meldung lautet neu «Der Betrag gehört dem Kunden und bleibt auf der Rechnung
  stehen …»; «bleibt als Guthaben stehen» war missverständlich, seit «Guthaben» eine eigene Maske hat.
- Geprüft mit Unit-Tests am Register «Zahlungen» und im Browser mit dem Szenario D11.

## Abweichungen vom Issue

Keine.

## Offen

Nichts.
