# Vitodens Cockpit – Home Assistant Integration

**Version 2.17.0** · HACS Integration · eigener Sidebar-Eintrag

Das Vitodens Cockpit ist eine Home-Assistant-Integration mit eigener Cockpit-Seite in der Seitenleiste. Zusätzlich enthält die Integration eine eigenständige Lovelace-Karte für Thermostate.

## Installation / Update

1. HACS → Integrationen → Vitodens Cockpit → Update auf **2.17.0**.
2. Home Assistant vollständig neu starten.
3. Falls das Panel weiterhin leer bleibt: Browser hart neu laden (Strg+F5) bzw. App vollständig schließen und erneut öffnen.
4. Einstellungen → Geräte & Dienste → Vitodens Cockpit prüfen, ob die Integration geladen ist.

Bei einer Neuinstallation: HACS → Integrationen → ⋮ → Benutzerdefinierte Repositories. URL `https://github.com/mksp1996/vitodens-hacs-dashboard`, Kategorie **Integration**.

## Lovelace-Karte

Ab Version 2.10.0 kann die Karte **Vitodens Thermostate** direkt in jedem Dashboard eingebunden werden. Die Integration lädt das Kartenmodul automatisch. Nach dem Update Home Assistant neu starten und das Frontend neu laden. Im Dashboard: Bearbeiten → Karte hinzufügen → Vitodens Thermostate.

Seit Version 2.10.1 steht ein visueller Editor bereit: Anzeigenmodus (beide, Heizung oder Warmwasser), Thermostat-Entitäten und optionale Sensoren können direkt ausgewählt werden. Leere Felder behalten die automatische Zuordnung beziehungsweise die Werte des ausdrücklich ausgewählten Thermostats bei. Der Editor ändert nur die Kartenkonfiguration, keine Heizungswerte.

Alternativ als manuelle Karte:

```yaml
type: custom:vitodens-thermostat-card
display: both
```

`display: room` zeigt nur das Hauptthermostat, `display: water` nur Warmwasser. Die Karte nutzt dieselbe automatische Entitätszuordnung, Sollwertsteuerung, Animation und Detailansicht wie das Cockpit. Bei schmalen Karten stehen die Thermostate untereinander, sonst nebeneinander.

Bei abweichenden Entitäten können beispielsweise `room_entity: climate.raumthermostat`, `water_entity: climate.warmwasserthermostat`, `room_sensor: sensor.ist_raumtemperatur`, `water_sensor: sensor.warmwasserspeicher_temperatur`, `heating_mode_sensor`, `temperature_mode_sensor` und `water_status_sensor` in YAML angegeben werden. Bei expliziten Climate-Entitäten werden die zugehörigen optionalen Sensoren nur verwendet, wenn sie ebenfalls angegeben sind; sonst wird die Climate-Entität selbst verwendet.

Falls die Karte nach dem Neustart und Neuladen nicht verfügbar ist, kann als Dashboard-Ressource vom Typ JavaScript-Modul `/vitodens-cockpit-static/vitodens-panel.js?v=2.17.0` hinzugefügt werden.

## Tageszeitprogramme unter Thermostaten (neu in 2.15.1)

Hauptthermostat und Warmwasser zeigen das gespeicherte Zeitprogramm des aktuellen Wochentags direkt unter der Sollwertsteuerung, auch in der eigenständigen Thermostatkarte und Detailansicht. Die 24-Stunden-Leiste zeigt alle Zeitfenster, markiert die aktuelle Uhrzeit (Home-Assistant-Zeitzone) und hebt das gerade gültige Fenster hervor. Die Zeiten kennzeichnen das Programm, nicht den tatsächlichen Brennerbetrieb. Unbestätigte Entwürfe werden nicht angezeigt. Fehlende Zeitpläne werden als nicht verfügbar gekennzeichnet.

## Lovelace-Karten

Ab 2.12.0 stehen vier zusätzliche Karten neben der Thermostatkarte zur Verfügung. Im Kartenwähler erscheinen **Vitodens Brenner**, **Vitodens Temperatur**, **Vitodens Zeitpläne** und **Vitodens Anlagenstatus**. Alle haben einen visuellen Editor (optionaler Titel, Entitätszuordnung bzw. Zeitprogramm). Die Karten sind unabhängig voneinander und können mehrfach verwendet werden.

```yaml
type: custom:vitodens-burner-card
```
Animierte Flamme, Brennerleistung und Kesseltemperatur. Optional: `burner_entity`, `power_entity`, `boiler_entity`, `connection_entity`, `fault_entity`, `status_entity`.

```yaml
type: custom:vitodens-temperature-card
metric: flow
```
Temperaturarten: `outside`, `boiler`, `flow`, `room`, `dhw`, `dhwOutlet`, `exhaust`. Optional `entity` für einen anderen Temperatursensor. Die kleine Trendlinie zeigt nur seit Öffnen beobachtete Werte; per Klick öffnet sich die Recorder-Historie (24 Stunden Rohdaten, 7/30 Tage stündliche Langzeitstatistiken).

```yaml
type: custom:vitodens-schedule-card
program: all
```
Vollständiges grafisches Wochenprogramm mit Entwürfen, Einzeichnen, Kopieren und bestätigtem Speichern. `program` kann auch `heating`, `hotwater` oder `circulation` sein. Bei einem festen Programm können optional `day_0` bis `day_6` als Text-Entitäten zugeordnet werden (Montag bis Sonntag).

```yaml
type: custom:vitodens-status-card
```
Nur lesender Anlagenstatus für Verbindung, Heizstatus, Fehler, Brenner, Pumpen und Frostschutz. Optional: `status_entity`, `connection_entity`, `fault_entity`, `burner_entity`, `internal_pump_entity`, `dhw_pump_entity`, `circulation_entity`, `frost_entity`.

Alle neuen Karten unterstützen `title`. Ohne explizite Zuordnung gilt die vorhandene Cockpit-Entitätserkennung. Bei nicht verfügbaren Werten werden keine Ersatzmesswerte erfunden.

## Verbrauch (neu in 2.14.0)

Der neue Tab **Verbrauch** und die Karte **Vitodens Verbrauch** zeigen den Verbrauch eines ausgewählten Verbrauchszählers aus der Home-Assistant-Recorder-Historie (24 Stunden) bzw. den rücksetzungsbereinigten Statistik-Summen (längere Zeiträume).

- **24 Stunden:** rollierender Zeitraum bis zum Abrufzeitpunkt; normale Recorder-Sensorhistorie (keine Langzeit- oder Kurzzeitstatistik), Verbrauch aus aufgezeichneten Zählerdifferenzen in Stundenbalken. Die vorausgehenden 24 Stunden werden für den Vergleich mit abgerufen. Bei unvollständiger Historie, unbekanntem Zustand oder nicht eindeutig nachvollziehbarem Zählersprung werden die betroffenen Stunden als Teilwerte markiert oder ausgelassen. Automatischer Neuabruf beim Wechsel des 5-Minuten-Zeitfensters mit der nächsten Frontend-Aktualisierung; manuelle Aktualisierung jederzeit.
- **7 oder 30 Tage, 12 Monate:** ausschließlich Langzeitstatistik abgeschlossener Kalendertage bzw. -monate. Zeitgrenzen nutzen die Home-Assistant-Zeitzone.
- Balkendiagramm mit Einheit, Datum/Uhrzeit und Einzelwerten. Fehlende Intervalle bleiben grau; Teilverbrauch wird ausdrücklich gekennzeichnet (24 h: orangefarbene Teilbalken).
- Vergleich zum vorhergehenden gleich langen Zeitraum (nur bei vollständigen Intervallen und positivem Vergleichswert).
- Zähler in m³, Wh, kWh oder MWh mit `state_class: total` oder `total_increasing`; automatische Auswahl nur bei genau einem erkannten Gaszähler, sonst manuelle Auswahl. Bei getrennten Heizungs-/Warmwasserzählern kann je eine Karte zugeordnet werden. Keine Schätzung aus Brennerleistung.
- Für m³ optional den Umrechnungsfaktor in kWh/m³ aus der Gasabrechnung angeben. Arbeitspreis in €/kWh ist optional; alternativ einen Preissensor bzw. Helfer (sensor, number oder input_number) mit Einheit €/kWh, EUR/kWh, ct/kWh, €/MWh oder €/m³ auswählen. Ein Preis pro m³ ist nur zusammen mit einem Volumenzähler möglich. Kosten sind Schätzungen ohne Grundpreis; bei einem Preissensor wird dessen aktueller Wert auf den gesamten gewählten Zeitraum angewendet, nicht die historische Tarifentwicklung. Bei nicht verfügbarem/ungültigem Preissensor werden keine Kosten angezeigt; kein stiller Rückgriff auf den manuell gespeicherten Tarif. Zählerauswahl und Tarife werden lokal im Browser je Home-Assistant-Benutzer gespeichert, Tarife je Zähler.
- Für Langzeitstatistiken wird ein vorheriges Statistikintervall als Ausgangswert benötigt; keine erfundenen Nullwerte. Fehlende Einzelstunden innerhalb einer von Recorder aggregierten Tages-/Monatsstatistik sind nicht separat erkennbar.

```yaml
type: custom:vitodens-consumption-card
title: Gasverbrauch
entity: sensor.gasverbrauch
price_entity: sensor.gaspreis
```

Der visuelle Editor unterstützt Titel, Zählerauswahl und optional einen eigenen Preissensor. Ohne explizite Entitäten gelten Zähler- und Preisquelle aus dem Cockpit. Die Verbrauchsseite bietet eine Auswahl kompatibler Preisentitäten und die manuelle Preiseingabe als Alternative. Ein eigener Zähler je Karte ermöglicht separate Verbräuche; ein einzelner Gesamtzähler kann Heizung und Warmwasser nicht trennen.

## Störungsmonitor (neu in 2.17.0)

Der Diagnose-Tab und die separate Karte bieten Live-Status, 24-Stunden-Recorder-Zeitstrahl für Störung, Verriegelung und Optolink, beobachtete Zustandswechsel sowie die letzten vor einem aufgezeichneten Störungsbeginn verfügbaren Messwerte. Fehlende Verbindungsbestätigung wird als unbekannt angezeigt. Der native Fehlerspeicher enthält bis zu zehn Einträge plus den letzten gespeicherten Fehler. Ein historischer Fehler ist nicht automatisch aktiv; es werden keine Fehlerzeitpunkte erfunden.

Für VScotHO1 bzw. 0x20CB werden ausgewählte Codes anhand der [Viessmann-Übersicht](https://www.viessmann.de/de/wissen/wartung-und-reparatur/fehlercodes.html) als **mögliche** Bedeutungen für Vitodens 200/300 mit Vitotronic angezeigt. Die Regelungskennung allein bestätigt das Modell nicht. Andere Codes bleiben unzugeordnet. Die Diagnose ist rein lesend; keine automatische Entriegelung oder Reparaturanweisung.

```yaml
type: custom:vitodens-fault-card
```

Der visuelle Editor unterstützt Titel und optionale manuelle Zuordnung sämtlicher Status-, Fehler- und Messwertentitäten.

## Navigation (2.16.1)

Die horizontale Tab-Leiste bleibt bei Sensoraktualisierungen und Seitenwechseln unverändert im Dokument. Dadurch werden Scrollposition, laufende Wischbewegungen und Fokus nicht mehr durch Neurendern der Seiteninhalte unterbrochen.

## Heizungsoptimierung (neu in 2.16.0)

Der neue Tab **Heizungsoptimierung** vergleicht zwei gleich lange Zeiträume und zeigt Hinweise aus vorhandenen Messwerten. Es erfolgen keine Schreibzugriffe oder automatischen Heizungsänderungen.

- **24 Stunden:** ausschließlich normale Recorder-Sensorhistorie, inklusive der vorhergehenden 24 Stunden. Brennerstarts, Laufzeit, vollständig beobachtete Läufe, Modulation während Brennerbetrieb sowie Raum-, Vorlauf- und Außentemperatur. Zusammengehörige Außen-/Vorlaufwerte bei Brenner an und Speicherladepumpe aus werden zeitgewichtet in 2-K-Gruppen dargestellt. Optolink-Verbindungsdaten maskieren bekannte Ausfälle.
- **7 und 30 Tage:** ausschließlich Langzeitstatistik abgeschlossener lokaler Kalendertage, inklusive vorherigem gleich langen Zeitraum. Optionales Änderungsdatum vergleicht Tage davor und ab dem Datum (nur bei abgeschlossenem Nachher-Zeitraum). Zählerdifferenzen für Starts und Laufzeit, Mittel der vorhandenen Tagesmittel für Temperaturen/Modulation. Die Tagesmittel enthalten auch Warmwasserbereitung und Stillstand; einzelne Brennerläufe oder historische Raum-Sollwerte sind daraus nicht erkennbar.
- Fehlende Sensordaten bleiben unbekannt. Abdeckung pro Messwert; Differenzen nur bei vollständiger Abdeckung. Wetterhinweis bei mehr als 2 K Unterschied der mittleren Außentemperatur, kein wetterbereinigter Verbrauch.
- Die Hinweise verwenden frei gewählte Beobachtungsgrenzen: Brennerläufe unter 5 Minuten, mindestens 60 Minuten mit mindestens 1 K Soll-Ist-Abweichung in erfassten Heizphasen nach mindestens 60 Minuten stabilem Raum-Soll. Dies sind keine Herstellervorgaben und keine Fehlerdiagnose. Die aktuelle Heizkurveneinstellung ist kein historischer Sollwert. Ohne aufgezeichneten Verbindungsstatus oder ausreichend geeignete Messwerte erfolgt keine Komfortbewertung.

## Brenner- und Taktanalyse (neu in 2.15.0)

Der neue Tab **Taktanalyse** und die Karte **Vitodens Taktanalyse** werten Brennerstarts, Laufzeiten und Modulation aus.

- **24 Stunden:** normale Recorder-Sensorhistorie von Brennerstatus, Modulation und (falls vorhanden) Optolink-Verbindung. Zeitstrahl, Starts und Laufzeit je Stunde, Durchschnitt und Liste vollständig beobachteter Brennerläufe. Kurze Läufe können mit einer frei wählbaren Grenze von 3, 5, 10 oder 15 Minuten ausgewertet werden (Standard: 5 Minuten).
- **7 und 30 Tage:** ausschließlich Langzeitstatistik abgeschlossener Kalendertage in der Home-Assistant-Zeitzone. Starts und Laufzeit aus Statistik-Summen kumulativer Zähler; tägliche Modulation aus Mittelwert, Minimum und Maximum (wenn verfügbar). Die Laufzeit pro Start ist ein Quotient, keine exakte mittlere Brennerlaufdauer.
- Unbekannte Zustände und Verbindungsunterbrechungen zählen nicht als Starts. Fehlende Daten werden gekennzeichnet. Ohne aufgezeichneten Verbindungsstatus können Lücken nicht zusätzlich anhand der Verbindung erkannt werden. Kurze Läufe sind kein Beleg für eine Störung oder einen bestimmten Wirkungsgrad.
- Die Auswertung liest ausschließlich Daten und ändert keine Heizungsparameter. Für die längeren Zeiträume müssen Brennerstarts, Betriebsstunden und Modulation als passende Langzeitstatistiken vorhanden sein. Betriebsstunden benötigen eine bekannte Zeiteinheit.

```yaml
type: custom:vitodens-cycling-card
title: Brenner- und Taktanalyse
```

Der visuelle Editor erlaubt optional die Zuordnung von `burner_entity`, `connection_entity`, `power_entity`, `starts_entity`, `runtime_entity`. Ohne Zuordnung werden die bekannten Cockpit-Entitäten verwendet.

## Neu in 2.9.4

In der Mitte der Statuskarte wird eine animierte Flamme angezeigt. Bei aktivem Brenner wächst oder schrumpft sie entsprechend der gemeldeten Brennerleistung in Prozent; die Größenänderung wird weich überblendet. Im Leerlauf erlischt die Flamme. Bei fehlender Leistungsangabe bleibt die Flamme klein und der Wert wird als unbekannt angezeigt. Reduzierte Animationen werden berücksichtigt.

## Neu in 2.9.3

Bei Temperaturänderungen bewegen sich Istwert-Punkt, Sollwert-Regler und Farbbogen innerhalb von 650 ms entlang des Thermostatrings. Dies gilt auch für die Detailansicht. Beim Ziehen folgt der Sollwert-Regler unmittelbar. Die Systemeinstellung zur Reduzierung von Animationen wird berücksichtigt.

## Neu in 2.9.2

Beim Wechsel des Brennerstatus blendet die Statuskarte in etwa 0,9 Sekunden zwischen Türkis und Orange über. Die Animation bleibt bei laufenden Messwertaktualisierungen erhalten. Bei aktivierter Systemeinstellung zur Reduzierung von Animationen wechselt die Farbe direkt.

## Neu in 2.9.1

Die große Statuskarte in der Übersicht zeigt bei aktivem Brenner einen orangefarbenen Hintergrund mit warmen Akzenten. Im Leerlauf, bei unbekanntem Brennerstatus oder getrennter Optolink-Verbindung bleibt die Karte türkis.

## Neu in 2.9.0

Die Seite „Anlage“ zeigt statt des Funktionsschemas eine Geräteabbildung mit den bisherigen Live-Messwerten und Verläufen. Die Regelungskennung wird automatisch ausgewertet (z. B. `0x20CB / VScotHO1`). Sie identifiziert oft nur die Reglerfamilie, nicht das exakte Heizgerät. Bei unsicherer Zuordnung kann das Gerätebild im Cockpit manuell gewählt werden; diese Wahl bleibt lokal im jeweiligen Browser gespeichert. Die drei eingebetteten Geräteabbildungen sind KI-generierte Beispiele für Wandgerät, Kompaktgerät und Standkessel, keine Herstellerfotos. Es werden keine Bilder aus dem Internet nachgeladen.

## Neu in 2.8.0

Klick auf die Mitte oder den Kopf eines Thermostats öffnet die große, bedienbare Detailansicht mit Temperaturverlauf. Der Ring und die Plus-/Minus-Tasten funktionieren weiterhin unmittelbar. Die 24-Stunden-Ansicht zeigt aufgezeichnete Ist- und Sollwerte, soweit vorhanden. 7 und 30 Tage verwenden ausschließlich stündliche Langzeitstatistiken der zugeordneten Isttemperatur-Sensoren. Komfort- und Absenkthermostate haben einen Sollwertverlauf in der 24-Stunden-Ansicht. Fehlende Verlaufsdaten werden nicht ergänzt.

## Neu in 2.7.0

Im Wochenprogramm lassen sich Zeitbereiche im Einzeichnungsmodus über mehrere Tageszeilen hinweg horizontal, vertikal und diagonal markieren. Das gilt für Heizung, Warmwasser und Zirkulation. Auf Touchscreens dazu „Mehrere Tage zeichnen (Touch)“ aktivieren. Außerhalb der Zeitbalken kann weiterhin normal gescrollt werden. Die Vorschau wird erst beim Loslassen zum Entwurf; übertragen wird erst über „Alle Änderungen speichern“. Bei einem nicht bearbeitbaren Tag oder mehr als vier Zeitfenstern pro Tag wird die gesamte Auswahl abgelehnt.

## Korrektur in 2.6.1

Diese Version stellt den Funktionsumfang von 2.5.1 wieder her. Der in 2.6.0 versehentlich hinzugefügte separate Wochenprogramm-Seitenleisten-Eintrag entfällt. Die Zeitpläne im ursprünglichen Cockpit bleiben erhalten. Nach dem Update Home Assistant vollständig neu starten.

## Was wurde in 1.1.1 korrigiert?

Die Integration deklariert jetzt explizit ihre Home-Assistant-Abhängigkeiten `http`, `frontend` und `panel_custom`. Diese werden vor dem Registrieren der eigenen Seitenleiste geladen.

## Angezeigte Daten

- Außen-, Kessel-, Vorlauf-, Raum- und Warmwassertemperatur
- Brennerleistung, Brennerstatus, Starts und Betriebsstunden
- Heizstatus und Störungsmeldung
- Pumpendrehzahl, Speicherlade- und Zirkulationspumpenstatus
- Heizkurven-Neigung und -Niveau
- Raum- und Warmwasser-Solltemperatur

## Steuerung

- Sparbetrieb und Partybetrieb werden über die vorhandenen Home-Assistant-Switches geschaltet.
- Raum- und Warmwasser-Solltemperatur lassen sich mit Plus/Minus in 0,5-°C-Schritten anpassen.
- Pumpen-Binärsensoren werden nur als Status angezeigt.

## Entity-IDs prüfen

Die Standard-Entity-IDs sind Beispiele und können von deinen tatsächlichen Home-Assistant-IDs abweichen. Fehlende Werte erscheinen als „—“ bzw. „Entität nicht gefunden“. Die Zuordnung steht in `custom_components/vitodens_cockpit/www/vitodens-panel.js` in der Methode `_ids()`.

## Fehlerdiagnose

Wenn die Seite weiterhin leer bleibt, bitte die Protokolle unter Einstellungen → System → Protokolle nach `vitodens_cockpit`, `panel_custom` oder JavaScript-Fehlern prüfen. Auch die Browser-Konsole (F12) zeigt, ob `vitodens-panel.js` geladen wird.

Die Integration ersetzt keine Viessmann-Sicherheits- oder Kesselregelung.
