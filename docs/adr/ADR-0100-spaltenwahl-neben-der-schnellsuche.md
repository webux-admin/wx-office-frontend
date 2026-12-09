# ADR-0100 — Die Spalten einer Liste wählt ein Dialog neben der Schnellsuche, und die Liste fragt mit ihnen

- **Status:** Angenommen
- **Datum:** 2026-12-09
- **Verhältnis:** Neu. Setzt Issue webux-admin/wx-office#170 («Tabellenspalten (1/3)») um, auf dem
  Backend-ADR-0185; Übersicht der Reihe in #116. Ergänzt die `DataTable` (ADR-0030) um eine
  Beschriftung für Spalten ohne Kopf und die Kunden- und Lieferantenliste um die Spaltenwahl.

## Kontext

Die Kunden- und Lieferantenliste zeigt Nummer, Name, Art, Ort, Kontakt und die Marken am Zeilenende,
fest verdrahtet in `PartnerListPage`. Ihre Schnellsuche fand nur Name und Nummer. Das Backend nimmt
jetzt `columns` am Listenendpunkt und durchsucht nur diese Spalten, und es speichert je Benutzer eine
eigene Wahl und je Mandant eine Vorgabe (`/list-layouts/{liste}`, Backend-ADR-0185). Das Recht
`LIST_LAYOUT_DEFAULT_WRITE` öffnet die Vorgabe, die eigene Wahl braucht nur eine Anmeldung.

## Entscheidung

### 1. Die Wahl hält der Bildschirm, nicht die Tabelle

`useListLayout` liest die gespeicherte Wahl über TanStack Query und gibt dem Bildschirm zwei Dinge:
die **Schlüssel**, mit denen er den Server fragt, und die **Spalten**, die er der `DataTable` gibt.
Welche Wahl gilt, sagt `chosenColumns` in `lib/listLayout.ts`: die eigene, sonst die Vorgabe des
Mandanten, sonst die Grundeinstellung der Liste. Ein gespeicherter Schlüssel, den die Liste nicht
mehr anbietet, und ein doppelter werden übergangen; bleibt von einer Wahl nichts übrig, entscheidet
die nächste. Die Spalte mit dem Namen steht immer drin, vorne, wo eine gespeicherte Wahl sie
ausliess.

**Die Liste fragt erst, wenn die Wahl gelesen ist** (`enabled: layout.ready`). Sonst ginge die
erste Anfrage mit der Grundeinstellung hinaus und die zweite mit der Wahl, und die Tabelle spränge.
Lässt sich die Wahl nicht lesen, gilt die Grundeinstellung: eine Liste ohne gespeicherte Spalten ist
besser als keine.

Die `DataTable` bleibt, wie sie war. Sie bekommt nur `label` an der Spalte, den Namen einer Spalte
ohne Kopf — die Marken am Zeilenende heissen im Dialog «Status».

### 2. Der Knopf «Spalten» steht in der Werkzeugleiste, rechts neben «Nur aktive»

`ColumnChooser` zeigt den Knopf und den Dialog dahinter: je Spalte ein Häkchen und die zwei Pfeile
aus `RowOrderButtons`, oben die sichtbaren in ihrer Reihenfolge, darunter die übrigen in der
Reihenfolge der Liste. Die Namensspalte ist angehakt und gesperrt, ein Tooltip sagt warum. Die erste
Zeile des Dialogs sagt, woher die Spalten kommen — «Ihre eigene Wahl», «die Vorgabe für alle» oder
«ihre Grundeinstellung» — und dass gesucht wird, was sichtbar ist.

Die zwei Wege zur Vorgabe stehen unter der Liste, «Abbrechen» und «Übernehmen» im Fuss: vier lange
Beschriftungen passen nicht auf eine Zeile, und die Vorgabe ist der seltenere Weg.

| Knopf | Wo | Wann | Was |
|---|---|---|---|
| «Auf Vorgabe zurücksetzen» | unter der Liste | nur mit eigener Wahl | löscht die eigene Wahl |
| «Als Vorgabe für alle speichern» | unter der Liste | nur mit `LIST_LAYOUT_DEFAULT_WRITE` | speichert die Vorgabe und löscht die eigene Wahl |
| «Abbrechen» | im Fuss | immer | fragt, wenn sich die Wahl geändert hat |
| «Übernehmen» | im Fuss | immer, Strg+S | speichert die eigene Wahl |

**Wer die Vorgabe setzt, sieht sie auch.** Ohne das Löschen der eigenen Wahl stünde nach dem
Speichern wieder die alte eigene Wahl auf dem Schirm, und es sähe aus, als hätte das Speichern nicht
gewirkt. Ein Satz im Dialog sagt es: «gilt für jeden ohne eigene Wahl, auch für Sie».

Gespeichert wird auf dem gelesenen Stand. Weist der Server mit 409 ab, bleibt der Dialog offen mit
seinem Satz, und die Wahl wird neu gelesen: der zweite Versuch geht auf dem neuen Stand durch.

### 3. Die Partnerliste bietet zehn Spalten

Die Schlüssel sind die des Server-Katalogs: `partnerNumber`, `name`, `type`, `place`, `contact`,
`state` wie bisher, dazu `email`, `phone`, `uid` und `language`. Ohne Wahl zeigt die Liste die sechs
von bisher. Neu sortiert sie nach dem Ort.

Der Ort ist die Standardadresse, sonst die zuerst erfasste (`partnerPlace`) — dieselbe Regel, nach
der der Server sucht. Die UID steht geschrieben wie gedruckt, `CHE-116.281.710` (`formatUid`): so,
wie man sie eintippt, und der Server findet beide Schreibweisen. Die Sprache zeigt ihre Bezeichnung
aus dem Stammdatum.

Das Suchfeld heisst «Sichtbare Spalten und Kontaktpersonen», und die leeren Zustände sagen, dass in
den sichtbaren Spalten gesucht wurde: wer «Zürich» sucht, während «Ort» ausgeblendet ist, liest, dass
eine weitere Spalte hilft.

## Begründung

Die Schlüssel braucht der Bildschirm, bevor die Tabelle eine Zeile zeichnet: mit ihnen fragt er den
Server. Hielte die Tabelle die Wahl, müsste sie sie nach oben melden, und eine Wahl hätte zwei
Besitzer. Der Knopf gehört neben die Suche, weil die Wahl entscheidet, was die Suche durchsucht —
so zeigt es auch die Skizze in #116.

## Verworfene Alternativen

- **Die `DataTable` nimmt `layout` und zeichnet den Knopf selbst**, so stand es im Issue. Die Tabelle
  hat keine Werkzeugleiste; ein Knopf im Tabellenkopf verschwände mit der Tabelle, wenn die Suche
  nichts findet — genau dann, wenn eine weitere Spalte helfen würde. Und die Anfrage braucht die
  Schlüssel vor der Tabelle.
- **Die Wahl im `localStorage`.** Sie gälte je Browser statt je Benutzer, und eine Vorgabe des
  Mandanten liesse sich nicht verteilen (Backend-ADR-0185). Personenbezogen ist sie nicht, aber sie
  folgte niemandem auf ein zweites Gerät.
- **Erst mit der Grundeinstellung fragen, dann mit der Wahl.** Zwei Anfragen bei jedem Öffnen, und
  die Tabelle wechselte vor den Augen ihre Spalten.
- **Ziehen statt Pfeilen** zum Umordnen. Ziehen braucht eine Maus oder einen eigenen
  Tastaturweg; die Pfeile aus `RowOrderButtons` gibt es schon, mit Namen für den Screenreader.
- **«Als Vorgabe für alle» lässt die eigene Wahl stehen.** Der Setzende sähe danach nicht, was er
  eben gesetzt hat (siehe Entscheidung 2).
- **Ein Knopf «Vorgabe für alle aufheben».** Das Backend kennt `DELETE …/default`, gefragt war
  der Knopf nicht. Wer die Grundeinstellung für alle will, setzt sie als Vorgabe.
- **Die Typen der Antwort in `lib/listLayout.ts`.** DTO-Typen stehen in `lib/types.ts`
  (CLAUDE.md, Abschnitt 2); dort heissen sie `ListLayout` und `ListLayouts`.

## Konsequenzen

- Eine weitere Liste macht mit, indem sie einen `ListKey` bekommt, ihre Spalten mit den Schlüsseln
  des Server-Katalogs benennt, `useListLayout` ruft, mit `layout.keys` fragt und den `ColumnChooser`
  in ihre Werkzeugleiste stellt. Produkt- und Beleglisten folgen in #171 und #172.
- Die Kontaktpersonen unter der Partnerliste behalten ihre feste Tabelle.
- Wer eine Spalte im Code umbenennt, ändert einen gespeicherten Schlüssel: die alte Wahl übergeht
  ihn dann. Der Schlüssel ist darum der des Servers, nicht ein Name des Bildschirms.

## Abweichungen vom Issue

- **Der Knopf steht in der Werkzeugleiste, nicht in der `DataTable`**, und der Dialog ist ein eigener
  Baustein `ColumnChooser`. Getestet wird er in `ColumnChooser.test.tsx` statt in
  `DataTable.test.tsx` (siehe Alternativen).
- **«Als Vorgabe für alle speichern» löscht die eigene Wahl** des Setzenden. Das Issue sagte dazu
  nichts.
- **Die Namensspalte ist gesperrt, nicht ausgeblendet**: sie steht im Dialog mit Häkchen und lässt
  sich verschieben.

## Offen

Nichts.
