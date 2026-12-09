# ADR-0101 — Kurs bestätigen beim Ausstellen, und ein Block «Kurse» im Sammel-Ausstellen

- **Status:** Angenommen
- **Datum:** 2026-12-09
- **Verhältnis:** Neu. Setzt die Masken von Issue webux-admin/wx-office#158 um, auf dem
  Backend-ADR-0189 «Kurs beim Ausstellen nach MWSTV Art. 45». Ergänzt
  [ADR-0099](ADR-0099-rechnungen-im-stapel-ausstellen-und-versenden.md): Dort zeigte die Box den
  Kurs nur an. Die Alternative «Ein Feld ‹Kurs neu setzen› in der Box» war verworfen, solange #153
  offen war. Jetzt ist #153 beantwortet, und das Feld kommt als Block «Kurse».

## Kontext

Das Backend stellt eine Rechnung in Fremdwährung nur noch zum ESTV-Kurs ihres Rechnungsdatums aus
(Backend-ADR-0189). Es ist der Tageskurs dieses Tages oder der Monatsmittelkurs seines Monats, je
nach Umrechnungsmethode des Mandanten. Trägt der Entwurf einen Kurs eines anderen Tages, weist
`finalise` ihn am Feld `exchangeRate` ab, ohne eine Nummer zu ziehen. Wer ausstellt, bestätigt den
Kurs:

- Einzeln mit dem Body `{exchangeRate, exchangeRateKind, rateDate}`.
- Im Lauf mit `rates`, je Währung, Kursart und Kursdatum ein Kurs.

`GET …/invoices/{id}/issue-rate` sagt vorher, ob der Kurs passt. Sonst nennt es Kursart, Tag und
einen Vorschlag mit Herkunft. Die Vorschau des Laufs nennt dasselbe je Gruppe. Geholt wird kein
Kurs.

Bisher schickte `SalesDocumentPage` das Ausstellen ohne Body und fragte nur nach dem Bestand. Die
Box des Sammel-Ausstellens zeigte den Hinweis mit Kurs und Kursdatum, und die Mandantenmaske kannte
keine Methode.

## Entscheidung

### 1. Die Mandantenmaske setzt die Umrechnungsmethode neben der Abrechnungsart

Unter «Mehrwertsteuer» stehen zwei neue Felder, wie die Abrechnungsart nur bei Steuerpflicht:

- «Umrechnung Fremdwährung» aus dem Katalog `vat-exchange-rate-method`.
- «Umrechnung gilt ab» mit dem Tooltip «Ein Wechsel gilt ab einem 1. Januar und bleibt mindestens ein
  Jahr. Erst eintragen, wenn die Rechnungen des alten Jahres ausgestellt sind — sonst fragt jedes
  Ausstellen mit älterem Datum nach der Kursart.»

Beide reisen im Block `vat`, den das Backend bei jedem Speichern ganz ersetzt. Ohne gespeicherte
Methode steht der Tageskurs da, wie ihn das Backend jedem Mandanten gibt. Eine Abweisung steht am
Feld (`vat.vatExchangeRateMethod`, `vat.vatExchangeRateMethodFrom`).

### 2. Einzeln: erst der Kurs, dann der Bestand

Bei einer Rechnung, deren Währung nicht die Buchführungswährung ist, liest die Seite beim Klick auf
«Ausstellen» zuerst `issue-rate`, so frisch wie die Bestandsprüfung.

- **Der Kurs passt:** Es geht weiter wie bisher, ohne Body und ohne zusätzlichen Schritt.
- **Der Kurs passt nicht:** «Kurs bestätigen» öffnet sich (`IssueRateDialog`).
  - Über dem Feld steht, welcher Kurs es sein muss: «Tageskurs der ESTV (Devisen Verkauf) vom
    30.11.2026» oder «Monatsmittelkurs der ESTV für November 2026».
  - Das Feld «Kurs» ist mit dem Vorschlag gefüllt. Darunter steht, was ein Kurs bedeutet und woher
    der Vorschlag kommt: «Wie viel CHF ein EUR wert ist. Vorschlag 0.9387, wie RE-2026-0412.»
  - Dazu der Kurs im Entwurf: «Im Entwurf steht 0.9412 vom 07.11.2026.»
- **Die Methode ist für das Rechnungsdatum unbekannt** (vor einem Wechsel): Der Benutzer wählt die
  Kursart. Keine ist vorgewählt. Das Feld nimmt den Vorschlag der gewählten.

«Ausstellen» prüft Kurs und Kursart mit den Sätzen des Backends. Dann schickt es Kurs, Kursart und
Tag. Fehlt Bestand, folgt die Frage danach wie bisher, und «Trotzdem ausstellen» schickt denselben
Kurs.

Eine Abweisung des Backends steht im Dialog, am Feld oder darüber. Das gilt auch für einen Tag, der
sich inzwischen verschoben hat.

Scheitert das Lesen, geht es ohne Body weiter, wie bei der Bestandsprüfung: verbindlich ist die
Prüfung beim Ausstellen.

### 3. Im Lauf steht ein Block «Kurse» über der Liste; das Feld ist leer, der Vorschlag einen Klick entfernt

Je Gruppe der Vorschau steht eine Zeile:

- Währung und Kurs der ESTV;
- «3 Entwürfe, 2 mit einem Kurs eines anderen Tages»;
- der Kurs in den Entwürfen, oder «verschiedene Kurse»;
- ein Feld, darunter «Vorschlag 0.9387 übernehmen (wie RE-2026-0412)»;
- solange ein Kurs fehlt: «Ohne Kurs werden 2 Entwürfe nicht ausgestellt.»

Steht ein getippter Kurs 400 ms still, fragt die Box die Vorschau mit `rates` neu ab. Die alte
Vorschau bleibt so lange stehen. Der Knopf zum Ausstellen wartet, bis die Vorschau den getippten Kurs
enthält, und der Lauf schickt genau diese Kurse. Ein Kurs, den das Backend abweisen würde, steht mit
dem Satz am Feld und geht nicht mit. Ein Entwurf ohne Kurs zeigt wie bisher «Wird nicht ausgestellt:
…».

Jede Portion von 50 Entwürfen bekommt alle Kurse, und `mergeRateGroups` fügt die Gruppen der
Portionen zusammen:

- Die Zahlen werden addiert.
- Der Kurs in den Entwürfen bleibt nur, wo alle Portionen denselben tragen.
- Der Vorschlag folgt der Regel des Backends über die ganze Auswahl: die ausgestellte Rechnung, sonst
  der erste passende Entwurf, sonst der erste Entwurf.

### 4. Der Tooltip «Kursdatum» sagt es bei der Rechnung

Im Kopf einer Rechnung heisst er «Der Tag, von dem der Kurs stammt. Beim Ausstellen gilt der Kurs des
Rechnungsdatums.» Offerte, Auftrag und Lieferschein behalten den ersten Satz allein: ihr Kurs wird
beim Ausstellen nicht geprüft.

## Begründung

**Gefragt wird nur, wo das Backend abweisen würde.** Eine Rechnung, deren Kurs passt, geht ohne
zusätzlichen Schritt. So bleibt die Frage selten genug, dass sie gelesen wird.

**Einzeln gefüllt, im Lauf leer.** Der Dialog «Kurs bestätigen» ist eine eigene Frage nach einem
einzigen Kurs. Sie unterbricht das Ausstellen und sagt, welcher Tag gilt. Die Box des Laufs stellt
mit einem Klick hundert Rechnungen aus, und ADR-0179 des Backends sagt selbst, dass eine Bestätigung
ohne Pflicht dahinter weggeklickt wird. Dazu kommt: Ohne ausgestellte Rechnung dieses Tages ist der
Vorschlag oft der Kurs des Lieferscheins, also eines anderen Tages. Vorbelegt würde gerade er
ausgestellt, und das will die Prüfung verhindern.

**Ein Feld je Gruppe, nicht je Entwurf.** Ein ESTV-Kurs gilt für alle Rechnungen derselben Währung
und desselben Tages (Backend-ADR-0189, Entscheidung 6).

## Verworfene Alternativen

**Den Block mit dem Vorschlag füllen**, wie das Issue es nennt («ein Feld mit dem Vorschlag»). Dann
stellte ein Klick auf «12 Rechnungen ausstellen» zum Kurs des Lieferscheins aus, den niemand
angesehen hat. Der Vorschlag steht darum unter dem Feld, einen Klick entfernt.

**Die Vorschau bei jedem Tastendruck neu abfragen.** Sie rechnet bis zu 200 Entwürfe in Portionen
von 50, und die Antworten kämen in beliebiger Reihenfolge. 400 ms Stillstand genügen.

**Die Vorschau beim Verlassen des Feldes neu abfragen.** Ein Klick auf den Knopf zum Ausstellen
verlässt das Feld und stellte im selben Augenblick noch zum alten Kurs aus. Mit der Wartezeit
wartet der Knopf.

**`issue-rate` beim Laden der Seite lesen.** Rechnungsdatum und Methode können sich bis zum Klick
ändern. Gelesen wird beim Klick, wie beim Bestand.

**Bei unbekannter Methode den Tageskurs vorwählen.** Gerade dort fragt das Backend nach der Kursart,
weil die Methode vor einem Wechsel nicht gespeichert ist. Eine Vorwahl entschiede für den Benutzer.

**Den Dialog bei jeder Rechnung in Fremdwährung zeigen.** Das Issue verlangt ausdrücklich: Passt der
Kurs, geht es ohne zusätzlichen Schritt.

## Konsequenzen

- `InvoiceFinalisePreview` trägt `rates`. `fetchFinalisePreview` und `runFinalise` nehmen Kurse und
  schicken sie jeder Portion mit. Ohne Kurse bleibt die Anfrage wie bisher.
- Die Bausteine liegen in `lib/issueRate.ts`: Texte, Prüfung, Body, Schlüssel und Zusammenführen der
  Gruppen.
- Die Box des Sammel-Ausstellens öffnet aus der Rechnungsliste und aus den Monatsrechnungen. Beide
  bekommen den Block.

## Abweichungen vom Issue

- Im Block «Kurse» ist das Feld leer, und der Vorschlag ist ein Knopf darunter (siehe Begründung).
- Der Dialog schickt die Kursart immer mit, nicht nur bei unbekannter Methode. Das Backend nimmt
  dieselbe Kursart an, und der Body sagt so ganz, was bestätigt wurde.
- Der neue Satz im Tooltip «Kursdatum» steht nur bei der Rechnung.
