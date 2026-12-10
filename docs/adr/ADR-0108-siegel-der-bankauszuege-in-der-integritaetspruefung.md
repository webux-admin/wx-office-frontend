# ADR-0108 — Das Siegel der Bankauszüge: am Auszug und in der Integritätsprüfung

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Masken von Issue webux-admin/wx-office#167 um, auf Backend-ADR-0197
  «Die camt-Datei ist Buchungsbeleg, und ihre Prüfsumme steht gesiegelt in einer Kette». Ergänzt
  die Integritätsprüfung unter *Buchhaltung → Archiv → Integrität prüfen* und die Maske eines
  eingelesenen Auszugs ([ADR-0041](ADR-0041-bankauszug-drei-bildschirme-und-ein-upload.md)).

## Kontext

Das Backend siegelt jede angenommene camt-Datei in einer eigenen Kette der Buchhaltung
(`accounting_evidence_seal`). Der Prüflauf `POST …/accounting/integrity` geht seit #167 über das
Journal **und** über diese Siegelkette und trägt das Ergebnis der Siegel in `seals`
(`SealChainReport`): geprüfte Siegel, erste und letzte Nummer, Kopf, `intact`, der erste Bruch
(`SealBreak`), die Lücken und **jede** abweichende Datei (`DifferingEvidence`, `CHANGED` oder
`MISSING`). Neu nennt der Bericht auch den Kopf des Journals (`lastChainHash`). `intact` am
Bericht spricht weiter nur über das Journal.

Ein Auszug (`GET …/bank-statements/{id}`) trägt `sealChainNumber` und `sealedAt`. Bei einer Datei,
die vor `V171` eingelesen und beim Start nachgesiegelt wurde, liegt `sealedAt` nach dem Einlesen.

Einen neuen Endpunkt gibt es nicht. Die Zeile des Zugriffsprotokolls bleibt eine Zeile je Lauf;
ihr Satz nennt das Journal zuerst und die Siegel danach.

## Entscheidung

### 1. Der Auszug nennt sein Siegel

Unter «Was eingelesen wurde» steht als achte Angabe **«Siegel»**: «Nr. 12» und darunter klein
«gesiegelt 31.05.2026, 14:00». Ohne Siegel steht «-». Der Hinweis neben der Beschriftung (ein
`Tooltip`) sagt, dass die Prüfsumme ausserhalb der Datei steht, dass die Prüfung unter
*Buchhaltung → Archiv → Integrität* die Unversehrtheit ab dem Zeitpunkt des Siegels belegt und
dass dieser bei einer Datei von vorher nach dem Einlesen liegt.

### 2. Ein Prüflauf, ein Knopf, zwei Antworten untereinander

Die Prüfung bleibt **ein** Knopf. Unter der Antwort zum Journal steht die Antwort zu den Siegeln:

- **Alle heil:** «Alle 12 gesiegelten Bankauszüge sind unverändert.» (Einzahl: «Der einzige
  gesiegelte Bankauszug ist unverändert.»)
- **Kein Siegel:** kein Satz. Ein Mandant ohne Bankauszüge liest nichts über Siegel.
- **Ein Befund:** derselbe Kasten wie beim Journal, mit einer Überschrift in der Reihenfolge Bruch,
  Lücke, Dateien — «Ab Siegel 4 stimmt die Siegelkette nicht mehr.», «In der Siegelkette fehlen 2
  Siegel.», «2 Bankauszüge stimmen nicht mehr mit ihrem Siegel überein.» Darunter «Geprüft: 12
  Siegel · betroffen ab Siegel 4 (9) · Bankauszug des Siegels öffnen», jede Lücke als eigener
  Satz und **jede abweichende Datei** als Link auf ihren Auszug mit Siegelnummer, Zeitpunkt des
  Einlesens und «die Datei fehlt.» oder «die gespeicherte Datei weicht von ihrem Siegel ab.»
- Ein Mandant ohne Buchungen, aber mit Siegeln, sieht «Noch nichts verbucht» **und** den Satz zu
  den Siegeln samt Knopf.

### 3. Ein eigener Rat für die Siegel

Der Rat unter einem Befund der Siegel lautet: «Ändern Sie nichts, und melden Sie Siegelnummer und
Bankauszug Ihrem Treuhänder und Ihrer Systembetreuung. Die Prüfung sagt, dass Daten ausserhalb
dieser Anwendung verändert wurden — nicht, dass Sie einen Fehler gemacht haben.» Der Rat des
Journals bleibt Wort für Wort.

### 4. Beide Köpfe zum Festhalten, nur wenn beide Ketten heil sind

Sind Journal und Siegel heil, steht unter den Sätzen «Zum Festhalten ausserhalb dieser Anwendung»
mit beiden Köpfen untereinander — «Journal, Nr. 1–1’842» und «Siegel der Bankauszüge, Nr. 1–12»,
je mit dem Hash in Festbreitenschrift. Eine Kette ohne Glied hat keinen Kopf und keine Zeile. Der
Hinweis daneben sagt, die Werte zusammen auszudrucken und dem Treuhänder zu geben, und warum: ein
gelöschter letzter Eintrag reisst keine Lücke.

### 5. Die Erklärung nennt beide Ketten

Der Satz unter dem Knopf heisst jetzt «Die Prüfung rechnet die Sicherungskette über das Journal und
die Siegel der Bankauszüge nach. Sie ändert nichts …», ebenso der leere Zustand «Noch nicht
geprüft» und der Untertitel der Seite.

### 6. Der letzte Lauf aus dem Protokoll bleibt, wie er ist

Wer nichts gedrückt hat, liest den letzten Lauf aus dem Zugriffsprotokoll. Dort steht der Satz des
Backends, in dem ein Befund der Siegel nach dem des Journals steht; die Seite zeigt ihn wie bisher
im Kasten mit dem Rat des Journals und verweist für Einzelheiten auf eine neue Prüfung.

## Begründung

**Das Siegel gehört an den Beleg.** Wer einen Auszug öffnet, will wissen, ob und seit wann er
gesichert ist; die Integritätsprüfung ist der Ort für das Urteil, der Auszug der Ort für den
Nachweis.

**Jede abweichende Datei, nicht nur die erste.** Jede hat ein heiles Siegel und ist damit ein
eigener Befund; wer meldet, braucht ihre Namen, und der Link führt zu ihnen.

**Der Kopf einer gebrochenen Kette ist nichts wert.** Wer ihn festhält, bezeugt die Änderung.
Darum stehen die Köpfe nur über heilen Ketten — und immer beide, weil das Backend beide auf einem
Ausdruck haben will.

**Ein eigener Rat, weil der des Journals nicht passt.** Ein Siegel hat keine Journalnummer und kein
Buchungsdatum, und «buchen Sie normal weiter» ist bei einer veränderten Bankdatei nicht die Frage.

**Der Protokollsatz wird nicht zerlegt.** Den Befund der Siegel aus dem deutschen Satz des Backends
herauszulesen, hiesse Text zu parsen, der sich ändern darf. Die neue Prüfung liefert die Felder.

## Verworfene Alternativen

**Ein zweiter Knopf «Siegel prüfen».** Verworfen: das Backend hat einen Lauf und keinen zweiten
Endpunkt, und zwei Knöpfe legten nahe, dass einer genügt.

**Ein Satz «Keine gesiegelten Bankauszüge», wo keine sind.** Verworfen: Rauschen für jeden Mandanten
ohne Bankmodul.

**Die Köpfe immer zeigen.** Verworfen, siehe Begründung.

**Nur die erste abweichende Datei nennen**, wie beim Bruch des Journals. Verworfen, siehe
Begründung.

**Den Satz des Protokolls am Wort «Siegel» aufteilen.** Verworfen, siehe Begründung.

**Das Siegel in der Liste der Auszüge.** Verworfen: die Liste nennt, was eingelesen wurde; eine
Spalte mit einer Nummer, die jeder Auszug hat, sagt dort nichts.

## Konsequenzen

- `ChainIntegrity` trägt `seals` als Pflichtfeld und `lastChainHash`; `BankStatementImport` trägt
  `sealChainNumber` und `sealedAt`, beide freiwillig.
- Der festgehaltene Satz der Erklärung im Test `integrityShowsTheIntactSentenceTest` ist mit
  Absicht geändert.
- Ein Befund nur der Siegel zeigt im letzten Lauf aus dem Protokoll den Rat des Journals und den
  Satz «Journalnummer und Datum der betroffenen Buchung nennt eine neue Prüfung.»; erst die neue
  Prüfung zeigt den Rat der Siegel (siehe Offen).

## Abweichungen vom Issue

- **Auch der Kopf des Journals** steht auf der Seite, nicht nur der der Siegel — das Backend nennt
  ihn seit #167.
- **Ein eigener Rat** für Befunde der Siegel.
- **Die Zeile «Siegel» trägt einen Hinweis** zum Zeitpunkt eines nachgesiegelten Auszugs.

## Offen

- Der letzte Lauf aus dem Protokoll unterscheidet einen Befund der Siegel nicht von einem des
  Journals. Das liesse sich nur mit einem eigenen Feld im Protokoll lösen, nicht durch Lesen des
  Satzes.
