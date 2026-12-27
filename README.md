# Vitodens Cockpit – Home Assistant Integration

**Version 2.6.0** · HACS Integration · zwei feste Sidebar-Einträge

Das Vitodens Cockpit ist eine Home-Assistant-Integration mit eigener Cockpit-Seite und einer separaten Wochenprogramm-Seite in der Seitenleiste. Es ist keine Lovelace-Custom-Card und benötigt keine manuelle Dashboard-Ressource.

## Installation / Update

1. HACS → Integrationen → Vitodens Cockpit → Update auf **2.6.0**.
2. Home Assistant vollständig neu starten.
3. Falls das Panel weiterhin leer bleibt: Browser hart neu laden (Strg+F5) bzw. App vollständig schließen und erneut öffnen.
4. Einstellungen → Geräte & Dienste → Vitodens Cockpit prüfen, ob die Integration geladen ist.

Bei einer Neuinstallation: HACS → Integrationen → ⋮ → Benutzerdefinierte Repositories. URL `https://github.com/mksp1996/vitodens-hacs-dashboard`, Kategorie **Integration**.

## Festes Dashboard „Vitodens Wochenprogramm“ (2.6.0)

Nach dem Neustart erscheint **Vitodens Wochenprogramm** zusätzlich zum vorhandenen **Vitodens Cockpit** in der Home-Assistant-Seitenleiste. Das Wochenprogramm öffnet direkt unter `/vitodens-wochenprogramm`, ohne Lovelace-YAML oder manuelles Anlegen eines Dashboards.

- Heizung, Warmwasser und Zirkulation in getrennten Reitern.
- Sieben Tageszeilen auf einer 24-Stunden-Achse, mit aktuellem Zeitmarker und aktivem Zeitfenster laut Plan.
- Zeitfenster zeichnen, löschen, verschieben und an den Kanten in 10-Minuten-Schritten ändern; alternativ genaue Uhrzeiten eingeben und Tage kopieren.
- Änderungen bleiben bis zum Speichern Entwürfe. Der Editor meldet erst nach passender Rücklesung der vorhandenen ESPHome-Textentität eine Bestätigung.
- Helles Design und Dark Mode automatisch passend zum aktiven Home-Assistant-Theme, skalierbar für Mobilgeräte.
- Das bestehende Cockpit und dessen Zeitpläne bleiben erhalten. Nicht gespeicherte Entwürfe sind pro geöffneter Ansicht lokal und werden nicht zwischen Ansichten übertragen.

Die Seite nutzt dieselben Zeitplan-Entitäten wie der vorhandene Editor. Fehlende oder nicht verfügbare Entitäten werden angezeigt und nicht beschrieben.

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
