# ADR-0116 — Versionsstand Dezember 2026: TypeScript 7 neben 6, React Router 8, ein festes Tausenderzeichen

- **Status:** Angenommen
- **Datum:** 2026-12-20
- **Verhältnis:** Neu. Das Gegenstück im Backend ist dort ADR-0204. Ergänzt ADR-0112: die
  E2E-Datenbank ist PostgreSQL 19 statt 17.

## Kontext

Auftrag: alles auf der neusten Version, und nichts Veraltetes mehr im Code. Gemessen an der
npm-Registry und mit der Regel `@typescript-eslint/no-deprecated` über `src` und `e2e`.

Grosse Sprünge: `react-router-dom` 7 → `react-router` 8, `motion` 13 → 15, `vitest` 4 → 5,
`typescript` 6 → 7, `jsdom` 29 → 31, `@types/node` 24 → 26. Veraltet benutzt wurden `FormEvent` von
React (zweimal), `fetchQuery` von TanStack Query und `spawn` mit `shell: true` samt Argumentliste im
E2E-Startskript (Node `DEP0190`).

Drei Dinge passten nicht ohne Weiteres:

- `typescript-eslint` 8.76 erlaubt TypeScript nur unter 6.1, weil TypeScript 7 die alte
  Programmierschnittstelle nicht mehr hat.
- Vitest 5.1.2 liest die Bytes eines `Blob` aus dem Innern von jsdom und findet sie ab jsdom 31.3 nicht
  mehr (vitest-dev/vitest#12288, offen).
- Node 26 und neue Browser schreiben für `de-CH` `1'250.00` statt `1’250.00`: Unicode CLDR 48 hat das
  Zeichen gewechselt. Die Oberfläche überliess es bisher dem Browser.

## Entscheidung

### 1. `tsc` ist TypeScript 7, ESLint liest TypeScript 6

`@typescript/native` ist ein Alias auf `typescript@7` und liefert `tsc`; `typescript` ist ein Alias auf
`@typescript/typescript6`, das nur `tsc6` und die alte Schnittstelle mitbringt. Typprüfung und Build
laufen damit auf 7. So empfiehlt es Microsoft in der Ankündigung von TypeScript 7.

### 2. Importiert wird aus `react-router`

`react-router-dom` gibt es in Version 8 nicht mehr.

### 3. jsdom bleibt auf 31.2

`~31.2.0`, bis Vitest 31.3 versteht.

### 4. Das Tausenderzeichen setzt die Anwendung

`swissNumberFormat` in `lib/format.ts` setzt `’` (U+2019) selbst. `Intl.NumberFormat` wird für
Schweizer Zahlen nirgends mehr direkt gebraucht.

## Begründung

Das Zeichen steht in der `CLAUDE.md`, und das Backend druckt es fest (`SwissFormat`). Ohne Entscheid 4
sähe derselbe Betrag je nach Browserversion anders aus, und anders als auf der gedruckten Rechnung.

## Verworfene Alternativen

**Bei TypeScript 6 bleiben, bis `typescript-eslint` nachzieht.** Ein Paket statt zweier, aber nicht die
neuste Version, und ein Datum für die Unterstützung nennt das Projekt nicht.

**`typescript-eslint` weglassen.** Dann fielen die typbezogenen Regeln weg, für ein Werkzeug weniger.

**jsdom 31.3 und `URL.createObjectURL` in jedem Test ersetzen.** Verdeckt den Fehler in jedem Test, der
eine Datei anzeigt, statt ihn an einer Stelle zu umgehen.

**Das neue Zeichen `'` übernehmen.** Dann müssten Belege, Mails und alle Texte mit, und archivierte
Rechnungen trügen weiter das alte.

## Konsequenzen

- **Node 26 (LTS)** ist die empfohlene Version, mindestens nötig sind 22.22.2 oder 24.15. Mit 22.16 liefen
  Prüfung und Build auch, `npm install` warnt dort aber (`EBADENGINE`).
- `npm outdated` nennt weiter jsdom. Das ist Entscheid 3 und kein Versäumnis.
- Unterstützt `typescript-eslint` einmal TypeScript 7, fallen beide Aliasse weg, und `typescript` steht
  wieder allein.
- Zwei Testdateien löschten `URL.createObjectURL`, statt das Original zurückzugeben; sie stellen es jetzt
  wieder her.
- jsdom 31 prüft `setPointerCapture` wie ein Browser, kennt aber nur die Maus als aktiven Zeiger. Ein Test
  mit einem Finger ersetzt die Funktion darum am Element.

## Abweichungen vom Issue

Kein Issue, Auftrag aus der Sitzung. Abweichung vom Wortlaut «alles auf der neusten Version»: jsdom 31.2
statt 31.3, und TypeScript 6 bleibt als Bibliothek für ESLint.

## Offen

Nichts.
