const CARD_VERSION = "1.0.0";
const DEFAULTS = {
  title: "VITODENS COCKPIT",
  status_entity: "sensor.heizstatus",
  outside_temp: "sensor.aussentemperatur",
  boiler_temp: "sensor.kesseltemperatur",
  burner_power: "sensor.brennerleistung",
  room_temp: "sensor.ist_raumtemperatur",
  room_climate: "climate.raumthermostat",
  flow_temp: "sensor.vorlauftemperatur",
  dhw_temp: "sensor.warmwasserspeicher_temperatur",
  dhw_climate: "climate.warmwasserthermostat",
  burner: "binary_sensor.brennerstatus",
  fault: "binary_sensor.heizungsstorung",
  pump_speed: "sensor.pumpendrehzahl",
  starts: "sensor.brennerstarts",
  runtime: "sensor.brenner_betriebsstunden",
  heating_mode: "select.heizungsbetriebsart",
  eco_switch: "switch.sparbetrieb",
  party_switch: "switch.partybetrieb",
  heating_curve_slope: "number.heizkurve_neigung_einstellen",
  heating_curve_level: "number.heizkurve_niveau_einstellen",
  dhw_pump: "binary_sensor.ww_speicherladepumpe",
  circulation_pump: "binary_sensor.zirkulationspumpe"
};

class VitodensCockpitCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._history = {};
    this._last = {};
    this._config = {};
  }

  setConfig(config) {
    if (!config) throw new Error("Bitte eine gültige Kartenkonfiguration angeben.");
    this._config = { ...DEFAULTS, ...config };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._remember();
    this._render();
  }

  getCardSize() { return 7; }

  _state(key) {
    const id = this._config[key];
    return id && this._hass?.states?.[id] ? this._hass.states[id] : null;
  }

  _value(key, fallback = "—") {
    const s = this._state(key);
    if (!s || ["unknown", "unavailable"].includes(s.state)) return fallback;
    return s.state;
  }

  _unit(key, fallback = "") {
    return this._state(key)?.attributes?.unit_of_measurement || fallback;
  }

  _remember() {
    for (const key of ["outside_temp", "boiler_temp", "burner_power", "room_temp", "flow_temp", "dhw_temp"]) {
      const value = Number(this._value(key, NaN));
      if (!Number.isFinite(value)) continue;
      if (this._last[key] !== value) {
        this._history[key] ||= [];
        this._history[key].push(value);
        if (this._history[key].length > 32) this._history[key].shift();
        this._last[key] = value;
      }
    }
  }

  _fmt(key, digits = 1) {
    const value = Number(this._value(key, NaN));
    if (!Number.isFinite(value)) return "—";
    return value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  _entityName(key) { return this._config[key] || ""; }

  _spark(key, color) {
    const vals = this._history[key] || [];
    if (vals.length < 2) return '<div class="spark empty"><span></span></div>';
    const min = Math.min(...vals), max = Math.max(...vals);
    const spread = max - min || 1;
    const points = vals.map((v, i) => (i / (vals.length - 1) * 100) + "," + (30 - ((v - min) / spread) * 25)).join(" ");
    return '<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none"><polyline points="' + points + '" fill="none" stroke="' + color + '" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  _metric(label, key, color, tint, digits = 1, unit = "°C") {
    return '<section class="metric" style="--accent:' + color + ';--tint:' + tint + '">' +
      '<div class="metric-top"><span>' + label + '</span><span class="metric-icon">◉</span></div>' +
      '<div class="metric-value">' + this._fmt(key, digits) + '<small>' + this._unit(key, unit) + '</small></div>' +
      this._spark(key, color) +
      '<div class="metric-foot">' + this._entityName(key) + '</div></section>';
  }

  _isOn(key) {
    const s = this._value(key, "");
    return s === "on" || s === "true" || s === "heat";
  }

  _control(key, label, icon = "●") {
    const state = this._state(key);
    if (!state) return '<div class="control-row"><span>' + icon + ' ' + label + '</span><em>Nicht verfügbar</em></div>';
    const on = this._isOn(key);
    return '<div class="control-row"><span>' + icon + ' ' + label + '</span><button data-toggle="' + key + '" class="' + (on ? "on" : "") + '">' + (on ? "Ein" : "Aus") + '</button></div>';
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    const fault = this._isOn("fault");
    const burner = this._isOn("burner");
    const status = this._value("status_entity", "Status nicht verfügbar");
    const roomClimate = this._state("room_climate");
    const dhwClimate = this._state("dhw_climate");
    const roomTarget = roomClimate?.attributes?.temperature;
    const dhwTarget = dhwClimate?.attributes?.temperature;

    this.shadowRoot.innerHTML = \`
      <style>
        :host{display:block;color:#202936;font-family:Roboto,"Segoe UI",Arial,sans-serif}
        *{box-sizing:border-box}
        .wrap{background:#f3f5f8;padding:18px;border-radius:20px;min-height:300px}
        header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:4px 3px 18px}
        .brand{display:flex;align-items:center;gap:12px;font-size:20px;font-weight:650;letter-spacing:-.3px}
        .logo{width:42px;height:42px;border-radius:13px;background:#168d8a;color:white;display:grid;place-items:center;font-size:22px}
        .sub{font-size:12px;color:#778294;font-weight:400;margin-top:3px}
        .nav{display:flex;gap:18px;color:#687386;font-size:13px;font-weight:600}
        .nav span:first-child{color:#176b9e}
        .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
        .metric{background:linear-gradient(145deg,var(--tint),#fff 75%);border:1px solid #dfe5ec;border-radius:19px;padding:15px 17px;box-shadow:0 2px 5px #1d2b3a12;min-width:0}
        .metric-top{display:flex;justify-content:space-between;align-items:center;color:#5d6878;font-size:11px;font-weight:650;letter-spacing:.7px}
        .metric-icon{width:30px;height:30px;border-radius:10px;background:var(--tint);color:var(--accent);display:grid;place-items:center;font-size:18px}
        .metric-value{font-size:30px;line-height:1.35;font-weight:350;white-space:nowrap}
        .metric-value small{font-size:13px;color:#687386;margin-left:4px}
        .spark{width:100%;height:34px;margin-top:7px;display:block}
        .spark.empty{border-bottom:2px solid #d7e0e8;position:relative}
        .metric-foot{font-size:10px;color:#7a8594;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:5px}
        .main{display:grid;grid-template-columns:minmax(0,2fr) minmax(260px,1fr);gap:12px;margin-top:14px}
        .panel{background:#fff;border:1px solid #dfe5ec;border-radius:19px;padding:17px;box-shadow:0 2px 5px #1d2b3a0c;min-width:0}
        .panel-title{font-size:12px;color:#586579;font-weight:700;letter-spacing:.7px;margin-bottom:15px}
        .statusline{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:4px 0 15px}
        .status-left{display:flex;align-items:center;gap:10px}
        .dot{width:10px;height:10px;border-radius:50%;background:#21834a;box-shadow:0 0 0 4px #e8f4ec}
        .dot.warn{background:#c64b42;box-shadow:0 0 0 4px #fbecea}
        .pill{font-size:11px;font-weight:650;padding:7px 11px;border-radius:20px;background:#e8f4ec;color:#247746}
        .pill.warn{background:#fcebea;color:#a33d36}
        .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
        .mini{background:#f8fafc;border:1px solid #edf0f4;border-radius:13px;padding:12px}
        .mini label{display:block;color:#7b8795;font-size:10px;letter-spacing:.5px;margin-bottom:6px}
        .mini strong{font-size:21px;font-weight:500}
        .mini small{font-size:11px;color:#788494;margin-left:3px}
        .divider{height:1px;background:#e9edf2;margin:15px 0}
        .control-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;font-size:13px}
        button{border:1px solid #d7e0e8;border-radius:10px;background:#f7f9fb;padding:7px 13px;color:#596579;font-weight:600;cursor:pointer}
        button.on{background:#e5f3ed;color:#23754c;border-color:#cce8d9}
        .entity{font-size:10px;color:#98a1ad;margin-top:5px;overflow-wrap:anywhere}
        .footer{font-size:10px;color:#8993a0;text-align:right;padding:12px 3px 0}
        @media(max-width:850px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.main{grid-template-columns:1fr}.nav{display:none}}
        @media(max-width:460px){.wrap{padding:10px}.metrics{gap:8px}.metric{padding:12px}.metric-value{font-size:25px}.grid2{gap:7px}.panel{padding:13px}}
      </style>
      <div class="wrap">
        <header>
          <div class="brand"><div class="logo">♨</div><div>\${this._config.title}<div class="sub">Viessmann Vitodens · ESP32 / ESPHome</div></div></div>
          <nav class="nav"><span>◉ Übersicht</span><span>⌂ Heizung</span><span>♨ Warmwasser</span><span>▤ Diagnose</span></nav>
        </header>
        <div class="metrics">
          \${this._metric("AUSSENTEMPERATUR","outside_temp","#0876b5","#eaf3fa")}
          \${this._metric("KESSELTEMPERATUR","boiler_temp","#8752c7","#f2ecfa")}
          \${this._metric("BRENNERLEISTUNG","burner_power","#178f83","#e8f4f2",0,"%")}
          \${this._metric("VORLAUFTEMPERATUR","flow_temp","#c17a16","#f8f1e5")}
        </div>
        <div class="main">
          <div class="panel">
            <div class="panel-title">HEIZUNGSÜBERSICHT</div>
            <div class="statusline">
              <div class="status-left"><span class="dot \${fault ? "warn" : ""}"></span><div><strong>\${status}</strong><div class="sub">\${burner ? "Brenner läuft" : "Brenner aktuell aus"}</div></div></div>
              <span class="pill \${fault ? "warn" : ""}">\${fault ? "Störung erkannt" : "Anlage ohne Störung"}</span>
            </div>
            <div class="grid2">
              <div class="mini"><label>RAUMTEMPERATUR</label><strong>\${this._fmt("room_temp")}<small>\${this._unit("room_temp","°C")}</small></strong></div>
              <div class="mini"><label>RAUM-SOLLWERT</label><strong>\${roomTarget ?? "—"}<small>°C</small></strong></div>
              <div class="mini"><label>WARMWASSER SPEICHER</label><strong>\${this._fmt("dhw_temp")}<small>\${this._unit("dhw_temp","°C")}</small></strong></div>
              <div class="mini"><label>WARMWASSER-SOLLWERT</label><strong>\${dhwTarget ?? "—"}<small>°C</small></strong></div>
            </div>
            <div class="divider"></div>
            <div class="panel-title">BETRIEBSDATEN</div>
            <div class="grid2">
              <div class="mini"><label>BRENNERSTARTS</label><strong>\${this._value("starts")}</strong></div>
              <div class="mini"><label>BRENNER BETRIEBSSTUNDEN</label><strong>\${this._fmt("runtime",1)}<small>\${this._unit("runtime","h")}</small></strong></div>
              <div class="mini"><label>PUMPENDREHZAHL</label><strong>\${this._value("pump_speed")}<small>\${this._unit("pump_speed","%")}</small></strong></div>
              <div class="mini"><label>HEIZKREIS</label><strong>\${this._fmt("flow_temp")}<small>°C Vorlauf</small></strong></div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">SCHNELLSTEUERUNG</div>
            \${this._control("eco_switch","Sparbetrieb","☾")}
            \${this._control("party_switch","Partybetrieb","✦")}
            <div class="divider"></div>
            <div class="panel-title">PUMPEN & WARMWASSER</div>
            \${this._control("dhw_pump","Speicherladepumpe","♨")}
            \${this._control("circulation_pump","Zirkulationspumpe","↻")}
            <div class="divider"></div>
            <div class="panel-title">HEIZKURVE</div>
            <div class="control-row"><span>Neigung</span><strong>\${this._value("heating_curve_slope")}</strong></div>
            <div class="control-row"><span>Niveau</span><strong>\${this._value("heating_curve_level")}</strong></div>
            <div class="entity">Sollwerte und Betriebsart können über die Home-Assistant-Klimakarten gesteuert werden.</div>
          </div>
        </div>
        <div class="footer">Live-Daten aus Home Assistant · lokale Mini-Verläufe · v\${CARD_VERSION}</div>
      </div>\`;

    this.shadowRoot.querySelectorAll("[data-toggle]").forEach(button => {
      button.addEventListener("click", () => this._toggle(button.dataset.toggle));
    });
  }

  _toggle(key) {
    const entityId = this._config[key];
    const state = this._hass?.states?.[entityId];
    if (!state || !entityId) return;
    const domain = entityId.split(".")[0];
    const service = state.state === "on" ? "turn_off" : "turn_on";
    this._hass.callService(domain, service, { entity_id: entityId });
  }

  static getStubConfig() { return { ...DEFAULTS }; }
}

if (!customElements.get("vitodens-cockpit-card")) {
  customElements.define("vitodens-cockpit-card", VitodensCockpitCard);
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: "vitodens-cockpit-card",
  name: "Vitodens Cockpit",
  description: "FRITZ!Box-Cockpit-inspiriertes Dashboard für Viessmann Vitodens."
});
