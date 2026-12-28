# Vitodens Cockpit – Home Assistant Integration

**Version 2.9.4** · HACS Integration · eigener Sidebar-Eintrag

Das Vitodens Cockpit ist eine Home-Assistant-Integration mit eigener Cockpit-Seite in der Seitenleiste. Es ist keine Lovelace-Custom-Card und benötigt keine manuelle Dashboard-Ressource.

## Installation / Update

1. HACS → Integrationen → Vitodens Cockpit → Update auf **2.9.4**.
2. Home Assistant vollständig neu starten.
3. Falls das Panel weiterhin leer bleibt: Browser hart neu laden (Strg+F5) bzw. App vollständig schließen und erneut öffnen.
4. Einstellungen → Geräte & Dienste → Vitodens Cockpit prüfen, ob die Integration geladen ist.

Bei einer Neuinstallation: HACS → Integrationen → ⋮ → Benutzerdefinierte Repositories. URL `https://github.com/mksp1996/vitodens-hacs-dashboard`, Kategorie **Integration**.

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
