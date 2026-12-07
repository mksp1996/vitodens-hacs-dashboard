"""Config flow for Vitodens Cockpit."""
from __future__ import annotations

import voluptuous as vol

from homeassistant import config_entries
from homeassistant.core import callback

from .const import DOMAIN


class VitodensCockpitConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Vitodens Cockpit."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        """Install the panel."""
        if self._async_current_entries():
            return self.async_abort(reason="already_configured")

        if user_input is not None:
            return self.async_create_entry(title="Vitodens Cockpit", data={})

        return self.async_show_form(step_id="user", data_schema=vol.Schema({}))

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return VitodensCockpitOptionsFlow()


class VitodensCockpitOptionsFlow(config_entries.OptionsFlow):
    """Options flow reserved for future entity mapping settings."""

    async def async_step_init(self, user_input=None):
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)
        return self.async_show_form(step_id="init", data_schema=vol.Schema({}))
