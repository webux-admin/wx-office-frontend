# ADR-0099 — Rechnungen im Stapel ausstellen und versenden: zwei Boxen für zwei Bildschirme

- **Status:** Angenommen
- **Datum:** 2026-12-02
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#152 («Monatsrechnungen (8/9)») um, auf dem
  Backend-ADR-0179; Plan in #147. Ergänzt [ADR-0098](ADR-0098-monatsrechnungen-eine-maske-je-kunde-eine-zeile.md)
  («Offen»: Sammel-Ausstellen und Sammelversand) um zwei Schritte nach dem Lauf und die
  Rechnungsliste um eine Mehrfachauswahl. Folgt dem Ausbuchungslauf (ADR-0030: Häkchen an der
  `DataTable`) und dem Sammellauf der Zeiten (`BillingRunDialog`, #140: Vorschau und drei Listen in
  einer Box).

## Kontext

Nach dem Monatslauf stehen Entwürfe da, je Kunde und Währung einer. Ausgestellt und versendet wurde
bisher jeder einzeln in seiner Maske. Das Backend bietet jetzt zwei Läufe: **ausstellen** mit eigenem
Recht `INVOICE_FINALISE_RUN`, eine Transaktion je Entwurf, und **versenden** über den Postausgang mit
`OUTBOX_SEND`. Beide haben eine Vorschau, beide nehmen eine Liste von Ids.

Gebraucht wird das an zwei Stellen: direkt nach dem Monatslauf, und in der Rechnungsliste für alles,
was anders entstanden ist oder nach einem Neuladen der Seite noch daliegt.

## Entscheidung

### 1. Zwei Boxen, ein Baustein, zwei Bildschirme

`FinaliseRunDialog` (Vorschau, Bestätigung, drei Listen) und `MailRunDialog` (Vorschau, Bestätigung,
vier Listen) liegen unter `pages/document/`; `InvoiceRunDialogs` verbindet sie und bietet nach dem
Ausstellen «Versenden …» an — nur mit `OUTBOX_SEND`, `INVOICE_READ` und eingeschaltetem Postausgang.
Wege, Portionen, Zusammenführen und Wortlaut stehen in `lib/invoiceRun.ts`.

### 2. Die Vorschau ist die Rückfrage: Reihenfolge, Anzahl, Summe, Warnung

Die Box zeigt die Entwürfe **in der Reihenfolge, der die Nummern folgen**, je Entwurf Kunde, Datum und
Betrag mit MWST, darüber «3 Rechnungen, zusammen 1’250.00 CHF · 480.10 EUR mit MWST» und als Warnung
«Ausgestellte Rechnungen sind unveränderlich. Korrigiert wird mit Storno oder Gutschrift.» Der Knopf
nennt die Anzahl: «3 Rechnungen ausstellen». **Kein Tastenkürzel** löst ihn aus; Strg+Enter aus
Gewohnheit soll nicht hundert Rechnungen ausstellen.

Bei einer Fremdwährung steht der Hinweis des Backends mit Kurs, Kursdatum und Rechnungsdatum, und der
Entwurf ist verlinkt: der Kurs wird dort geprüft und neu gesetzt. Ob er das muss, ist beim Treuhänder
(#153, Frage 6); die Maske sperrt nichts.

Die Vorschau wird bei jedem Öffnen neu geladen und nie aus dem Cache gezeigt.

### 3. Ausgestellt wird genau, was bestätigt ist

Geschickt werden nur die Entwürfe, die die Vorschau als ausstellbar zeigte. Ein Entwurf, den sie
abwies, bleibt draussen — auch wenn ihn inzwischen jemand in Ordnung gebracht hat: er stand nicht in
Anzahl und Summe. Er steht im Ergebnis unter «Fehlgeschlagen» mit dem Grund der Vorschau, ein schon
ausgestellter unter «Übersprungen»; so fehlt nichts aus der Auswahl.

### 4. Portionen von fünfzig, nacheinander, und beim ersten Ausfall Schluss

Das Backend nimmt 200 Ids und rendert je Rechnung ein PDF. Fünfzig halten jede Antwort kurz; die Box
zeigt «50 von 120 bearbeitet …». Nacheinander, weil die Nummern der Reihenfolge folgen. Bricht eine
Anfrage als Ganzes ab, laufen die folgenden **nicht**: sie bekämen Nummern vor den abgebrochenen. Was
ohne Antwort blieb, steht unter «Fehlgeschlagen» mit «Ohne Antwort des Servers (…). Den Beleg öffnen
und prüfen.», denn ob ausgestellt ist, weiss dann nur das Backend. Bricht schon die erste ab, bleibt
die Vorschau stehen und lädt neu; sie zeigt, was inzwischen ausgestellt ist. Während des Laufs lässt
sich die Box nicht schliessen.

### 5. Monatsrechnungen: nur vollständige Kunden, in der Reihenfolge der Kunden

Über dem Ergebnis stehen «Entwürfe ausstellen (12)» und, sobald etwas ausgestellt ist, «Versenden (12)».
Dabei sind die Entwürfe der Kunden unter «Entwürfe geschrieben», **bei denen kein Teil aussteht**. Wo
ein Teil gescheitert ist oder das Abo sich nachholen lässt, bleibt der Entwurf liegen — ausgestellt
nähme er den Teil nicht mehr auf —, und ein Satz sagt, wie viele Kunden warten; nach «… erneut
abrechnen» sind sie dabei. Ein ausgestellter Entwurf heisst im Ergebnis «RE-2026-0042 öffnen». Was
ausgestellt und noch nicht versendet ist, merkt sich die Maske, solange sie offen ist, über spätere
Läufe hinaus.

### 6. Rechnungsliste: Häkchen an den Entwürfen, «Ausstellen (3)» im Kopf

Nur in der Liste der Rechnungen und nur mit `INVOICE_FINALISE_RUN` und `INVOICE_READ`. Häkchen trägt,
was ein Entwurf ist. Die Auswahl hält über Seiten und Sortierung, ein **anderer Filter** leert sie: was
man nicht mehr sieht, wird nicht ausgestellt. Die Nummern folgen **Belegdatum, dann Kunde** — nicht der
Reihenfolge des Anklickens, an die sich niemand erinnert. Nach dem Lauf bleibt angekreuzt, was
gescheitert ist.

### 7. Rechte und Schalter wie im Backend

| Schritt | Rechte | Schalter |
|---|---|---|
| Ausstellen | `INVOICE_FINALISE_RUN` und `INVOICE_READ` | keiner |
| Versenden | `OUTBOX_SEND` und `INVOICE_READ` | `OUTBOX` |

Ohne Recht fehlt der Knopf; geprüft wird im Backend.

## Begründung

**Zwei Schritte und nicht einer**, weil es zwei Fragen sind: was unveränderlich wird, und wer es wie
bekommt. Nach dem Ausstellen sieht man die Nummern, vor dem Versenden die Adressen.

**Vorschau und Rückfrage in einer Box**, weil eine zweite Box «Wirklich?» nichts zeigte, was die erste
nicht schon sagt. Die Warnung steht dort, wo die Beträge stehen.

## Verworfene Alternativen

**Je Bildschirm eine eigene Vorschau.** Verworfen: das Issue verlangt dieselbe, und zwei zählten bald
verschieden.

**Alle gewählten Ids schicken und das Backend sortieren lassen.** Verworfen beim Ausstellen
(Entscheidung 3). Beim Versenden geschieht es so: dort ist nichts unwiderruflich, und das Backend reiht
nichts zweimal ein.

**Portionen gleichzeitig schicken.** Verworfen: die Nummern folgten dann dem Zufall.

**Nach einer abgebrochenen Portion weiterlaufen**, wie der Monatslauf es tut (ADR-0098). Verworfen:
dort sind die Teile unabhängig, hier folgen die Nummern der Reihenfolge.

**Auch die Entwürfe wartender Kunden ausstellen.** Verworfen: der nachgeholte Teil schriebe einen
zweiten Entwurf, und der Kunde bekäme zwei Rechnungen für einen Monat.

**Die Reihenfolge der Häkchen in der Rechnungsliste.** Wörtlich «die Reihenfolge der Auswahl», aber
unsichtbar; eine Nummernfolge gegen die Belegdaten verlangt bei einer Kontrolle eine Erklärung.

**Ein Feld «Kurs neu setzen» in der Box.** Verworfen, solange #153 offen ist; der Entwurf kann es.

**«Versenden» als Mehrfachauswahl in der Rechnungsliste.** Nicht verlangt; ausgestellte Rechnungen
lassen sich dort nicht ankreuzen. Der Weg steht am Ergebnis des Ausstellens.

## Konsequenzen

- Nach einem Neuladen der Seite weiss die Maske nicht mehr, was sie geschrieben und ausgestellt hat. Die
  Entwürfe stehen in der Rechnungsliste; eine noch nicht versendete Rechnung sendet man aus ihrer Maske.
- Eine Warnung zum Lagerbestand, die das einzelne Ausstellen zeigt, zeigt der Stapel nicht
  (Backend-ADR-0179).
- Ein bestehender Mandant sieht den Knopf erst, wenn ein Administrator das Recht zuteilt.

## Abweichungen vom Issue

- Das Versenden zeigt **vier** Listen: dazu «Übersprungen», was schon im Postausgang liegt
  (Backend-ADR-0179).
- «Versenden …» steht auch nach dem Ausstellen aus der Rechnungsliste.
- Entwürfe wartender Kunden sind in den Monatsrechnungen nicht dabei (Entscheidung 5).

## Offen

Nichts.
