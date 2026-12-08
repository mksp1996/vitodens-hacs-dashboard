class VitodensCockpitPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._history = {};
    this._last = {};
    this._historyCache = new Map();
    this._scheduleDraft = {};
    this._schedulePending = {};
    this._scheduleStatus = {};
    this._scheduleType = "heating";
    this._activePage = "overview";
  }

  set hass(hass) {
    this._hass = hass;
    this._remember();
    Object.entries(this._schedulePending || {}).forEach(([id, pending]) => {
      const actual = hass.states[id] && hass.states[id].state;
      if (actual && actual.trim().replace(/\s+/g, " ") === pending.value) {
        delete this._schedulePending[id];
        delete this._scheduleDraft[id];
        this._scheduleStatus[id] = "Gespeichert und zurückgelesen";
      }
    });
    const active = this.shadowRoot && this.shadowRoot.activeElement;
    if (active && active.matches && active.matches("[data-schedule-input]")) return;
    this._render();
  }

  set narrow(value) {
    this._narrow = value;
    this._render();
  }

  _isDark() {
    const themes = this._hass && this._hass.themes;
    if (themes && typeof themes.darkMode === "boolean") return themes.darkMode;
    return typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false;
  }

  _ids() {
    return {
      status: "sensor.heizstatus",
      outside: "sensor.aussentemperatur",
      boiler: "sensor.kesseltemperatur",
      power: "sensor.brennerleistung",
      room: "sensor.ist_raumtemperatur",
      roomClimate: "climate.raumthermostat",
      flow: "sensor.vorlauftemperatur",
      dhw: "sensor.warmwasserspeicher_temperatur",
      dhwOutlet: "sensor.ww_austrittstemperatur",
      dhwStatus: "sensor.warmwasserbereitung",
      dhwClimate: "climate.warmwasserthermostat",
      burner: "binary_sensor.brennerstatus",
      fault: "binary_sensor.heizungsstorung",
      pump: "sensor.pumpendrehzahl",
      starts: "sensor.brennerstarts",
      runtime: "sensor.brenner_betriebsstunden",
      eco: "switch.sparbetrieb",
      party: "switch.partybetrieb",
      slope: "number.heizkurve_neigung_einstellen",
      level: "number.heizkurve_niveau_einstellen",
      dhwPump: "binary_sensor.ww_speicherladepumpe",
      circulation: "binary_sensor.zirkulationspumpe"
    };
  }

  _scheduleDefinitions() {
    return {
      heating: {label:"Heizung", prefix:"Heizzeiten", ids:["text.vitodens_lokal_heizzeiten_montag","text.vitodens_lokal_heizzeiten_dienstag","text.vitodens_lokal_heizzeiten_mittwoch","text.vitodens_lokal_heizzeiten_donnerstag","text.vitodens_lokal_heizzeiten_freitag","text.vitodens_lokal_heizzeiten_samstag","text.vitodens_lokal_heizzeiten_sonntag"]},
      hotwater: {label:"Warmwasser", prefix:"Warmwasserzeiten", ids:["text.warmwasserzeiten_montag","text.warmwasserzeiten_dienstag","text.warmwasserzeiten_mittwoch","text.warmwasserzeiten_donnerstag","text.warmwasserzeiten_freitag","text.warmwasserzeiten_samstag","text.warmwasserzeiten_sonntag"]},
      circulation: {label:"Zirkulation", prefix:"Warmwasserzirkulation", ids:["text.warmwasserzirkulation_montag","text.warmwasserzirkulation_dienstag","text.warmwasserzirkulation_mittwoch","text.warmwasserzirkulation_donnerstag","text.warmwasserzirkulation_freitag","text.warmwasserzirkulation_samstag","text.warmwasserzirkulation_sonntag"]}
    };
  }

  _scheduleEntity(type, index) {
    const states = this._hass && this._hass.states || {};
    const def = this._scheduleDefinitions()[type];
    if (!def) return undefined;
    // Prefer the exact entity IDs from the user's ESPHome/Home Assistant setup.
    const configuredId = def.ids && def.ids[index];
    if (configuredId && Object.prototype.hasOwnProperty.call(states, configuredId)) return configuredId;
    const day = ["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"][index];
    const expected = this._normalize(def.prefix + " " + day);
    const expectedId = expected.replace(/\s+/g, "_");
    const entries = Object.entries(states);
    // ESPHome's YAML labels are the source of truth. Match the complete label
    // at the end of the HA friendly name or entity_id, allowing device prefixes.
    const exact = entries.filter(([id, entity]) => {
      const friendly = this._normalize(entity.attributes && entity.attributes.friendly_name || "");
      const normalizedId = this._normalize(id).replace(/\s+/g, "_");
      return friendly === expected || friendly.endsWith(" " + expected) || normalizedId.endsWith("." + expectedId) || normalizedId.endsWith("_" + expectedId);
    });
    if (exact.length === 1) return exact[0][0];
    if (exact.length > 1) {
      const textEntities = exact.filter(([id]) => id.startsWith("text."));
      if (textEntities.length === 1) return textEntities[0][0];
      return undefined;
    }
    // Fallback: accept the exact YAML phrase anywhere in the friendly name/ID,
    // but only if it resolves to one entity.
    const loose = entries.filter(([id, entity]) => {
      const haystack = this._normalize(id + " " + (entity.attributes && entity.attributes.friendly_name || ""));
      return haystack.includes(expected);
    });
    if (loose.length === 1) return loose[0][0];
    const textLoose = loose.filter(([id]) => id.startsWith("text."));
    return textLoose.length === 1 ? textLoose[0][0] : undefined;
  }
  _scheduleValue(type, index) {
    const id = this._scheduleEntity(type, index);
    const entity = id && this._hass.states[id];
    const value = entity && entity.state && !["unknown","unavailable"].includes(entity.state) ? entity.state : "";
    return this._scheduleDraft[id] !== undefined ? this._scheduleDraft[id] : value;
  }

  _validSchedule(value) {
    const slots = String(value || "").trim().split(/\s+/).filter(Boolean);
    if (!slots.length) return false;
    return slots.every(slot => {
      const m = slot.match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/);
      if (!m) return false;
      const sh = Number(m[1]), sm = Number(m[2]), eh = Number(m[3]), em = Number(m[4]);
      return sh < 24 && eh < 24 && sm < 60 && em < 60 && (sh * 60 + sm) < (eh * 60 + em);
    });
  }

  _scheduleCard() {
    const days = ["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"];
    const types = this._scheduleDefinitions();
    const selected = this._scheduleType;
    const tabs = Object.entries(types).map(([key,item]) => '<button class="schedule-tab ' + (selected === key ? "selected" : "") + '" data-schedule-type="' + key + '">' + item.label + '</button>').join("");
    const rows = days.map((day,index) => {
      const id = this._scheduleEntity(selected,index);
      const entity = id && this._hass.states[id];
      const raw = this._scheduleDraft[id] !== undefined ? this._scheduleDraft[id] : (entity && entity.state && !["unknown","unavailable"].includes(entity.state) ? entity.state : "");
      const valid = !!id && this._validSchedule(raw);
      const status = id && this._scheduleStatus[id] || "";
      const safe = String(raw).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
      return '<div class="schedule-row"><div class="schedule-day"><strong>' + day + '</strong><small>' + (id ? (entity.state || "Kein Wert") : "Entität nicht gefunden") + '</small></div><label class="schedule-text-field"><span>Zeitfenster (mehrere mit Leerzeichen trennen)</span><input type="text" data-schedule-input="' + (id || "") + '" value="' + safe + '" placeholder="06:30-13:30 21:00-23:30" autocomplete="off" ' + (id ? "" : "disabled") + '></label><button class="schedule-save" data-schedule-save="' + (id || "") + '" ' + (valid && !this._schedulePending[id] ? "" : "disabled") + '>Speichern</button><small class="schedule-status">' + status + '</small></div>';
    }).join("");
    return '<section class="panel schedule-panel" id="schedules"><div class="schedule-heading"><div><div class="heading">WOCHENZEITPLÄNE</div><div class="schedule-description">Zeitfenster direkt in den ESPHome-Text-Entitäten bearbeiten</div></div></div><div class="schedule-tabs">' + tabs + '</div><div class="schedule-rows">' + rows + '</div><div class="schedule-note">Format: HH:MM-HH:MM. Mehrere Zeitfenster durch Leerzeichen trennen, z. B. 06:30-13:30 21:00-23:30. Speichern wird erst nach Rückmeldung der Entität bestätigt.</div></section>';
  }

  _entityDomains() {
    return {
      status:["sensor"], outside:["sensor"], boiler:["sensor"], power:["sensor"],
      room:["sensor"], roomClimate:["climate"], flow:["sensor"], dhw:["sensor"], dhwOutlet:["sensor"], dhwStatus:["sensor"],
      dhwClimate:["climate"], burner:["binary_sensor"], fault:["binary_sensor","sensor"],
      pump:["sensor"], starts:["sensor"], runtime:["sensor"], eco:["switch","input_boolean"],
      party:["switch","input_boolean"], slope:["number","sensor"], level:["number","sensor"],
      dhwPump:["binary_sensor","switch"], circulation:["binary_sensor","switch"]
    };
  }

  _entityAliases() {
    return {
      status:["heizstatus","heating status","betriebsart heizung"],
      outside:["aussentemperatur","outdoor temperature","outside temperature","aussen temperatur"],
      boiler:["kesseltemperatur","boiler temperature","kessel temp"],
      power:["brennerleistung","burner power","modulation","brenner modulation"],
      room:["raumtemperatur ist","ist raumtemperatur","room temperature","temperatur wohnraum"],
      roomClimate:["raumthermostat","room thermostat","heizthermostat"],
      flow:["vorlauftemperatur","flow temperature","heizkreis vorlauf"],
      dhw:["warmwasserspeicher temperatur","speichertemperatur","warmwasser temperatur","dhw temperature"],
      dhwOutlet:["ww austrittstemperatur","warmwasser austrittstemperatur","dhw outlet temperature"],
      dhwStatus:["warmwasserbereitung","warmwasser ladestatus","warmwasser status"],
      dhwClimate:["warmwasserthermostat","warmwasser soll","dhw thermostat"],
      burner:["brennerstatus","brenner status","burner status","brenner aktiv"],
      fault:["heizungsstorung","heizungsstorung","heizung storung","heating fault","fehler heizung"],
      pump:["pumpendrehzahl","pump speed","umwalzpumpe drehzahl"],
      starts:["brennerstarts","brenner starts","burner starts"],
      runtime:["brennerbetriebsstunden","brenner betriebsstunden","burner hours","burner runtime"],
      eco:["sparbetrieb","eco mode","reduzierter betrieb"],
      party:["partybetrieb","party mode"],
      slope:["heizkurve neigung","heizkurvenneigung","heating curve slope"],
      level:["heizkurve niveau","heizkurvenniveau","heating curve level"],
      dhwPump:["speicherladepumpe","ww speicherladepumpe","warmwasser ladepumpe","dhw pump"],
      circulation:["zirkulationspumpe","circulation pump"]
    };
  }

  _normalize(value) {
    return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
  }

  _resolvedId(key) {
    const states = this._hass && this._hass.states;
    if (!states) return this._ids()[key];
    const preferred = this._ids()[key];
    if (states[preferred]) return preferred;
    const domains = this._entityDomains()[key] || [];
    const aliases = (this._entityAliases()[key] || []).map(value => this._normalize(value));
    const matches = [];
    Object.entries(states).forEach(([entityId, entity]) => {
      if (!domains.includes(entityId.split(".")[0])) return;
      const name = entity.attributes && entity.attributes.friendly_name || "";
      const haystack = this._normalize(entityId + " " + name);
      let score = 0;
      aliases.forEach(alias => { if (alias && haystack.includes(alias)) score = Math.max(score, alias.length); });
      if (score) matches.push({entityId, score});
    });
    matches.sort((a,b) => b.score-a.score);
    if (!matches.length || (matches.length > 1 && matches[0].score === matches[1].score)) return undefined;
    return matches[0].entityId;
  }

  _entity(key) {
    const id = this._resolvedId(key);
    return id && this._hass && this._hass.states ? this._hass.states[id] : undefined;
  }

  _state(key, fallback = "—") {
    const entity = this._entity(key);
    if (!entity || entity.state === "unknown" || entity.state === "unavailable") return fallback;
    return entity.state;
  }

  _unit(key, fallback = "") {
    return (this._entity(key) && this._entity(key).attributes.unit_of_measurement) || fallback;
  }

  _number(key, digits = 1) {
    const raw = this._state(key, "");
    if (raw === "" || raw === "unknown" || raw === "unavailable") return "—";
    const n = Number(raw);
    return Number.isFinite(n) ? n.toLocaleString("de-DE", {minimumFractionDigits: digits, maximumFractionDigits: digits}) : "—";
  }

  _remember() {
    ["outside", "boiler", "power", "room", "flow", "dhw"].forEach((key) => {
      const raw = this._state(key, "");
      if (raw === "" || raw === "unknown" || raw === "unavailable") return;
      const n = Number(raw);
      if (!Number.isFinite(n) || this._last[key] === n) return;
      this._history[key] = this._history[key] || [];
      this._history[key].push({value:n, at:Date.now()});
      if (this._history[key].length > 180) this._history[key].shift();
      this._last[key] = n;
    });
  }

  async _openHistory(key, title, color, range = "24h") {
    const active = {key, title, color, range, data:[], loading:true, error:""};
    this._activeHistory = active;
    this._renderHistoryModal();
    await this._loadHistory(active);
  }

  async _loadHistory(active) {
    const entityId = this._resolvedId(active.key);
    if (!entityId) {
      active.loading = false;
      active.error = "Für diesen Messwert wurde keine Entität gefunden.";
      this._renderHistoryModal();
      return;
    }
    const cacheKey = entityId + ":" + active.range;
    const cached = this._historyCache.get(cacheKey);
    if (cached && Date.now() - cached.savedAt < 60000) {
      active.data = cached.data;
      active.loading = false;
      active.error = "";
      this._renderHistoryModal();
      return;
    }
    const now = new Date();
    const hours = active.range === "7d" ? 24 * 7 : active.range === "30d" ? 24 * 30 : 24;
    const start = new Date(now.getTime() - hours * 60 * 60 * 1000);
    const path = "history/period/" + encodeURIComponent(start.toISOString()) +
      "?filter_entity_id=" + encodeURIComponent(entityId) +
      "&end_time=" + encodeURIComponent(now.toISOString()) +
      "&minimal_response&no_attributes";
    active.loading = true;
    active.error = "";
    this._renderHistoryModal();
    try {
      const result = await this._hass.callApi("GET", path);
      if (this._activeHistory !== active) return;
      const states = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : [];
      let historyData = states.map(item => ({
        value:Number(item.state),
        at:new Date(item.last_changed || item.last_updated).getTime()
      })).filter(item => Number.isFinite(item.value) && Number.isFinite(item.at));
      // Keep the chart responsive and the cached payload compact on long ranges.
      if (historyData.length > 300) {
        const step = (historyData.length - 1) / 299;
        historyData = Array.from({length:300}, (_, index) => historyData[Math.round(index * step)]);
      }
      active.data = historyData;
      this._historyCache.set(cacheKey, {data:historyData, savedAt:Date.now()});
      active.loading = false;
      if (!active.data.length) active.error = "Home Assistant hat für diesen Zeitraum keine numerischen Verlaufsdaten geliefert.";
    } catch (error) {
      if (this._activeHistory !== active) return;
      active.loading = false;
      active.error = "Der Sensorverlauf konnte nicht geladen werden. Prüfe, ob die Recorder-Integration den Sensor aufzeichnet.";
      console.error("Vitodens Cockpit: Fehler beim Laden des Sensorverlaufs", error);
    }
    this._renderHistoryModal();
  }

  _renderHistoryModal() {
    if (!this._activeHistory || !this.shadowRoot) return;
    const active = this._activeHistory;
    const {key, title, color, range} = active;
    const entity = this._entity(key);
    const data = active.data || [];
    const values = data.map(point => point.value);
    const current = values.length ? values[values.length - 1] : Number(this._state(key, "NaN"));
    const unit = this._unit(key, key === "power" ? "%" : "°C");
    const fmt = value => Number(value).toLocaleString("de-DE", {maximumFractionDigits:1});
    const min = values.length ? Math.min(...values) : current;
    const max = values.length ? Math.max(...values) : current;
    const span = (max - min) || Math.max(Math.abs(max) * 0.05, 1);
    const poly = data.map((point,index) => {
      const x = data.length < 2 ? 50 : index / (data.length - 1) * 100;
      const y = 90 - ((point.value - min) / span) * 75;
      return x + "," + y;
    }).join(" ");
    const backdrop = document.createElement("div");
    backdrop.className = "history-backdrop" + (this._isDark() ? " dark" : "");
    const chart = active.loading
      ? '<div class="history-empty">Lade Sensorverlauf aus Home Assistant …</div>'
      : active.error
        ? '<div class="history-empty">' + active.error + '</div>'
        : data.length > 1
          ? '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="0" y1="90" x2="100" y2="90"/><polyline points="' + poly + '"/></svg>'
          : '<div class="history-empty">Zu wenige Messpunkte für ein Diagramm.</div>';
    backdrop.innerHTML = '<section class="history-dialog" role="dialog" aria-modal="true"><header class="history-head"><div><div class="history-kicker">HOME ASSISTANT · RECORDER</div><h2>' + title + '</h2><div class="history-sub">' + (entity ? (entity.attributes.friendly_name || this._resolvedId(key)) : "Entität nicht verfügbar") + '</div></div><button class="history-close" aria-label="Schließen">×</button></header><div class="history-range"><button data-range="24h" class="' + (range === "24h" ? "selected" : "") + '">24 Stunden</button><button data-range="7d" class="' + (range === "7d" ? "selected" : "") + '">7 Tage</button><button data-range="30d" class="' + (range === "30d" ? "selected" : "") + '">30 Tage</button></div><div class="history-current"><strong>' + (Number.isFinite(current) ? fmt(current) : "—") + ' <small>' + unit + '</small></strong><span>' + (active.loading ? "Verlauf wird geladen …" : data.length + " gespeicherte Messpunkte") + '</span></div><div class="history-chart" style="--history-accent:' + color + '">' + chart + '</div><div class="history-stats"><div><span>MINIMUM</span><strong>' + (values.length ? fmt(min) + " " + unit : "—") + '</strong></div><div><span>MAXIMUM</span><strong>' + (values.length ? fmt(max) + " " + unit : "—") + '</strong></div><div><span>MESSPUNKTE</span><strong>' + data.length + '</strong></div></div><footer class="history-foot">Historische Messwerte aus Home Assistant Recorder · Zeiträume werden direkt aus der Sensorhistorie geladen</footer></section>';
    const close = () => {
      this._activeHistory = null;
      backdrop.remove();
    };
    backdrop.addEventListener("click", event => { if (event.target === backdrop) close(); });
    backdrop.querySelector(".history-close").addEventListener("click", close);
    backdrop.querySelectorAll("[data-range]").forEach(button => {
      button.addEventListener("click", () => {
        if (button.dataset.range === active.range) return;
        active.range = button.dataset.range;
        active.data = [];
        active.loading = true;
        this._loadHistory(active);
      });
    });
    const onKey = event => {
      if (event.key === "Escape" && this._activeHistory === active) {
        close();
        document.removeEventListener("keydown", onKey);
      }
    };
    document.addEventListener("keydown", onKey);
    this.shadowRoot.querySelectorAll(".history-backdrop").forEach(node => node.remove());
    this.shadowRoot.appendChild(backdrop);
    backdrop.querySelector(".history-close").focus();
  }
  _spark(key, color) {
    const values = this._history[key] || [];
    if (values.length < 2) return '<div class="spark"></div>';
    const low = Math.min.apply(null, values);
    const high = Math.max.apply(null, values);
    const spread = high - low || 1;
    const points = values.map((value, index) => {
      return (index / (values.length - 1) * 100) + "," + (30 - (value - low) / spread * 25);
    }).join(" ");
    return '<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none"><polyline points="' + points + '" fill="none" stroke="' + color + '" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  _tile(title, key, color, tint, unit, digits) {
    return '<article class="tile interactive" role="button" tabindex="0" data-history-key="' + key + '" data-history-title="' + title + '" data-history-color="' + color + '" style="--accent:' + color + ';--tint:' + tint + '">' +
      '<div class="tile-head"><span>' + title + '</span><b>◉</b></div>' +
      '<div class="value">' + this._number(key, digits) + '<small>' + this._unit(key, unit) + '</small></div>' +
      this._spark(key, color) + '</article>';
  }

  _mini(title, key, unit, digits) {
    return '<div class="mini interactive" role="button" tabindex="0" data-history-key="' + key + '" data-history-title="' + title + '" data-history-color="#168f8b"><label>' + title + '</label><strong>' + this._number(key, digits) + '<small>' + this._unit(key, unit) + '</small></strong></div>';
  }

  _on(key) {
    const state = this._state(key, "");
    return state === "on" || state === "true";
  }

  _switch(key, title, icon) {
    const entity = this._entity(key);
    if (!entity) return '<div class="control"><span>' + icon + ' ' + title + '</span><em>Entität nicht gefunden</em></div>';
    const active = entity.state === "on";
    return '<div class="control"><span>' + icon + ' ' + title + '</span><button data-entity="' + this._resolvedId(key) + '" class="' + (active ? "active" : "") + '">' + (active ? "Ein" : "Aus") + '</button></div>';
  }

  _binaryStatus(key, title, icon) {
    const entity = this._entity(key);
    if (!entity) return '<div class="control"><span>' + icon + ' ' + title + '</span><em>Entität nicht gefunden</em></div>';
    const active = entity.state === "on";
    return '<div class="control"><span>' + icon + ' ' + title + '</span><span class="pill ' + (active ? "" : "bad") + '">' + (active ? "Aktiv" : "Inaktiv") + '</span></div>';
  }

  _climate(key, title) {
    const entity = this._entity(key);
    if (!entity) return '<div class="control"><span>' + title + '</span><em>Entität nicht gefunden</em></div>';
    const current = entity.attributes.temperature;
    return '<div class="climate"><div><label>' + title + '</label><strong>' + (current == null ? "—" : current) + ' °C</strong></div>' +
      '<div class="climate-buttons"><button data-climate="' + this._resolvedId(key) + '" data-step="-1">−</button><button data-climate="' + this._resolvedId(key) + '" data-step="1">+</button></div></div>';
  }

  _render() {
    if (!this.shadowRoot || !this._hass) return;
    const fault = this._on("fault");
    const burner = this._on("burner");
    const status = this._state("status", "Heizstatus nicht verfügbar");
    const content = `
      <style>
        :host{display:block;color:#202936;font-family:Roboto,"Segoe UI",Arial,sans-serif}
        *{box-sizing:border-box}
        .page{background:#f3f5f8;min-height:100vh;padding:22px;max-width:1800px;margin:0 auto;color:#202936;transition:background .2s,color .2s}
        .page.dark{background:#10151e;color:#e6edf5;color-scheme:dark}
        .page.dark .sub,.page.dark .muted,.page.dark .value small,.page.dark .mini small{color:#9aa9bb}
        .page.dark .nav{color:#aab7c7}
        .page.dark .nav button{background:#25364a;color:#e7edf5}.page.dark .nav button:hover,.page.dark .nav button.active{color:#75bfff;background:#173c34;border-color:#42a5f5}
        .page.dark .tile{background:linear-gradient(145deg,#202c3b,#192331 78%);border-color:#344255;box-shadow:0 3px 10px #0005}
        .page.dark .tile-head{color:#b8c5d5}
        .page.dark .tile-head b{background:#29394b}
        .page.dark .panel{background:#1a2431;border-color:#344255;box-shadow:0 3px 10px #0003}
        .page.dark .heading{color:#b6c4d5}
        .page.dark .mini{background:#202c3b;border-color:#344255}
        .page.dark .mini label,.page.dark .climate label{color:#9aabc0}
        .page.dark .rule{background:#344255}
        .page.dark .spark{border-color:#3a4b60}
        .page.dark button{background:#263548;border-color:#40536a;color:#dce7f3}
        .page.dark button.active{background:#183c32;border-color:#28634e;color:#8ce0b4}
        .page.dark .pill{background:#183c32;color:#8ce0b4}
        .page.dark .pill.bad{background:#492b30;color:#ffaaa5}
        .page.dark .dot{background:#43bd7b;box-shadow:0 0 0 4px #244536}
        .page.dark .dot.bad{background:#f07167;box-shadow:0 0 0 4px #4a2d32}
        .page.dark .connection{background:#183c32;color:#8ce0b4}
        .page.dark em{color:#e7b66e}
        .page.dark .footer{color:#8292a7}
        .history-backdrop{position:fixed;inset:0;z-index:9999;background:#10172299;display:grid;place-items:center;padding:20px;backdrop-filter:blur(5px);color:#202936}
        .history-dialog{width:min(760px,100%);background:#fff;border:1px solid #dfe5ec;border-radius:22px;padding:24px;box-shadow:0 24px 80px #0004}
        .history-backdrop.dark{color:#e6edf5}.history-backdrop.dark .history-dialog{background:#1a2431;border-color:#344255}
        .history-head{display:flex;justify-content:space-between;align-items:flex-start;gap:15px}
        .history-kicker{font-size:10px;font-weight:700;letter-spacing:1px;color:#168f8b}
        .history-head h2{margin:5px 0;font-size:23px}.history-sub,.history-foot{font-size:12px;color:#77879a}
        .history-close{font-size:25px;line-height:1;padding:5px 11px}
        .history-range{display:flex;gap:8px;margin-top:18px}.history-range button{font-size:12px;padding:7px 12px}.history-range button.selected{background:#dceef4;border-color:#168f8b;color:#126e70}
        .history-backdrop.dark .history-range button.selected{background:#183c45;border-color:#168f8b;color:#9be2e2}
        .history-current{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:18px 0 12px}
        .history-current strong{font-size:34px;font-weight:450}.history-current small{font-size:15px;color:#77879a}
        .history-current span{font-size:12px;color:#77879a}
        .history-chart{height:240px;border:1px solid #e4eaf0;border-radius:15px;padding:14px;background:linear-gradient(180deg,#168f8b0b,transparent)}
        .history-chart svg{width:100%;height:100%;overflow:visible}.history-chart line{stroke:#d9e2eb;stroke-width:.7;stroke-dasharray:2 2}
        .history-chart polyline{fill:none;stroke:var(--history-accent,#168f8b);stroke-width:1.8;vector-effect:non-scaling-stroke;stroke-linecap:round;stroke-linejoin:round}
        .history-empty{height:100%;display:grid;place-items:center;text-align:center;color:#77879a;font-size:13px}
        .history-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}
        .history-stats div{padding:13px;border-radius:12px;background:#f4f7fa}
        .history-stats span{display:block;font-size:9px;letter-spacing:.7px;color:#77879a;margin-bottom:5px}
        .history-stats strong{font-size:16px}.history-foot{margin-top:16px}
        .history-backdrop.dark .history-sub,.history-backdrop.dark .history-foot,.history-backdrop.dark .history-current span,.history-backdrop.dark .history-current small{color:#9aa9bb}
        .history-backdrop.dark .history-chart{border-color:#344255;background:#202c3b}
        .history-backdrop.dark .history-chart line{stroke:#40536a}
        .history-backdrop.dark .history-stats div{background:#202c3b}
        @media(max-width:520px){.history-dialog{padding:17px}.history-chart{height:190px}.history-current{align-items:flex-start;flex-direction:column}.history-stats{gap:6px}.history-stats div{padding:9px}}

        header{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:0 2px 20px}
        header .nav{display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center;justify-content:center;gap:10px;width:auto;min-width:0;max-width:100%;overflow-x:auto;white-space:nowrap}
        header .nav button{display:inline-flex!important;flex:0 0 auto!important;width:auto!important;min-width:max-content;white-space:nowrap;align-items:center;justify-content:center}
        header .brand,header .connection{min-width:max-content}
        .brand{display:flex;align-items:center;gap:13px;font-size:21px;font-weight:650;letter-spacing:-.3px}
        .menu-toggle{display:none;align-items:center;justify-content:center;flex:0 0 42px;width:42px;height:42px;padding:0;border:1px solid #40536a;border-radius:10px;background:#25364a;color:#e7edf5;font-size:23px;line-height:1;cursor:pointer}
        .page.dark .menu-toggle{background:#25364a;color:#e7edf5;border-color:#40536a}
        .logo{width:45px;height:45px;border-radius:14px;background:#168f8b;color:#fff;display:grid;place-items:center;font-size:24px}
        .sub{font-size:12px;color:#778294;font-weight:400;margin-top:3px}
        .nav{display:flex;gap:10px;color:#687386;font-size:14px;font-weight:600;flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:thin}
        .nav button{border:0;background:#25364a;border-radius:0;padding:12px 16px;color:#e7edf5;font:inherit;white-space:nowrap;flex:0 0 auto}
        .nav button:hover,.nav button.active{color:#75bfff;background:#173c34;border-bottom:2px solid #42a5f5}
        .page-overview .tiles,.page-overview .body,.page-overview .schedule-panel{display:block}
        .page-heating .tiles,.page-heating #diagnostics,.page-heating .schedule-panel,.page-hotwater .tiles,.page-hotwater #diagnostics,.page-hotwater .schedule-panel,.page-diagnostics .tiles,.page-diagnostics #heating,.page-diagnostics .schedule-panel,.page-schedules .tiles,.page-schedules .body{display:none}
        .page-heating .body,.page-hotwater .body{display:block;margin-top:18px}
        .page-heating #heating,.page-hotwater #heating,.page-diagnostics #diagnostics{display:block}
        .page-hotwater #heating{display:none}.page-hotwater #hotwater-details{display:block}.page-hotwater #hotwater-details .tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
        .page-hotwater #heating #hotwater{margin-top:0}.page-hotwater #room-control{display:none}.page-heating #water-control{display:none}.page-overview #hotwater-details,.page-heating #hotwater-details,.page-diagnostics #hotwater-details,.page-schedules #hotwater-details{display:none}
        .page-schedules .schedule-panel{display:block;margin-top:18px}
        .page-title{font-size:22px;font-weight:650;margin:4px 0 16px;letter-spacing:-.3px}
        .interactive{cursor:pointer;transition:transform .15s,box-shadow .15s}
        .interactive:hover{transform:translateY(-2px);box-shadow:0 5px 14px #1d2b3a18}
        .interactive:focus-visible,.nav button:focus-visible{outline:2px solid #1675ad;outline-offset:3px}
        .connection{font-size:12px;color:#247746;background:#e8f4ec;padding:8px 12px;border-radius:18px;white-space:nowrap}
        .tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
        .tile{background:linear-gradient(145deg,var(--tint),#fff 75%);border:1px solid #dfe5ec;border-radius:20px;padding:17px 19px;box-shadow:0 2px 5px #1d2b3a12;min-width:0}
        .tile-head{display:flex;justify-content:space-between;align-items:center;color:#5d6878;font-size:12px;font-weight:650;letter-spacing:.7px}
        .tile-head b{width:32px;height:32px;border-radius:11px;background:var(--tint);color:var(--accent);display:grid;place-items:center;font-size:18px}
        .value{font-size:32px;line-height:1.35;font-weight:350;white-space:nowrap}
        .value small{font-size:14px;color:#687386;margin-left:5px}
        .spark{width:100%;height:36px;margin-top:8px;display:block;border-bottom:2px solid #d7e0e8}
        .body{display:grid;grid-template-columns:minmax(0,2fr) minmax(290px,1fr);gap:14px;margin-top:16px}
        .panel{background:#fff;border:1px solid #dfe5ec;border-radius:20px;padding:19px;box-shadow:0 2px 5px #1d2b3a0c;min-width:0}
        .heading{font-size:12px;color:#586579;font-weight:700;letter-spacing:.8px;margin-bottom:16px}
        .status{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:2px 0 18px}
        .status-left{display:flex;align-items:center;gap:12px}
        .dot{width:11px;height:11px;border-radius:50%;background:#21834a;box-shadow:0 0 0 4px #e8f4ec}
        .dot.bad{background:#c64b42;box-shadow:0 0 0 4px #fbecea}
        .muted{font-size:12px;color:#778294;margin-top:4px}
        .pill{font-size:11px;font-weight:650;padding:8px 12px;border-radius:20px;background:#e8f4ec;color:#247746}
        .pill.bad{background:#fcebea;color:#a33d36}
        .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}
        .mini{background:#f8fafc;border:1px solid #edf0f4;border-radius:14px;padding:13px}
        .mini label,.climate label{display:block;color:#7b8795;font-size:10px;letter-spacing:.55px;margin-bottom:6px}
        .mini strong{font-size:22px;font-weight:500}
        .mini small{font-size:12px;color:#788494;margin-left:4px}
        .rule{height:1px;background:#e9edf2;margin:17px 0}
        .control{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;font-size:13px}
        button{border:1px solid #d7e0e8;border-radius:10px;background:#f7f9fb;padding:8px 14px;color:#596579;font-weight:650;cursor:pointer}
        button.active{background:#e5f3ed;color:#23754c;border-color:#cce8d9}
        button:disabled{opacity:.5;cursor:wait}
        .climate{display:flex;align-items:center;justify-content:space-between;padding:9px 0}
        .climate strong{font-size:20px;font-weight:500}
        .climate-buttons{display:flex;gap:6px}
        .climate-buttons button{font-size:18px;min-width:38px}
        em{font-size:11px;color:#a16a2a;font-style:normal}
        .schedule-panel{margin-top:16px}.schedule-description{font-size:12px;color:#778294;margin-top:-10px;margin-bottom:15px}.schedule-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.schedule-tab.selected{background:#dceef4;border-color:#168f8b;color:#126e70}.schedule-row{display:grid;grid-template-columns:110px minmax(220px,1fr) 100px;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #e9edf2}.schedule-day strong{display:block;font-size:13px}.schedule-day small{display:block;color:#8993a0;font-size:10px;margin-top:3px}.schedule-text-field span{display:block;color:#778294;font-size:10px;margin-bottom:4px}.schedule-text-field input{width:100%;min-width:0;box-sizing:border-box;padding:9px;border:1px solid #d7e0e8;border-radius:9px;background:#fff;color:#202936;font:inherit}.schedule-status{grid-column:2/4;color:#778294;font-size:10px}.schedule-save{padding:8px 10px}.schedule-note{font-size:11px;color:#778294;margin-top:13px}.page.dark .schedule-description,.page.dark .schedule-day small,.page.dark .time-field span,.page.dark .schedule-note{color:#9aa9bb}.page.dark .schedule-row{border-color:#344255}.page.dark .schedule-text-field input{background:#202c3b;border-color:#40536a;color:#e6edf5}.page.dark .schedule-tab.selected{background:#183c45;border-color:#168f8b;color:#9be2e2}.footer{text-align:right;font-size:10px;color:#8993a0;padding:13px 3px}
        @media(max-width:900px){header{grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto}.menu-toggle{display:inline-flex}.nav{grid-column:1/-1;grid-row:2;justify-content:flex-start!important;width:100%!important;overflow-x:auto;padding-bottom:4px}.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.body{grid-template-columns:1fr}}
        @media(max-width:520px){.page{padding:10px}.tiles{gap:8px}.tile{padding:12px}.value{font-size:26px}.panel{padding:14px}.connection{display:none}}
      </style>
      <main class="page page-${this._activePage || "overview"}${this._isDark() ? ' dark' : ''}" id="overview">
        <header>
          <div class="brand"><button class="menu-toggle" type="button" aria-label="Home Assistant Menü öffnen" title="Menü öffnen">☰</button><div class="logo">♨</div><div>VITODENS COCKPIT<div class="sub">Viessmann Vitodens · ESP32 / ESPHome</div></div></div>
          <nav class="nav" aria-label="Cockpit-Navigation"><button class="${this._activePage === "overview" ? "active" : ""}" data-page="overview">⌂ Übersicht</button><button class="${this._activePage === "heating" ? "active" : ""}" data-page="heating">♨ Heizung</button><button class="${this._activePage === "hotwater" ? "active" : ""}" data-page="hotwater">◉ Warmwasser</button><button class="${this._activePage === "diagnostics" ? "active" : ""}" data-page="diagnostics">▤ Diagnose</button><button class="${this._activePage === "schedules" ? "active" : ""}" data-page="schedules">◷ Zeitpläne</button></nav>
          <div class="connection">● Home Assistant verbunden</div>
        </header>
        ${this._activePage !== "overview" ? '<div class="page-title">' + ({heating:"Heizung",hotwater:"Warmwasser",diagnostics:"Diagnose",schedules:"Zeitpläne"}[this._activePage] || "") + '</div>' : ""}
        <section class="tiles">
          ${this._tile("AUSSENTEMPERATUR","outside","#0876b5","#eaf3fa","°C",1)}
          ${this._tile("KESSELTEMPERATUR","boiler","#8752c7","#f2ecfa","°C",1)}
          ${this._tile("BRENNERLEISTUNG","power","#178f83","#e8f4f2","%",0)}
          ${this._tile("VORLAUFTEMPERATUR","flow","#c17a16","#f8f1e5","°C",1)}
        </section>
        <section class="body">
          <div class="panel" id="heating">
            <div class="heading">HEIZUNGSÜBERSICHT</div>
            <div class="status">
              <div class="status-left"><span class="dot ${fault ? "bad" : ""}"></span><div><strong>${status}</strong><div class="muted">${burner ? "Brenner läuft" : "Brenner aktuell aus"}</div></div></div>
              <span class="pill ${fault ? "bad" : ""}">${fault ? "Störung erkannt" : "Anlage ohne Störung"}</span>
            </div>
            <div class="grid">
              ${this._mini("RAUMTEMPERATUR","room","°C",1)}
              ${this._mini("WARMWASSER SPEICHER","dhw","°C",1)}
              ${this._mini("BRENNERSTARTS","starts","",0)}
              ${this._mini("BRENNER BETRIEBSSTUNDEN","runtime","h",1)}
              ${this._mini("PUMPENDREHZAHL","pump","%",0)}
              ${this._mini("HEIZKURVE NEIGUNG","slope","",1)}
            </div>
            <div class="rule"></div>
            <div class="heading" id="hotwater">TEMPERATURREGELUNG</div>
            <div id="room-control">${this._climate("roomClimate","Raumthermostat")}</div>
            <div id="water-control">${this._climate("dhwClimate","Warmwasser-Solltemperatur")}</div>
          </div>
          <div class="panel" id="hotwater-details">
            <div class="heading">WARMWASSER – BETRIEBSWERTE</div>
            <div class="tiles">
              ${this._tile("SPEICHERTEMPERATUR","dhw","#0876b5","#eaf3fa","°C",1)}
              ${this._tile("WARMWASSER-AUSTRITT","dhwOutlet","#c17a16","#f8f1e5","°C",1)}
            </div>
            <div class="rule"></div>
            <div class="heading">LADEZUSTAND</div>
            <div class="control"><span>Warmwasserbereitung</span><strong>${this._state("dhwStatus","Nicht verfügbar")}</strong></div>
            ${this._binaryStatus("dhwPump","Speicherladepumpe","♨")}
            ${this._binaryStatus("circulation","Zirkulationspumpe","↻")}
            <div class="rule"></div>
            <div class="heading">TEMPERATURREGELUNG</div>
            ${this._climate("dhwClimate","Warmwasser-Solltemperatur")}
          </div>
          <div class="panel" id="diagnostics">
            <div class="heading">SCHNELLSTEUERUNG</div>
            ${this._switch("eco","Sparbetrieb","☾")}
            ${this._switch("party","Partybetrieb","✦")}
            <div class="rule"></div>
            <div class="heading">PUMPENSTATUS</div>
            ${this._binaryStatus("dhwPump","Speicherladepumpe","♨")}
            ${this._binaryStatus("circulation","Zirkulationspumpe","↻")}
            <div class="rule"></div>
            <div class="heading">HEIZKURVE</div>
            <div class="control"><span>Neigung</span><strong>${this._state("slope")}</strong></div>
            <div class="control"><span>Niveau</span><strong>${this._state("level")}</strong></div>
            <div class="rule"></div>
            <div class="heading">STÖRUNGSDIAGNOSE</div>
            <div class="control"><span>Heizungsstörung</span><span class="pill ${fault ? "bad" : ""}">${fault ? "Aktiv" : "Keine Störung"}</span></div>
          </div>
        </section>
        ${this._scheduleCard()}\n        <div class="footer">Live-Daten aus Home Assistant · Werte werden automatisch aktualisiert · Vitodens Cockpit 1.8.1</div>
      </main>`;
    this.shadowRoot.innerHTML = content;

    const menuToggle = this.shadowRoot.querySelector(".menu-toggle");
    if (menuToggle) menuToggle.addEventListener("click", () => {
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true }));
    });
    this.shadowRoot.querySelectorAll("[data-page]").forEach(button => {
      button.addEventListener("click", () => {
        this._activePage = button.dataset.page;
        this._render();
      });
    });
    this.shadowRoot.querySelectorAll("[data-schedule-type]").forEach(button => button.addEventListener("click", () => { this._scheduleType = button.dataset.scheduleType; this._render(); }));
    this.shadowRoot.querySelectorAll("[data-schedule-input]").forEach(input => input.addEventListener("input", () => {
      const id = input.dataset.scheduleInput;
      this._scheduleDraft[id] = input.value.trim().replace(/\s+/g, " ");
      delete this._scheduleStatus[id];
      const row = input.closest(".schedule-row");
      const save = row && row.querySelector("[data-schedule-save]");
      if (save) save.disabled = !this._validSchedule(this._scheduleDraft[id]) || !!this._schedulePending[id];
    }));
    this.shadowRoot.querySelectorAll("[data-schedule-save]").forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.scheduleSave;
      const value = (this._scheduleDraft[id] || "").trim().replace(/\s+/g, " ");
      if (!id || !this._validSchedule(value) || this._schedulePending[id]) return;
      button.disabled = true;
      const pending = {value};
      this._schedulePending[id] = pending;
      this._scheduleStatus[id] = "Schreibbefehl gesendet – warte auf Rücklesen …";
      this._render();
      try {
        await this._hass.callService("text", "set_value", {entity_id:id, value});
        const actual = this._hass.states[id] && this._hass.states[id].state;
        if (actual && actual.trim().replace(/\s+/g, " ") === value) {
          delete this._schedulePending[id];
          delete this._scheduleDraft[id];
          this._scheduleStatus[id] = "Gespeichert und zurückgelesen";
        } else {
          setTimeout(() => {
            if (this._schedulePending[id] !== pending) return;
            delete this._schedulePending[id];
            this._scheduleStatus[id] = "Keine passende Rückmeldung erhalten – Entwurf bleibt erhalten";
            this._render();
          }, 15000);
        }
      } catch (error) {
        delete this._schedulePending[id];
        this._scheduleStatus[id] = "Fehler beim Senden – Entwurf bleibt erhalten";
        console.error("Vitodens Cockpit: Zeitplan konnte nicht gespeichert werden", error);
      }
      this._render();
    }));
    this.shadowRoot.querySelectorAll("[data-history-key]").forEach((item) => {
      const open = () => this._openHistory(item.dataset.historyKey, item.dataset.historyTitle, item.dataset.historyColor);
      item.addEventListener("click", open);
      item.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
      });
    });
    this.shadowRoot.querySelectorAll("[data-entity]").forEach((button) => {
      button.addEventListener("click", async () => {
        const entityId = button.getAttribute("data-entity");
        const state = this._hass.states[entityId];
        if (!state) return;
        button.disabled = true;
        try {
          await this._hass.callService("switch", state.state === "on" ? "turn_off" : "turn_on", {entity_id: entityId});
        } finally {
          button.disabled = false;
        }
      });
    });
    if (this._activeHistory) this._renderHistoryModal();
    this.shadowRoot.querySelectorAll("[data-climate]").forEach((button) => {
      button.addEventListener("click", async () => {
        const entityId = button.getAttribute("data-climate");
        const state = this._hass.states[entityId];
        if (!state || state.attributes.temperature == null) return;
        const step = Number(button.getAttribute("data-step"));
        const next = Math.round((Number(state.attributes.temperature) + step) * 2) / 2;
        button.disabled = true;
        try {
          await this._hass.callService("climate", "set_temperature", {entity_id: entityId, temperature: next});
        } finally {
          button.disabled = false;
        }
      });
    });
  }
}
if (!customElements.get("vitodens-cockpit-panel")) {
  customElements.define("vitodens-cockpit-panel", VitodensCockpitPanel);
}
