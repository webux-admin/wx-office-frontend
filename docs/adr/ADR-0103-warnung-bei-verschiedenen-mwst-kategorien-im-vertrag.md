# ADR-0103 — Warnung bei verschiedenen MWST-Kategorien beim Aktivieren und vor einer neuen Version

- **Status:** Angenommen
- **Datum:** 2026-12-09
- **Verhältnis:** Ergänzt [ADR-0073](ADR-0073-vertragsstatus-schritte-und-versionen.md) um eine
  Prüfung vor den zwei Schritten, die etwas vereinbaren. Setzt die Maske von Issue
  webux-admin/wx-office#161 um, auf dem Backend-ADR-0192 «Verschiedene MWST-Kategorien von
  Enthaltenem und Bezahltem: warnen, nicht abweisen».

## Kontext

Was ein Vertrag enthält, kommt zu 0.00 auf die Rechnung und wird mit den bezahlten Positionen
versteuert. Steht es in einer anderen MWST-Kategorie, gilt ein Satz für alles nur für eine
Nebenleistung, eine Gesamtleistung oder nach der 70/30-Regel (Backend-ADR-0192). Das beurteilt
der Treuhänder. Die Maske soll den Fall beim Vereinbaren zeigen, statt still den Satz des SLA zu
nehmen.

Die Kategorie der Leistung kennt die Maske nicht. `/contracts/services` liefert Nummer und Name,
eine gespeicherte Position nur die Id. Das Backend prüft darum selbst:

- `POST …/contracts/vat-category-check` mit `{positions}` in der Form des Vertrags.
- Die Antwort ist `{warnings}`, je Warnung mit einem fertigen Satz (`message`).
- Das Recht ist `CONTRACT_WRITE`.

Vereinbart wird an zwei Stellen. «Aktivieren» hat schon eine Rückfrage (ADR-0073). Das Speichern
eines aktiven Vertrags, das eine neue Version nimmt (`takesVersion`), hat keine.

## Entscheidung

### 1. Der Aktivieren-Dialog prüft beim Öffnen und zeigt die Warnungen unter seinem Text

Ein Klick auf «Aktivieren» öffnet die Rückfrage und schickt die gespeicherten Positionen an die
Prüfung. Danach gilt:

- Während sie läuft, steht «MwSt-Kategorien werden geprüft …», und «Aktivieren» wartet.
- Jede Warnung steht als eigene `WarningNotice`, im Wortlaut des Backends.
- Ohne Warnung bleibt der Dialog, wie er war.
- Kann die Prüfung nicht laufen, steht leise «Die MwSt-Kategorien liessen sich nicht prüfen.».

«Aktivieren» bleibt in jedem Fall möglich. «Abbrechen» setzt die Prüfung zurück.

### 2. Vor einer neuen Version fragt «Trotzdem speichern», aber nur mit Warnungen

Nimmt das Speichern eine neue Version, prüft die Maske zuerst die Positionen, wie sie in der Maske
stehen. Danach gilt:

- **Ohne Warnung** wird gespeichert wie bisher, ohne Dialog.
- **Mit Warnungen** öffnet sich «Verschiedene MwSt-Kategorien» mit den Warnungen. «Trotzdem
  speichern» schliesst den Dialog und speichert. «Abbrechen» lässt die Änderung in der Maske.
- **Scheitert die Prüfung**, wird gespeichert. Ob das Speichern durchging, sagt das Speichern
  selbst.

Während der Prüfung ist «Speichern» beschäftigt wie beim Speichern.

### 3. Ein Entwurf und eine Notiz allein werden nicht geprüft

Gespeichert wird ein Entwurf wie bisher, ebenso die Notiz eines aktiven Vertrags. Beides vereinbart
nichts.

### 4. Die Warnung ist eine Komponente, die Adresse eine Funktion in `lib/`

`pages/contract/VatCategoryWarnings` zeigt Warnungen, Prüfung und Fehlschlag für beide Dialoge.
`contractVatCategoryCheckUrl` in `lib/contract.ts` nennt die Adresse. Die Typen
`ContractVatCategoryWarning` und `ContractVatCategoryCheck` stehen in `lib/types.ts`.

## Begründung

**Die Warnung kommt vor dem Schritt, weil danach nur noch eine neue Version hilft.** Beim
Aktivieren ist die Rückfrage schon da, die Warnung gehört in sie. Vor einer neuen Version gibt es
keine Rückfrage. Darum fragt die Maske nur, wenn es etwas zu sagen gibt, und lässt den gewohnten
Weg sonst unverändert.

**Der Satz kommt vom Backend.** Es kennt die Kategorie der Leistung und die Namen des Katalogs.
Die Maske rechnet nichts nach und zeigt, was kommt.

**Eine gescheiterte Prüfung hält nichts auf.** Die Warnung hält nichts auf (Backend-ADR-0192).
Würde ein Fehler der Prüfung den Schritt verhindern, wäre sie strenger als ihre Regel.

## Verworfene Alternativen

- **Die Warnung dauerhaft neben den Positionen zeigen.** Jede Änderung an Menge, Preis oder
  Kategorie hätte eine Anfrage ausgelöst, auch im Entwurf. Die Antwort auf Frage 5 verlangt die
  Warnung beim Vereinbaren, nicht beim Tippen.
- **Immer «Trotzdem speichern» fragen, auch ohne Warnung.** Das wäre eine Rückfrage ohne Inhalt
  bei jeder neuen Version, und man lernt, sie wegzuklicken.
- **Den Fehler der Prüfung rot zeigen und den Schritt sperren.** Siehe Begründung: die Prüfung
  wäre strenger als die Regel, der sie dient.
- **«Aktivieren» nicht auf die Prüfung warten lassen.** Ein schneller Klick hätte den Vertrag ohne
  Warnung abgeschlossen, und genau das soll die Rückfrage verhindern.
- **Die Kategorie der Leistung in `ContractService` holen und im Browser prüfen.** Für eine
  gespeicherte Position hat die Maske nur die Id, und die Regel stünde zweimal.

## Konsequenzen

- Aktivieren und eine neue Version brauchen eine Anfrage mehr. Die Rückfrage beim Aktivieren
  erscheint sofort, ihre Schaltfläche wartet kurz.
- `ContractPage.test.tsx` beantwortet die Prüfung getrennt von den Schreibzugriffen (`checked`,
  `checkAnswer`). Die bisherigen Tests sehen so dieselben Schreibzugriffe wie vorher.
- Bestehende Verträge werden bei ihrer nächsten Version geprüft.

## Abweichungen vom Issue

- **«Aktivieren» wartet auf die Prüfung.** Das Issue sagt nur «Aktivieren bleibt möglich». Es
  bleibt möglich, aber erst, wenn die Warnung da ist (Entscheidung 1).
- **Eine gescheiterte Prüfung hält nichts auf.** Das Issue sagt dazu nichts (Entscheidung 1 und 2).

## Offen

Nichts.
