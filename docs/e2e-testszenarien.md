# E2E-Testszenarien

Was die End-to-End-Tests prüfen: ein echter Browser (Chromium) gegen das echte Backend auf einer
Datenbank, die nur der Lauf kennt. Aufbau und Gründe in
[ADR-0112](adr/ADR-0112-e2e-tests-mit-playwright.md). Ein neues Szenario wird zuerst hier
beschrieben, dann in `office-frontend/e2e/` umgesetzt; die Kennung (A1, B2 …) steht im Testtitel.

## Starten

```bash
npm run e2e          # baut und startet Backend und Datenbank, startet Vite, führt alles aus
npm run e2e:backend  # nur Backend und Datenbank, bleibt offen — spätere Läufe sparen den Start
npm run e2e:report   # öffnet den Bericht des letzten Laufs
npx playwright test -g "D1"   # ein Szenario
```

Voraussetzungen: Docker, Java 25, das Backend-Repository unter `../../wx-office` (sonst
`E2E_BACKEND_DIR`). `E2E_SKIP_BUILD=1` überspringt den Gradle-Bau, wenn das Jar aktuell ist.

## Die Welt eines Laufs

Das Setup-Projekt `seed.setup.ts` legt vor allen Szenarien über die REST-API an:

| Was | Wert |
|---|---|
| Mandant | «E2E Haustechnik GmbH ‹runId›», MWST-pflichtig (effektiv, vereinbarte Entgelte), QR-IBAN mit QR-Referenz |
| Zweiter Mandant | «E2E Kleinbetrieb GmbH ‹runId›», **ohne** MWST-Pflicht, mit eigenem Kunden, Produkt und Administrator «Karin Klein» — nur dort gibt es eine Vorauszahlung ohne Rechnung (D9) |
| Dritter Mandant | «E2E Statistik GmbH ‹runId›», MWST-pflichtig wie der erste, mit eigenem Kunden und Produkt. Nur H1 stellt dort Rechnungen aus — die Zahlen der Statistik sind darum genau die des Szenarios. Drei Benutzer: Administrator «Stefan Statistik», «Nur lesen» «Lina Leser» (sieht die Statistik, hat aber kein `DATA_EXPORT`) und «Olga Ohne» mit der eigenen Rolle «Ohne Statistik» (kein `REPORT_VIEW`) |
| Nummernkreise | OF, AU, LS, RE, GS des laufenden Jahres, vierstellig; im dritten Mandanten dazu RE für das Jahr des Vormonats, wenn es ein anderes ist |
| Benutzer | Administrator «Erika Tester», «Nur lesen» «Lea Leser», «Nora Nachbar» als Administrator, der nur I2 ein Ticket zuweist, ein Administrator nur für die Anmeldetests, «Zoe Zweifach» als Administrator in beiden Mandanten (A5) |
| Kunde | «Meier Haustechnik AG ‹runId›», Industriestrasse 7, 5600 Lenzburg |
| Produkt | «Wärmepumpe WP-450 ‹runId›», Ware, Stück, Normalsatz, Grundpreis 1'250.00 CHF |

Jedes Szenario legt an, was es ändert, unter einem eigenen Namen. Kein Szenario hängt von einem
anderen ab.

## A. Anmeldung und Sitzung

Ohne gespeicherte Sitzung, als Benutzer nur für diese Tests — ein falsches Passwort zählt zur
Sperre nach fünf Versuchen.

| | Szenario | Schritte | Erwartung |
|---|---|---|---|
| A1 | Anmelden führt auf die Übersicht des eigenen Mandanten | Benutzername und Passwort eingeben, «Anmelden» | Seite «Übersicht», in der Seitenleiste «Mandant · ‹Name›» und der Benutzername |
| A2 | Ein falsches Passwort wird abgewiesen, ohne zu verraten, was falsch war | Richtiger Name, falsches Passwort | Meldung «Benutzername oder Passwort stimmt nicht.», bleibt auf `/anmelden`, Passwortfeld leer, Name bleibt |
| A3 | Ohne Sitzung führt eine geschützte Adresse auf die Anmeldung | `/kunden` ohne Sitzung öffnen | Weiterleitung auf `/anmelden` |
| A4 | Abmelden beendet die Sitzung auch auf dem Server | Anmelden, «Abmelden» | Zurück auf `/anmelden`; `GET /api/auth/me` antwortet `401`; `/kunden` führt wieder zur Anmeldung |
| A5 | Der hinterlegte Standardmandant bestimmt, wo die nächste Anmeldung startet | Als «Zoe Zweifach» anmelden, im Mandantenmenü den Stern am zweiten Mandanten setzen, abmelden, anmelden | Der Stern ist gesetzt und die laufende Sitzung bleibt im ersten Mandanten; nach der zweiten Anmeldung steht «Mandant · ‹zweiter Name›» |

## B. Kunden

Als Administrator des Laufs.

| | Szenario | Schritte | Erwartung |
|---|---|---|---|
| B1 | Kunde erfassen: Nummer wird vergeben, Liste und Schnellsuche finden ihn | «Kunde erfassen», Firmenname **Taste für Taste**, Rechtsform GmbH, Adresse 3800 Interlaken, «Speichern» | Zurück in der Liste; die Suche nach dem Namen findet genau eine Zeile mit fünfstelliger Nummer und «3800 Interlaken» |
| B2 | Ohne Pflichtfelder wird nicht gespeichert, die Fehler stehen am Feld | Leere Maske speichern | Firmenname und Rechtsform `aria-invalid`, mit den Sätzen «Ohne Namen lässt sich der Kunde nicht speichern.» und «Eine Firma braucht eine Rechtsform.» |
| B3 | Eine UID mit falscher Prüfziffer weist das Backend am Feld ab | Vollständiger Kunde mit UID `CHE-123.456.789` (Prüfziffer wäre 8) | UID-Feld `aria-invalid` mit «Keine gültige Schweizer UID»; der Kunde ist nicht angelegt |
| B4 | Wer eine Eingabe verlassen will, wird gefragt | Firmenname tippen, Escape; «Weiter bearbeiten»; Escape, «Verwerfen» | Frage «Änderungen verwerfen?»; die Eingabe ist vollständig erhalten; danach zurück in der Liste |

B1 und B4 schützen vor dem verschluckten ersten Tastendruck (ADR-0112, Kontext): ohne die
Behebung liest B4 «alb erfasst AG» statt «Halb erfasst AG», und B1 findet den Kunden unter seinem
Namen nicht.

## C. Produkte

| | Szenario | Schritte | Erwartung |
|---|---|---|---|
| C1 | Dienstleistung mit Stundenpreis erfassen und über die Nummer finden | Art Dienstleistung, eigene Artikelnummer, Einheit Stunde, Grundpreis 118, «Speichern» | Die Suche nach der Nummer findet eine Zeile mit Bezeichnung, «Dienstleistung», «Std», «Normalsatz», «118.00» |
| C2 | Eine Artikelnummer gibt es im Mandanten nur einmal | Neues Produkt mit der Nummer des Produkts der Welt | Artikelnummer `aria-invalid` mit «Diese Artikelnummer ist bereits vergeben.»; bleibt auf `/produkte/neu` |

## D. Rechnung

Jede geprüfte Zahl hat das Backend gerechnet: 3 × 1'250.00 CHF zu 8.1 %.

### D1 Rechnung vom Entwurf über das Ausstellen bis zur Zahlung

Ein Ablauf in fünf Schritten (`test.step`), weil jeder auf dem vorigen aufbaut:

1. **Entwurf anlegen** — «Rechnung erfassen», Kunde wählen. Belegart «RE · Rechnung», die Adresse
   des Kunden steht da. «Entwurf anlegen» führt auf «Entwurf ‹n›» ohne Positionen.
2. **Position aus dem Katalog** — «Aus Katalog», Produkt wählen. Der Dialog zeigt «Einzelpreis
   1'250.00» aus der Preisfindung des Backends, keine Fehlermeldung. Menge 3, «Hinzufügen». Die
   Zeile zeigt «3 Stk», «8.1 %», 3'750.00; Netto 3'750.00, MwSt 303.75, Total CHF 4'053.75.
3. **Ausstellen** — Überschrift wird zur Nummer `RE-JJJJ-nnnn`, Marke «Finalisiert», Satz
   «Ausgestellte Belege ändern sich nicht mehr.», Belegdatum gesperrt, «Aus Katalog» weg,
   «Stornieren» da.
4. **Teilzahlung** — Register «Zahlungen»: offen 4'053.75. «Zahlung erfassen» schlägt 4053.75 vor;
   3000 mit Notiz «Teilzahlung» (Taste für Taste). Ausgeglichen 3'000.00, offen 1'053.75, die
   Zahlung steht in der Liste.
5. **Restzahlung** — Der Dialog schlägt 1053.75 vor. Danach offen 0.00 und Marke «ausgeglichen».

Schritt 2 schützt vor dem falschen Preispfad (ADR-0112, Kontext), Schritt 4 vor dem verschluckten
ersten Tastendruck in einem Dialog.

### D2 Eine Gutschrift aus der Rechnung mindert den offenen Posten

1. Rechnung über 3 Stück anlegen und ausstellen (der Weg von D1, mit weniger Prüfungen).
2. Register «Gutschriften», «Gutschrift erstellen…»: der Dialog nennt die Rechnung und «Noch
   gutschreibbar: 4'053.75 CHF von 4'053.75 CHF». Position wählen, Menge 1, «Gutschrift erstellen».
   Führt auf «Gutschrift (Entwurf)» mit Total 1'351.25.
3. «Ausstellen»: Überschrift «Gutschrift GS-JJJJ-nnnn».
4. Zurück zur Rechnung, Register «Zahlungen»: ausgeglichen 1'351.25, offen 2'702.50, die Gutschrift
   steht als Zeile mit 1'351.25.

### D3 Eine stornierte Rechnung bleibt stehen und bekommt einen Gegenbeleg

1. Rechnung über 1 Stück ausstellen, «Stornieren»: ohne Grund ist der Knopf im Dialog gesperrt.
   Grund «Falscher Kunde» eintippen (Taste für Taste), bestätigen.
2. Die Rechnung behält ihre Nummer, Marke «Storniert»; «Stornieren» und «Zurückstellen» sind weg,
   der jüngste Eintrag im Verlauf nennt den Grund.
3. Register «Zusammenhänge»: der Storno führt auf den Gegenbeleg mit eigener Nummer und Total
   −1'351.25.
4. «Offene Posten» findet die Rechnung nicht mehr.

### D4 Eine zurückgestellte Rechnung wird korrigiert und behält ihre Nummer

1. Rechnung über 1 Stück ausstellen, «Zurückstellen» mit dem Grund «Menge falsch» (Pflicht). Der
   Beleg ist wieder «Entwurf», behält seine Nummer, und «Entwurf löschen» fehlt — eine gelöschte
   Nummer wäre eine Lücke. Der Verlauf nennt den Grund.
2. Position bearbeiten, Menge 2, neu ausstellen: **dieselbe** Nummer, Marke «Finalisiert», Total
   CHF 2'702.50.
3. Zahlung über 1'000.00 erfassen und noch einmal «Zurückstellen»: das Backend weist ab, «es wurde
   bereits eine Zahlung darauf erfasst», und die Rechnung bleibt ausgestellt.

### D5 Ein Zahlungseingang bezahlt zwei Rechnungen

Der Weg vom Kontoauszug her; D1 erfasst die Zahlung direkt auf der Rechnung.

1. Zwei Rechnungen ausstellen, 1'351.25 und 2'702.50.
2. *Zahlungen*, «Zahlungseingang erfassen»: 4053.75 mit eigener Referenz. Jede Rechnung über ihre
   Nummer suchen und zuweisen; vorgeschlagen wird ihr offener Betrag. «Noch nicht zugewiesen»
   fällt auf 2'702.50 und dann auf 0.00.
3. Die Suche nach der Referenz findet einen Eingang über 4'053.75, «zugewiesen».
4. Beide Rechnungen fehlen unter «Offene Posten» und stehen mit «Ausgeglichene mitzeigen» als
   «bezahlt» da. Im Register «Zahlungen» ist offen 0.00, Marke «ausgeglichen», die Zeile trägt
   «aus Zahlungseingang».

### D6 Ein kleiner Überschuss wird einbehalten

1. Rechnung über 1'351.25, Zahlung von 1'352.00. Der Dialog sagt «0.75 CHF zu viel. Vorschlag:
   einbehalten». Danach Marke «überzahlt» und 0.75 «Guthaben des Kunden».
2. «Einbehalten» öffnet «Ausbuchen» mit dem Grund «Überzahlung einbehalten» und 0.75. Danach
   ausgeglichen 1'351.25, offen 0.00, Marke «ausgeglichen»; die Zeile «Überzahlung einbehalten»
   steht mit −0.75 in der Liste.

Schritt 2 schützt vor dem falschen Vorzeichen: die Maske schickte den Einbehalt positiv, und aus
0.75 Überschuss wurden 1.50.

### D7 Ein grosser Überschuss bleibt Guthaben und wird zurückgezahlt

Über 5.00 CHF lässt sich nichts einbehalten (Vorgabe des Mandanten).

1. Rechnung über 1'351.25. Zahlungseingang über 1'451.25 mit Kunde und eigenem Zahlernamen, der
   Rechnung nur den vorgeschlagenen offenen Betrag zuweisen; «Noch nicht zugewiesen» 100.00.
2. *Guthaben*, Register «Eingänge»: der Eingang über 1'451.25 trägt 100.00 Guthaben.
3. «Zurückzahlen» schlägt 100.00 vor, Grund «Auf Wunsch des Kunden». Danach ist die Zeile weg und
   steht mit «Verbrauchte mitzeigen» mit 0.00 da, ohne «Zurückzahlen».
4. Die Rechnung ist genau ausgeglichen, nicht «überzahlt».

### D8 Mit MWST geht eine Vorauszahlung über Akonto- und Schlussrechnung

Geld vor der Leistung ist beim steuerpflichtigen Mandanten sofort steuerbar (MWSTG Art. 40 Abs. 1
Bst. c), und der Satz steht nur auf einer Rechnung.

1. *Guthaben*, «Vorauszahlung erfassen»: das Backend weist ab und nennt die Akontorechnung als Weg.
2. Akontorechnung über 1 Stück (1'351.25) ausstellen und bezahlen, Marke «ausgeglichen».
3. Entwurf über 3 Stück, «Akontorechnung verrechnen», die Akontorechnung wählen. Eine Position
   «Akontorechnung RE-…» mit −1'250.00 zu 8.1 %; Netto 2'500.00, MwSt 202.50, Total CHF 2'702.50.
4. Ausgestellt ist genau das offen: 2'702.50.

### D9 Ohne MWST wird eine Vorauszahlung als Guthaben erfasst und verrechnet

Als Administrator des zweiten Mandanten, der nicht MWST-pflichtig ist.

1. Rechnung über 1 Stück, 1'250.00 ohne MWST. «Vorauszahlung erfassen» über 500.00 mit eigenem
   Zahlernamen: sie steht unter «Eingänge» als «Vorauszahlung» mit 500.00, und die Rechnung ist
   weiter mit 1'250.00 offen — verrechnet wird nichts von selbst.
2. «Verrechnen», die Rechnung wählen; vorgeschlagen sind 500.00. Das Guthaben ist danach weg.
3. Auf der Rechnung steht «Vorauszahlung verrechnet» mit 500.00, ausgeglichen 500.00, offen 750.00.

### D10 Der Rest einer Unterzahlung wird aus den offenen Posten ausgebucht

1. Rechnung über 1'351.25, Zahlung von 1'350.00. *Offene Posten* zeigt sie mit 1'350.00
   ausgeglichen und 1.25 offen; «Ausbuchen» in der Zeile.
2. Der Dialog schlägt 1.25 vor. Mit 1.30 sagt er «Es sind nur 1.25 offen; mehr lässt sich nicht
   ausbuchen.» und sperrt den Knopf. Zurück auf 1.25, Grund «Kleindifferenz», «Ausbuchen».
3. Die Rechnung fehlt in der Liste und steht mit «Ausgeglichene mitzeigen» als «bezahlt» da. Im
   Register «Zahlungen» stehen beide Zeilen, Zahlung 1'350.00 und Rundung 1.25; offen 0.00, Marke
   «ausgeglichen».

### D11 Ein Überschuss auf der Rechnung wird als Guthaben geführt und zurückbezahlt

Anders als in D7 liegt das Geld hier auf der Rechnung, nicht auf einem Zahlungseingang.

1. Rechnung über 1'351.25, im Register «Zahlungen» 1'551.25 erfassen. Marke «überzahlt», Guthaben
   des Kunden 200.00. «Als Guthaben führen» und im Dialog bestätigen.
2. Die Rechnung ist ausgeglichen, 1'351.25. In der Liste stehen die Zahlung, ihre Gegenbuchung und
   eine Zeile «aus Zahlungseingang» über 1'351.25. Der Hinweis führt zu den Kundenguthaben.
3. *Guthaben*, Register «Eingänge»: der Eingang über 1'551.25 trägt 200.00 Guthaben.
   «Zurückzahlen» schlägt 200.00 vor; danach ist die Zeile weg.

## E. Rechte

Als Benutzer mit der Rolle «Nur lesen».

| | Szenario | Schritte | Erwartung |
|---|---|---|---|
| E1 | «Nur lesen» sieht die Kunden, aber nichts zum Erfassen | `/kunden` öffnen | Der Kunde der Welt steht in der Liste, «Kunde erfassen» fehlt |
| E2 | «Nur lesen» öffnet einen Kunden nur zum Lesen | Den Kunden der Welt öffnen | Name und Felder sichtbar, Firmenname gesperrt, kein «Speichern» |
| E3 | Das Backend weist das Schreiben ohne Recht ab, auch an der Maske vorbei | `POST …/partners` mit gültigem CSRF-Token direkt an die API | `403`; die Suche findet den Kunden nicht |

E3 ist der eigentliche Schutz: die Maske blendet nur aus, was ohnehin scheitern würde.

## F. Belegfluss

### F1 Eine Bestellung läuft von der Offerte über Auftrag und Lieferschein zur Rechnung

Nur die Offerte wird getippt. Jeder weitere Beleg entsteht aus dem vorigen, geprüft wird also, was
das Backend mitgibt. Eine Belegart «Bestellung» gibt es nicht: die Bestellnummer des Kunden steht
als «Referenz des Kunden» auf dem Auftrag.

1. **Offerte** — 3 Stück, «Ausstellen» gibt `OF-JJJJ-nnnn`. «Angenommen» setzt die Marke.
2. **Auftrag** — «Auftrag erstellen…» öffnet den Dialog mit der Offerte vorgewählt, «Übernehmen»
   führt auf den Entwurf. Bestellnummer unter «Texte» eintragen (Taste für Taste), «Übernehmen»,
   «Ausstellen» gibt `AU-JJJJ-nnnn`.
3. **Lieferschein** — in der Liste «Weitere Wege zu einem Lieferschein», «Aus Vorgängerbeleg
   übernehmen…», den Auftrag wählen («1 offen»). Ausgestellt `LS-JJJJ-nnnn`.
4. **Rechnung** — ebenso aus dem Lieferschein. Menge, Preis und Bestellnummer sind mitgereist;
   Netto 3'750.00, MwSt 303.75, Total CHF 4'053.75. Ausgestellt `RE-JJJJ-nnnn`.
5. **Zusammenhänge** — die Rechnung nennt alle vier Belege mit ihrer Nummer, sich selbst als
   aktuellen.
6. **Nichts doppelt** — beim nächsten Übernehmen steht der Lieferschein als «erledigt» da, mit dem
   Satz «Aus LS-… ist nichts mehr offen», und «Übernehmen» ist gesperrt.

Schritt 5 schützt vor einem veralteten Register: es nannte die eben ausgestellte Rechnung weiter
«Entwurf ‹n›».

## G. Übersicht

### G1 Ein Modul liegt als Kachel auf der Übersicht und verschwindet mit seinem Schalter

Als Administrator des zweiten Mandanten, in dem das Projektmodul abgeschaltet beginnt.

1. «Anpassen», «Widget hinzufügen», nach «Projekte» suchen: «Nichts gefunden zu «Projekte».»
2. *Systemeinstellungen → Module*: «Projekte verwenden» einschalten, speichern.
3. Wieder «Widget hinzufügen»: «Projekte» steht unter «Verkauf». Ein Klick legt die Kachel hin,
   «Fertig» speichert. Die Kachel führt auf `/projekte`.
4. Modul abschalten: die Kachel ist weg, ohne graue Stelle und ohne Hinweis, die übrigen Kacheln
   stehen, wo sie standen.
5. Modul einschalten: die Kachel ist zurück.

## H. Statistik

### H1 Die Statistik zeigt, was ausgestellt und bezahlt wurde, und gibt es als CSV mit

Als Administrator des dritten Mandanten, in dem das Statistikmodul abgeschaltet beginnt und nur
dieses Szenario Rechnungen ausstellt. Jede geprüfte Zahl hat das Backend gerechnet: zwei
Rechnungen über je 1 × 1'250.00 CHF zu 8.1 %, also 1'351.25 inkl. MWST.

1. **Abgeschaltet** — der Menüeintrag «Statistik» fehlt. *Systemeinstellungen → Module*:
   «Statistik verwenden» einschalten, speichern. Der Eintrag steht in der Seitenleiste.
2. **Rechnungen in zwei Monaten** — eine Rechnung mit dem Belegdatum 15. des Vormonats ausstellen
   und mit 1'351.25 bezahlen; eine zweite mit dem Datum von heute ausstellen und offen lassen.
3. **Übersicht** — über den Menüeintrag, Zeitraum «Letzte 12 Monate», verglichen mit «Kein Vergleich». Umsatz
   CHF 2'500.00 mit «Inkl. MWST CHF 2'702.50, davon MWST 202.50», Anzahl Rechnungen 2,
   Durchschnitt je Rechnung 1'250.00. Der Verlauf je Monat hat genau zwei Monate mit 1'250.00, der
   laufende ist einer davon; Total 2'500.00 aus 2 Rechnungen.
4. **Rechnungen** — das Register übernimmt den Zeitraum. Fakturiert 2'702.50, Bezahlt 1'351.25,
   Offen 1'351.25. Die Zustände zählen «Alle 2», «Offen 1», «Bezahlt 1»; die Liste nennt beide
   Rechnungen mit ihrer Nummer, die erste «Bezahlt», die zweite «Offen».
5. **Kunden** — der Kunde steht mit 2'500.00, 100 % Anteil und 2 Rechnungen da; Total 2'500.00.
6. **Produkte** — das Produkt mit «2 Stk», Durchschnittspreis 1'250.00 und Umsatz 2'500.00; Total
   2'500.00.
7. **Export** — unter «Rechnungen» den Zustand «Bezahlt» wählen, «Als CSV exportieren». Der
   Browser lädt `statistik-rechnungen-‹von›-‹bis›.csv`, und «Heruntergeladen: …» nennt die Datei.
   Sie beginnt mit dem BOM und der Kopfzeile «Nummer;Datum;Kunde;Kundennummer;Fällig;Währung;
   Betrag;Offen;Zustand;Überfällig;Bezahlt am;Tage bis Zahlung» und hält genau eine Zeile: die
   bezahlte Rechnung mit `1351.25`, offen `0.00`, «Bezahlt». Die offene Rechnung steht nicht darin.
8. **Ohne `DATA_EXPORT`** — «Lina Leser» sieht unter «Rechnungen» dieselben Zahlen, aber keinen
   Knopf «Als CSV exportieren»; `GET …/statistics/invoices.csv` antwortet `403`, die Liste daneben
   `200`.
9. **Ohne `REPORT_VIEW`** — «Olga Ohne» hat keinen Menüeintrag «Statistik»;
   `GET …/statistics/sales` antwortet `403`.

Schritt 7 schützt davor, dass die Datei etwas anderes hält als der Bildschirm: sie folgt dem
Zustand, der gewählt ist, nicht der ganzen Liste. Schritt 8 und 9 prüfen die Rechte am Backend
vorbei an der Maske, wie E3 — der Knopf und der Menüeintrag blenden nur aus, was ohnehin scheitert.

## I. Tickets

### I1 Ein Ticket entsteht auf dem Board und wandert durch die Spalten bis «Erledigt»

Als Administrator des Laufs. Das Szenario schaltet die Module «Projekte» und «Tickets» selbst ein und
arbeitet auf einem eigenen, internen Projekt.

1. *Systemeinstellungen → Module*: «Projekte verwenden» und «Tickets verwenden» einschalten,
   speichern. Ein internes Projekt anlegen und sein Register «Tickets» als Board öffnen: vier Spalten,
   «Offen» sagt «Keine Tickets».
2. **Direkt erfassen** — «+» im Kopf von «Offen»: das Feld «Titel» hat den Fokus. Titel tippen, Enter:
   die Karte liegt in «Offen», «… ist erfasst.» steht da. Escape schliesst das Feld.
3. **Abbrechen** — die Karte über «Zu prüfen» halten und Escape drücken: sie liegt wieder in «Offen»,
   und das Loslassen danach öffnet das Ticket nicht.
4. **Nach «In Arbeit» ziehen** — der Statuswechsel antwortet `200`. Neu laden: die Karte liegt dort.
5. **Nach «Erledigt» ziehen**, neu laden: die Karte liegt dort.
6. **Nur mit der Tastatur** — auf der Karte Tab, Enter öffnet ihr Menü, «Zu prüfen» wählen: die Karte
   liegt in «Zu prüfen», der Fokus steht auf ihr, und der Schritt wird einmal angesagt.
7. **«Nur lesen»** — «Lea Leser» sieht das Ticket unter `/tickets` mit dem Namen des Projekts, ohne einen
   Knopf auf der Karte. Enter öffnet es.

Ziehen prüft kein Unit-Test wirklich: jsdom kennt weder, wo eine Spalte liegt, noch den Klick, den der
Browser nach dem Loslassen schickt. Der Fall, dass zwei Leute dasselbe Ticket bewegen, steht in den
Tests von Backend und Board.

### I2 Ein zugewiesenes Ticket ist für die Kollegin neu, bis sie es öffnet, und sonst merkt es niemand

Erika Tester weist zu, Nora Nachbar bekommt es, jede in ihrem eigenen Browser. Module, Projekt und Ticket
legt das Szenario über die REST-API an.

1. **Vorher** — auf Noras Übersicht steht kein Widget «Meine Tickets» und am Ordner «Tickets» keine Zahl.
2. **Zuweisen** — Erika wählt in der Maske Nora und speichert. Was sie danach vom Ticket sieht, wird
   festgehalten: die Zeile «Erfasst …» und die ganze Antwort des Servers.
3. **Neu** — Nora lädt die Übersicht: «1» am Ordner «Tickets», im Widget das Ticket mit «Neu: ».
4. **Öffnen** — sie klickt es im Widget an: die Zahl am Eintrag «Meine Tickets» ist weg, ohne neu zu
   laden. Zurück auf der Übersicht steht das Ticket noch da, ohne «Neu: ».
5. **Kein Unterschied** — Erika lädt neu: dieselbe Zeile, dieselbe Antwort, Feld für Feld.
6. **Erledigen** — Nora öffnet über den Titel des Widgets «Meine Tickets», ändert den Status in der Zeile
   auf «Erledigt»: die Seite sagt «Nichts zu tun», der Schritt ist einmal angesagt, und der Fokus steht
   auf «Alle Tickets».

### I3 Ein Kommentar, ein abgehakter Punkt und ein neuer Status stehen nach dem Neuladen im Ticket

Als Administrator des Laufs. Module, Projekt und Ticket legt das Szenario über die REST-API an.

1. **Checkliste** — zwei Punkte mit Enter anfügen, das Feld bleibt im Fokus und ist wieder leer. Den
   ersten abhaken: `200`, und die Maske sagt «1 von 2».
2. **Kommentar** — einen Text mit einem fetten Wort tippen, Strg+Enter: er steht unten in «Kommentare und
   Verlauf», das Feld ist leer, und die Maske ist noch offen.
3. **«Speichern» mit angefangenem Kommentar** — einen zweiten Kommentar beginnen, den Status auf «In
   Arbeit» setzen, speichern: «Das Ticket ist gespeichert, dieser Text noch nicht.», der Text steht noch
   da und hat den Fokus. Fertig schreiben und senden.
4. **Neu laden** — der erste Punkt ist abgehakt, der zweite nicht. Der Verlauf nennt in dieser
   Reihenfolge: erfasst, erster Kommentar, neuer Status, zweiter Kommentar. «Löschen» wird nicht mehr
   angeboten.
5. **Board** — die Karte in «In Arbeit» nennt «Checkliste: 1 von 2 erledigt» und «2 Kommentare».

Dass niemand einen fremden Kommentar ändert und dass ein Haken das Speichern einer Kollegin nicht stört,
steht in den Tests des Backends.

### I4 Ein Projekt bekommt drei Phasen, ein Ticket kommt in eine, und nach «Konzept» steht «Umsetzung» in der Liste

Als Administrator des Laufs. Module und ein internes Projekt ohne Phasen legt das Szenario über die
REST-API an.

1. **Ohne Phasen** — die Maske des Projekts zeigt keine Leiste, nur «Phasen einteilen». Ein Klick öffnet
   die Liste, und «Neue Phase» hat den Fokus.
2. **Drei Phasen** — «Konzept», «Umsetzung» und «Einführung», jede mit Enter: `201`, das Feld ist wieder
   leer. «Fertig»: die Leiste nennt die drei in dieser Reihenfolge, «Konzept» ist die aktuelle
   (`aria-current`), und der Kopf sagt «Aktuell: Konzept · 0 von 3 abgeschlossen».
3. **Ticket in eine Phase** — im Register «Tickets» «Neues Ticket»: «Phase» steht auf «Konzept
   (aktuell)». Titel tippen, «Umsetzung» wählen, speichern.
4. **«Konzept» abschliessen** — zurück in «Stammdaten» nennt «Umsetzung» «0 von 1 erledigt». «Bearbeiten»,
   «Abschliessen» bei «Konzept»: `200`. «Fertig»: «Konzept» ist abgeschlossen, «Umsetzung» die aktuelle.
5. **Projektliste** — die Zeile des Projekts nennt «Umsetzung» und «1/3».
6. **Zum Board** — «Umsetzung» in der Leiste führt auf «Alle Tickets» als Board, eingeschränkt auf Projekt
   und Phase (`projekt=…&phase=…&ansicht=board`): das Feld «Phase» steht darauf, und «Offen» hält genau
   das neue Ticket.

Was zwei Leute gleichzeitig an den Phasen tun und was das Löschen einer Phase mit Tickets sagt, steht in
den Tests des Backends; die Leiste mit null, einer und acht Phasen, ohne Ticketmodul und für jemanden,
der nur liest, in den Tests des Frontends.

### I5 Zeit auf ein Ticket: erfassen, Stoppuhr starten und anhalten, und alles steht auf seinem Projekt

Als Administrator des Laufs. Module samt Zeiterfassung, ein aktives Projekt des Kunden, eine Leistung in
Stunden und das Ticket legt das Szenario über die REST-API an.

1. **«Zeit erfassen»** — das Panel «Zeit» sagt «0:00 Std.» und «Erfasst von allen». Im Dialog hat «Dauer» den
   Fokus, «Text» hält den Titel mit dem Hinweis auf die Rechnung. Dauer 1:30, die Leistung und einen eigenen
   Text eingeben: der Hinweis geht weg, `201`, die Maske bleibt stehen und zeigt «1:30 Std.».
2. **«Zeit starten»** — ein Klick, `201`: der Knopf heisst «Zeit anhalten», die Seitenleiste nennt das Ticket,
   und auf dem Board des Projekts sagt die Karte «Ihre Stoppuhr läuft auf diesem Ticket».
3. **Anhalten vom Ticket aus** — das Feld der Stoppuhr zeigt den Titel als Text und die zuletzt benutzte
   Leistung. «Stopp»: `200`, die Summe ist «1:31 Std.».
4. **Ein geleerter Titel bleibt weg** — neu starten, im Feld der Stoppuhr den Titel löschen, «Speichern», Seite
   neu laden: das Feld ist leer. «Verwerfen», damit nichts dazukommt.
5. **Auf dem Projekt** — das Register «Zeiten» nennt beide Einträge mit dem Ticket, und der Link führt zurück.
6. **Das Ticket bleibt** — «Löschen» wird abgewiesen: «nicht gelöscht, sondern verworfen».

Über Mitternacht, gleichzeitiges Löschen und was jemand ohne `TIME_READ` oder `TICKET_READ` sieht, steht in den
Tests des Backends.

### I6 Ein Screenshot kommt mit Strg+V aufs Ticket, die Kollegin sieht und lädt ihn

Als Administrator des Laufs, die Kollegin mit der Rolle, die nur liest. Module, Projekt und Ticket legt das
Szenario über die REST-API an.

1. **Strg+V in der Beschreibung** — Text tippen, ein Bild in die Zwischenablage legen, einfügen: unter «Bilder»
   steht eines, «Screenshot …» mit Datum und Zeit, und der Browser zeichnet es wirklich. Der Text steht
   unverändert im Feld.
2. **Kopierter Text** — landet weiterhin im Feld, und es bleibt bei einem Bild.
3. **HTML namens `bild.png`** — wird abgewiesen: «bild.png» ist kein PNG-Bild. Die Textdatei, die im selben Griff
   mitkam, hängt am Ticket.
4. **Speichern und Board** — die Karte nennt «2 Anhänge».
5. **Die Kollegin** — sieht kein Feld zum Hochladen, liest im Verlauf, wer das Bild angehängt hat, öffnet es mit
   Enter und lädt es herunter: gleicher Name, gleich viele Bytes.

Die Prüfung jeder Art, die Kopfzeilen beim Ausliefern, der zwanzigste Platz und fremde Mandanten stehen in den
Tests des Backends; Fortschritt, Abbrechen, Hineinziehen und Löschen in den Tests des Frontends.

### I7 Ein Ticket nur für einen Kunden, danach auf einem seiner Projekte

Als Administrator des Laufs. Module und ein Projekt des Kunden legt das Szenario über die REST-API an.

1. **Ohne Kunde geht es nicht** — «Neues Ticket», Titel, «Speichern»: am Feld «Kunde» steht, was fehlt.
2. **Der Kunde genügt** — den Kunden wählen und speichern: die Liste, auf diesen Kunden gefiltert, zeigt das
   Ticket mit seinem Namen.
3. **Auf ein Projekt** — in der Maske bietet «Projekt» das Projekt des Kunden an. Speichern: in der Zeile
   stehen Kunde und Projekt, und der Filter «Kunde» findet das Ticket weiterhin.

Was ein internes Projekt, ein deaktivierter und ein fremder Kunde bewirken, steht in den Tests des Backends.

## Noch nicht abgedeckt

Bewusst offen, als Kandidaten für die nächsten Szenarien:

- Abrechnen der Zeiten in einen Rechnungsentwurf.
- Bankauszug einlesen (camt.053) und Zahlung im Klärungskorb zuordnen.
- Mahnwesen (im Mandanten der Welt abgeschaltet), Postausgang und Buchhaltung.
- Zweiter Faktor bei der Anmeldung.
