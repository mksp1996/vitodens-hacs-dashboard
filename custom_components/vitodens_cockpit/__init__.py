"""Vitodens Cockpit Home Assistant integration."""
from __future__ import annotations

from pathlib import Path
import logging

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import DOMAIN, PANEL_ICON, PANEL_TITLE, PANEL_URL_PATH

_LOGGER = logging.getLogger(__name__)
PLATFORMS: list[str] = []
MODULE_URL = f"{PANEL_URL_PATH}/vitodens-panel.js?v=2.16.0"


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Set up the integration."""
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Vitodens Cockpit and add its sidebar panel."""
    if hass.data.get(DOMAIN, {}).get("panel_registered"):
        return True

    frontend_dir = Path(__file__).parent / "www"
    panel_file = frontend_dir / "vitodens-panel.js"
    if not panel_file.is_file():
        _LOGGER.error("Vitodens Cockpit panel file missing: %s", panel_file)
        return False

    data = hass.data.setdefault(DOMAIN, {})
    if not data.get("static_registered"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(PANEL_URL_PATH, str(frontend_dir), cache_headers=False)]
        )
        data["static_registered"] = True

    await panel_custom.async_register_panel(
        hass,
        webcomponent_name="vitodens-cockpit-panel",
        frontend_url_path=DOMAIN,
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        module_url=MODULE_URL,
        embed_iframe=False,
        require_admin=False,
        config={},
    )

    frontend.add_extra_js_url(hass, MODULE_URL)
    hass.data.setdefault(DOMAIN, {})["panel_registered"] = True
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    _LOGGER.info("Vitodens Cockpit sidebar panel registered")
    return True


async def _async_update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Reload after options change."""
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the sidebar panel."""
    frontend.async_remove_panel(hass, DOMAIN)
    frontend.remove_extra_js_url(hass, MODULE_URL)
    hass.data.get(DOMAIN, {}).pop("panel_registered", None)
    return True





