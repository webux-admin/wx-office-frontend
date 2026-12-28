# webux-office-frontend-react — Oberfläche zum ERP

## Projektkontext

React-Frontend zum CRM/ERP [webux-office](../webux-office). Das Backend ist die einzige
Quelle der Wahrheit: **fachliche Logik gehört dorthin, nie hierher.** Das Frontend zeigt an,
sammelt Eingaben und schickt sie an die API — es rechnet keine Beträge nach, vergibt keine
Belegnummern und entscheidet nicht, ob ein Beleg finalisiert werden darf.

Vorlage für die Gestaltung ist das Figma-File
[Untitled](https://www.figma.com/design/ta5hqPPEpRZ7TQx82eN2qy/Untitled?node-id=26-769).
Die Designtokens daraus stehen als CSS-Variablen in `src/index.css` und heissen dort gleich
wie in Figma.

Stand der Module (in dieser Reihenfolge gebaut):
- **auth** — Anmeldung, Sitzung, Mandantenwechsel, geschützte Routen. Der Stern im Mandantenmenü
  der Seitenleiste hinterlegt den **Standardmandanten**, in dem die nächste Anmeldung startet; der
  Mandantenwechsel ändert ihn nicht (Backend ADR-0205). ✅ umgesetzt
- **shell** — Seitenleiste, Kopfzeile, Navigation. ✅ umgesetzt
- **dashboard** — die Übersicht, von jedem Benutzer selbst angeordnet: Widgets auf einem Raster von
  zwölf Spalten, heute neun Kacheln mit Zahl, vier Listen, fünf Statistiken und **für jeden übrigen
  Bildschirm des Menüs eine Kachel, die dorthin führt** (`shortcut`). Diese kommen aus
  `visibleNavGroups` wie die Seitenleiste — eine Regel für Recht, Modulschalter und Superuser —,
  nur der Schlüssel steht in `SHORTCUT_KEYS`: **ein neuer Menüeintrag braucht dort eine Zeile**.
  Fehlt Recht oder Modul, ist ein Widget **versteckt, nie ausgegraut**, und kommt an seinen Platz
  zurück, solange dort nichts Neues liegt (ADR-0119). Ohne eigene Anordnung gilt der **Standard**, lückenlos gerechnet aus dem, was
  Recht und Modulschalter erlauben, ohne Statistiken und ohne diese Kacheln.
  **«Anpassen»** ist ein eigener Zustand: nur dort sind die Links stumm und Widgets beweglich —
  ziehen, am Rand und an der Ecke für die Grösse, oder Pfeiltasten, Umschalt+Pfeil für die Grösse,
  dasselbe im Menü am Widget —, jede Änderung wird angesagt, und erst «Fertig» speichert. Verdrängt
  wird nach unten, Lücken bleiben, und jeder Schritt rechnet vom Stand, bevor das Widget angefasst
  wurde. **Ein Ziehen ist eine Vorschau**: der Entwurf ändert sich erst beim Loslassen, Esc beendet
  nur das Ziehen, und das Raster fängt den Zeiger ein, nicht das Widget. Das bewegte Widget schwebt
  mit `position: fixed`, darum trägt kein Element über dem Raster `transform`, `filter` oder
  `contain` (ADR-0114). Das Modell ohne React liegt in `src/dashboard/`, der **eine Katalog** in
  `pages/dashboard/catalogue.tsx` (Schlüssel, Recht, Modul, Grössen, Zeichnung), und «Widget
  hinzufügen» ordnet alles nach dem Menü und sucht darin (`widgetSections`); ein **Schlüssel
  wird nie umbenannt**, und nur ein gezeichnetes Widget fragt den Server. Unter 1024 px dieselben
  Widgets in Lesereihenfolge, ohne «Anpassen» (ADR-0113, Backend ADR-0201). Die **Statistiken**
  liegen im Katalog, nie im Standard, und zeigen je Grösse mehr: klein die Zahl, gross das Diagramm
  (`statisticForm`). «Fakturierter Umsatz» und «Umsatz nach Kunde» (`INVOICE_READ`): die Zahl neben dem
  Vorjahr bis zum selben Tag, zwölf Monate als Balken, die Rangliste so viele Kunden, wie passen —
  genau so viele fragt sie an, die übrigen addiert der Server. Zwei Buchführungswährungen werden
  umgeschaltet, nie addiert (ADR-0115, Backend ADR-0202). «Offene Posten» (`INVOICE_READ`) nach Alter;
  mehrere **Belegwährungen** stehen untereinander, ohne Umschalter, und was keinen Platz hat, wird
  genannt (`currenciesThatFit`). «Offene Offerten» (`OFFER_READ`) mit der Erfolgsquote, nie ohne die
  Zahl der entschiedenen daneben. «Geleistete Stunden» (`TIME_READ`, Modul Zeiterfassung) der letzten
  zwölf Wochen: immer alle zusammen, ohne Ziel und ohne Urteil. Bei diesen dreien führt die ganze Karte
  zur Liste dahinter (ADR-0117, Backend ADR-0203). ✅ umgesetzt
- **partner** — Kunden und Lieferanten. Pilot der Überarbeitung: Erfassen auf einer Seite —
  Stammdaten mit UID und Pflichtadresse links, die Vorgaben des Mandanten ausgefüllt rechts,
  Kontaktpersonen darunter (ADR-0051, ADR-0053); die Bearbeitungsmaske zeigt eine
  Faktenzeile über den Registern, Reaktivieren steht im Kopf (ADR-0050). Ein Kunde wählt in
  «Konditionen» die **Monatsrechnung**: «Vorgabe des Mandanten (detailliert)», «detailliert» oder
  «zusammengefasst»; die Vorgabe nennt `GET /partners/defaults`, und die leere Wahl geht nicht
  mit. In den Beleg-Vorgaben des Mandanten steht dieselbe Wahl ohne die leere (Backend ADR-0177).
  Die Schnellsuche der Kunden- und Lieferantenliste findet auch **Kontaktpersonen**: sie stehen in
  einer eigenen Tabelle unter den Treffern, nur solange ein Begriff steht und eine Person passt,
  und ein Treffer öffnet den Partner auf dem Register «Kontaktpersonen» mit der Person markiert
  (`?register=kontakte&kontakt=<id>`, nur Ids in der Adresse; die Maske liest das einmal beim
  Öffnen und nimmt es beim nächsten Register wieder weg, Backend ADR-0182). Welche **Spalten** die
  Liste zeigt, wählt jeder im Dialog «Spalten» neben der Schnellsuche — sonst gilt die Vorgabe des
  Mandanten, sonst die bisherigen sechs —, und gesucht wird in den sichtbaren Spalten, auch im Ort,
  in E-Mail, Telefon und UID (ADR-0100, Backend ADR-0185)
- **product** — Produkte, Preisgruppen, Kundenpreise. Die **Produktliste** wählt ihre Spalten wie
  die Partnerliste, dazu «Strichcode» als wählbare Spalte; gesucht wird in den sichtbaren Spalten
  und **immer im Strichcode**, weil ein Scanner ihn liest. Wo die Spalte «Strichcode» fehlt, steht
  der Code unter der Bezeichnung einer Zeile, die nur er gefunden hat (ADR-0100, Backend
  ADR-0186)
- **document** — Offerte, Auftrag, Lieferschein, Rechnung: eine Liste und eine Maske je
  Belegart, aus `lib/salesDocument.ts` erzeugt. Die **Gutschrift** hat eine Maske unter
  `/gutschriften/:id`, aber keine Liste: sie entsteht im Register «Gutschriften» einer
  ausgestellten Rechnung, in einem Dialog mit den Rechnungspositionen (Menge, Preis, eigene
  Bezeichnung). Was die Rechnung je Satz noch hergibt, zeigt der Dialog so, wie `creditable` es
  liefert, und belegt jede Position mit dem Vorschlag des Backends vor, der angekreuzt die
  Rechnung exakt schliesst; Satz und Leistungsdatum kopiert das Backend. «Gutschrift» ist keine
  Ausgleichsart mehr im Zahlungsdialog. Ein Guthaben aus einer Gutschrift wird mit einer
  negativen Zahlung zurückgezahlt, nicht einbehalten; ein gemischter Überschuss wird geteilt
  (ADR-0079 bis ADR-0081, Backend ADR-0155 bis ADR-0157). Wer einen Überschuss **einbehält**,
  bekommt im Ausbuchungsdialog die Valuta der jüngsten Zahlung als Buchungsdatum und eine
  Warnung, wenn das Datum in einem anderen Kalenderquartal liegt; speichern bleibt möglich
  (ADR-0104, Backend ADR-0193). «Als Guthaben führen» macht aus dem überzahlten Teil ein
  Kundenguthaben (`SurplusCreditDialog`, `INVOICE_PAYMENT_RECORD`) und zeigt danach den Weg dorthin;
  das Geldkonto fragt der Dialog erst, wenn der Server es am Feld verlangt, und nach einer Gutschrift
  auf die bezahlte Rechnung ist der Knopf gesperrt, bis sie zurückbezahlt ist (ADR-0120, Backend ADR-0206). Zahlungseingang,
  Vorauszahlung und Rückzahlung nennen ihr
  **Geldkonto** («Geldkonto»), wo die Buchhaltung läuft — aus dem Kontenplan gewählt mit
  `ACCOUNTING_READ`, sonst getippt —, und verlangen es, wo die Bücher den Tag halten und das Geld
  auf ihre Währung lautet (`moneyAccountRequired`; die Rückzahlung nur mit einem Konto auf 2030);
  ohne die Bücher zu kennen sagt es der Server am Feld. Ein Eingang, der auf 2030 fehlt, trägt in
  der Liste «fehlt auf 2030» und wird im Eingang mit «Geldkonto nachtragen» gebucht
  (`ACCOUNTING_POST`); «Nicht gebucht» listet Zahlungseingänge neben den Belegen und summiert im
  Dialog je Sammelkonto (ADR-0105, Backend ADR-0194). «Mehrwertsteuer» zeigt die
  **Abrechnungsart** und bei vereinnahmten Entgelten die Warnung, dass 2200 die Steuer auf dem
  Fakturierten zeigt; mit `INVOICE_READ` trägt die Seite das Register **«Vereinnahmte Entgelte»**
  (`pages/vat/`) mit dem Bericht je Periode und Satz samt Einbehalten und dem Debitorenbestand je
  Satz zu einem Stichtag — je Währung, nicht umgerechnet, nichts im Browser nachgerechnet
  (ADR-0106, Backend ADR-0195). Ein Rechnungsentwurf bietet
  **«Akontorechnung verrechnen»** neben «Zeiten übernehmen», sobald das Backend eine Akontorechnung
  des Kunden nennt (`…/advance-deductions/candidates`): der Dialog zeigt je Akontorechnung den Rest
  je Satz ohne MWST, wie der Server ihn rechnet, und sendet nur die Id; die Verrechnungsposition
  (`settlesDocumentId`) hat keinen Stift, verweist auf ihre Akontorechnung und sagt, dass ihr Preis
  mit, ihr Betrag ohne MWST steht. «Guthaben verrechnen» nennt bei einer Vorauszahlung eines
  steuerpflichtigen Mandanten die Akontorechnung als Regelweg — ohne `TENANT_READ` als bedingten
  Satz (ADR-0107, Backend ADR-0196). Die Eingänge unter «Guthaben» zeigen neben «Alter»
  **«Verjährt frühestens am»**, wie der Server es rechnet, mit der Grundlage darunter
  (`limitationBasisOf`), und bieten mit `CUSTOMER_CREDIT_RECORD` «Mitteilung erfassen» und bei
  einer Vorauszahlung «Fälligkeit nennen» (`CreditNoticeDialog`, Nachweis Pflicht, das bisher
  Erfasste darunter). Die Auflösung verlangt bis und mit diesem Tag — und bei einer Vorauszahlung
  ohne Fälligkeit immer — eine Bemerkung (`releaseNoteReason`) und sagt die Steuer ihrer Herkunft
  an, bei einem Eingang ohne Rechnung mit MWSTG Art. 69; «Vereinnahmte Entgelte» hat die Spalte
  «Aufgelöst» (ADR-0109, Backend ADR-0198). Der **Kommentar** einer freien Position
  und die **Kommentarzeile** sind derselbe Editor wie der Text einer Zeit: formatiert statt Zeichen,
  Leiste oben, Enter macht dort eine neue Zeile; die Positionstabelle zeigt beide so, wie sie
  gedruckt werden (`FormattedText`, ADR-0091, Backend ADR-0170). Ein Beleg mit **mehreren
  Vorgängern** — ein Sammelentwurf mit Lieferscheinen — nennt sie im Kopf («Übernommen aus LS-…,
  LS-… und LS-…», `predecessorNotice`), und «Zusammenhänge» zeigt jeden als Vorgängerbeleg; ein
  einzelner Vorgänger steht wie bisher nur im Register. Ein **Entwurf**, dessen direkter Vorgänger
  seither storniert wurde, sagt es im Kopf («… wurde storniert, nachdem Positionen daraus übernommen
  wurden. Positionen prüfen.», `cancelledPredecessorNotice`), und der Übernahmedialog zeigt die
  Hinweise des Backends zu einem Kandidaten, etwa den Sammelentwurf, der ihn schon hält (Backend
  ADR-0175). Der **Zwischentitel eines Teils** (`startsSection`) trägt auf einem Entwurf den
  Umschalter «Zusammengefasst drucken» (`PUT …/structure-lines/{n}/print`) und darunter, solange er
  an ist, die Zeilen, die das Papier zeigen wird, aus `sectionPrint`; die Positionen bleiben in der
  Tabelle, getönt, wo `omittedInPrint` es sagt, und für Screenreader «nicht gedruckt»; eine später
  angehängte Position druckt sich selbst und bleibt ungetönt. Jeder Umschalter nennt im Namen den
  Titel seines Teils. Die Maske rechnet keine
  dieser Zeilen selbst (Backend ADR-0177). Die vier **Beleglisten** wählen ihre Spalten wie die
  Partnerliste, jede für sich (`listKey` an der Belegart, `lib/documentList.ts`), und haben eine
  Schnellsuche über Nummer, Empfänger und Referenz, soweit sie sichtbar sind; «Referenz» ist in
  jeder Liste wählbar, «Gültig bis» nur bei den Offerten, «Fällig» und «Offen» nur bei den
  Rechnungen. Wer die Art wechselt, beginnt mit Filter, Suche und Reihenfolge von vorn (ADR-0100,
  Backend ADR-0187). Ein **Rechnungsentwurf in der Buchführungswährung** trägt unter dem Belegrabatt
  das Feld **«Gutscheine»** (#159): je Wertgutschein Nummer und Betrag, «Übernehmen» schickt die
  ganze Liste (`PUT …/vouchers`), darunter «Bezahlt mit Gutschein Nr. …» und «Zu zahlen» aus
  `amountDue` — nie im Browser gerechnet; ob die Gutscheine das Total übersteigen, sagt der Server.
  Im Zahlungsdialog ist «Gutschein» eine Art gleich nach «Zahlung», nur auf einer Rechnung in der
  Buchführungswährung; «Gutschein-Nr.» ersetzt Geldkonto und Währung, und die Liste nennt «Gutschein
  2026-0042» (ADR-0102, Backend ADR-0190)
- **project** — Projektliste und Projektmaske unter `/projekte`, hinter dem Modulschalter
  `PROJECT`. Kunde, Kontaktperson und Verantwortlicher kommen aus den Nachschlagewegen des
  Projektmoduls, nicht aus `/partners` und `/users` (Backend ADR-0130). Die Maske bietet nur
  die Statusschritte an, die der Status erlaubt (`projectStepsFrom`), ein archiviertes Projekt
  ist nur lesbar, und die Liste blendet Archiviertes aus, solange der Filter nicht danach
  fragt. Beim Kunden zeigt der Reiter «Projekte» alle seine Projekte, archivierte
  eingeschlossen (Backend ADR-0131). Ein Projekt ist ein **Kundenprojekt oder intern**
  (`SegmentedControl` «Art», Vorgabe Kundenprojekt): intern blendet Kunde und Kontaktperson aus und
  schickt beide leer, denn **`partnerId` leer heisst intern** (`isInternalProject`), ein weiteres
  Feld gibt es nicht. An einem Kundenprojekt, das nicht mehr offen ist, ist «Internes Projekt»
  gesperrt. Die Liste zeigt «Intern» in der Spalte Kunde und filtert mit «Art» (Backend ADR-0211). Über
  «Stammdaten» steht die Leiste **«Phasen»** (`ProjectPhases`): von links nach rechts als echte geordnete
  Liste, abgeschlossene mit Haken, die aktuelle hervorgehoben (`aria-current`), überfällige markiert,
  jedes auch in Worten; sie bricht um, auf dem Telefon bis zu einer Phase je Zeile. **Was aktuell und
  überfällig ist, sagt der Server.** «Bearbeiten» macht daraus eine Liste, in der jeder Schritt sofort
  gespeichert wird — anfügen mit Enter, `RowOrderButtons`, «Abschliessen», Umbenennen und Löschen im Menü —,
  nacheinander auf dem neuesten Stand (`projectPhaseWriteScope`); Getipptes gehört zur einen Frage der
  Maske (`lib/projectPhase`, `hasPhaseDrafts`), und «Speichern» oder «Fertig» bleiben dann offen und
  weisen darauf hin. Ohne Phasen sieht ein Leser nichts, wer schreiben darf «Phasen einteilen». Mit Modul
  Tickets und `TICKET_READ` nennt jede Phase «3 von 5 erledigt» und führt zum Board von «Alle Tickets»,
  eingeschränkt auf Projekt und Phase (`ticketPhaseBoardPath`); sonst wird nichts zu Tickets gefragt. Wer
  eine Phase mit offenen Tickets abschliesst, liest, wie viele es sind. Die Liste zeigt die Spalte «Phase»
  nur, wo ein Projekt der Seite Phasen hat (ADR-0129, Backend ADR-0217)
- **ticket** — Tickets hinter dem Modulschalter `TICKET`: «Alle Tickets» (`/tickets`) im
  Ordner «Tickets» nach «Projekte», die Maske `/tickets/:id` und das Register «Tickets» am Projekt,
  das nur `TICKET_READ` braucht und nicht die Zeiterfassung (`?register=tickets` öffnet es). Liste und
  Register sind **dieselbe** `TicketTable` mit `TicketFilters`; der Filter von «Alle Tickets» steht in
  der Adresse, die Namen (`suche`, `status`, `person`, `prioritaet`, `art`, `kunde`, `projekt`, `phase`,
  `ueberfaellig`) sind ein Vertrag. Reihenfolge und **«überfällig» kommen vom Server** und werden hier
  nie gerechnet; Priorität und Status stehen als Wort. «Neues Ticket» ist ein Dialog aus
  `useNewTicket`, «Speichern und nächstes» behält Kunde, Projekt und Person. Angekreuzte Zeilen gehen mit
  «Zuweisen an …» an eine Person, alle oder keine. Auf der Maske speichert «Speichern» auch den
  **Status**, als eigenen Schritt mit `from` und `to`; nur «Mir zuweisen» speichert sofort. Ein neuerer
  Stand wird um das Getippte gelegt (`rebaseTicketForm`). Jede Abfrage beginnt mit
  `ticketsKey(tenantId)`. Dazu das **Board**, die zweite Ansicht derselben Tickets und die Vorgabe:
  `ansicht=board` oder `liste` in der Adresse, gemerkt im Browser (`webux.tickets.view`), der Filter
  Status gehört nur der Liste. Vier feste Spalten; Ziehen ändert **nur den Status**, in der Spalte gilt
  die feste Reihenfolge, die `compareTickets` für den Augenblick bis zur Antwort des Servers nachbildet.
  Ein Zug liegt sofort am neuen Ort, über die gelesenen Daten gelegt; bei `409` springt die Karte
  zurück, und die Meldung sagt, wo das Ticket steht. Finger und Stift ziehen nur am Griff, damit die
  Seite rollt; das Menü der Karte (`ActionMenu`) kann alles, was die Maus kann, und unter 1024 px, wo
  eine Spalte steht, ist es der einzige Weg. Keine Bibliothek: `followPointer` liegt dafür in `src/lib`
  und dient Übersicht und Board. Dazu **«Meine Tickets»** (`/meine-tickets`, erster Eintrag im Ordner):
  was dem Benutzer zugewiesen und nicht abgeschlossen ist, in fünf Gruppen nach Termin, die der Server
  nennt; der Status ist in der Zeile ein Knopf (`TicketStatusMenu`), und ein abgeschlossenes Ticket
  verlässt die Liste nach der Antwort, der Fokus geht auf die Zeile, die nachrückt. Board und Seite
  ändern den Status über dieselbe Schicht (`useTicketMoves`). Der Zähler `MY_TICKETS` zählt **nur
  Neues** — von jemand anderem zugewiesen, noch nicht geöffnet — und verschwindet beim Öffnen
  (`useTicketSeen`, für jeden geschickt, nie eine Meldung); **ein zugeklappter Ordner zeigt die Zahlen
  seiner Einträge**, in jedem Modul. Auf der Übersicht steht dieselbe Liste als Widget `myTickets`, im
  Standard, sobald es etwas zu zeigen gibt. Dazu auf der Maske **Checkliste, Kommentare und Verlauf**
  (`TicketChecklist`, `TicketTimeline`). Haken, neue Punkte, Namen und Reihenfolge speichern sich selbst,
  **nacheinander** und jeder auf dem neuesten Stand (`useChecklist`), damit die `lockVersion` der offenen
  Maske stimmt; ein Kommentar geht mit «Senden» oder Strg+Enter, das im Kommentarfeld **nicht** das Ticket
  speichert. Angefangenes gehört zur einen Frage beim Weggehen (`ticketDrafts`), und «Speichern» sendet
  keinen Kommentar, sondern bleibt offen und weist darauf hin. Kommentare und Verlauf sind eine Liste, die
  ältesten oben; **die Sätze des Verlaufs entstehen hier** (`ticketHistoryText`), Zeiten stehen in
  Zürcher Zeit (`formatZurichDateTime`). Karte und Liste zeigen «3/5» und die Zahl der Kommentare nur,
  wenn es etwas zu zählen gibt (`TicketCountMarks`). Dazu die **Phase**: Liste und Board filtern mit
  «Phase» (`phase` in der Adresse, `ohne` für «Ohne Phase»), nur wo ein Projekt gewählt oder gegeben ist, und
  ein anderes Projekt nimmt sie weg; «Neues Ticket» beginnt in der aktuellen Phase des Projekts, wer sie
  herausnimmt, behält sie leer; das schnelle Ticket auf einem Board einer Phase kommt in diese Phase und
  sagt es, auf einer abgeschlossenen gibt es keines. Maske und Dialog zeigen «Phase» nur bei einem Projekt
  mit Phasen (`TicketPhaseField`, `useTicketPhases`), eine abgeschlossene nur, wo das Ticket schon steht.
  Angekreuzte Zeilen eines Projekts gehen mit «In Phase verschieben …» in eine Phase, alle oder keine. Die
  Karte bleibt, wie sie war; die Liste nennt die Phase unter Kunde und Projekt oder in einer Spalte, solange eine
  Zeile eine hat. Dazu die **Zeit** (#194), nur mit dem
  Modul `TIMETRACKING`: das Panel «Zeit» auf der Maske (`TicketTimePanel`) mit der Summe und in Worten, wessen
  Zeit sie ist, «Zeit starten» und «Zeit erfassen» als Dialog, damit Getipptes stehen bleibt; nimmt das
  Projekt keine Zeit, sagt der Satz des Backends darunter, warum. Board und «Meine Tickets» starten über das
  Menü, und wo die **eigene** Uhr läuft, steht «läuft» — nie bei der einer Kollegin. Alles aus
  `useTicketClock`, eine Abfrage je Bildschirm. **Der Titel ist nur ein Vorschlag im Feld «Text»**: ein Start
  mit einem Klick schickt keinen Text, angehalten wird im Feld der Stoppuhr, wo man ihn liest, und wer die
  Uhr einmal gespeichert hat, bekommt ihn nie wieder (`suggestsTitle`). Dazu die
  **Anhänge** (#195, `TicketAttachments`, `useTicketUploads`): hineinziehen, wählen oder einen Screenshot
  irgendwo auf der Maske mit Strg+V einfügen (`useFilePaste`) — liegt in einem Textfeld auch Text in der
  Zwischenablage, bleibt es ein gewöhnliches Einfügen. Jede Datei geht **sofort** hinaus, nacheinander und mit
  Fortschritt (`api.uploadTracked`); was unterwegs oder gescheitert ist, gilt als ungespeichert, und «Verwerfen»
  bricht es ab (`FormMask.onDiscard`). **Nichts öffnet sich als Seite**: Bilder werden aus ihren Bytes in ein
  `<img>` gezeichnet, von selbst nur bis zusammen 10 MB, alles andere wird heruntergeladen. Die Bytes liegen
  im Cache nicht unter `ticketsKey`. Karte und Liste zeigen die Büroklammer mit der Zahl. Dazu **Kunde und
  Projekt** (#199, `TicketTargetFields` für Dialog, Schnellzeile und Maske): der Kunde ist Pflicht, das Projekt
  freiwillig, und das Formular hält **entweder** den Kunden **oder** das Projekt, dessen Kunde dann gezeigt
  wird. Ein anderer Kunde leert das Projekt, ein internes Projekt braucht keinen, und ohne Projektmodul fehlt
  nur das Feld «Projekt» (ADR-0125 bis ADR-0132, Backend ADR-0213 bis ADR-0219 und ADR-0222)
- **contract** — Vertragsliste und Vertragsmaske unter `/vertraege`, hinter dem Modulschalter
  `CONTRACT`. Der Kunde kommt aus dem Nachschlageweg des Vertragsmoduls, die Positionen werden
  in einem Dialog erfasst und mit dem Vertrag gespeichert. Ein Produkt aus dem Katalog ist nur
  ein Vorschlag (mit `PRODUCT_READ` und gewähltem Kunden), der Preis kommt aus der
  Preisauflösung des Backends; Beträge und Summen zeigt die Maske nur, wie das Backend sie
  geliefert hat (ADR-0072, Backend ADR-0144). Status Entwurf/Aktiv/Beendet in Liste und Maske,
  Schritte «Aktivieren» (mit Rückfrage) und «Beenden» (Dialog mit letztem Tag und Grund aus dem
  Katalog), gesperrt solange etwas ungespeichert ist; ein aktiver Vertrag fragt bei einer
  Änderung am Vereinbarten nach «Änderung gilt ab», ein beendeter lässt nur die Notiz ändern;
  das Register «Versionen» zeigt Verlauf und Versionen nur lesend (ADR-0073, Backend ADR-0145).
  Vor beidem, was vereinbart — Aktivieren und neue Version —, prüft die Maske die
  **MWST-Kategorien** über `/contracts/vat-category-check`: der Aktivieren-Dialog zeigt die
  Warnungen und wartet auf sie, eine neue Version fragt nur mit Warnungen «Trotzdem speichern»; die
  Warnung hält nichts auf, auch eine gescheiterte Prüfung nicht, und ein Entwurf wird nicht geprüft
  (ADR-0103, Backend ADR-0192). SLA-Werte
  im eigenen Panel «Service-Level» mit Dialog: Kennzahl aus dem festen Katalog, nur die Einheiten,
  die sie erlaubt, Zielwert im Bereich der Einheit und ein Text; überall nur als Satz, keine Ampel,
  in der Liste die ersten zwei als Text; eine Änderung am aktiven Vertrag fragt nach «Änderung gilt
  ab» (ADR-0074, Backend ADR-0146). Eine Position kann **inklusive** sein: das
  Häkchen «Inklusivposition» im Dialog nimmt Preis, «inkl. MWST» und Währung weg (die Währung folgt den
  Positionen mit Preis, `contractCurrency`) und zeigt «Leistung» als Suche über `/contracts/services`
  (nur aktive Leistungen in Stunden, unter `CONTRACT_READ`). Mit einer Leistung ist die Menge die
  «Dauer», die jede Periode enthält (`readIncludedMinutes`: 6, 1.5, 0:30, auch über 24 Stunden); eine
  Leistung in Stunden aus dem Katalog **ist** diese Leistung (`includableService`), ohne Leistung ist die
  Position nur aufgeführt. Die Liste sagt «6:00 Std.», «inklusive» und «enthält je Monat 6:00 Support».
  Zeit **am Preis** von früher zeigt der Dialog als Satz mit «Enthaltene Zeit entfernen». Die
  Belegtabelle zeigt eine Inklusivposition wie das Papier, «inklusive» statt Preis, Satz und Betrag, und
  «Monatsrechnungen» führt `ONLY_INCLUSIVE` nicht auf (Backend ADR-0180). Ein abgeschlossener Vertrag zeigt bei eingeschalteter
  Zeiterfassung das Panel «Enthaltene Zeit» mit der laufenden Periode als Satz, wie
  `/time-tracking/included-time` sie liefert — verbraucht und noch nicht abgerechnet, ohne Ampel;
  die offene Zeit schickt das Backend nur mit `TIME_READ` oder `TIME_WRITE`, ohne sie endet der Satz
  nach «bezogen»
  (Backend ADR-0176)
- **printlayout** — Druckvorlagen-Designer unter `/druckvorlagen/:id`: ein Blatt in Millimetern
  mit Musterdaten des Backends statt grauer Kästchen. Drei Ideen und nicht mehr — das **Blatt**
  (Papierformat, Ausrichtung, Ränder), **feste Elemente**, die überall stehen dürfen, auch im
  Rand, und der **Inhalt**, der ab der Linie «Inhalt beginnt hier» mit dem Beleg wächst
  (Positionen mit wählbaren Spalten, Totale, MwSt, freie Bereiche). Palette mit Elementen,
  Feldern samt Beispielwert und Aufbau links, Einstellungen rechts. Ziehen ist nie der einzige
  Weg: Klick fügt ein, Millimeter lassen sich eintippen, Reihenfolgen haben Knöpfe. Der
  QR-Zahlteil ist gesperrt — unten auf der letzten Seite oder auf eigener Seite. Das Modell ohne
  React liegt in `src/printlayout/`, keine Zeichen- oder Drag-Bibliothek (ADR-0078, Backend
  ADR-0152)
- **timetracking** — «Meine Zeiten» unter `/zeiten`, hinter dem Modulschalter `TIMETRACKING` und
  `TIME_TRACK`, im Menü im Ordner «Zeiten» nach «Projekte» und «Tickets». Eine Wochenleiste nach ISO-Woche mit Tages- und
  Wochensumme, wie das Backend sie liefert; Tage nach heute sind nicht wählbar und sagen im Tooltip,
  warum — Samstag und Sonntag bis heute sind Tage wie alle anderen (#132). Ein Tag oder eine Woche
  ohne Zeit zeigt «–», nie «0:00», in Kachel, Wochensumme und Kopf der Tagesliste (`totalText`,
  ADR-0092). Hat der Mandant ein **Tagesziel** eingeschaltet, wächst in der eigenen Woche Montag bis
  Freitag bis heute und am heutigen Tag auch am Wochenende ein Balken unter der Summe — eine Farbe,
  keine Zahl, nie unter «Zeiten von …»; gesetzt wird es in den Einstellungen der Zeiterfassung
  (ADR-0093, ADR-0096, Backend ADR-0171). Darunter die
  **Schnellzeile**: Projekt oder Kunde (eine Suche über `/lookups/targets`, leer heisst intern,
  ohne Projektmodul «Kunde»), Leistung, Dauer, Text, «verrechenbar» — Enter speichert aus jedem
  einzeiligen Feld; im Text beginnt Enter eine neue Zeile, und Strg+Enter speichert, in der Zeile wie
  in der Stoppuhr (ADR-0095). Der Text ist ein kleiner Editor, der formatiert zeigt statt Zeichen
  (`RichTextField` auf `contentEditable`, Leiste oben, mehrzeilig mit Griff zum Grösserziehen, Strg+B/I,
  gespeichert als Markdown-Teilmenge, ADR-0090 und ADR-0091) und steht in Listen auf einer Zeile
  (`MarkdownLine`); Projekt und Leistung bleiben stehen, der Fokus springt auf «Dauer». Die Dauer liest
  `lib/duration.ts` (`1:30`, `1.5`, `1.`, `90m`, `2h 15m`, `9-10:30`, `9.30-16.15` — im Bereich ist
  der Punkt eine Uhrzeit, ADR-0087), ein Bereich geht als Von–Bis hinaus, eine Dauer als Minuten;
  unter dem Feld steht kein Hinweis, nur das Tooltip. Chips «Zuletzt» und die Vorgabe der Leistung kommen vom
  Backend; die Liste des Tages öffnet einen Eintrag in derselben Zeile, kopiert über den Server
  auf denselben Tag direkt unter das Original, ohne Von–Bis (Backend ADR-0167), und löscht mit
  Rückfrage. «Zeiten von …» nur mit `TIME_READ`, schreibend nur mit
  `TIME_WRITE` (ADR-0082, Backend ADR-0160). Die **Stoppuhr** steht als `TimerButton` im Kopf der
  Seitenleiste, eingeklappt als Symbol mit Tooltip, auf dem Telefon in der Leiste neben
  «Navigation» — nur mit Schalter und `TIME_TRACK`: «▶ Zeit starten» oder «■ 0:42 · P-00012
  Website · Konzeption»; laufend geht ein Rand einmal in 60 Sekunden um den Knopf, voll, wenn die Minute
  umspringt — reines CSS mit einem Delay aus `startedAt`, ohne Rendern je Sekunde und ohne Rand bei
  `prefers-reduced-motion` (#133). Ein Klick öffnet ein Feld mit denselben Bausteinen wie die Schnellzeile
  (`src/timetracking/`: Ziel, Leistung, «verrechenbar», «Zuletzt»), «Start» ohne Uhr, sonst
  «Verwerfen» mit Rückfrage, «Speichern» über `PUT` (auch den Start rückwärts) und «Stopp», das
  zuerst speichert; der Fokus steht auf «Stopp». Die Zeit rechnet der Browser aus dem
  sekundengenauen `startedAt`, ohne Abfrage; beim Zurückkehren auf den Tab liest er Uhr und
  Einträge neu, und der Tab-Titel beginnt mit «▶ 0:42». Ab zwölf Stunden zeigt das Feld `notice`
  und ein echtes Ende, über 24 Stunden als Pflicht. «Fortsetzen» (▶) an jedem eigenen,
  änderbaren Eintrag (ADR-0083, Backend ADR-0161). «verrechenbar» nimmt in Schnellzeile und
  Stoppuhr **Vorgabe und Sperre vom Server** (`lookups/default-billable`, `useBillableDefault`):
  gesperrt heisst «nicht einschaltbar», mit `lockedReason` als Tooltip; ein Ja, das ein Eintrag
  schon trägt, bleibt abwählbar; interne Zeit fragt nicht. Die Suche im Feld «Projekt
  oder Kunde» findet zu einem Begriff auch **Tickets** und schlägt deren Titel als Text vor
  (`suggestedText`), solange keiner getippt ist; unter dem Projekt eines Eintrags steht sein Ticket
  (`EntryTicket`, Link mit `TICKET_READ`), und die Auswertung filtert und gruppiert danach (ADR-0130, Backend
  ADR-0218). Ein **internes Projekt** steht ohne
  Kunden im Feld, «verrechenbar» ist darauf aus und gesperrt, und das Register «Zeiten» zeigt statt
  Abrechnungsart und Projektsatz einen Satz, ohne «Abrechnen» (`isInternalProjectTarget`, Backend
  ADR-0211). Die Projektmaske hat bei
  eingeschaltetem Modul und `TIME_READ` die Register **«Stammdaten» und «Zeiten»**: Kacheln
  (Total, offen verrechenbar, im Entwurf, verrechnet, nicht verrechenbar, in Stunden der Uhr), die
  Abrechnung — Abrechnungsart und Projektsatz, geändert in einem Dialog mit `TIME_WRITE` an einem
  nicht archivierten Projekt, `lockVersion` nur, wenn vorhanden, der Hinweis auf die offenen
  Einträge davor und danach — und die Liste aller Personen; «Zeit erfassen» öffnet «Meine Zeiten»
  mit dem Projekt im Router-State (`recordOn`), nur mit `TIME_TRACK` auf aktiven Projekten — ein
  offenes hat noch nicht begonnen (Backend ADR-0165). Die Meldungen von Löschen und Archivieren
  stehen über den Registern. Am Kunden das Register «Zeiten» nach «Projekte», mit Projektspalte. Die **Standardleistung je Benutzer** steht
  unter Moduleinstellungen → Zeiterfassung → Einstellungen (`/zeiterfassung-einstellungen`,
  `TIME_WRITE`), gewählt im Dialog mit der Schnellsuche der Leistungen; alle drei Stellen bieten nur
  Leistungen an, die sich abrechnen lassen — in Stunden, auf einem Projekt mit Projektsatz jede —, und
  die Leistungssuche nimmt dafür `projectId` (Backend ADR-0166) (ADR-0084, Backend
  ADR-0162). **Abrechnen** (#127): der Ordner «Zeiten» hält «Meine Zeiten» und «Abrechnen»
  (`/zeiten-abrechnen`, `TIME_BILL`, neben `/zeiten` und nicht darunter), den Arbeitsvorrat mit
  Stichtag je Kunde ohne Projekt und je Projekt; mit `INVOICE_WRITE` lassen sich Zeilen ankreuzen und mit
  «Gewählte abrechnen» in einem Lauf abrechnen — ein Dialog zeigt die Vorschau je Zeile und danach
  die drei Listen erstellt, übersprungen, fehlgeschlagen (`BillingRunDialog`, Backend ADR-0169). Die Maske `/zeiten-abrechnen/projekt/:id` oder
  `…/kunde/:id` hat Stichtag, Gruppierung und Ziel («Neue Rechnung» oder ein Entwurf des Kunden,
  mit `INVOICE_READ`), die Einträge mit Häkchen und die Vorschau mit der Herkunft des Satzes als
  Badge, Übersprungenem mit Grund und «Total netto»; jede Änderung fragt die Vorschau neu, die
  Maske rechnet nichts nach, und alle Häkchen heisst: `entryIds` geht nicht mit. Deckt ein Vertrag
  einen Teil der Zeit, steht die Position zu 0.00 mit dem Badge «Im Vertrag V-00007» zuerst, der
  Block «Im Vertrag enthalten» sagt je Periode «0:30 von 0:30 Support im Vertrag V-00007 enthalten,
  0:45 verrechnet», und die Dauer eines Eintrags «→ 0:30 enthalten, 0:15 verrechnet»; der Lauf
  zeigt denselben Satz je Zeile (Backend ADR-0176). «Rechnungsentwurf
  erstellen» (`TIME_BILL` und `INVOICE_WRITE`) führt auf den Entwurf; eine 409 mit `entryIds` liest
  neu und nennt die Einträge mit den Worten der Liste. Auf einem Rechnungsentwurf steht im Panel
  «Positionen» «Zeiten übernehmen (12:30 Std.)», in Stunden der Uhr, wenn der Arbeitsvorrat mit
  `partnerId` offene Zeit nennt; er öffnet dieselbe Maske im Dialog mit dem Entwurf als festem
  Ziel. Die Badges «im Entwurf» und «verrechnet RE-…» führen mit `INVOICE_READ` auf den Beleg,
  gesperrte Einträge haben statt Bearbeiten und Löschen ein Schloss mit `readOnlyReason`, «Vom
  Entwurf lösen» steht mit `TIME_BILL` je Eintrag, «Abrechnen» auf den Registern, und der
  Abrechnungstakt steht in den Einstellungen der Zeiterfassung (ADR-0085, Backend ADR-0163).
  **Auswertung** (#128): im Ordner zwischen «Meine Zeiten» und «Abrechnen» (`/zeiten-auswertung`,
  `TIME_READ`) die Zeiten aller Personen. **Der Filter steht in der Adresse**, mit deutschen
  Parametern als Vertrag für weitergegebene Links — `von`, `bis`, `person`, `projekt`, `kunde`,
  `leistung`, `ticket` (Id oder `ohne`), `zustand`, `suche`, `nach`; ohne Tage der laufende Monat, ohne
  `zustand` «offen» und «im Entwurf», alle Zustände als `zustand=alle` (ADR-0094), Seite und
  Sortierung nicht, jede Änderung ersetzt den Verlaufseintrag. Die Filtermaske hat drei
  Gruppen — Zeitraum mit den Vorgaben «Diese Woche», «Dieser Monat», «Letzter Monat», «Dieses Jahr»;
  Wer und worauf; Zustand und Text — und darunter die aktiven Filter als Chips, je einzeln
  herausnehmbar, auch in der Startansicht, mit «Filter zurücksetzen» zurück zur Startansicht. Mitarbeitende, Projekt, Kunde und Leistung sind
  Suchfelder (`components/ChoiceField`, Quelle im Browser, ADR-0089); Projekt, Kunde und Leistung
  kommen aus den Gruppen über den Zeitraum (nicht aus den Nachschlagewegen der Schnellzeile:
  andere Rechte, ohne abgeschlossene Projekte), Zustand als Häkchen und Suche im Text. Sechs
  Kacheln über den ganzen Filter, ein Umschalter «Einträge · nach Mitarbeitenden · … · nach Monat»
  in der Adresse; eine Gruppe ist ein Link auf ihre Einträge (Id, `ohne` oder die Tage der Woche),
  ohne selbst addierte Summenzeile. «Als CSV herunterladen» nimmt denselben Filter, eine `422` zeigt
  den Satz des Backends; eine `400` am Zeitraum steht am Feld (ADR-0086, Backend ADR-0164).
  ✅ umgesetzt
- **Monatsrechnungen** — eine Maske unter `/monatsrechnungen`, im Menü «Verkauf» zuletzt (#151):
  Abrechnungsmonat (Vormonat), Stichtag (dessen letzter Tag), Rechnungsdatum (heute) und
  «Lieferscheine ab» (zwölf Monate), dann **je Kunde eine Zeile** aus den drei Vorschauen von Abo,
  Lieferscheinen und Zeiten, im Browser zusammengeführt (`lib/monthlyInvoices.ts`): Verträge, Anzahl
  Lieferscheine, Stunden «davon 0:30 im Vertrag», je mit Betrag ohne MWST, die Summe netto je Währung
  — die einzige Addition der Maske —, «2 Rechnungen: CHF und EUR» und die Hinweise der Backends;
  aufgeklappt jeder Vertrag, jeder Lieferschein mit eigenem Häkchen und jede Zeile der Zeiten. Häkchen
  je Kunde, «Alle» und «Keine»; die Abwahl gilt, solange die Maske offen ist, auch über einen Lauf
  hinaus. «Entwürfe schreiben» ruft **Abo, dann Lieferscheine, dann Zeiten** nur für die angekreuzten
  Kunden auf — das Abo ohne `partnerIds`, wenn alle mit Fälligem angekreuzt sind —, alle mit demselben
  `invoiceDate` (ein Datum weit von heute oder vor dem Monat wird gesagt, nicht gesperrt), und zeigt
  drei Listen je Kunde; scheitert eine Anfrage, nur für ihre Kunden; die Zeile unter «Fehlgeschlagen»
  sagt, was schon im Entwurf steht, und «Zeiten erneut abrechnen» ruft nur das Gescheiterte dieses
  Teils. Ein Vertrag ohne Kurs wird übersprungen («Kurs fehlt»), und hat ein anderer Teil den
  Sammelentwurf in seiner Währung geschrieben, steht «Abo erneut abrechnen» da. Jeder Teil nur mit seinen beiden Rechten und seinem
  Schalter; der Menüeintrag steht über `NavEntry.anyOf` mit einem davon, und ein Satz sagt, welcher
  Teil fehlt und warum (ADR-0098, Backend ADR-0172 bis ADR-0178). `/abo-lauf` und `/zeiten-abrechnen`
  bleiben. Nach dem Lauf **«Entwürfe ausstellen»** (#152, `INVOICE_FINALISE_RUN`): die Entwürfe der
  Kunden mit vollständigem Monat, nach Kunde, mit Vorschau — Anzahl, Summe je Währung, «Ausgestellte
  Rechnungen sind unveränderlich», Kurs einer Fremdwährung, Warnungen zu stornierten Vorgängern, zu
  wartenden Entwürfen und zu Teilen, die beim Lauf fehlten — und die Listen; verschickt wird nur, was
  die Vorschau als ausstellbar zeigte, in Portionen von 50 nacheinander, weil die Nummern der
  Reihenfolge folgen; «ohne Antwort» und «nicht gesendet» stehen getrennt. Dann **«Versenden»**
  (`OUTBOX_SEND`, Schalter `OUTBOX`): wer per Mail, je Zeile abwählbar, wer ohne Adresse gedruckt wird,
  dann die Listen. Dieselben zwei Boxen (`pages/document/InvoiceRunDialogs`, Baustein
  `lib/invoiceRun.ts`) hängen an der **Rechnungsliste** mit Häkchen an den Entwürfen, dort nach Datum
  und Kunde. Links aus den Boxen öffnen einen neuen Tab; was ausgestellt und nicht versendet ist, merkt
  sich die Sitzung je Mandant und Benutzer (`useInvoiceRunMemory`); kein Tastenkürzel löst ein Ausstellen
  im Stapel aus (ADR-0099, Backend ADR-0179). Eine Rechnung in Fremdwährung geht nur zum **ESTV-Kurs
  ihres Rechnungsdatums** hinaus (#158): einzeln liest die Seite beim Klick `issue-rate` und fragt nur,
  wo der Kurs des Entwurfs nicht passt, in «Kurs bestätigen» — Kursart und Tag darüber, das Feld mit dem
  Vorschlag und seiner Herkunft, vor einem Wechsel der Methode die Kursart zur Wahl —, dann den Bestand;
  im Stapel steht über der Liste ein Block **«Kurse»** je Währung, Kursart und Kursdatum, das Feld leer
  und der Vorschlag einen Klick darunter, und ein getippter Kurs fragt die Vorschau nach 400 ms neu ab
  (`lib/issueRate.ts`). Die Mandantenmaske setzt die **Umrechnungsmethode** neben der Abrechnungsart
  (ADR-0101, Backend ADR-0189). ✅ umgesetzt
- **Ausgleich mit Bankspesen** — trägt eine Zeile des Klärungskorbs `chargeProof` (der camt-Auszug
  belegt mit `Chrgs` oder `InstdAmt`, dass eine Bank genau den Rest der Rechnung behalten hat), steht
  im Feld «Zuordnung» der Knopf **«Ausgleich mit Bankspesen CHF 5.00»** mit dem Satz, wo der Beleg
  steht (`pages/banking/ChargesSettlement`); er schreibt Zahlung und Ausbuchung «Bankspesen» in einem
  Schritt (`assignWithCharges`). Nur mit beiden Rechten `INVOICE_PAYMENT_RECORD` und
  `INVOICE_WRITE_OFF` und nur bei **einem** Vorschlag (`offersChargesSettlement`); ohne Beleg bleibt
  die Differenz eine Unterzahlung und die Zuordnung wie bisher. Den Beleg nennt `ChargeProofLine` in
  `MatchReason` und unter «Vorschläge» für jeden, der den Korb liest, der Chip heisst «Bankspesen laut
  Chrgs» statt «Restbetrag offen»; ein `409` zeigt den Satz des Backends (ADR-0110, Backend
  ADR-0199). ✅ umgesetzt
- **Bankauszug und Integrität** — ein eingelesener Auszug (`/bankauszuege/:id`) nennt unter «Was
  eingelesen wurde» sein **Siegel**: Nummer in der Siegelkette und Zeitpunkt, mit einem Hinweis,
  dass eine Datei von vorher erst ab diesem Zeitpunkt belegt ist; ohne Siegel «-». Die Prüfung
  unter *Buchhaltung → Archiv → Integrität prüfen* geht mit demselben Knopf über das Journal **und**
  die Siegel der Bankauszüge: ein eigener Satz, wo alle heil sind, sonst Bruch, Lücke und **jede**
  abweichende Datei mit Link auf ihren Auszug und einem eigenen Rat an Treuhänder und
  Systembetreuung. Die **Köpfe beider Ketten** stehen untereinander zum Festhalten ausserhalb, nur
  wenn beide heil sind; der Satz der Protokollzeile bleibt der des Backends (ADR-0108, Backend
  ADR-0197). ✅ umgesetzt
- **Detailauflösung und wartende Sammelbuchungen** — der Dialog eines Bankkontos wählt die
  **Detailauflösung** (intern, extern, Einzelbuchung; neu «intern») und schickt sie bei jedem
  Speichern mit; die Vorgabe der Einrichtung steht im Tooltip, bei einem QR-Konto dazu der Rat,
  «Einzelbuchung» zu verlangen. Eine gebuchte Sammelgutschrift ohne Einzelposten steht in der
  Auszugsliste und am Auszug als «1 Sammelbuchung wartet auf camt.054 · 48’000.00 CHF», auf einem
  Konto, das nicht extern auflöst, als «… ohne Einzelposten — Detailauflösung bei der Bank
  prüfen» (`awaitingDetailSummary` in `lib/banking.ts`). Der Zähler am Menüeintrag «Klärung» zeigt
  `open + awaitingDetail`; der Klärungskorb nennt sie über der Liste mit Link zu den Auszügen
  (`pages/banking/AwaitingDetailNotice.tsx`), und der Hinweis im Mahnvorschlag nennt sie
  **sofort**, ohne die fünf Tage (`dunningNotice` in `lib/clearing.ts`). Alles liest
  `WorklistCount` aus derselben Abfrage — keine zweite Quelle, nichts im Browser gezählt
  (ADR-0111, Backend ADR-0200). ✅ umgesetzt
- **statistics** — «Statistik» unter `/statistik`, im Menü gleich unter «Dashboard»: Verkaufszahlen
  für einen Zeitraum nach Wahl, neben der Vorperiode, dem Vorjahr oder einem eigenen Zeitraum.
  Sichtbar nur mit dem Modul `STATISTICS` **und** den zwei Rechten `REPORT_VIEW` und
  `INVOICE_READ` (`STATISTICS_ACCESS`), weil das Backend an jedem Endpunkt beide verlangt; die
  Rechtegruppe `REPORT` heisst «Statistik». Der **Zeitraumwähler** `pages/statistics/PeriodChooser`
  ist ein eigener Baustein für jedes Register: Vorgaben als Auswahl, «Frei» mit Von und Bis,
  «Vergleichen mit», darunter beide Zeiträume ausgeschrieben — **mit den Tagen, die der Server
  nennt** (`StatisticsRange`); der Browser rechnet kein Datum und addiert nichts. Die Wahl steht in
  der Adresse (`useStatisticsAddress`: `zeitraum`, `von`, `bis`, `vergleich`, `vergleichVon`,
  `vergleichBis`, `einteilung`, die Vorgabe weggelassen), und die Register sind Links, die sie
  weitertragen (`statisticsRegisters`). Register «Übersicht»: vier Kacheln mit Vergleich und
  Abweichung (`ComparedTile` — Pfeil, Vorzeichen und ein Wort, nie Farbe allein, Prozent nur, wo
  der Server eine schickt), der Verlauf als `BarChart` und als Tabelle mit den Zahlen der Kacheln
  als Summe, der laufende Abschnitt «laufend», je Buchführungswährung ein Block mit Umschalter. Was
  der Server abweist, steht an seinem Feld. Alles ohne React in `lib/statistics.ts` (ADR-0121,
  Backend ADR-0207). Register **«Rechnungen»** unter `/statistik/rechnungen`
  (`pages/statistics/InvoicesRegister`): die Rechnungen des Zeitraums nach ihrem **Zustand von
  heute** — der Satz dazu steht auf dem Bildschirm, mit dem Tag des Servers. Fünf Kacheln:
  fakturiert, bezahlt (alles Ausgeglichene, darunter Zahlung · gutgeschrieben · ausgebucht), offen
  (Überzahltes als eigener Satz), überfällig, je mit Anzahl und Abweichung, und die Zahlungsdauer
  mit Median und Anteil bis zur Fälligkeit — ohne bezahlte Rechnung «Keine bezahlte Rechnung» statt
  0 Tage. Darunter die Wahl Alle · Offen · Teilbezahlt · Überfällig · Bezahlt mit der **Anzahl des
  Servers** je Zustand und die Liste, seitenweise und auf dem Server sortiert; die Zeile öffnet die
  Rechnung und nennt ihr das Register samt Adresse als Herkunft. Ein Zustand ist Wort und Symbol,
  «Überfällig» steht daneben. Zustand, Seite, Sortierung, Währung und Kunde stehen in der Adresse
  (`useInvoiceStatisticsAddress`: `zustand`, `seite` ab 1, `sortierung` wie `offen-ab`, `waehrung`,
  `kunde`), nachsichtig gelesen, und jede Änderung ausser dem Blättern geht auf Seite 1. Die
  Register-Links tragen **nur den Zeitraum** weiter. Mehrere Belegwährungen: ein Block je Währung
  mit Umschalter, und die Liste fragt immer mit der Währung des Blocks auf dem Bildschirm — darum
  wartet sie auf die Summe. `?kunde=` grenzt beides ein und steht als «Nur Rechnungen an …» mit
  «Kundenfilter entfernen» darüber, der Name vom Server (ADR-0122, Backend ADR-0208). Register
  **«Kunden»** und **«Produkte»** unter `/statistik/kunden` und `/statistik/produkte`
  (`CustomersRegister`, `ProductsRegister`, gemeinsam `RankingParts`): der Umsatz des Zeitraums als
  Rangliste, je Zeile Umsatz, **Anteil als Balken und Zahl** (`ShareCell`: bei 0 % und unter 0 %
  kein Balken, ab 100 % die ganze Spur, ohne Anteil ein Strich statt 0 %), mit Vergleich die
  Abweichung (`ChangeMark`, aus `ComparedTile` herausgezogen), bei Produkten Menge mit Einheit und
  Durchschnittspreis — ein Strich, wo der Server keine nennt. **Der Browser rechnet, sucht, sortiert
  und blättert nichts.** Suche, Seite, Sortierung und Währung stehen in der Adresse
  (`useRankingStatisticsAddress`: `suche` bis 100 Zeichen, `seite` ab 1, `sortierung` wie
  `umsatz-ab`, `waehrung`), nachsichtig gelesen, jede Änderung ausser dem Blättern geht auf Seite 1.
  **Total und Zeilen ohne Produkt stehen unter der Liste in einer eigenen Tabelle**
  (`RankingSummary`), nicht im Fuss der `DataTable` — sie stehen auch bei leerer Liste, auf jeder
  Seite und bei jeder Suche gleich: «Freie Positionen», «Abo- und Zeitpositionen», «Verrechnete
  Akontorechnungen», «Belegrabatt und Rundung», je mit einem Tooltip, der sagt, was sie enthält,
  kein Link, und zuletzt das Total — die Zahl des Registers «Übersicht». Die Kundenzeile öffnet das
  Register «Rechnungen» mit `kunde=<id>`, demselben Zeitraum und der Währung
  (`invoicesOfCustomerPath`), die Zahl der Rechnungen ist derselbe Weg als Link für die Tastatur,
  der Name führt mit `PARTNER_READ` zum Kunden; ein Produkt führt mit `PRODUCT_READ` zum Produkt,
  ohne das Recht nirgends hin. Mehrere Buchführungswährungen: ein Umschalter, nie eine gemischte
  Rangliste (ADR-0123, Backend ADR-0209). **«Als CSV exportieren»** steht in jedem Register über
  den Zahlen, nur im beantworteten Zustand (`pages/statistics/StatisticsExport`): der Baustein
  bekommt **eine Adresse** — `salesExportUrl`, `invoiceExportUrl`, `rankingExportUrl` in
  `lib/statistics.ts`, gebaut aus denselben Teilen wie die Abfrage — und holt sie wie der
  Zeitexport über `api.file` und `downloadFile`. Die Datei ist die Frage am Bildschirm **ohne die
  Seite**: Zeitraum, Vergleich, Einteilung, Zustand, Kunde, Suche, Sortierung und die Währung der
  Liste; die der «Übersicht» hält jede Währung. Ohne `DATA_EXPORT` (`STATISTICS_RIGHTS.export`)
  fehlt der Knopf, unterwegs ist er `busy`, danach steht «Heruntergeladen: ‹Name›» — der Name
  kommt vom Server —, und ein `422` (über 50'000 Zeilen) oder `409` zeigt seinen Satz darunter;
  beides nur, solange die Frage dieselbe ist. Der Browsertest H1 (`e2e/statistics.e2e.ts`) geht in
  einem **dritten Mandanten der Welt**, in dem nur er Rechnungen ausstellt, durch alle vier
  Register, liest die heruntergeladene Datei und prüft beide Rechte am Backend vorbei an der Maske
  (ADR-0124, Backend ADR-0210). ✅ umgesetzt (#182–#185)

## Tech-Stack (nicht ohne Rückfrage ändern)

- React 19, TypeScript 7, Vite 8 — für ESLint steht TypeScript 6 daneben
  ([ADR-0116](docs/adr/ADR-0116-versionsstand-dezember-2026.md))
- React Router 8 (Import aus `react-router`), TanStack Query 5
- Tailwind CSS 4 (`@tailwindcss/vite`, Tokens über `@theme`)
- Motion (`motion/react`) für Animationen, `lucide-react` für Icons
- ESLint 10 mit `typescript-eslint`, Vitest 5 für Tests, Playwright für End-to-End-Tests
  ([ADR-0112](docs/adr/ADR-0112-e2e-tests-mit-playwright.md))

## Das Backend gehört dazu

Zu dieser Oberfläche gehört das Spring-Backend **`../webux-office`** (eigene `CLAUDE.md`,
eigene `docs/adr/`, eigenes Git-Repository). Beide Seiten werden zusammen entwickelt.

**Eine Anforderung wird als Ganzes umgesetzt.** Eine Maske, die etwas anzeigen soll, das
kein Endpunkt liefert, ist nicht umsetzbar — dann wird der Endpunkt dort gebaut, im selben
Schritt, und nicht hier im Browser nachgerechnet. Umgekehrt zieht eine geänderte
Antwortform die aufrufende Maske sofort nach: eine grüne Backend-Testsuite neben einem
Frontend, das die alte Form erwartet, ist keine fertige Arbeit.

Wer eine Sitzung hier startet, macht das Backend-Verzeichnis einmalig verfügbar:

```
/add-dir <Pfad zu webux-office>
```

Umgekehrt ist dieses Verzeichnis dort schon dauerhaft freigegeben, über
`.claude/settings.json` (`permissions.additionalDirectories`).

Beide Projekte werden **gemeinsam grün** gehalten: hier `npm run check`, dort
`./gradlew test`. Berührt eine Änderung beide Seiten, laufen vor dem Commit beide.

---

## 1. Sprache

Zwei Sprachen, sauber getrennt — die Regel ist dieselbe wie im Backend:

- **Code, Bezeichner, Kommentare und JSDoc sind Englisch.** Auch wenn wir hier Deutsch
  sprechen. Fachbegriffe bleiben Englisch: `invoice`, `offer`, `deliveryNote`, `partner`,
  `priceGroup`.
- **Sichtbare Texte sind Deutsch (de-CH).** Beschriftungen, Fehlermeldungen, leere Zustände.
  Schweizer Schreibweise: `ss` statt `ß`, Tausendertrennung mit `’` (`1’842`), Beträge nach
  `de-CH` formatiert.
- **Diese Datei und alles unter `/docs` ist Deutsch.**
- Kein Mischen innerhalb einer Datei: `const rechnungen = …` neben `invoiceTotal` ist ein
  Fehler, nicht Geschmackssache.

## 2. Architektur

```
src/
├── main.tsx                  Einstiegspunkt
├── App.tsx                   Router und Provider
├── index.css                 Designtokens und Basisstile
├── lib/                      Technikschicht ohne React (api, types, format, theme)
├── auth/                     Sitzung, Kontext, geschützte Routen
├── components/               wiederverwendbare Bausteine ohne Fachwissen
├── dashboard/                Raster der Übersicht, Modell ohne React
├── layout/                   Rahmen der angemeldeten Anwendung
└── pages/                    eine Datei pro Route
```

- **`lib/` kennt React nicht.** Reine Funktionen und Typen, damit sie ohne Renderer testbar
  bleiben.
- **`components/` kennt die Fachdomäne nicht.** Ein `Button` weiss nichts von Rechnungen.
  Sobald ein Baustein einen Fachbegriff braucht, gehört er zum Modul, nicht hierher.
- **Jede Route ist genau eine Datei in `pages/`.** Wird sie zu gross, wandern Teile in ein
  Unterverzeichnis daneben — nicht in `components/`.
- **Der API-Zugriff läuft ausschliesslich über `lib/api.ts`.** Kein `fetch` in einer
  Komponente: Session-Cookie, CSRF-Token und die Behandlung von 401 stehen an einer Stelle.
- Typen der Backend-DTOs stehen in `lib/types.ts` und entsprechen **1:1** den Records in
  `ch.webux.office.*.web`. Ändert sich ein DTO, ändert sich dieser Typ mit — kein
  stillschweigendes Umbenennen.
- Serverzustand gehört in TanStack Query, nicht in `useState`. `useState` ist für das, was
  nur im Browser existiert: offene Menüs, Formulareingaben, Fokus.

## 3. Code-Qualität

- Sprechende Namen, keine Abkürzungen. Fachsprache aus der Domäne, konsistent.
- Funktionen machen genau eine Sache und sind kurz. Verschachtelung durch frühe Rückgabe
  flach halten.
- **Komponenten sind Funktionen mit typisierten Props.** Kein `React.FC`, kein `any`, kein
  `as` ausser mit Begründung im Kommentar.
- `type` statt `interface`, ausser wenn eine Deklarationszusammenführung gebraucht wird.
- Unveränderlichkeit als Default. Keine Mutation von Props oder Query-Daten.
- **Keine `console.log` im ausgelieferten Code.** Fehler landen in einer sichtbaren
  Fehlermeldung, nicht in der Konsole.
- Keine auskommentierten Code-Leichen, kein toter Code, keine ungenutzten Exporte.
- Wiederholt sich Logik zum dritten Mal, wird sie extrahiert — vorher nicht.

## 4. Gestaltung

- **Grössen sind relativ und kommen ebenfalls aus den Tokens** — Schriftgrösse nach Rolle
  (`text-body`, `text-small`), Control-Höhen (`h-control`), Spaltenbreiten (`w-column-sm`),
  Dialogbreiten (`max-w-dialog`), alles in rem. Kein `[…px]` in einer Klasse, ausser 1px für
  Rahmen und Trennlinien (ADR-0049). Noch nicht überarbeitete Module tragen die alten px-Werte;
  wer ein Modul überarbeitet, ersetzt sie.
- **Masken bauen auf den gemeinsamen Bausteinen**: `FormMask` für Vollmasken, `Dialog` mit
  `DialogCancelButton` im Fuss, `ConfirmDialog` für Rückfragen. Esc bricht ab und fragt vorher,
  wenn etwas geändert wurde; Strg+S und Strg+Enter speichern (ADR-0012, ADR-0048).
- **Was der Mandant pflegt, wird gesucht, nicht aus einem Dropdown gewählt.** Ganz geladene Listen
  mit `ChoiceField` (Stammdaten und Zahlungskonditionen über `CodeChoiceField`), grosse Listen auf
  dem Server: Produkte `ProductQuickSearch`, Kunden `PartnerQuickSearch`, Konten `AccountField`.
  Feste Listen — Konstanten im Code und Kataloge des Backends — bleiben `SelectField` und
  `CatalogueSelect`. Tests wählen mit `chooseOption` aus `components/choiceTesting` (ADR-0097).
- **Eine lange Liste lässt ihre Spalten wählen, sobald sie einen `ListKey` hat**: `useListLayout`
  liest die Wahl, der Bildschirm fragt mit `layout.keys` und gibt `layout.columns` der `DataTable`,
  und `ColumnChooser` steht in der Werkzeugleiste neben der Schnellsuche. Die Spaltenschlüssel sind
  die des Server-Katalogs, denn sie werden gespeichert (ADR-0100).
- **Ein Diagramm ist `BarChart`**, gerechnet in `lib/chart.ts`, mit den Farben `chart-1`, `chart-2` und
  `chart-comparison`. Es bringt Zeiger, Tastatur und die Tabelle für den Screenreader mit; auf und ab
  werden nicht als gut und schlecht gefärbt (ADR-0115). Wenige feste Stufen mit Beträgen sind dagegen
  eine Tabelle mit liegenden Balken, wie bei den offenen Posten (ADR-0117).
- **Ein Hinweis zu einem Feld ist ein `tooltip`, kein Satz darunter** — und nur, wo er etwas
  sagt, das man dem Feld nicht ansieht. Fehler stehen mit `error` am Feld, Pflichtfelder tragen
  `required` (ADR-0050).
- **Farben, Radien und Schriften kommen aus den Tokens in `src/index.css`.** Kein Hex-Wert
  direkt in einer Komponente, keine Tailwind-Standardfarbe wie `bg-slate-800`, auch nicht in
  einer Schattenangabe. Fehlt ein Wert, wird er als Token ergänzt und im Figma-File
  nachgeführt.
- **Es gibt zwei Erscheinungsbilder, hell und dunkel.** Hell ist der Default und steht im
  `@theme`-Block; dunkel überschreibt unter `:root[data-theme='dark']` **nur dieselben
  Variablen**. Eine Komponente weiss nie, welches aktiv ist — steht in einer Datei
  `dark:`-irgendwas, ist ein Token zu wenig da. Beide Erscheinungsbilder werden beim Bauen
  angeschaut, nicht nur eines.
- Zwei Fallen dabei: **Grün auf Dunkel** braucht einen eigenen Wert (`accent-text`), weil der
  Figma-Ton auf dunklem Grund unter 4.5:1 fällt. Und **dunkel auf dunkel** — die Seitenleiste
  gegen die Arbeitsfläche — braucht eine Kante, sonst verschwimmt der Aufbau.
- Das Erscheinungsbild wird **vor dem ersten Paint** gesetzt (Inline-Skript in `index.html`).
  Wer die Logik ändert, ändert sie an beiden Stellen — das Skript kann nichts importieren.
- Schrift ist **Google Sans Flex**, Belegnummern und Beträge in **Geist Mono** — Ziffern
  dürfen beim Aktualisieren nicht springen (`font-variant-numeric: tabular-nums`).
- **Die Schriften liegen im Projekt** (`public/fonts`, SIL OFL 1.1) und werden von der
  Anwendung selbst ausgeliefert. Kein Font-CDN: der erste Paint soll auf keinen fremden Host
  warten. Es sind Variable Fonts — Gewicht ist eine Achse, kein eigener Schnitt, und
  `opsz` bei Google Sans Flex bleibt auf der Automatik. Wird eine Schrift ausgetauscht,
  wandert ihre Lizenzdatei mit.
- **Animationen sind kurz und dienen der Orientierung**: 150–400 ms, `ease-out`, nur
  `transform` und `opacity`. Nichts animiert dauerhaft, was der Benutzer lesen soll.
- **`prefers-reduced-motion` wird respektiert.** Die Regel dazu steht in `index.css` und gilt
  global; wer eine Animation in JavaScript baut, prüft die Einstellung selbst.
- **Jeder Zustand wird gestaltet**: Laden, leer, Fehler, kein Recht. Ein Bildschirm, der nur
  den Erfolgsfall kennt, ist nicht fertig.
- Bedienbar mit der Tastatur, sichtbarer Fokus, Beschriftung an jedem Eingabefeld.
  Fehlermeldungen werden per `aria-live` angesagt.

## 5. Sicherheit

- **Rechte werden im Backend geprüft.** Was das Frontend mit `permissions` macht, ist
  Bequemlichkeit: eine Schaltfläche ausblenden, die ohnehin 403 ergäbe. Es ist **kein**
  Schutz und wird nie als solcher behandelt.
- Das Backend antwortet bei fehlender Sitzung mit **401**. Der Client wirft dann
  `UnauthorizedError` und leitet zur Anmeldung — kein Redirect-Folgen, kein stiller Retry.
- Schreibende Anfragen tragen den CSRF-Token aus dem `XSRF-TOKEN`-Cookie im Header
  `X-XSRF-TOKEN`. Das erledigt `lib/api.ts`.
- **Keine Passwörter, Token oder Personendaten in `localStorage`, in der URL oder im Log.**
  Die Sitzung lebt im HttpOnly-Cookie und sonst nirgends.
- Kein `dangerouslySetInnerHTML` mit Daten aus der API.

## 6. Dokumentation

- **JSDoc auf allen exportierten Funktionen, Komponenten und Typen**, auf Englisch.
- JSDoc sagt **was fachlich passiert** und **warum**, nicht wie der Code funktioniert.
  Kein `/** The button. */` auf `Button` — das ist Rauschen, dann lieber weglassen.
- **So kurz wie möglich, so lang wie nötig.** Ein Satz reicht meistens. Mehr nur, wenn ohne
  die Erklärung etwas falsch verstanden würde (Randfälle, Einheiten, Nebenwirkungen).
- Ein Kommentar im Code erklärt eine **Entscheidung**, nicht die Syntax. Warum der Proxy
  statt CORS, warum dieser Token nicht maskiert wird — das gehört hin.
- Entscheidungen mit Bindungswirkung (Zustandsverwaltung, Routing, Designsystem,
  Bibliothekswahl) gehören als ADR nach `docs/adr/`, im selben Format wie im Backend.
  Kein ADR für Kleinkram.

## 7. Tests

- **Zu jeder neu hinzugefügten Funktion in `lib/` gehört ein Unit-Test.** Ohne Test gilt sie
  als nicht fertig.
- Pro Funktion werden drei Arten von Fällen getestet: **Normalfall** (ein gewöhnlicher Wert
  aus der Mitte des Wertebereichs), **Randfälle** (leer, genau eins, Minimum, Maximum,
  `null`, Rundungsgrenzen) und **Fehlerfälle** (jede dokumentierte Ausnahme).
- **Namensschema: Funktionsname + `Test`** — `formatAmountTest`,
  `formatAmountWithZeroTest`. Struktur Arrange / Act / Assert, ein Verhalten pro Test.
- Komponenten werden über ihr sichtbares Verhalten getestet, nicht über interne Zustände:
  was der Benutzer sieht und anklickt.
- Netzwerkzugriffe werden auf `fetch`-Ebene abgefangen, nicht durch Mocken von `lib/api.ts` —
  sonst testet niemand mehr die Behandlung von 401 und CSRF.
- **End-to-End-Tests** unter `e2e/` laufen mit Playwright im echten Browser gegen das echte
  Backend auf einer Wegwerf-Datenbank, mit einem eigenen Mandanten je Lauf
  ([ADR-0112](docs/adr/ADR-0112-e2e-tests-mit-playwright.md)). Die Szenarien stehen in
  [e2e-testszenarien.md](docs/e2e-testszenarien.md) — ein neues zuerst dort, dann im Code.
  Gewählt wird über Rolle und Beschriftung mit `exact`, getippt Taste für Taste, wo ein Fehler
  nur beim echten Tippen auftritt. Sie gehören nicht zu `npm run check`, sind dort aber
  typgeprüft und gelintet; wer einen abgedeckten Ablauf ändert, lässt `npm run e2e` laufen.

## 8. Arbeitsweise (verbindlicher Ablauf)

1. Vor grösseren Änderungen kurz den geplanten Schnitt (Route, Komponente, API-Aufruf)
   nennen.
2. Änderung umsetzen — inklusive JSDoc und Tests, im selben Schritt.
3. **`npm run check` ausführen und grün bekommen, bevor an der nächsten Sache
   weitergearbeitet wird.** Das ist Pflicht, nicht Nacharbeit: der Befehl fasst Linter,
   Typprüfung, Tests und Build zusammen. Keine parallelen Baustellen auf rotem Build.
4. Meldet der Linter etwas: Ursache beheben. Regeln werden **nicht** abgeschwächt und
   Zeilen **nicht** mit `eslint-disable` stillgelegt, um grün zu werden. Ist eine Regel
   wirklich falsch, wird sie in `eslint.config.js` mit Begründung im Kommentar geändert.
5. Am Ende berichten: was geändert, welche Routen betroffen, welche Prüfungen laufen — und
   ehrlich, was nicht funktioniert oder offen ist.
6. Keine ungefragten Zusatz-Features und keine Stack-/Versionswechsel.

### Commit Messages

- **Englisch, kurz, prägnant.** Betreffzeile im Imperativ, max. 72 Zeichen, kein Punkt am
  Ende: `Add login screen`, `Fix tenant switch after logout`.
- Die Betreffzeile sagt **was sich ändert**, nicht was getan wurde (`Add …` statt `Added …`).
- Body nur, wenn das **Warum** nicht offensichtlich ist.
- Ein Commit = eine abgeschlossene Sache. Komponente, Styles, JSDoc und Tests dazu gehören
  in denselben Commit.

### Befehle

```bash
npm run dev        # Entwicklungsserver auf http://localhost:5173, /api geht an :8082
npm run lint       # ESLint
npm run typecheck  # TypeScript ohne Ausgabe
npm run test       # Vitest, einmalig (im Wachmodus: npx vitest)
npm run build      # Typprüfung und Produktionsbuild
npm run check      # lint + typecheck + test + build — das gilt vor jedem Commit
npm run seed       # füllt eine leere Backend-Datenbank mit Beispieldaten
npm run e2e        # End-to-End-Tests: Backend auf Wegwerf-Datenbank (:8083), Vite (:5174)
npm run e2e:backend  # nur Backend und Wegwerf-Datenbank, bleibt für weitere Läufe offen
npm run e2e:report   # Bericht des letzten E2E-Laufs
```

### Backend starten

Das Frontend ist ohne Backend nicht benutzbar. Im Verzeichnis `../webux-office`:

```bash
./gradlew bootRun --args="--webux.security.initial-admin.password=webux-admin-2026"
```

Docker Compose startet PostgreSQL mit. Danach einmalig `npm run seed` hier ausführen.
