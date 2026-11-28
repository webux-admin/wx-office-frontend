# ADR-0096 — Das Tagesziel gilt auch für heute, am Wochenende eingeschlossen

- **Status:** Angenommen
- **Datum:** 2026-11-28
- **Verhältnis:** Löst [ADR-0093](ADR-0093-tagesziel-als-balken-in-der-wochenleiste.md) in Punkt 1
  («nur Montag bis Freitag») und Backend ADR-0171 in Entscheidung 4 für den heutigen Tag ab; die
  verworfene Alternative «Den Balken auch am Wochenende» von ADR-0093 bleibt für vergangene Tage
  verworfen. Backend: kein Code, das Backend liefert die Tagessumme schon für jeden Tag. Issue
  webux-admin/wx-office#143, Rückmeldung im Gespräch vom 28.11.2026.

## Kontext

Seit #143 zeigt die eigene Woche unter der Tagessumme einen Balken zum Tagesziel, aber nur Montag
bis Freitag, bis und mit heute (`drawsDayTarget`). Die Rückmeldung kam an einem Samstag: «#143 soll
auch für den aktuellen Tag gelten, man soll nicht nur die vergangenen sehen.» An einem Samstag oder
Sonntag trugen nur die vergangenen Werktage einen Balken — der Tag, an dem man gerade erfasst, hatte
keinen.

## Entscheidung

1. **Heute zeigt immer einen Balken**, welcher Wochentag es auch ist. Am Samstag und am Sonntag wächst
   er wie an einem Werktag mit der erfassten Zeit und ist beim Ziel voll.
2. **Die übrigen Tage bleiben, wie sie waren**: Montag bis Freitag vor heute mit Balken, ein
   vergangener Samstag oder Sonntag und jeder Tag nach heute ohne. Am Sonntag hat also der Samstag
   davor keinen Balken mehr, der Sonntag schon.
3. Alles andere aus ADR-0093 und Backend ADR-0171 gilt weiter: eine Farbe, keine Zahl, nichts über dem
   Ziel, nur die eigene Woche, nie «Zeiten von …».

## Begründung

**Zu 1:** Der Balken erinnert beim Erfassen daran, wie viel vom Tag schon steht. Gebraucht wird das
an dem Tag, an dem man gerade erfasst — wer am Samstag arbeitet, erfasst am Samstag. Ein Balken, der
genau dann fehlt, sieht aus wie ein Fehler.

**Zu 2:** Ein vergangener Samstag mit einem halben Balken liest sich wie ein Rückstand gegenüber einem
Ziel, das für ihn nie galt — genau das, was ADR-0093 verworfen hat («ein voller Balken am Samstag
läse sich wie eine Pflicht»). Heute ist anders: der Tag läuft noch, und der Balken sagt nur, was bis
jetzt steht. Ein Saldo, eine Überzeit oder eine Sollzeit entsteht daraus nicht; je Tag wird nichts
gespeichert (Backend ADR-0159 und ADR-0171).

## Verworfene Alternativen

**Den Balken an jedem Tag der Woche bis heute, Wochenende eingeschlossen.** Verworfen: verlangt war der
aktuelle Tag, und für vergangene Wochenendtage gilt die Begründung von ADR-0093 weiter.

**Den Balken auch an Tagen nach heute, leer.** Verworfen: ein Tag nach heute nimmt keine Zeit
(ADR-0082, #122), ein leerer Balken dort wäre ein Ziel ohne Weg dahin.

**Den Balken am Wochenende nur, wenn dort schon Zeit steht.** Verworfen: der Balken fehlte dann genau
beim ersten Eintrag des Tages und erschiene erst danach.

## Konsequenzen

- `drawsDayTarget(day, today)` ist wahr für `day === today` und für Montag bis Freitag vor heute.
- `WeekBar` ändert sich nur im Kommentar; die Tests prüfen Samstag und Sonntag als heute.
