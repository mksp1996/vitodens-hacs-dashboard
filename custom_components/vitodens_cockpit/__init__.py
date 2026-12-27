"""Vitodens Cockpit Home Assistant integration."""
from __future__ import annotations

from pathlib import Path
import logging

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN, PANEL_ICON, PANEL_TITLE, PANEL_URL_PATH, WEEK_PANEL_PATH

_LOGGER = logging.getLogger(__name__)
PLATFORMS: list[str] = []


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Set up the integration."""
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Vitodens Cockpit and add its sidebar panels."""
    data = hass.data.setdefault(DOMAIN, {})
    if data.get("panel_registered"):
        return True

    frontend_dir = Path(__file__).parent / "www"
    panel_file = frontend_dir / "vitodens-panel.js"
    if not panel_file.is_file():
        _LOGGER.error("Vitodens Cockpit panel file missing: %s", panel_file)
        return False

    if not data.get("static_registered"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(PANEL_URL_PATH, str(frontend_dir), cache_headers=False)]
        )
        data["static_registered"] = True

    module_url = f"{PANEL_URL_PATH}/vitodens-panel.js?v=2.6.0"
    registered = []
    try:
        for component, url, title, icon in (
            ("vitodens-cockpit-panel", DOMAIN, PANEL_TITLE, PANEL_ICON),
            ("vitodens-week-panel", WEEK_PANEL_PATH, "Vitodens Wochenprogramm", "mdi:calendar-clock"),
        ):
            await panel_custom.async_register_panel(
                hass,
                webcomponent_name=component,
                frontend_url_path=url,
                sidebar_title=title,
                sidebar_icon=icon,
                module_url=module_url,
                embed_iframe=False,
                require_admin=False,
                config={},
            )
            registered.append(url)
    except Exception:
        for url in reversed(registered):
            frontend.async_remove_panel(hass, url)
        _LOGGER.exception("Vitodens Cockpit panels could not be registered")
        return False

    data["panel_registered"] = True
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    _LOGGER.info("Vitodens Cockpit sidebar panels registered")
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload after options change."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the sidebar panels."""
    if hass.data.get(DOMAIN, {}).get("panel_registered"):
        frontend.async_remove_panel(hass, WEEK_PANEL_PATH)
        frontend.async_remove_panel(hass, DOMAIN)
    hass.data.get(DOMAIN, {}).pop("panel_registered", None)
    return True
