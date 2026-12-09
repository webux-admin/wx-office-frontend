# ADR-0099 — Rechnungen im Stapel ausstellen und versenden: zwei Boxen für zwei Bildschirme

- **Status:** Angenommen, ergänzt durch [ADR-0101](ADR-0101-kurs-bestaetigen-beim-ausstellen.md): die
  Box fragt je Währung, Kursart und Kursdatum einen Kurs ab (Backend-ADR-0189).
- **Datum:** 2026-12-02
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#152 («Monatsrechnungen (8/9)») um, auf dem
  Backend-ADR-0179; Plan in #147. Ergänzt [ADR-0098](ADR-0098-monatsrechnungen-eine-maske-je-kunde-eine-zeile.md)
  («Offen»: Sammel-Ausstellen und Sammelversand) um zwei Schritte nach dem Lauf und die
  Rechnungsliste um eine Mehrfachauswahl. Folgt dem Ausbuchungslauf (ADR-0030: Häkchen an der
  `DataTable`) und dem Sammellauf der Zeiten (`BillingRunDialog`, #140: Vorschau und drei Listen in
  einer Box). Nach zwei unabhängigen Durchsichten nachgeführt: Links, Gedächtnis der Sitzung,
  abgebrochene Anfragen, fehlende Teile, Abwahl beim Versand, Fokus und Ansage, Nummern, Auswahl.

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

**Jeder Link aus den Boxen öffnet einen neuen Tab.** Ein Link im selben Tab verlöre die Entscheidung
oder das Ergebnis, das in der Box steht, und einen Lauf, der noch läuft.

**Was ausgestellt und noch nicht versendet ist, merkt sich die Sitzung** (`useInvoiceRunMemory`), je
Mandant und Benutzer, über beide Bildschirme und jedes Wegklicken hinaus: «Versenden (12)» steht in der
Rechnungsliste wie in den Monatsrechnungen. Es liegt im Cache der Abfragen, nur Ids und Nummern; ein
Neuladen der Seite beginnt leer.

### 2. Die Vorschau ist die Rückfrage: Reihenfolge, Anzahl, Summe, Warnung

Die Box zeigt die Entwürfe **in der Reihenfolge, der die Nummern folgen**, je Entwurf Kunde, Datum und
Betrag mit MWST, darüber «3 Rechnungen, zusammen 1’250.00 CHF · 480.10 EUR mit MWST» und als Warnung
«Ausgestellte Rechnungen sind unveränderlich. Korrigiert wird mit Storno oder Gutschrift.» Der Knopf
nennt die Anzahl: «3 Rechnungen ausstellen». **Kein Tastenkürzel** löst ihn aus; Strg+Enter aus
Gewohnheit soll nicht hundert Rechnungen ausstellen.

Bei einer Fremdwährung steht der Hinweis des Backends mit Kurs, Kursdatum und Rechnungsdatum, und der
Entwurf ist verlinkt: der Kurs wird dort geprüft und neu gesetzt. Ob er das muss, ist beim Treuhänder
(#153, Frage 6); die Maske sperrt nichts.

**Warnungen stehen über der Tabelle und an der Zeile**, und keine sperrt: Positionen eines seither
stornierten Belegs (Backend-ADR-0179), ein Entwurf, den die Monatsrechnungen zurückhalten, und ein Teil
des Monats, der nicht in den Entwürfen ist (Entscheidung 5).

Die Vorschau wird bei jedem Öffnen neu geladen und nie aus dem Cache gezeigt.

### 3. Ausgestellt wird genau, was bestätigt ist

Geschickt werden nur die Entwürfe, die die Vorschau als ausstellbar zeigte. Ein Entwurf, den sie
abwies, bleibt draussen — auch wenn ihn inzwischen jemand in Ordnung gebracht hat: er stand nicht in
Anzahl und Summe. Er steht im Ergebnis unter «Fehlgeschlagen» mit dem Grund der Vorschau, ein schon
ausgestellter unter «Übersprungen»; so fehlt nichts aus der Auswahl. Eine Rechnung, deren Entwurf
zwischen Vorschau und Klick geändert wurde, ist markiert: «Seit der Vorschau geändert, bestätigt waren
108.10 CHF.»

Die Nummern fasst die Box nur zusammen, wo jede dazwischen da ist: «RE-2026-0001 bis RE-2026-0030»
heisst gleiche Art, gleiches Jahr, lückenlos steigend; alles andere wird einzeln genannt.

### 4. Portionen von fünfzig, nacheinander, und beim ersten Ausfall Schluss

Das Backend nimmt 200 Ids und rendert je Rechnung ein PDF. Fünfzig halten jede Antwort kurz; die Box
zeigt «50 von 120 bearbeitet …». Nacheinander, weil die Nummern der Reihenfolge folgen. Bricht eine
Anfrage als Ganzes ab, laufen die folgenden **nicht**: sie bekämen Nummern vor den abgebrochenen. Was
die Anfragen davor beantwortet haben, bleibt stehen, auch wenn die Sitzung abläuft. **«Ohne Antwort des
Servers»** (ob ausgestellt ist, sagt nur der Beleg: öffnen und prüfen) und **«Nicht gesendet»** (der
Entwurf ist unverändert) sind zwei Listen, mit den Namen aus der Vorschau, und stehen nicht unter
«Fehlgeschlagen», wo es heisst, eine abgewiesene Rechnung verbrauche keine Nummer. Bricht schon die
erste ab, bleibt die Vorschau stehen und lädt neu; was sie ausgestellt findet, zählt als erledigt und
lässt sich gleich versenden — das Backend sieht jede noch einmal an. Während des Laufs lässt
sich die Box nicht schliessen.

### 5. Monatsrechnungen: nur vollständige Kunden, in der Reihenfolge der Kunden

Über dem Ergebnis stehen «Entwürfe ausstellen (12)» und, sobald etwas ausgestellt ist, «Versenden (12)».
Dabei sind die Entwürfe der Kunden unter «Entwürfe geschrieben», **bei denen kein Teil aussteht**. Wo
ein Teil gescheitert ist oder das Abo sich nachholen lässt, bleibt der Entwurf liegen — ausgestellt
nähme er den Teil nicht mehr auf —, und ein Satz sagt, wie viele Kunden warten; nach «… erneut
abrechnen» sind sie dabei. Ein ausgestellter Entwurf heisst im Ergebnis «RE-2026-0042 öffnen».

**Ein Teil, der gar nicht lief, hält niemanden zurück, aber die Box warnt:** fehlte beim Lauf seine
Vorschau, oder hat die Sitzung seine Rechte nicht, weiss hier niemand, welchem Kunden er etwas brächte.
«Die Zeiten sind nicht dabei: ihre Vorschau war beim Lauf nicht da. Was dort offen ist, kommt auf diese
Rechnungen nicht mehr.» Ein abgeschaltetes Modul bringt nichts und warnt nicht.

Ein **zurückgehaltener** Entwurf lässt sich in der Rechnungsliste trotzdem ankreuzen; dort sagt die Box
«1 Entwurf wartet in den Monatsrechnungen noch auf einen Teil».

### 6. Rechnungsliste: Häkchen an den Entwürfen, «Ausstellen (3)» im Kopf

Nur in der Liste der Rechnungen und nur mit `INVOICE_FINALISE_RUN` und `INVOICE_READ`. Häkchen trägt,
was ein Entwurf ist. Die Auswahl hält über Seiten und Sortierung, ein **anderer Filter** leert sie: was
man nicht mehr sieht, wird nicht ausgestellt. Die Nummern folgen **Belegdatum, dann Kunde** — nicht der
Reihenfolge des Anklickens, an die sich niemand erinnert. Nach dem Lauf bleibt angekreuzt, was
gescheitert ist. Ein angekreuzter Entwurf, den jemand anders ausgestellt hat, fällt mit der nächsten
Antwort der Liste aus «Ausstellen (3)»; von einer anderen Seite sagt es die Vorschau. Ein anderer
Mandant beginnt leer.

### 7. Versendet wird nur, was die Vorschau per E-Mail zeigte, je Zeile abwählbar

Eine Mail lässt sich nicht zurückholen. Geschickt werden nur die Rechnungen unter «Per E-Mail», und
jede trägt ein Häkchen: eine falsche Adresse sieht man hier und nicht nach dem Versand. Abgewähltes,
Gescheitertes und Unbeantwortetes wartet weiter unter «Versenden»; was gedruckt wird, schon im
Postausgang liegt oder sich nicht versenden lässt, nicht — auch dann, wenn **nichts** per E-Mail geht und
es darum keinen Lauf gibt: schliesst jemand die Vorschau, fallen diese Rechnungen aus «Versenden (n)».
Sonst bliebe der Knopf für immer stehen, etwa wenn alle ohne Adresse sind, wenn die Anfrage abbrach und
der Server doch alles eingereiht hat, oder wenn jemand einzeln gesendet hat. Eine **stornierte** Rechnung
kommt nie hinein; das Backend sagt es mit `cancelled`, weil sie wie eine ausgestellte «übersprungen» ist.

### 8. Fokus und Ansage

Angesagt wird aus einer Live-Region, die in der Box steht, bevor etwas läuft: der Fortschritt und der
Satz über den Listen. Nach dem Lauf geht der Fokus auf «Versenden …» oder «Schliessen», beim Schliessen
zurück auf den Knopf, der die Box geöffnet hat; ist er weg oder aus, auf die Liste dahinter. Die Boxen
schliessen mit `open={false}` und blenden aus wie jede andere.

### 9. Rechte und Schalter wie im Backend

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
(Entscheidung 3) und beim Versenden (Entscheidung 7). Zuerst geschah es dort so, mit der Begründung,
nichts sei unwiderruflich — eine Mail an die falsche Adresse ist es.

**Bei einem fehlenden Teil alle Entwürfe zurückhalten.** Verworfen: wer ohne das Recht auf die Zeiten
arbeitet, könnte aus den Monatsrechnungen nie ausstellen.

**Das Gedächtnis im `sessionStorage`.** Es überstünde ein Neuladen, aber auch ein Abmelden, und läge
neben der Sitzung. Nach einem Neuladen stehen die Rechnungen in der Liste.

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

- Nach einem Neuladen der Seite ist das Gedächtnis leer. Die Entwürfe stehen in der Rechnungsliste; eine
  noch nicht versendete Rechnung sendet man aus ihrer Maske. Verlässt man die Monatsrechnungen, ist das
  Ergebnis des Laufs weg, «Versenden (12)» nicht.
- Ein neuer Tab kennt den Bildschirm nicht, aus dem er kam: der Rückweg führt in die Liste.
- Eine Warnung zum Lagerbestand, die das einzelne Ausstellen zeigt, zeigt der Stapel nicht
  (Backend-ADR-0179).
- Ein bestehender Mandant sieht den Knopf erst, wenn ein Administrator das Recht zuteilt.

## Abweichungen vom Issue

- Das Versenden zeigt **vier** Listen: dazu «Übersprungen», was schon im Postausgang liegt
  (Backend-ADR-0179). Nach einer abgebrochenen Anfrage kommen «Ohne Antwort des Servers» und «Nicht
  gesendet» dazu, beim Versenden auch «Abgewählt».
- «Versenden …» steht auch nach dem Ausstellen aus der Rechnungsliste.
- Entwürfe wartender Kunden sind in den Monatsrechnungen nicht dabei (Entscheidung 5).

## Offen

Nichts.
