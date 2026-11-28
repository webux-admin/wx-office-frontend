# ADR-0097 — Suchen statt Dropdown: was der Mandant pflegt, wird gesucht

- **Status:** Angenommen
- **Datum:** 2026-11-28
- **Verhältnis:** Baut auf [ADR-0001](ADR-0001-auswahlwerte-aus-der-api.md) (gepflegte Listen und
  Kataloge), [ADR-0088](ADR-0088-breitere-dialoge-und-schwebende-trefferliste.md) (schwebende
  Trefferliste) und [ADR-0089](ADR-0089-suchfeld-mit-quelle-im-browser-und-filtermaske-in-gruppen.md)
  (`ChoiceField`) auf. Backend: kein Umfang, die grossen Listen nehmen schon einen Suchbegriff.
  Issue webux-admin/wx-office#115, «Quick Search statt Dropdown für Auswahlfelder».

## Kontext

Das Issue verlangt: «Überall, wo heute ein Dropdown steht, soll eine Quick Search (tippen →
Treffer) eingesetzt werden.» Ausgelöst hat es der Kundenpreis: das Produkt war ein Dropdown über
die ersten 200 Produkte, ohne Suche und ohne Sortierung — was dahinter lag, liess sich nicht wählen.
Kurze feste Listen soll man prüfen, ob dort ein Dropdown bleibt; grosse Listen brauchen eine Suche
auf dem Server.

Die Bestandsaufnahme fand 143 Stellen: 92 Dropdowns direkt in den Masken, 51 über die Bausteine
`CodeSelect` (mit `MasterDataSelect`, `PaymentTermSelect`, `CatalogueSelect`), `AccountSelect` und
`PrintLayoutSelect`. Gut die Hälfte sind feste Listen — Konstanten im Code oder Kataloge des
Backends. Der Rest sind Daten des Mandanten: Stammdatenlisten, Konten, Lagerorte, Geschäftsjahre,
Belegarten, Druckvorlagen, Preisgruppen, Bankkonten, Steuercodes, Benutzer — und zwei grosse
Listen, Kunden und Produkte, die bei 200 abgeschnitten waren. Drei Listen hatten diese Grenze
heimlich: Kunden beim Wechsel des Kunden am Beleg, Produkte beim Kundenpreis und der ganze
Kontenplan, sobald er mehr als 200 bebuchbare Konten hat.

Die Bausteine für beide Wege gibt es schon: `ChoiceField` sucht in einer Liste, die der Browser hält
(ADR-0089), `LookupField` auf dem Server; für Kunden und Produkte stehen `PartnerQuickSearch` und
`ProductQuickSearch`.

## Entscheidung

1. **Die Grenze verläuft, wo ADR-0001 sie zieht.** Was der Mandant **pflegt** — er legt Werte an,
   und die Liste hat keine obere Grenze —, wird **gesucht**. Was **feststeht** — eine Konstante im
   Code, ein Katalog des Backends, den der Mandant nur umbenennt, sortiert und ausblendet —,
   **bleibt ein Dropdown** (`SelectField`, `CodeSelect`, `CatalogueSelect`). Status, Art, Grund,
   MWST-Behandlung, Intervall, Zeilenart: das sind höchstens ein Dutzend bekannte Werte, und das
   native `select` ist auf dem Telefon die Auswahl des Systems.
2. **Was ganz geladen ist, wird im Browser gesucht (`ChoiceField`)**: die gepflegten Stammdaten
   (Land, Währung, Sprache, Einheit, Anrede, Rechtsform, Mahnstufen-Bezeichnungen, Sperrgründe) und
   die Zahlungskonditionen über `CodeChoiceField`, dazu Lagerorte, Geschäftsjahre, Belegarten,
   Druckvorlagen, Preisgruppen, Bankkonten, Steuercodes, Benutzer und Kolleginnen, Kontaktpersonen,
   die Entwürfe eines Kunden und die Mandanten der Sitzung. Ein zweiter Weg zum Server wäre für
   diese Listen ein Umweg.
3. **Grosse Listen werden auf dem Server gesucht**, mit Begriff und höchstens zwanzig Treffern:
   **Produkte** mit `ProductQuickSearch` (erster Schritt: der Kundenpreis), **Kunden** mit
   `PartnerQuickSearch` (Kunde des Belegs wechseln), **Konten** mit dem neuen `AccountField` über
   `/accounting/accounts?q=…`. Damit fällt die Grenze von 200 weg.
4. **Bedienung wie ADR-0089**: der Fokus öffnet die Liste, Tippen grenzt ein, Pfeiltasten bewegen
   die Markierung, Enter und Klick wählen, Escape schliesst die Liste und wird nicht an Dialog oder
   Maske weitergegeben; Combobox nach ARIA, die Liste schwebt (ADR-0088).
5. **Ein Suchfeld ist ein Feld wie jedes andere**: `ChoiceField` und `LookupField` tragen `required`,
   `error`, `locked`, `hint` wie `TextField`. Im Raster einer Tabelle nennt die Spalte das Feld;
   die Beschriftung steht dann nur für den Screenreader da (`labelHidden`, neu in `Field`).
6. **«Keine», «Alle» und «Vorgabe …» sind Einträge der Liste**, ruhig gesetzt, und stehen als
   Platzhalter im leeren Feld. Ein Pflichtfeld ohne Wert sagt «Bitte wählen». Ein gespeicherter
   Wert, den die Liste nicht mehr anbietet, bleibt gewählt und steht zuletzt, ein deaktivierter
   Eintrag mit «(deaktiviert)», ruhig gesetzt — wie bisher im Dropdown (`selectOptions`).
7. **`AccountField` speichert die Kontonummer** und liest den Namen einer gespeicherten Nummer mit
   einer eigenen Anfrage nach; bis sie antwortet, steht die Nummer oder die gespeicherte
   Beschriftung im Feld. Gesucht werden aktive, von Hand bebuchbare Konten (`postable`), wie bisher.
   Ein Feld, das leer bleiben darf, ist «kein Konto», sobald sein Text gelöscht ist — sofort, wie der
   leere Eintrag im Dropdown, damit Strg+S aus dem Feld heraus nicht das alte Konto sendet; ein
   Pflichtfeld kehrt beim Verlassen zum gewählten Konto zurück. Dasselbe gilt für die Zelle
   «Steuercode» im Buchungsraster.
8. **Im Buchungsraster öffnet die Liste nicht mit dem Fokus.** Die Zelle «Steuercode» sucht wie die
   Zelle «Konto» daneben in den geladenen Codes (Code und Name), öffnet aber erst beim Tippen, Klick
   oder Alt+Pfeil unten: die Pfeiltasten gehören im Raster der Bewegung von Zelle zu Zelle
   (ADR-0045). Leer verlassen heisst «ohne MWST».
9. **Zwei Raster bleiben vorerst Dropdowns**: die Kontozeilen der Eröffnungsbuchung und der
   Vorjahressaldi. Sie müssen Sammelkonten wie 1100 anbieten, die von Hand nicht bebuchbar sind
   (Backend `V118`), weil die Anwendung den Saldo dorthin selbst bucht; sie halten je Zeile Id,
   Nummer und Name, und die Vorjahressaldi rechnen das Jahresergebnis aus der Kontoart. `AccountField`
   sucht nur bebuchbare Konten und gibt nur die Nummer zurück. Die Umstellung braucht dort beides und
   eine Rechnung, die die Kontoart aus der Zeile liest — ein eigener Schritt, weil er die Rechnung
   berührt und nicht nur das Feld.
10. **Denselben Eintrag noch einmal wählen ist keine Änderung**, wie bei einem `select`: `ChoiceField`,
   `AccountField` und die Zelle «Steuercode» geben dann nichts weiter. Sonst fragte die Preiserfassung «verwerfen?» und die Belegarten am Partner
   verlören ihre getippten Kopien.
11. **Eine Wahl ist eine Änderung, auch ohne Tippen.** Ein Klick auf einen Treffer löst kein
   `input` aus, und ein Dialog, der Änderungen daran erkennt, schlösse mit Escape ohne Rückfrage.
   Das Suchfeld meldet eine Wahl darum mit einem `input` aus seinem Rahmen (`noteInput`), wie das
   `select` ein `change` meldete.
12. **Ein Pflichtfeld bietet keinen Weg zurück ins Leere**: wo ein Pflichtfeld kein Vorgabewert
   füllen darf (Rechtsform), steht «Bitte wählen» nur als Platzhalter im Feld, nicht in der Liste.
13. **Tests wählen wie ein Mensch**: `components/choiceTesting.ts` (`chooseOption`) setzt den Fokus,
   tippt und klickt den Treffer, sobald die Liste ihn zeigt — für die Liste im Browser wie für die
   Suche auf dem Server.

## Begründung

**Zu 1:** «Überall» wörtlich genommen hiesse, «Offen / Aktiv / Abgeschlossen» zu durchsuchen. Bei
einer Liste, deren Werte jeder kennt und die nicht wächst, ist das Tippen ein Umweg; das Issue nimmt
solche Listen selbst aus. Die Grenze von ADR-0001 ist keine neue Einteilung, sondern die, nach der
das Backend die Werte schon trennt — und sie entscheidet ohne Zählen: eine gepflegte Liste mit drei
Anreden heute kann morgen zehn haben, ein Katalog nicht.

**Zu 2 und 3:** Eine Liste von Lagerorten oder Geschäftsjahren ist geladen, bevor das Feld steht;
sie im Browser zu durchsuchen kostet nichts. Produkte, Kunden und Konten wachsen in die Tausende
oder über die 200 einer Seite; dort gehört die Suche auf den Server, der sie schon kann.

**Zu 7:** Die Nummer ist, was ein Produkt und eine Belegzeile tragen, und sie überlebt einen
Kontenplan, der neu aufgebaut wird. Den Namen dazu fragt das Feld selbst nach, damit keine Maske
dafür eine Liste laden muss, die wieder an eine Grenze stösst.

## Verworfene Alternativen

**Jede Liste suchen, auch die festen.** Verworfen, siehe zu 1: kein Gewinn bei fünf bekannten
Werten, und das Telefon verlöre seine Auswahl.

**Eine Grenze nach Anzahl, etwa «ab zehn Einträgen suchen».** Verworfen: dasselbe Feld wäre bei einem
Mandanten ein Dropdown und beim nächsten ein Suchfeld, und eine wachsende Liste wechselte eines Tages
von selbst die Bedienung.

**`LookupField` auch für die geladenen Listen.** Verworfen wie in ADR-0089: ein Endpunkt je Liste und
eine Anfrage je Tastendruck für Daten, die schon im Browser sind.

**Konten weiter im Browser suchen, über die ersten 200.** Verworfen: der Kontenplan eines KMU hat mehr
als 200 bebuchbare Konten; was dahinter liegt, wäre wieder nicht wählbar.

**`AccountSelect` behalten und innen austauschen.** Verworfen: der Name verspräche ein Dropdown;
`AccountField` sagt, was es ist. Die Aufrufer brauchten keine andere Eigenschaft.

## Konsequenzen

- Neu: `masterdata/CodeChoiceField` (die Einträge baut `codeChoices` in `lib/masterData`),
  `pages/accounting/AccountField` (Suche und Beschriftung in `lib/accounting`: `accountSearchQuery`,
  `accountLabel`), `components/choiceTesting`, und für die Einträge der Lagerorte, Druckvorlagen und
  Geschäftsjahre `stockLocationChoices`, `layoutChoices` und `fiscalYearChoices`. `ChoiceField` und
  `LookupField` nehmen die Eigenschaften eines Felds, `Field` kennt `labelHidden`. `AccountSelect`
  entfällt.
- `MasterDataSelect`, `PaymentTermSelect` und `PrintLayoutSelect` suchen; `CodeSelect` und
  `CatalogueSelect` bleiben Dropdowns für die Kataloge.
- Der Kundenpreis sucht sein Produkt auf dem Server; die Tabelle der Kundenpreise nennt die Produkte
  weiter aus den ersten 200, weil ein Kundenpreis im Backend nur die Produkt-Id trägt — eine Lücke
  des Endpunkts, kein Dropdown.
- Ein Bankposten wird nur noch mit einem aktiven Steuercode direkt auf ein Konto gebucht; der
  Dialog bot bisher auch die inaktiven an. Ein Suchfeld zeigt nach `selectOptions` nur, was der
  Mandant noch anbietet — so wie überall sonst.
- Die Kontozeilen der Eröffnungsbuchung und der Vorjahressaldi behalten die Grenze von 200 Konten,
  bis sie umgestellt sind (siehe 9).
- Wie im Dropdown bisher zeigt ein Feld leer, wenn ein gespeicherter Lagerort inaktiv geworden oder
  eine gespeicherte Kontaktperson nicht mehr beim Kunden ist; beide Listen kommen ohne sie.
- Tests lesen bei einem Suchfeld die Beschriftung, nicht den Code: der Wert eines Felds ist der Text,
  den man sieht. Was gespeichert wird, prüfen sie an der Anfrage.
