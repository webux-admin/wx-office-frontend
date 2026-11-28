# ADR-0095 — Enter im Text ist die neue Zeile, und das Feld lässt sich grösser ziehen

- **Status:** Angenommen
- **Datum:** 2026-11-28
- **Verhältnis:** Löst [ADR-0090](ADR-0090-kleiner-texteditor-ohne-bibliothek.md) in Punkt 2 und der
  verworfenen Alternative «Enter macht eine neue Zeile, Strg+Enter speichert» ab,
  [ADR-0091](ADR-0091-texteditor-zeigt-was-er-druckt.md) in Punkt 5 (`enterKey`),
  [ADR-0082](ADR-0082-schnellzeile-und-wochenleiste-fuer-zeiten.md) in Punkt 3 für das Feld «Text»
  und [ADR-0083](ADR-0083-stoppuhr-in-der-kopfzeile.md) in Punkt 3 für das Feld «Text». Backend: kein
  Umfang. Auftrag im Gespräch vom 28.11.2026.

## Kontext

Seit ADR-0090 speichert Enter in der Schnellzeile unter `/zeiten` auch aus dem Text, und in der
Stoppuhr («Zeit starten») startet oder speichert es; die neue Zeile war Umschalt+Enter. Seit ADR-0091
ist der Text aber ein mehrzeiliges Feld mit Listen, zwei Zeilen hoch in der Schnellzeile und drei in
der Stoppuhr. Die Rückmeldung: in diesem Feld soll Enter eine Zeile weiter nach unten gehen und den
Eintrag nicht speichern, und das Feld soll sich grösser ziehen lassen wie eine Textarea.

Das Feld wuchs bisher selbst bis zehn Zeilen und hatte keinen Griff; jede `TextAreaField` der
Anwendung hat einen (`resize-y`).

## Entscheidung

1. **Enter im Text beginnt eine neue Zeile**, in der Schnellzeile wie in der Stoppuhr, und setzt eine
   Liste fort; auf einem leeren Listenpunkt endet sie (wie ADR-0091, 5). Umschalt+Enter tut dasselbe.
   **Strg+Enter** (⌘Enter) und Strg+S speichern, in der Stoppuhr starten sie — diese Kürzel galten
   dort schon (ADR-0012, ADR-0082 Punkt 3), sie sind jetzt der Weg aus dem Text.
2. **Aus jedem einzeiligen Feld speichert Enter weiter**: Projekt oder Kunde, Leistung und Dauer in
   der Schnellzeile, Ziel und Leistung in der Stoppuhr. `enterSubmits` nimmt dafür nur noch `input`,
   nicht mehr `textarea` und das editierbare Feld.
3. **`RichTextField` kennt keinen Schalter `enterKey` mehr**: Enter ist überall die neue Zeile, wie
   im Beleg schon bisher. Strg+Enter lässt das Feld der Maske oder dem Dialog.
4. **Das Feld hat unten rechts einen Griff** (`resize: vertical`), in der Zeiterfassung wie im Beleg.
   Von selbst wächst es wie bisher von `rows` bis zehn Zeilen. Wer es zieht, setzt die Höhe selbst —
   **auch über zehn Zeilen hinaus**; das Feld behält sie, solange es steht — in der Schnellzeile auch über
   das Speichern hinaus —, und rollt, wenn der Text länger ist. Kleiner als `rows` geht es nicht.
5. **Die Tooltips sagen es**: «Enter beginnt eine neue Zeile, Strg+Enter speichert» in der
   Schnellzeile, «… Strg+Enter startet oder speichert» in der Stoppuhr.

## Begründung

**Zu 1:** Ein Feld, das mehrzeilig aussieht und Listen kann, verspricht eine neue Zeile auf Enter —
das gilt in jeder Textarea, auch in dieser Anwendung. Dass Enter dort speichert, war eine Ausnahme,
die man lernen musste und die halbe Texte speichern konnte. Strg+Enter ist das Kürzel, das
`lib/shortcuts` genau für diesen Fall vorsieht: «It is the one that still works inside a multi-line
field, where Enter alone belongs to the text.»

**Zu 2:** «Enter speichert» bleibt der Kern der Schnellzeile (ADR-0082): wer Dauer tippt und Enter
drückt, speichert wie gewohnt. Nur das eine mehrzeilige Feld nimmt Enter für sich.

**Zu 3:** Mit der neuen Regel gäbe es keinen Aufrufer mehr für `enterKey="form"`; ein Schalter ohne
Aufrufer ist toter Code.

**Zu 4:** Der Griff gehört zu einem mehrzeiligen Feld, so wie jede `TextAreaField` ihn hat — und
genau ihn hatte die Textarea des Belegkommentars, die `RichTextField` in ADR-0091 ersetzt hat. Die
Grenze von zehn Zeilen bleibt für das Wachsen von selbst, damit die Schnellzeile bei langem Text
nicht die Tagesliste verdrängt. Gegen die Hand gilt sie nicht: die Grenze würde den Griff bei zehn
Zeilen anhalten, und wer zieht, will sehen, was er schreibt. Der Browser schreibt beim Ziehen eine
Höhe in den `style` des Felds; das Feld bemerkt das (`MutationObserver`) und nimmt dann die Grenze
weg. Geprüft in echtem Chrome über das DevTools-Protokoll: zwei Zeilen sind 64 px, von selbst höchstens
256 px, gezogen 464 px.

## Verworfene Alternativen

**Enter im Text speichert weiter, nur die Leiste wird grösser.** Verworfen: das war genau die
Rückmeldung — Enter soll im Text nicht speichern.

**Enter speichert, wenn der Text nur eine Zeile hat, und macht sonst eine neue Zeile.** Verworfen:
dieselbe Taste täte je nach Inhalt zwei verschiedene Dinge, und wer eine Liste beginnen will,
speichert mit dem ersten Enter.

**`enterKey` behalten und in der Zeiterfassung auf `"newLine"` stellen.** Verworfen, siehe zu 3.

**Den Griff nur in der Zeiterfassung.** Verworfen: ein Baustein, der je Ort einen Griff hat oder
nicht, ist Konfiguration ohne Grund; die Textareas im Beleg hatten ihn.

**Die Grenze von zehn Zeilen auch für das Ziehen.** Verworfen: der Griff hielte mitten im Ziehen an,
und das sähe aus wie ein Fehler.

**Die Höhe merken (`localStorage`).** Verworfen: nicht verlangt, und eine gemerkte Höhe überrascht
auf einem anderen Bildschirm.

## Konsequenzen

- `RichTextField` ohne `enterKey`, mit `resize-y` und ohne Höhengrenze, sobald es gezogen wurde.
- `enterSubmits` sendet nur aus `input`; der Test prüft, dass Text und Textarea Enter behalten.
- Schnellzeile und Stoppuhr speichern aus dem Text mit Strg+Enter; ihre Tests drücken dort Strg+Enter
  und prüfen, dass Enter im Text nichts schreibt.
- Der Beleg (`FreeLineDialog`, `StructureLineDialog`) bekommt den Griff; sein Enter bleibt die neue
  Zeile.
