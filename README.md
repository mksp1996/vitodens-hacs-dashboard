# Vitodens Cockpit – Home Assistant Integration

**Version 1.1.0** · HACS Integration · eigener Sidebar-Eintrag

Das Vitodens Cockpit ist jetzt eine vollständige Home-Assistant-Integration mit eigener Cockpit-Seite in der Seitenleiste. Es ist keine Lovelace-Custom-Card und muss nicht als Dashboard-Ressource eingebunden werden.

Das Design orientiert sich am FRITZ!Box-Cockpit: hellgrauer Hintergrund, weiße abgerundete Kacheln, dezente Schatten sowie blaue, violette, türkise und orangefarbene Statusakzente.

## Installation über HACS

1. HACS → Integrationen → ⋮ → Benutzerdefinierte Repositories.
2. Repository-URL eintragen: `https://github.com/mksp1996/vitodens-hacs-dashboard`
3. Kategorie **Integration** auswählen und hinzufügen.
4. In HACS nach **Vitodens Cockpit** suchen und herunterladen.
5. Home Assistant vollständig neu starten.
6. Einstellungen → Geräte & Dienste → Integration hinzufügen → **Vitodens Cockpit**.
7. Danach erscheint **Vitodens Cockpit** als eigener Eintrag in der linken Seitenleiste.

## Manuelle Installation

Den Ordner `custom_components/vitodens_cockpit` nach `<config>/custom_components/vitodens_cockpit` kopieren und Home Assistant neu starten.

## Angezeigte Daten

- Außen-, Kessel-, Vorlauf-, Raum- und Warmwassertemperatur
- Brennerleistung, Brennerstatus, Starts und Betriebsstunden
- Heizstatus und Störungsmeldung
- Pumpendrehzahl, Speicherlade- und Zirkulationspumpenstatus
- Heizkurven-Neigung und -Niveau
- Raum- und Warmwasser-Solltemperatur

## Steuerung

- Sparbetrieb und Partybetrieb werden über die vorhandenen Home-Assistant-Switches geschaltet.
- Raum- und Warmwasser-Solltemperatur lassen sich mit den Plus-/Minus-Tasten in 0,5-°C-Schritten anpassen.
- Pumpen sind in der gelieferten ESPHome-Konfiguration Binärsensoren und werden deshalb nur als Status angezeigt; sie werden nicht geschaltet.

## Entity-IDs prüfen

Die Standard-Entity-IDs sind aus der bereitgestellten ESPHome-Konfiguration abgeleitet. Home Assistant kann IDs automatisch anders bilden, insbesondere bei Umlauten, Leerzeichen oder bereits vorhandenen Entitäten. Falls Werte als „—“ oder „Entität nicht gefunden“ erscheinen, die IDs in `custom_components/vitodens_cockpit/www/vitodens-panel.js` in der Methode `_ids()` an die tatsächlichen Entity-IDs anpassen und die Integration neu starten.

## Wichtiger Hinweis

Die Integration zeigt vorhandene Home-Assistant-Entitäten an und steuert nur die genannten Switch- und Climate-Entitäten. Sie ersetzt keine Viessmann-Sicherheits- oder Kesselregelung. Heizungsparameter und Betriebsarten nur über die dafür vorgesehenen, verifizierten Home-Assistant-/Viessmann-Steuerungen ändern.

## Fehlerbehebung

- **Sidebar-Eintrag fehlt:** Prüfen, ob Integration unter Geräte & Dienste eingerichtet wurde; Home Assistant neu starten.
- **Panel bleibt leer:** Browser hart neu laden (Strg+F5) und Protokolle nach `vitodens_cockpit` durchsuchen.
- **Einzelne Werte fehlen:** Entity-IDs unter Entwicklerwerkzeuge → Zustände prüfen und mit `_ids()` abgleichen.
