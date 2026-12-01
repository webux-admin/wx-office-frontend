# ADR-0098 — Monatsrechnungen: eine Maske über Abo, Lieferscheine und Zeiten, je Kunde eine Zeile

- **Status:** Angenommen
- **Datum:** 2026-12-01
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#151 («Monatsrechnungen (7/9)») um, auf
  den Backend-ADRs 0172 bis 0178; Plan in #147. Folgt dem Abo-Lauf (ADR-0075) und dem Sammellauf der
  Zeiten (`BillingRunDialog`, #140) mit Vorschau, Rückfrage und drei Listen, den Rückfragen
  (ADR-0069), den Hinweisen als Tooltip (ADR-0050) und den Grössen-Tokens (ADR-0049). Erweitert die
  Navigation (ADR-0018) um einen Eintrag, der mit einem von mehreren Wegen steht.

## Kontext

Ende Monat soll je Kunde eine Rechnung entstehen mit allem, was er schuldet: die fälligen
Abo-Perioden, die offenen Lieferscheine und die offenen Zeiten. Das Backend hat dafür drei Läufe,
die je Kunde, Währung und Monat in denselben **Sammelentwurf** schreiben (Backend ADR-0172 bis
ADR-0175), jeder mit eigener Vorschau, eigenen Rechten und — Abo und Zeiten — eigenem Schalter. Eine
zusammengeführte Vorschau im Backend ist in #147 verworfen: sie bräuchte ein Modul über allen drei
und die Kante zu `timetracking` gegen Backend-ADR-0159. Die Maske führt also drei Antworten
zusammen und ruft drei Läufe nacheinander auf.

`/abo-lauf` und `/zeiten-abrechnen` bleiben, für alle, die getrennt abrechnen.

## Entscheidung

### 1. Ein Bildschirm `/monatsrechnungen`, im Menü «Verkauf» zuletzt, sichtbar mit einem Teil

Der Eintrag «Monatsrechnungen» steht nach «Abo-Lauf», am Ende von «Verkauf», nach den Läufen, die
er zusammenführt. Er hat kein eigenes Recht und keinen eigenen Schalter: `NavEntry` bekommt
`anyOf`, eine Liste von Wegen — je Weg alle Rechte und, wo er einen hat, der Schalter —, und der
Eintrag steht, sobald einer hält. Die Wege sind die drei Teile aus Entscheidung 4, an einer Stelle
in `lib/monthlyInvoices.ts`, die Menü und Maske beide lesen.

Ohne jeden Teil zeigt die Maske «Keine Monatsrechnungen» mit je einem Satz, was fehlt, und fragt
nichts.

### 2. Der Kopf: Monat, Stichtag, Rechnungsdatum, und «Lieferscheine ab»

| Feld | Vorgabe |
|---|---|
| Abrechnungsmonat | der Vormonat |
| Stichtag | dessen letzter Tag |
| Rechnungsdatum | heute |
| Lieferscheine ab | erster Tag des Monats elf Monate davor, also zwölf Monate bis zum Stichtag; nur mit dem Teil Lieferscheine |

Ein anderer Monat setzt Stichtag und «Lieferscheine ab» neu, das Rechnungsdatum bleibt. Die
Vorschau lädt bei jeder Änderung, ohne Knopf (ADR-0075). Jedes Feld sagt im Tooltip, was es
bewirkt; das Rechnungsdatum, dass ein Sammelentwurf, der schon da ist, sein Datum behält.

**Das Rechnungsdatum geht ans Backend.** Das Ausstellen setzt das Datum nicht, und kein Lauf nahm
eines; Backend-ADR-0178 gibt allen drei Läufen ein freiwilliges `invoiceDate` für jeden Entwurf, den
sie schreiben. Die Maske sendet es immer, auch wenn es heute ist.

### 3. Die Vorschau: je Kunde eine Zeile, im Browser zusammengeführt

`mergePreviews` legt die drei Antworten je Kunde nebeneinander, nach Namen sortiert:

- **Abo:** «2 Verträge» und der Betrag wie vereinbart, aus den Sammelentwürfen der Vorschau; ein
  Entwurf in Fremdwährung ohne Kurs zählt nicht, sein Satz steht unter den Hinweisen.
- **Lieferscheine:** Anzahl und Betrag ohne MWST.
- **Zeiten:** Stunden — verrechnet und im Vertrag enthalten zusammen —, «davon 0:30 im Vertrag» und
  der Betrag ohne MWST. Die Minuten liefert die Vorschau je Zeile (Backend-ADR-0178).
- **Summe** je Währung, darunter je Währung eine Zeile.
- **Hinweise:** die ersten zwei, der Rest im aufgeklappten Kunden. Dazu kommen zwei Sätze der Maske:
  «2 Rechnungen: CHF und EUR», wenn die Teile eines Kunden in mehr als einer Währung schreiben —
  das sieht keine einzelne Vorschau —, und «Sammelentwurf vorhanden: neue Teile kommen darunter,
  sein Rechnungsdatum bleibt.» mit einem Link auf den Entwurf.

**Die Summe ist die einzige Zahl, die die Maske addiert**: Beträge der Vorschauen, auf den Rappen,
nie über Währungen hinweg. Die Panelbeschreibung sagt, was sie ist: «Abo wie vereinbart,
Lieferscheine und Zeiten ohne MWST. Die Summe mit MWST steht im Entwurf.»

Aufgeklappt zeigt ein Kunde je Teil die Verträge mit Version und Betrag und die übersprungenen
Perioden, die Lieferscheine — jeder mit eigenem Häkchen, wie Backend-ADR-0175 es vorbereitet hat —
und die Zeilen der Zeiten mit Titel, Stunden, Betrag, dem Satz zum Kontingent und den offen
bleibenden Einträgen.

**Häkchen:** angekreuzt ist jeder Kunde, für den ein Teil etwas schreibt; die anderen stehen mit
ihren Hinweisen da, ohne Häkchen. Gemerkt wird die **Abwahl**, nicht die Auswahl: ein Kunde, der
nach einer Änderung im Kopf neu erscheint, ist angekreuzt. «Alle» und «Keine» stehen über der
Tabelle. Auf dem Telefon bleiben Kunde und Summe stehen; die Teile und Hinweise stehen aufgeklappt.

### 4. Jeder Teil nur mit seinen Rechten und seinem Schalter

| Teil | Rechte | Schalter |
|---|---|---|
| Abo | `SUBSCRIPTION_READ` und `SUBSCRIPTION_RUN` | `SUBSCRIPTION` |
| Lieferscheine | `INVOICE_READ` und `INVOICE_WRITE` | keiner |
| Zeiten | `TIME_BILL` und `INVOICE_WRITE` | `TIMETRACKING` |

Ein Teil braucht beide Rechte, weil seine Vorschau liest und sein Lauf schreibt. Fehlt er, fehlt
er in Spalten, Vorschau und Lauf, und ein Satz unter dem Kopf sagt warum: der Schalter vor den
Rechten, wie `RequireTenant` («Das Abo fehlt: Abo-Lauf ist für diesen Mandanten nicht
eingeschaltet.»). Scheitert die Vorschau eines Teils, sagt die Maske, dass er nicht mitläuft; die
anderen Teile bleiben bedienbar.

### 5. Der Lauf: Abo, dann Lieferscheine, dann Zeiten, für die angekreuzten Kunden

«Entwürfe schreiben (3)» im Kopf fragt mit `ConfirmDialog`: wie viele Kunden, welcher Monat,
welches Rechnungsdatum, in welcher Reihenfolge, und dass nichts ausgestellt wird. Dann ruft die
Maske die Teile nacheinander auf, jeden nur für die angekreuzten Kunden:

- Abo: `collect: true` und `partnerIds` der angekreuzten Kunden mit Fälligem.
- Lieferscheine: `partnerIds` und die angekreuzten `deliveryNoteIds`, Stichtag und `from`.
- Zeiten: die Zeilen der angekreuzten Kunden mit `collectMonth`.

Alle mit demselben `invoiceDate`. Mehr als 1'000 Kunden oder Lieferscheine und mehr als 200 Zeilen
gehen in mehreren Anfragen, die Zeilen eines Kunden immer zusammen, weil sie nacheinander vom
Kontingent zehren. Scheitert eine Anfrage als Ganzes, ist der Teil für jeden genannten Kunden
fehlgeschlagen, mit dem Satz der Antwort, und die Teile danach laufen trotzdem. Im Dialog steht
während des Laufs «Zeiten läuft …».

### 6. Das Ergebnis: drei Listen je Kunde, und «… erneut abrechnen» für den Teil, der scheiterte

Über der Vorschau, wie im Abo-Lauf: ein Satz mit den drei Zahlen, dann

- **Entwürfe geschrieben** — je Entwurf ein Link («Neuer Entwurf CHF öffnen»), darunter je Teil, was
  geschrieben und was übersprungen wurde;
- **Übersprungen** — mit den Gründen;
- **Fehlgeschlagen** — mit dem Satz des Backends, dem Hinweis, was schon im Entwurf steht («Abo und
  Lieferscheine stehen schon im Entwurf.»), und je gescheitertem Teil einem Knopf «Zeiten erneut
  abrechnen». Er ruft nur diesen Teil, nur für diesen Kunden und mit den Angaben des Laufs, und
  ersetzt in der Liste, was dieser Teil für ihn getan hatte.

Eine leere Liste erscheint nicht. Beträge stehen keine im Ergebnis. Nach dem Lauf werden die
Vorschauen, die Listen der Rechnungen, der Arbeitsvorrat und die Monate des Abo-Laufs neu gelesen.

## Begründung

**Je Kunde eine Zeile**, weil die Frage Ende Monat «was schuldet er» heisst und nicht «was hat der
Abo-Lauf». Die Maske rechnet dafür nichts, was eine Vorschau nicht schon gerechnet hat; sie stellt
nebeneinander und addiert nur die Summe der Zeile.

**Nacheinander in fester Reihenfolge**, weil die Teile im Entwurf in der Reihenfolge der Läufe
stehen und kein Lauf umordnet (Backend-ADR-0174). Der Plan in #147 nennt Abo, Lieferscheine, Zeiten.

**Weiter nach einem Teilfehler**, weil jeder Teil in eigenen Transaktionen schreibt und ein Kunde,
dessen Zeiten scheitern, seine Abo-Positionen behält — das ist die Bedienung des Sammellaufs, die
#147 gewählt hat. Der nachgeholte Teil kommt unter die anderen.

## Verworfene Alternativen

**Eine zusammengeführte Vorschau im Backend.** Verworfen in #147; siehe Kontext.

**Drei Schritte, je Teil einer, wie ein Assistent.** Verworfen: die Frage ist je Kunde, und ein
Kunde, der in drei Schritten dreimal erscheint, wird dreimal geprüft und einmal vergessen.

**Die Teile gleichzeitig aufrufen.** Verworfen: die Reihenfolge der Teile im Entwurf wäre Zufall,
und wer den Sammelentwurf anlegt, entschiede das Rennen am Index (Backend-ADR-0172).

**Nach einem Teilfehler die späteren Teile für diesen Kunden auslassen.** Verworfen: der Kunde
hätte weniger im Entwurf, und nachgeholt werden müssten zwei Teile statt einem.

**Keine Summe.** Verworfen: das Issue verlangt sie, und ohne sie addiert jeder im Kopf drei Spalten.

**Eine Summe mit MWST im Browser.** Verworfen: das hiesse MWST rechnen, und das tut das Backend am
Entwurf.

**Die Auswahl merken statt der Abwahl.** Verworfen: ein Kunde, der nach einer Änderung des
Stichtags neu erscheint, stünde ohne Häkchen da und ginge vergessen.

**Beträge im Ergebnis.** Verworfen: Abo und Lieferscheine melden das laufende Total des Entwurfs
mit MWST, die Zeiten ohne; je nach Reihenfolge stünde eine andere Zahl da.

**Das Ergebnis auf einer eigenen Seite.** Verworfen wie in ADR-0075: geprüft wird gegen die
Vorschau, die man gerade gesehen hat.

**Kein Rechnungsdatum, weil der Entwurf änderbar ist.** Verworfen: das Ausstellen setzt es nicht,
und dreissig Entwürfe von Hand zu ändern ist die Arbeit, die die Maske abnehmen soll.

**Ein eigenes Recht für die Maske.** Verworfen: sie macht nichts, was die drei Läufe nicht schon
dürfen, und ein Recht, das niemand erklären kann, wird allen gegeben.

## Konsequenzen

- Neuer Baustein `lib/monthlyInvoices.ts` (Teile, Rechte, Vorgaben, Vorschauen, Zusammenführen,
  Anfragen, Stückelung, Ergebnis je Kunde, Wörter) mit `lib/monthlyInvoicesTesting.ts` für die
  Testdaten; neue Seite `pages/MonthlyInvoicesPage.tsx` mit `pages/monthlyInvoices/CustomerDetails.tsx`
  und `RunOutcome.tsx`; Route in `App.tsx`; Eintrag mit `anyOf` in `layout/navigation.ts`.
- Typen nachgezogen: `SubscriptionRunRequest`, `invoiceDate` an den drei Läufen, `from` und
  `olderCount` der Lieferscheine, `billedMinutes` und `includedMinutes` der Zeiten.
- Die Wörter der Gründe stehen wie bisher doppelt (Backend `SkipReason`, hier
  `SKIP_REASON_LABELS`).
- Ein späterer Teil — nachgeholt oder ein zweiter Lauf im Monat — steht im Entwurf unter den
  anderen; die Maske sagt das am Kunden mit Sammelentwurf.

## Abweichungen vom Issue

- **Lieferscheine und im Vertrag enthaltene Zeit** sind dabei, obwohl #151 vor #154 und #156
  geschrieben wurde; so verlangt es der Auftrag.
- **«Lieferscheine ab»** ist ein viertes Feld im Kopf, aus Backend-ADR-0175 an #151 übergeben.
- **«Zeiten erneut abrechnen»** gibt es für jeden Teil: «Abo erneut abrechnen» und «Lieferscheine
  erneut abrechnen» ebenso.
- **Backend:** das Issue nahm an, es brauche nichts Neues; Rechnungsdatum, untere Grenze und die
  Minuten der Zeiten sind in Backend-ADR-0178 dazugekommen.

## Offen

- Sammel-Ausstellen und Sammelversand (#152).
- Sichtprüfung hell, dunkel und in Telefonbreite am Ende der Reihe.
