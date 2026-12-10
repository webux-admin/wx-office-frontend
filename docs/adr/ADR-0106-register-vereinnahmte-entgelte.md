# ADR-0106 — Register «Vereinnahmte Entgelte» und die Abrechnungsart in «Mehrwertsteuer»

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Setzt die Maske von Issue webux-admin/wx-office#164 um, auf Backend-ADR-0195
  «Vereinnahmte Entgelte je Satz festhalten». Ergänzt die Seite «Mehrwertsteuer»
  (`VatPage.tsx`). Ergänzt durch
  [ADR-0109](ADR-0109-verjaehrung-und-mitteilung-beim-kundenguthaben.md) (Spalte «Aufgelöst»).

## Kontext

Das Backend hält seit `V169` je Ausgleichszeile fest, was sie je Steuersatz vereinnahmt hat, und
liefert zwei Berichte unter `INVOICE_READ`:

- `GET /api/tenants/{tenantId}/vat/collected?from=&to=&period=` — je Periode, Währung, Kategorie
  und Satz das Vereinnahmte und die Einbehalte, mit Summe und Steuer je Zeile;
- `GET /api/tenants/{tenantId}/vat/receivables?on=` — der Debitorenbestand je Satz an einem
  Stichtag.

Die Seite «Mehrwertsteuer» zeigte bisher die Sätze, ihre Zeitreihe und die Einstellungen des
Mandanten — Steuerpflicht, Methode, UID —, aber nicht die **Abrechnungsart**. Wer nach
vereinnahmten Entgelten abrechnet, sah nirgends, dass Konto 2200 die Steuer auf dem
**Fakturierten** zeigt, weil die Rechnung ihre Steuer beim Ausstellen bucht (Backend-ADR-0195,
Befund B1). Die Seite verlangt `PRODUCT_READ`; die Einstellungen zeigt sie mit `TENANT_READ`.

## Entscheidung

### 1. Zwei Register, das zweite nur mit `INVOICE_READ`

Über dem Inhalt steht die Registerleiste «Sätze» und «Vereinnahmte Entgelte». Ohne
`INVOICE_READ` gibt es keine Leiste, und die Seite sieht aus wie bisher. Das Register steht auf
derselben Seite, weil es eine MWST-Frage beantwortet; ein eigener Menüpunkt wäre für zwei
Tabellen zu viel.

### 2. Das Register zeigt beide Berichte untereinander

- **«Vereinnahmte Entgelte je Satz»** mit «Von», «Bis» und «Periode» (Monat, Quartal,
  Semester, Jahr). Vorbelegt ist das laufende Kalenderjahr in Quartalen. Spalten: Periode,
  Währung, MwSt-Behandlung, Satz, Vereinnahmt, Einbehalten, Total inkl. MWST, Steuer. Liegt
  «Bis» vor «Von», steht die Meldung am Feld, und die Seite fragt nicht.
- **«Debitorenbestand je Satz»** mit dem Stichtag, vorbelegt heute. Spalten: Währung,
  MwSt-Behandlung, Satz, Offen inkl. MWST, Steuer, Rechnungen.

Die Beträge stehen in der Währung der Rechnungen, ohne Umrechnung, und die Seite rechnet nichts
nach: Summen und Steuer kommen vom Backend.

### 3. Die Einstellungen zeigen die Abrechnungsart, und bei «vereinnahmt» einen Hinweis

Unter «Abrechnung dieses Mandanten» stehen «Abrechnungsart» (Bezeichnung aus dem Katalog
`vat-accounting-basis`) und «Abrechnungsart gilt ab». Rechnet der Mandant nach vereinnahmten
Entgelten ab, steht darunter eine Warnung: «Konto 2200 zeigt die Steuer auf den fakturierten
Entgelten, nicht auf den vereinnahmten. Deklariert wird aus dem Register «Vereinnahmte
Entgelte».»

## Begründung

**Die Quelle der Deklaration gehört neben die Sätze.** Wer die MWST abrechnet, öffnet
«Mehrwertsteuer». Dort steht jetzt, nach welcher Art er abrechnet, und bei «vereinnahmt», woher
die Zahlen kommen.

**Eine Warnung, kein Fehler.** Dass 2200 vorausläuft, ist bekannt und gewollt, solange aus dem
Bericht deklariert wird. Rot hiesse «etwas ist schiefgegangen»; gemeint ist «das solltest du
wissen».

## Verworfene Alternativen

**Ein eigener Menüpunkt «Vereinnahmte Entgelte».** Verworfen. Zwei Tabellen ohne eigene Aktion
tragen keinen Menüpunkt, und neben den Sätzen wird der Bericht gesucht.

**Das Register in der Buchhaltung.** Verworfen. Die Daten gehören `document` und laufen auch bei
abgeschalteter Buchhaltung; das Recht ist `INVOICE_READ`, nicht `ACCOUNTING_READ`.

**Das Register nur bei vereinnahmten Entgelten zeigen.** Verworfen. Wer die Abrechnungsart
wechselt, braucht den Debitorenbestand je Satz am Stichtag (MWSTV Art. 106), und den liefert das
Register für jeden Mandanten.

**Summen über die Währungen in der Maske rechnen.** Verworfen. Franken und Euro zu addieren wäre
falsch, und die Umrechnung für die Deklaration schliesst das Issue aus.

## Konsequenzen

- Wer `PRODUCT_READ` nicht hat, erreicht das Register nicht, auch mit `INVOICE_READ`. Das ist
  die bestehende Schranke der Seite.
- Der Hinweis nennt das Register auch einem Benutzer ohne `INVOICE_READ`; der Satz bleibt wahr,
  zeigt ihm aber kein Register.

## Abweichungen vom Issue

- **Beide Berichte in einem Register.** Das Issue nennt ein Register «Vereinnahmte Entgelte»
  und den Debitorenbestand als zweiten Endpunkt; der Bestand steht im selben Register unter dem
  Bericht.
- **Der Hinweis kommt mit dem Bericht in einem Commit.** Das Issue sieht ihn im ersten Commit vor
  und ändert ihn, sobald der Bericht steht; beides steht hier zugleich.

## Offen

Nichts.
