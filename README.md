# Vitodens Cockpit – HACS Lovelace Card

Ein eigenständiges Home-Assistant-Dashboard im hellen FRITZ!Box-Cockpit-Stil für Viessmann Vitodens mit ESP32/ESPHome und der `vitohome`-Komponente.

## Funktionen

- Vier farbige Statuskacheln mit Live-Werten und lokalen Mini-Verläufen
- Heizungsstatus, Brennerstatus und Störungsmeldung
- Raum-, Kessel-, Vorlauf- und Warmwassertemperaturen
- Brennerstarts, Betriebsstunden und Pumpendrehzahl
- Schnellschalter für Spar- und Partybetrieb sowie Pumpenstatus
- Responsive Darstellung für Desktop, Tablet und Smartphone
- Entitäten über YAML konfigurierbar

> Die Mini-Verläufe sammeln Werte seit dem Öffnen der Karte im Browser. Für Langzeitverläufe bitte zusätzlich die Home-Assistant-Verlaufskarte oder Recorder-Statistiken verwenden.

## Installation über HACS

1. HACS → Frontend → ⋮ → Benutzerdefinierte Repositories.
2. Repository-URL eintragen und Kategorie **Dashboard** wählen.
3. Integration herunterladen.
4. Home Assistant neu laden bzw. Browser-Cache aktualisieren.
5. Als Lovelace-Ressource muss die JS-Datei verfügbar sein. HACS registriert sie üblicherweise automatisch; falls nicht, Ressource `/hacsfiles/vitodens-hacs-dashboard/vitodens-cockpit-card.js` als JavaScript-Modul hinzufügen.

## Lovelace-Beispiel

```yaml
type: custom:vitodens-cockpit-card
title: VITODENS COCKPIT

outside_temp: sensor.aussentemperatur
boiler_temp: sensor.kesseltemperatur
burner_power: sensor.brennerleistung
flow_temp: sensor.vorlauftemperatur
room_temp: sensor.ist_raumtemperatur
room_climate: climate.raumthermostat
dhw_temp: sensor.warmwasserspeicher_temperatur
dhw_climate: climate.warmwasserthermostat
status_entity: sensor.heizstatus
burner: binary_sensor.brennerstatus
fault: binary_sensor.heizungsstorung
pump_speed: sensor.pumpendrehzahl
starts: sensor.brennerstarts
runtime: sensor.brenner_betriebsstunden
heating_mode: select.heizungsbetriebsart
eco_switch: switch.sparbetrieb
party_switch: switch.partybetrieb
heating_curve_slope: number.heizkurve_neigung_einstellen
heating_curve_level: number.heizkurve_niveau_einstellen
dhw_pump: binary_sensor.ww_speicherladepumpe
circulation_pump: binary_sensor.zirkulationspumpe
```

## Entity IDs prüfen

Die ESPHome-Namen aus einer YAML-Datei werden in Home Assistant normalerweise in Entity-IDs umgewandelt. Die tatsächlichen IDs können je nach Gerät, Namensänderungen und bereits vorhandenen Entitäten abweichen. Vor der Nutzung alle IDs unter **Einstellungen → Geräte & Dienste → Entitäten** prüfen und bei Bedarf in der Kartenkonfiguration anpassen.

## Hinweise zur Steuerung und Sicherheit

- Diese Karte liest Zustände aus Home Assistant und schaltet die konfigurierten `switch`-Entitäten.
- Die Klima-Sollwerte werden in dieser Version angezeigt; die Sollwertänderung erfolgt über die native Home-Assistant-Klimasteuerung.
- Die Betriebsart `select` wird in dieser Version angezeigt bzw. für spätere Erweiterung vorbereitet, aber nicht direkt geschaltet.
- Pumpen-Binärsensoren sind Statusanzeigen. Sie werden nicht geschaltet.
- Keine Sicherheits-, Brenner- oder Kesselregelung wird durch diese Karte ersetzt. Änderungen an Heizungsparametern nur über die dafür vorgesehene Viessmann-Regelung bzw. verifizierte ESPHome-Register vornehmen.

## Entwicklung

```bash
npm run check
```

## Lizenz

MIT
