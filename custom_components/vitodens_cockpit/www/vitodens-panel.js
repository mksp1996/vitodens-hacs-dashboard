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
    this._curveDraft = {};
    this._curvePending = {};
    this._curveMessages = {};
    this._modePending = null;
    this._modeMessage = "";
  }

  set hass(hass) {
    this._hass = hass;
    this._remember();
    this._reconcileControls();
    Object.entries(this._schedulePending || {}).forEach(([id, pending]) => {
      const actual = hass.states[id] && hass.states[id].state;
      if (actual != null && !["unknown","unavailable"].includes(actual) && this._canonicalSchedule(actual) === this._canonicalSchedule(pending.value)) {
        delete this._schedulePending[id];
        delete this._scheduleDraft[id];
        this._scheduleStatus[id] = "Gespeichert und zurückgelesen";
      }
    });
    const active = this.shadowRoot && this.shadowRoot.activeElement;
    if (active?.matches?.("[data-curve-input]")) { this._updateCurveLive(); return; }
    if (active?.matches?.("[data-schedule-input]")) return;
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
      connection:"binary_sensor.vitodens_optolink_verbindung",
      temperatureMode:"sensor.aktueller_temperaturmodus",
      heatingMode:"sensor.heizungsbetriebsart_status",
      internalSpeed:"sensor.interne_pumpe_drehzahl",
      volume:"sensor.volumenstrom_heizung",
      reducedClimate:"climate.thermostat_reduzierte_raumtemperatur",
      comfortClimate:"climate.komforttemperatur",
      internalPump:"binary_sensor.interne_pumpe",
      frost:"binary_sensor.frostschutz_heizkreis",
      exhaust:"sensor.abgastemperatur",
      lockout:"binary_sensor.feuerungsautomat_verriegelt",
      controller:"sensor.viessmann_regelungskennung",
      boilerClock:"sensor.heizungsinterne_uhrzeit",
      lastError:"sensor.vitodens_letzter_fehler",
      error1:"sensor.vitodens_fehlerhistorie_1",
      error2:"sensor.vitodens_fehlerhistorie_2",
      error3:"sensor.vitodens_fehlerhistorie_3",
      error4:"sensor.vitodens_fehlerhistorie_4",
      error5:"sensor.vitodens_fehlerhistorie_5",
      error6:"sensor.vitodens_fehlerhistorie_6",
      error7:"sensor.vitodens_fehlerhistorie_7",
      error8:"sensor.vitodens_fehlerhistorie_8",
      error9:"sensor.vitodens_fehlerhistorie_9",
      error10:"sensor.vitodens_fehlerhistorie_10",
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
    const entries = Object.entries(states).filter(([id]) => id.startsWith("text."));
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

  _canonicalSchedule(value) {
    return String(value ?? "").trim().split(/\s+/).filter(x=>x && x!=="-" && x!=="--").join(" ");
  }

  _validSchedule(value) {
    const slots = String(value ?? "").trim().split(/\s+/).filter(Boolean);
    if (!slots.length || slots.length > 4) return false;
    if (slots.length===1 && ["-","--"].includes(slots[0])) return true;
    let last = -1;
    return slots.every(slot => {
      const m = slot.match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/);
      if (!m) return false;
      const [sh,sm,eh,em] = m.slice(1).map(Number);
      const start=sh*60+sm, end=eh*60+em;
      if(sh>=24 || eh>=24 || sm>=60 || em>=60 || sm%10 || em%10 || start>=end || start<last) return false;
      last=end;
      return true;
    });
  }

  _timeline(value) {
    const spans = this._canonicalSchedule(value).split(" ").map(slot=>{
      const m=slot.match(/^(\d{2}):(\d{2})-(\d{2}):(\d{2})$/);
      if(!m) return "";
      const [sh,sm,eh,em]=m.slice(1).map(Number), start=sh*60+sm,end=eh*60+em;
      if(start<0 || end>1440 || end<=start) return "";
      return '<span style="left:'+start/14.4+'%;width:'+(end-start)/14.4+'%"></span>';
    }).join("");
    return '<div class="timeline" aria-hidden="true">'+spans+'</div><div class="timeline-labels"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>';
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
      const available = !!id && !["unknown","unavailable"].includes(entity.state);
      const valid = available && this._validSchedule(raw) && this._scheduleDraft[id] !== undefined;
      const status = id && this._scheduleStatus[id] || "";
      const safe = String(raw).replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
      return '<div class="schedule-row"><div class="schedule-day"><strong>' + day + '</strong><small>' + (id ? this._escape(entity.state || "Keine Zeitfenster") : "Entität nicht gefunden") + '</small></div><label class="schedule-text-field"><span>Zeitfenster (mehrere mit Leerzeichen trennen)</span><input type="text" data-schedule-input="' + (id || "") + '" value="' + safe + '" placeholder="06:30-13:30 21:00-23:30" autocomplete="off" ' + (available && !this._schedulePending[id] ? "" : "disabled") + '>' + this._timeline(raw) + '</label><button class="schedule-save" data-schedule-save="' + (id || "") + '" ' + (valid && !this._schedulePending[id] ? "" : "disabled") + '>Speichern</button><small class="schedule-status">' + status + '</small></div>';
    }).join("");
    return '<section class="panel schedule-panel" id="schedules"><div class="schedule-heading"><div><h2>Wochenprogramm</h2><div class="schedule-description">Zeitfenster direkt in den ESPHome-Text-Entitäten bearbeiten</div></div></div><div class="schedule-tabs">' + tabs + '</div><div class="schedule-rows">' + rows + '</div><div class="schedule-note">Bis zu vier Zeitfenster pro Tag, in 10-Minuten-Schritten. Beispiel: 06:30-13:30 21:00-23:30. Ein einzelnes „-“ deaktiviert alle Zeitfenster. Bestätigung erfolgt erst nach Rückmeldung der Entität.</div></section>';
  }

  _entityDomains() {
    return {
      connection:["binary_sensor"],
      temperatureMode:["sensor"],
      heatingMode:["sensor"],
      internalSpeed:["sensor"],
      volume:["sensor"],
      reducedClimate:["climate"],
      comfortClimate:["climate"],
      internalPump:["binary_sensor"],
      frost:["binary_sensor"],
      exhaust:["sensor"],
      lockout:["binary_sensor"],
      controller:["sensor"],
      boilerClock:["sensor"],
      lastError:["sensor"],
      error1:["sensor"],
      error2:["sensor"],
      error3:["sensor"],
      error4:["sensor"],
      error5:["sensor"],
      error6:["sensor"],
      error7:["sensor"],
      error8:["sensor"],
      error9:["sensor"],
      error10:["sensor"],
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
      connection:["Vitodens Optolink Verbindung"],
      temperatureMode:["Aktueller Temperaturmodus"],
      heatingMode:["Heizungsbetriebsart Status"],
      internalSpeed:["Interne Pumpe Drehzahl"],
      volume:["Volumenstrom Heizung"],
      reducedClimate:["Thermostat reduzierte Raumtemperatur"],
      comfortClimate:["Komforttemperatur"],
      internalPump:["Interne Pumpe"],
      frost:["Frostschutz Heizkreis"],
      exhaust:["Abgastemperatur"],
      lockout:["Feuerungsautomat verriegelt"],
      controller:["Viessmann Regelungskennung"],
      boilerClock:["Heizungsinterne Uhrzeit"],
      lastError:["Vitodens Letzter Fehler"],
      error1:["Vitodens Fehlerhistorie 1"],
      error2:["Vitodens Fehlerhistorie 2"],
      error3:["Vitodens Fehlerhistorie 3"],
      error4:["Vitodens Fehlerhistorie 4"],
      error5:["Vitodens Fehlerhistorie 5"],
      error6:["Vitodens Fehlerhistorie 6"],
      error7:["Vitodens Fehlerhistorie 7"],
      error8:["Vitodens Fehlerhistorie 8"],
      error9:["Vitodens Fehlerhistorie 9"],
      error10:["Vitodens Fehlerhistorie 10"],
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
      aliases.forEach(alias => { if (alias && (" "+haystack+" ").includes(" "+alias+" ")) { const friendly=this._normalize(name); const normalizedId=this._normalize(entityId.split(".")[1]); const exact=friendly===alias || normalizedId===alias; const suffix=friendly.endsWith(" "+alias) || normalizedId.endsWith(" "+alias); score=Math.max(score,alias.length+(exact?10000:suffix?1000:0)); } });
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

  _historyBounds(range) {
    const longTerm=range==="7d"||range==="30d";
    // The hour just starting has no finalized long-term statistic yet.
    const hour=3600000, end=longTerm?Math.floor(Date.now()/hour)*hour:Date.now();
    const hours=range==="30d"?720:range==="7d"?168:24;
    return {start:end-hours*hour,end,longTerm};
  }

  _historyNumeric(value) {
    return value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))?Number(value):null;
  }

  _historyTimestamp(value) {
    if(value===null||value===undefined||value==="")return NaN;
    // The Recorder WS interface returns Unix milliseconds; older versions use ISO strings.
    return typeof value==="number"?value:new Date(value).getTime();
  }

  _historyFormatDate(at,range,withTime=false) {
    const zone=this._hass?.config?.time_zone;
    const options=range==="24h"&&!withTime?{hour:"2-digit",minute:"2-digit"}:withTime?{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}:{day:"2-digit",month:"2-digit"};
    try{return new Intl.DateTimeFormat("de-DE",{...options,...(zone?{timeZone:zone}:{})}).format(at);}
    catch{return new Intl.DateTimeFormat("de-DE",options).format(at);}
  }

  async _loadHistory(active) {
    const entityId=this._resolvedId(active.key), bounds=this._historyBounds(active.range);
    Object.assign(active,bounds,{data:[],metric:"",loading:true,error:""});
    if(!entityId){
      active.loading=false;active.error="Für diesen Messwert wurde keine Entität gefunden.";this._renderHistoryModal();return;
    }
    const cacheKey=entityId+":"+active.range;
    const cached=this._historyCache.get(cacheKey);
    if(cached&&Date.now()-cached.savedAt<60000){
      Object.assign(active,cached.payload,{loading:false,error:""});this._renderHistoryModal();return;
    }
    this._renderHistoryModal();
    try{
      let data=[], metric="raw";
      if(bounds.longTerm){
        // Hourly long-term statistics only: no history endpoint, five-minute data, or live-value fallback.
        const result=await this._hass.callWS({type:"recorder/statistics_during_period",start_time:new Date(bounds.start).toISOString(),end_time:new Date(bounds.end).toISOString(),statistic_ids:[entityId],period:"hour",types:["mean","min","max","state"]});
        const rows=Array.isArray(result?.[entityId])?result[entityId]:[];
        const cls=this._entity(active.key)?.attributes?.state_class;
        const hasMean=rows.some(row=>this._historyNumeric(row.mean)!==null);
        const hasState=rows.some(row=>this._historyNumeric(row.state)!==null);
        metric=(cls==="total"||cls==="total_increasing")&&hasState?"state":hasMean?"mean":hasState?"state":"mean";
        data=rows.map(row=>{
          const at=this._historyTimestamp(row.start),value=this._historyNumeric(row[metric]);
          const min=metric==="mean"?this._historyNumeric(row.min):null,max=metric==="mean"?this._historyNumeric(row.max):null;
          return {at,value,min:min??value,max:max??value};
        }).filter(p=>p.value!==null&&Number.isFinite(p.at)&&p.at>=bounds.start&&p.at<bounds.end);
      }else{
        const path="history/period/"+encodeURIComponent(new Date(bounds.start).toISOString())+"?filter_entity_id="+encodeURIComponent(entityId)+"&end_time="+encodeURIComponent(new Date(bounds.end).toISOString())+"&minimal_response&no_attributes";
        const result=await this._hass.callApi("GET",path);
        const rows=Array.isArray(result?.[0])?result[0]:[];
        data=rows.map(row=>{
          const value=this._historyNumeric(row.state),at=this._historyTimestamp(row.last_changed || row.last_updated);
          return {at,value,min:value,max:value};
        }).filter(p=>p.value!==null&&Number.isFinite(p.at)&&p.at<=bounds.end).map(p=>({...p,at:Math.max(bounds.start,p.at)}));
      }
      if(this._activeHistory!==active)return;
      data.sort((a,b)=>a.at-b.at);
      const payload={...bounds,data,metric};
      Object.assign(active,payload,{loading:false});
      if(!data.length)active.error=bounds.longTerm?"Keine Langzeitstatistiken für diese Entität im gewählten Zeitraum vorhanden. Prüfe Entwicklerwerkzeuge → Statistik.":"Home Assistant hat für diesen Zeitraum keine numerischen Verlaufsdaten geliefert.";
      else this._historyCache.set(cacheKey,{payload,savedAt:Date.now()});
    }catch(error){
      if(this._activeHistory!==active)return;
      active.loading=false;
      active.error=bounds.longTerm?"Langzeitstatistiken konnten nicht geladen werden. Prüfe, ob Recorder diese Entität als Statistik erfasst.":"Der Sensorverlauf konnte nicht geladen werden. Prüfe, ob Recorder den Sensor aufzeichnet.";
      console.error("Vitodens Cockpit: Fehler beim Laden des Verlaufs",error);
    }
    this._renderHistoryModal();
  }

  _historyExtrema(data) {
    let min=Infinity,max=-Infinity;
    for(const p of data){min=Math.min(min,p.min??p.value,p.value);max=Math.max(max,p.max??p.value,p.value);}
    return {min,max};
  }

  _historyTicks(min,max) {
    if(min===max){const pad=Math.max(Math.abs(min)*0.03,0.1);min-=pad;max+=pad;}
    const raw=(max-min)/4, power=10**Math.floor(Math.log10(raw));
    const step=([1,2,2.5,5,10].find(n=>n*power>=raw)||10)*power;
    let lo=Math.floor(min/step+1e-10)*step,hi=Math.ceil(max/step-1e-10)*step;
    if(lo===hi)hi=lo+step;
    const ticks=Array.from({length:Math.round((hi-lo)/step)+1},(_,i)=>lo+i*step);
    const digits=Math.min(8,Math.max(0,Math.ceil(-Math.log10(step))+ (Math.abs(step*10**Math.max(0,Math.ceil(-Math.log10(step)))-Math.round(step*10**Math.max(0,Math.ceil(-Math.log10(step)))))>1e-8?1:0)));
    return {lo,hi,ticks,digits};
  }

  _historyChart(active,unit) {
    const data=active.data||[];
    if(!data.length)return '<div class="history-empty">Keine Messpunkte vorhanden.</div>';
    const mobile=this._narrow||typeof window!=="undefined"&&window.innerWidth<650;
    const W=mobile?350:650,H=mobile?240:290,L=mobile?57:66,R=mobile?20:25,T=23,B=49,PW=W-L-R,PH=H-T-B;
    const {min,max}=this._historyExtrema(data), {lo,hi,ticks,digits}=this._historyTicks(min,max);
    const start=active.start,end=active.end;
    const x=t=>L+Math.max(0,Math.min(1,(t-start)/Math.max(1,end-start)))*PW;
    const y=v=>T+(hi-v)/(hi-lo)*PH;
    const f=v=>v.toLocaleString("de-DE",{maximumFractionDigits:digits});
    let grid="";
    for(const v of ticks)grid+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+f(v)+'</text>';
    const divisions=mobile?3:6;
    for(let i=0;i<=divisions;i++){
      const at=start+(end-start)*i/divisions,xx=x(at);
      grid+='<line x1="'+xx+'" x2="'+xx+'" y1="'+T+'" y2="'+(H-B)+'"/><text x="'+xx+'" y="'+(H-B+18)+'" text-anchor="'+(i===0?"start":i===divisions?"end":"middle")+'">'+this._escape(this._historyFormatDate(at,active.range))+'</text>';
    }
    // Preserve all hourly LTS points; for dense raw data retain each bucket's extrema, first and last.
    let points=data;
    if(!active.longTerm&&data.length>1200){
      const size=Math.ceil(data.length/300);points=[];
      for(let i=0;i<data.length;i+=size){
        const bucket=data.slice(i,i+size);
        let low=0,high=0;
        for(let j=1;j<bucket.length;j++){if(bucket[j].value<bucket[low].value)low=j;if(bucket[j].value>bucket[high].value)high=j;}
        for(const j of [...new Set([0,low,high,bucket.length-1])].sort((a,b)=>a-b))points.push(bucket[j]);
      }
    }
    let path="",previous=null;
    for(const p of points){
      const gap=previous&&active.longTerm&&p.at-previous.at>5400000;
      path+=(!previous||gap?"M":"L")+x(p.at).toFixed(2)+" "+y(p.value).toFixed(2)+" ";previous=p;
    }
    // A shaded interval shows the recorded hourly extremes, not raw history.
    let bands="";
    if(active.longTerm&&active.metric==="mean"){
      let group=[];
      const emit=()=>{
        if(group.length>1)bands+='<path class="history-band" d="M'+group.map(p=>x(p.at).toFixed(2)+" "+y(p.max).toFixed(2)).join(" L")+" L"+[...group].reverse().map(p=>x(p.at).toFixed(2)+" "+y(p.min).toFixed(2)).join(" L")+' Z"/>';
        else if(group.length===1){const p=group[0];bands+='<line class="history-range-line" x1="'+x(p.at)+'" x2="'+x(p.at)+'" y1="'+y(p.min)+'" y2="'+y(p.max)+'"/>';}
        group=[];
      };
      for(const p of points){if(group.length&&p.at-group[group.length-1].at>5400000)emit();group.push(p);}emit();
    }
    const dots=points.map((p,i)=>{
      const isolated=points.length===1||active.longTerm&&(!points[i-1]||p.at-points[i-1].at>5400000)&&(!points[i+1]||points[i+1].at-p.at>5400000);
      if(!isolated&&points.length>180)return "";
      return '<circle class="history-point'+(isolated?' visible':'')+'" cx="'+x(p.at)+'" cy="'+y(p.value)+'" r="'+(isolated?3:5)+'"><title>'+this._escape(this._historyFormatDate(p.at,active.range,true))+' · '+p.value.toLocaleString("de-DE",{maximumFractionDigits:3})+' '+unit+'</title></circle>';
    }).join("");
    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Messwertverlauf mit Werteskala und Zeitachse"><g class="history-grid">'+grid+'</g><text class="history-axis" x="'+L+'" y="12">'+(unit||"Wert")+'</text><text class="history-axis" x="'+(L+PW/2)+'" y="'+(H-9)+'" text-anchor="middle">'+(active.range==="24h"?"Uhrzeit":"Datum")+'</text>'+bands+'<path class="history-series" d="'+path.trim()+'"/>'+dots+'</svg>';
  }


  _renderHistoryModal() {
    if (!this._activeHistory || !this.shadowRoot) return;
    const active = this._activeHistory;
    const {key, title, color, range} = active;
    const entity = this._entity(key);
    const data = active.data || [];
    const current=data.length?data[data.length-1].value:NaN;
    const unit=this._escape(this._unit(key,({power:"%",pump:"%",internalSpeed:"%",starts:"",runtime:"h",volume:"l/h"})[key]??"°C"));
    const fmt=v=>Number(v).toLocaleString("de-DE",{maximumFractionDigits:2});
    const {min,max}=this._historyExtrema(data);
    const longTerm=range!=="24h", mean=longTerm&&active.metric==="mean";
    const source=longTerm?"LANGZEITSTATISTIKEN · STUNDENWERTE":"HOME ASSISTANT · RECORDER";
    const valueLabel=longTerm?(mean?"Letzter Stundenmittelwert":"Letzter Stundenwert"):"Letzter Messwert";
    const countLabel=longTerm?"Stundenwerte":"Messpunkte";
    const backdrop=document.createElement("div");
    backdrop.className="history-backdrop"+(this._isDark()?" dark":"");
    const chart=active.loading?'<div class="history-empty">Lade '+(longTerm?'Langzeitstatistiken':'Sensorverlauf')+' aus Home Assistant …</div>':active.error?'<div class="history-empty">'+this._escape(active.error)+'</div>':this._historyChart(active,unit);
    const legend=mean&&data.length?'<div class="history-legend"><span><i></i>Stundenmittelwert</span><span><i class="band"></i>Stunden-Minimum bis -Maximum</span></div>':"";
    const foot=longTerm?'Ausschließlich stündliche Langzeitstatistiken aus Home Assistant Recorder. Keine Rohdaten oder 5-Minuten-Statistiken.':'Rohwerte aus dem Home Assistant Recorder · Zeitachse in der konfigurierten Zeitzone.';
    backdrop.innerHTML='<section class="history-dialog" role="dialog" aria-modal="true"><header class="history-head"><div><div class="history-kicker">'+source+'</div><h2>'+this._escape(title)+'</h2><div class="history-sub">'+(entity?this._escape(entity.attributes.friendly_name||this._resolvedId(key)):"Entität nicht verfügbar")+'</div></div><button class="history-close" aria-label="Schließen">×</button></header><div class="history-range">'+[["24h","24 Stunden"],["7d","7 Tage"],["30d","30 Tage"]].map(([id,label])=>'<button data-range="'+id+'" class="'+(range===id?"selected":"")+'">'+label+'</button>').join("")+'</div><div class="history-current"><div><span class="history-value-label">'+valueLabel+'</span><strong>'+(Number.isFinite(current)?fmt(current):"—")+' <small>'+unit+'</small></strong></div><span>'+(active.loading?"Verlauf wird geladen …":data.length+" "+countLabel)+'</span></div><div class="history-chart" style="--history-accent:'+color+'">'+chart+legend+'</div><div class="history-stats"><div><span>MINIMUM</span><strong>'+(data.length?fmt(min)+" "+unit:"—")+'</strong></div><div><span>MAXIMUM</span><strong>'+(data.length?fmt(max)+" "+unit:"—")+'</strong></div><div><span>'+countLabel.toUpperCase()+'</span><strong>'+data.length+'</strong></div></div><footer class="history-foot">'+foot+'</footer></section>';
    const close = () => {
      this._activeHistory = null;
      if(this._historyKeyHandler) document.removeEventListener("keydown",this._historyKeyHandler);
      backdrop.remove();
    };
    backdrop.addEventListener("click", event => { if (event.target === backdrop) close(); });
    backdrop.querySelector(".history-close").addEventListener("click", close);
    backdrop.querySelectorAll("[data-range]").forEach(button => {
      button.addEventListener("click", () => {
        if (button.dataset.range === active.range) return;
        const next={...active,range:button.dataset.range,data:[],metric:"",error:"",loading:true};
        this._activeHistory=next;
        this._loadHistory(next);
      });
    });
    const onKey = event => {
      if (event.key === "Escape" && this._activeHistory === active) {
        close();
        document.removeEventListener("keydown", onKey);
      }
    };
    if(this._historyKeyHandler) document.removeEventListener("keydown", this._historyKeyHandler);
    this._historyKeyHandler=onKey;
    document.addEventListener("keydown", onKey);
    this.shadowRoot.querySelectorAll(".history-backdrop").forEach(node => node.remove());
    this.shadowRoot.appendChild(backdrop);
    backdrop.querySelector(".history-close").focus();
  }
  _spark(key, color) {
    const values = (this._history[key] || []).map(p=>p.value);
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
    if (!["on","off"].includes(entity.state)) return '<div class="control"><span>'+title+'</span><em>Nicht verfügbar</em></div>';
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
    if (["unknown","unavailable"].includes(entity.state) || current == null) return '<div class="control"><span>'+title+'</span><em>Nicht verfügbar</em></div>';
    return '<div class="climate"><div><label>' + title + '</label><strong>' + (current == null ? "—" : current) + ' °C</strong></div>' +
      '<div class="climate-buttons"><button data-climate="' + this._resolvedId(key) + '" data-step="-1" aria-label="Solltemperatur senken">−</button><button data-climate="' + this._resolvedId(key) + '" data-step="1" aria-label="Solltemperatur erhöhen">+</button></div></div>';
  }

  _icon(name) {
    return '<ha-icon icon="mdi:' + name + '" aria-hidden="true"></ha-icon>';
  }

  _metric(title, key, icon, color, unit, digits = 1) {
    return '<button class="metric" data-history-key="'+key+'" data-history-title="'+title+'" data-history-color="'+color+'" style="--accent:'+color+'"><span class="metric-top"><span class="metric-icon">'+this._icon(icon)+'</span><span class="chart-icon">'+this._icon("chart-line")+'</span></span><span class="metric-label">'+title+'</span><span class="metric-value">'+this._number(key,digits)+' <small>'+this._escape(this._unit(key,unit))+'</small></span>'+this._spark(key,color)+'</button>';
  }

  _escape(value) {
    return String(value ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  }

  _card(title, body, extra = "") {
    return '<section class="panel '+extra+'"><h2>'+title+'</h2>'+body+'</section>';
  }

  _link(page, title) {
    return '<button class="text-link" data-page="'+page+'">'+title+' '+this._icon("arrow-right")+'</button>';
  }

  _statusRow(label,key, fault = false) {
    const s = this._state(key,"");
    const known = s === "on" || s === "off";
    return '<div class="control"><span>'+label+'</span><span class="pill '+(!known?"neutral":s==="on"?(fault?"bad":"good"):(fault?"good":"neutral"))+'"><i></i>'+(!known?"Nicht verfügbar":fault?(s==="on"?"Störung":"Keine Störung"):(s==="on"?"Aktiv":"Inaktiv"))+'</span></div>';
  }

  _reading(label,key) {
    return '<div class="control"><span>'+label+'</span><strong>'+this._escape(this._state(key))+'</strong></div>';
  }

  _modeOptions() {
    const id = this._resolvedId("roomClimate"), e = id && this._hass.states[id];
    if (!id?.startsWith("climate.") || !e || ["unknown","unavailable"].includes(e.state)) return [];
    return Array.isArray(e.attributes.preset_modes) ? e.attributes.preset_modes.filter(p => typeof p === "string" && p !== "none") : [];
  }

  _modeLabel(preset) {
    return String(preset).replace(/^[^\p{L}\p{N}]+/u,"").trim() || preset;
  }

  _modeConfirmed(preset) {
    const status = this._state("heatingMode", "");
    if (status) return this._normalize(status) === this._normalize(preset);
    const climate = this._entity("roomClimate");
    return climate?.attributes.preset_mode === preset;
  }

  _modeControls() {
    const options = this._modeOptions();
    const status = this._state("heatingMode", "") || this._entity("roomClimate")?.attributes.preset_mode || "Nicht verfügbar";
    const pending = this._modePending;
    const icons = {"aus":"power","nur warmwasser":"water-outline","heizung und warmwasser":"fire","nur nachtabsenkung":"weather-night","dauerhaft tagbetrieb":"white-balance-sunny"};
    return '<div class="mode-current"><span class="mode-state-label">Aktuelle Heizungsbetriebsart</span><strong>'+this._escape(this._modeLabel(status))+'</strong></div>'+
      (options.length ? '<div class="mode-options" role="group" aria-label="Heizmodus auswählen">'+options.map(p=>{
        const active=this._modeConfirmed(p);
        return '<button class="mode-option '+(active?"selected":"")+'" type="button" data-heating-mode="'+this._escape(p)+'" aria-pressed="'+active+'" '+(pending?"disabled":"")+'>'+this._icon(icons[this._normalize(p)] || "thermostat")+'<span>'+this._escape(this._modeLabel(p))+'</span>'+(active?this._icon("check-circle-outline"):"")+'</button>';
      }).join("")+'</div>' : '<p class="curve-note">Keine auswählbaren Betriebsarten vom Raumthermostat verfügbar.</p>')+
      '<p class="write-status" role="status">'+this._escape(this._modeMessage || "")+'</p>';
  }

  _reconcileControls() {
    if (this._modePending && this._modeConfirmed(this._modePending.value)) {
      clearTimeout(this._modePending.timer); this._modePending=null;
      this._modeMessage=this._state("heatingMode","") ? "Betriebsart zurückgemeldet." : "Betriebsart von Home Assistant gemeldet.";
    }
    for (const [key,pending] of Object.entries(this._curvePending)) {
      const current=this._curveSetting(key);
      if (current.id===pending.id && current.live!==null && Math.abs(current.live-pending.value)<0.0001) {
        clearTimeout(pending.timer); delete this._curvePending[key]; delete this._curveDraft[key];
        this._curveMessages[key]="Wert zurückgemeldet.";
      }
    }
  }

  async _setHeatingMode(preset) {
    if(this._modePending || !this._modeOptions().includes(preset) || this._modeConfirmed(preset)) return;
    const id=this._resolvedId("roomClimate");
    const pending={value:preset};
    this._modePending=pending; this._modeMessage="Betriebsart wird angefordert …";
    pending.timer=setTimeout(()=>{
      if(this._modePending!==pending)return;
      this._modePending=null; this._modeMessage="Keine passende Rückmeldung. Bitte Verbindung prüfen."; this._render();
    },20000);
    this._render();
    try {
      await this._hass.callService("climate","set_preset_mode",{entity_id:id,preset_mode:preset});
      this._reconcileControls();
    } catch(error) {
      if(this._modePending===pending){clearTimeout(pending.timer);this._modePending=null;this._modeMessage="Modus konnte nicht gesendet werden.";}
      console.error("Vitodens Cockpit: Betriebsart",error);
    }
    this._render();
  }

  _curveSetting(key) {
    const exact=this._ids()[key];
    const aliases=[this._normalize("Heizkurve "+(key==="slope"?"Neigung":"Niveau")+" einstellen"),this._normalize("Heizkurve "+(key==="slope"?"Neigung":"Niveau"))];
    const states=this._hass?.states || {};
    let id=states[exact] ? exact : undefined;
    if(!id){
      const matches=Object.entries(states).filter(([id,e])=>id.startsWith("number.") && aliases.some(alias=>{
        const name=this._normalize(e.attributes?.friendly_name), slug=this._normalize(id.split(".")[1]);
        return name===alias || name.endsWith(" "+alias) || slug===alias || slug.endsWith(" "+alias);
      }));
      if(matches.length===1) id=matches[0][0];
    }
    const entity=id && states[id], attr=entity?.attributes || {};
    const numeric=v=>v!==null && v!==undefined && v!=="" && Number.isFinite(Number(v)) ? Number(v):null;
    const live=numeric(entity?.state);
    const readId=key==="slope"?"sensor.heizkurve_neigung":"sensor.heizkurve_niveau";
    const read=numeric(states[readId]?.state) ?? numeric(this._state(key,""));
    const min=numeric(attr.min) ?? (key==="slope"?0.2:0);
    const max=numeric(attr.max) ?? (key==="slope"?3.5:40);
    const step=numeric(attr.step) ?? (key==="slope"?0.1:1);
    const usable=!!entity && live!==null && step>0 && max>=min;
    return {id,live,actual:live ?? read,min,max,step,usable,value:this._curveDraft[key] ?? live ?? read};
  }

  _curveValid(setting,value) {
    if(!setting.usable || !Number.isFinite(value) || value<setting.min-1e-8 || value>setting.max+1e-8) return false;
    const n=(value-setting.min)/setting.step;
    return Math.abs(n-Math.round(n))<0.0001;
  }

  _curveFmt(value,key) {
    return Number.isFinite(value) ? value.toLocaleString("de-DE",{minimumFractionDigits:key==="slope"?1:0,maximumFractionDigits:key==="slope"?2:1}) : "—";
  }

  _curveRoomSetpoint() {
    // The main ESPHome thermostat publishes the setpoint of the active temperature mode.
    const entity=this._entity("roomClimate");
    const raw=entity?.attributes?.temperature;
    if(!entity || ["unknown","unavailable"].includes(entity.state) || raw===null || raw===undefined || raw==="") return null;
    const value=Number(raw);
    return Number.isFinite(value) && value>=0 && value<=60 ? value : null;
  }

  _curveLiveValue(key) {
    if(key==="roomTarget"){
      const value=this._curveRoomSetpoint();
      return value===null ? "Nicht verfügbar" : value.toLocaleString("de-DE",{minimumFractionDigits:1,maximumFractionDigits:1})+" °C";
    }
    const value=this._number(key,1);
    return value==="—" ? "Nicht verfügbar" : value+" °C";
  }

  _updateCurveLive() {
    const graph=this.shadowRoot.querySelector("[data-curve-graph]");
    if(graph)graph.innerHTML=this._curveGraph();
    for(const key of ["outside","flow","roomTarget"]){
      const metric=this.shadowRoot.querySelector('[data-curve-live="'+key+'"]');
      if(metric)metric.textContent=this._curveLiveValue(key);
    }
  }

  _curveChart(slope,level,actualSlope,actualLevel,roomTarget=this._curveRoomSetpoint()) {
    if(!Number.isFinite(roomTarget))return '<div class="curve-empty">Raum-Solltemperatur nicht verfügbar. Die Heizkurve wird angezeigt, sobald der Raumthermostat einen gültigen Sollwert liefert.</div>';
    const W=720,H=340,L=62,R=22,T=26,B=58, PW=W-L-R,PH=H-T-B;
    const outside=Number(this._state("outside","NaN")), flow=Number(this._state("flow","NaN"));
    // Illustrative weather compensation model, not the controller's internal algorithm.
    const modeled=(x,s,n)=>roomTarget+n+s*20*Math.pow(Math.max(0,roomTarget-x)/20,0.8);
    const xMin=-30,xMax=Math.max(20,Math.ceil(roomTarget/10)*10);
    const valid=Number.isFinite(slope)&&Number.isFinite(level);
    const actualValid=Number.isFinite(actualSlope)&&Number.isFinite(actualLevel);
    if(!valid&&!actualValid)return '<div class="curve-empty">Noch keine Werte für Neigung und Niveau verfügbar.</div>';
    const visibleActual=Number.isFinite(outside)&&Number.isFinite(flow)&&outside>=xMin&&outside<=xMax;
    const minY=Math.min(0,Math.floor(Math.min(valid?modeled(xMax,slope,level):0,actualValid?modeled(xMax,actualSlope,actualLevel):0,visibleActual?flow:0)/10)*10);
    const maxY=Math.max(80,Math.ceil(Math.max(valid?modeled(xMin,slope,level):0,actualValid?modeled(xMin,actualSlope,actualLevel):0,visibleActual?flow:0)/10)*10);
    const x=v=>L+(v-xMin)/(xMax-xMin)*PW, y=v=>T+(maxY-v)/(maxY-minY)*PH;
    const path=(s,n)=>Array.from({length:xMax-xMin+1},(_,i)=>(i?"L":"M")+x(i+xMin).toFixed(2)+" "+y(modeled(i+xMin,s,n)).toFixed(2)).join(" ");
    const ystep=Math.max(10,Math.ceil((maxY-minY)/60)*10);
    let grid="";
    for(let v=minY;v<=maxY;v+=ystep)grid+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-10)+'" y="'+(y(v)+4)+'" text-anchor="end">'+v+'</text>';
    for(let v=xMin;v<=xMax;v+=10)grid+='<line x1="'+x(v)+'" x2="'+x(v)+'" y1="'+T+'" y2="'+(H-B)+'"/><text x="'+x(v)+'" y="'+(H-B+22)+'" text-anchor="middle">'+v+'</text>';
    const changed=valid&&actualValid&&(Math.abs(slope-actualSlope)>0.0001||Math.abs(level-actualLevel)>0.0001);
    const actualLine=changed?'<path class="curve-old" d="'+path(actualSlope,actualLevel)+'"/>':"";
    const line=valid?'<path class="curve-line" d="'+path(slope,level)+'"/>':actualValid?'<path class="curve-line" d="'+path(actualSlope,actualLevel)+'"/>':"";
    const marker=visibleActual?'<circle cx="'+x(outside)+'" cy="'+y(flow)+'" r="6" class="curve-marker"><title>Gemessen: '+this._curveFmt(outside,"slope")+' °C außen, '+this._curveFmt(flow,"slope")+' °C Vorlauf</title></circle>':"";
    return '<svg class="curve-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Heizkurve als Orientierungsmodell; Vorlauf in Abhängigkeit von der Außentemperatur"><g class="curve-grid">'+grid+'</g><text class="curve-axis" x="'+L+'" y="15">Vorlauf (°C)</text><text class="curve-axis" x="'+(L+PW/2)+'" y="'+(H-9)+'" text-anchor="middle">Außentemperatur (°C)</text>'+actualLine+line+marker+'</svg><div class="curve-legend"><span><i class="legend-line"></i>'+(changed?"Vorschau":"Aktuelle Modellkurve")+'</span>'+(changed?'<span><i class="legend-old"></i>Bisherige Modellkurve</span>':"")+(visibleActual?'<span><i class="legend-point"></i>Aktueller Messpunkt</span>':"")+'</div>';
  }

  _curveGraph() {
    const s=this._curveSetting("slope"), n=this._curveSetting("level");
    return this._curveChart(s.value,n.value,s.actual,n.actual,this._curveRoomSetpoint());
  }

  _curveControl(key,title,description) {
    const c=this._curveSetting(key), pending=this._curvePending[key];
    const value=c.value, changed=c.usable&&this._curveValid(c,value)&&Math.abs(value-c.live)>0.0001;
    return '<div class="curve-control"><div class="curve-control-head"><div><strong>'+title+'</strong><p>'+description+'</p></div><output data-curve-output="'+key+'">'+this._curveFmt(value,key)+(key==="level"?" K":"")+'</output></div><div class="curve-adjust"><button data-curve-step="'+key+'" data-direction="-1" aria-label="'+title+' senken" '+(!c.usable||pending?"disabled":"")+' >−</button><input data-curve-input="'+key+'" type="range" min="'+c.min+'" max="'+c.max+'" step="'+c.step+'" value="'+(value??c.min)+'" aria-label="'+title+'" '+(!c.usable||pending?"disabled":"")+'><button data-curve-step="'+key+'" data-direction="1" aria-label="'+title+' erhöhen" '+(!c.usable||pending?"disabled":"")+' >+</button></div><div class="curve-bounds"><span>'+this._curveFmt(c.min,key)+'</span><span>'+this._curveFmt(c.max,key)+'</span></div><div class="curve-control-foot"><span>Aktuell: <b>'+this._curveFmt(c.actual,key)+'</b></span><button data-curve-save="'+key+'" '+(!changed||pending?"disabled":"")+'>'+(pending?"Warte auf Rückmeldung …":"Übernehmen")+'</button></div><p data-curve-message="'+key+'" class="write-status" role="status">'+this._escape(!c.usable?"Schreibbare Number-Entität nicht verfügbar.":this._curveMessages[key] || "")+'</p></div>';
  }

  _curvePage() {
    return '<div class="curve-layout">'+this._card("Grafische Heizkurve",'<div class="curve-live"><div><small>Außentemperatur</small><strong data-curve-live="outside">'+this._curveLiveValue("outside")+'</strong></div><div><small>Vorlauf gemessen</small><strong data-curve-live="flow">'+this._curveLiveValue("flow")+'</strong></div><div class="curve-room-target"><small>Raum-Solltemperatur</small><strong data-curve-live="roomTarget">'+this._curveLiveValue("roomTarget")+'</strong></div></div><div data-curve-graph>'+this._curveGraph()+'</div><p class="curve-note">Orientierungsmodell auf Basis der aktuellen Raum-Solltemperatur des Raumthermostats, keine exakte Viessmann-Reglerkennlinie. Der Messpunkt zeigt den tatsächlichen Vorlauf; Betriebszustand und Regelung können ihn beeinflussen.</p>')+this._card("Heizkurve einstellen",this._curveControl("slope","Neigung","Steilheit bei sinkender Außentemperatur")+this._curveControl("level","Niveau","Verschiebung der Kennlinie nach oben oder unten")+'<p class="curve-note">Änderungen erscheinen zunächst als Vorschau. Erst „Übernehmen“ schreibt den jeweiligen Wert an die Heizung.</p>')+'</div>';
  }

  _previewCurve(key,value) {
    const c=this._curveSetting(key);
    if(this._curvePending[key]||!this._curveValid(c,value))return;
    this._curveDraft[key]=value; delete this._curveMessages[key];
    const output=this.shadowRoot.querySelector('[data-curve-output="'+key+'"]');
    const input=this.shadowRoot.querySelector('[data-curve-input="'+key+'"]');
    const save=this.shadowRoot.querySelector('[data-curve-save="'+key+'"]');
    const msg=this.shadowRoot.querySelector('[data-curve-message="'+key+'"]');
    const graph=this.shadowRoot.querySelector("[data-curve-graph]");
    if(output)output.textContent=this._curveFmt(value,key)+(key==="level"?" K":"");
    if(input)input.value=value;
    if(save)save.disabled=Math.abs(value-c.live)<0.0001;
    if(msg)msg.textContent="";
    if(graph)graph.innerHTML=this._curveGraph();
  }

  async _saveCurve(key) {
    const c=this._curveSetting(key),value=this._curveDraft[key];
    if(this._curvePending[key]||!this._curveValid(c,value)||Math.abs(value-c.live)<0.0001)return;
    const pending={id:c.id,value};
    this._curvePending[key]=pending;this._curveMessages[key]="Schreibbefehl wird gesendet …";
    pending.timer=setTimeout(()=>{
      if(this._curvePending[key]!==pending)return;
      delete this._curvePending[key];
      this._curveMessages[key]="Keine passende Rückmeldung – Vorschau bleibt erhalten.";
      this._render();
    },20000);
    this._render();
    try{
      await this._hass.callService("number","set_value",{entity_id:c.id,value});
      this._reconcileControls();
    }catch(error){
      if(this._curvePending[key]===pending){clearTimeout(pending.timer);delete this._curvePending[key];this._curveMessages[key]="Schreiben fehlgeschlagen – Vorschau bleibt erhalten.";}
      console.error("Vitodens Cockpit: Heizkurve",error);
    }
    this._render();
  }

  _styles() { return `
    :host{display:block;font-family:Inter,Roboto,"Segoe UI",sans-serif;font-size:14px;min-width:0}
    *{box-sizing:border-box}
    .page,.history-backdrop{--bg:#f4f6f8;--surface:#fff;--soft:#f4f7f8;--ink:#172a38;--muted:#607482;--line:#e1e8ec;--brand:#087f72;--good:#11785d;--goodbg:#e6f5ee;--bad:#aa3d37;--badbg:#fff0ed;--shadow:0 3px 16px #163c4e07;color:var(--ink);background:var(--bg)}
    .dark{--bg:#101a21;--surface:#18252e;--soft:#21323d;--ink:#edf5f6;--muted:#a3b8c2;--line:#2c414e;--brand:#66ddc2;--good:#92dfba;--goodbg:#163c34;--bad:#ffaaa0;--badbg:#482a2c;--shadow:0 3px 16px #0001;color-scheme:dark}
    .page{min-height:100vh;padding:24px clamp(14px,3vw,42px);overflow:hidden}
    .shell{max-width:1280px;margin:auto;min-width:0}
    .topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:24px;min-width:0}
    .brand{display:flex;align-items:center;gap:11px;min-width:0}.brand strong{display:block;font-size:27px;font-weight:800;letter-spacing:-1.6px;line-height:1}.brand small{font-size:9px;letter-spacing:2.5px;font-weight:750;color:var(--muted)}.brand-accent{color:var(--brand)}
    .logo{width:44px;height:44px;display:grid;place-items:center;background:#087f72;color:#fff;border-radius:15px;flex:none}.logo ha-icon{--mdc-icon-size:26px}
    button{font:inherit;color:var(--ink);cursor:pointer;border:1px solid var(--line);border-radius:11px;background:var(--surface);padding:10px 14px;min-height:40px;font-weight:600;transition:background .15s,box-shadow .15s}
    button:hover{background:var(--soft)}button:focus-visible,input:focus-visible{outline:2px solid var(--brand);outline-offset:3px}button:disabled{opacity:.55;cursor:not-allowed}
    ha-icon{--mdc-icon-size:20px;vertical-align:middle;flex:none}
    .menu-toggle{display:grid;place-items:center;padding:0;width:42px;height:42px;flex:none}.menu-toggle ha-icon{--mdc-icon-size:24px}
    .connection,.pill{display:inline-flex;align-items:center;gap:7px;border-radius:40px;padding:7px 11px;font-size:12px;font-weight:650;background:var(--goodbg);color:var(--good);white-space:nowrap}
    i{display:inline-block;width:7px;height:7px;background:currentColor;border-radius:50%;flex:none}.bad{background:var(--badbg);color:var(--bad)}.neutral{background:var(--soft);color:var(--muted)}
    .nav{display:flex;flex-flow:row nowrap;gap:5px;max-width:100%;overflow-x:auto;scrollbar-width:thin;padding:5px;background:var(--surface);border:1px solid var(--line);border-radius:16px;margin-bottom:27px}
    .nav button{display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;flex:1 0 auto;background:transparent;color:var(--muted);border:0;border-radius:11px;padding:11px 16px}
    .nav button.active{background:var(--goodbg);color:var(--brand);font-weight:750}.nav button:hover{background:var(--soft)}
    .titlebar{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:17px}.titlebar h1{font-size:clamp(25px,3vw,34px);letter-spacing:-1.1px;margin:0;font-weight:750}.titlebar>span{font-size:12px;color:var(--muted);text-align:right}
    .hero{border-radius:23px;background:linear-gradient(112deg,#123c40,#14695e);color:#eafaf4;padding:clamp(21px,3vw,34px);display:grid;grid-template-columns:1.55fr 1fr;gap:24px;align-items:center;margin-bottom:18px;box-shadow:0 8px 26px #12594d22}
    .hero-kicker{display:flex;gap:7px;align-items:center;color:#b9dfd4;font-size:13px;font-weight:600}.hero h2{font-size:clamp(25px,3vw,39px);line-height:1.12;letter-spacing:-1px;margin:13px 0 6px;overflow-wrap:anywhere}.hero p{margin:0 0 15px;color:#c1e6db}.hero-chip{display:inline-flex;align-items:center;gap:7px;background:#ffffff20;border:1px solid #ffffff25;border-radius:30px;font-size:12px;padding:7px 10px}.hero-chip.fault{background:#a53f36;color:#fff4f1}.hero-reading{border-left:1px solid #ffffff33;padding-left:28px;min-width:0}.hero-reading>span{color:#c1e6db;font-size:13px}.hero-reading strong{display:block;font-size:clamp(38px,5vw,62px);font-weight:650;letter-spacing:-2px;white-space:nowrap;margin:5px 0}.hero-reading small{font-size:19px;letter-spacing:0;font-weight:450}.hero-meter{height:6px;border-radius:20px;background:#ffffff25;max-width:220px;overflow:hidden}.hero-meter span{display:block;height:100%;background:#a1e6c6;border-radius:20px}
    .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin-bottom:18px}.metric{display:flex;flex-direction:column;align-items:stretch;text-align:left;background:var(--surface);border:1px solid var(--line);border-radius:19px;min-width:0;padding:16px;box-shadow:var(--shadow);overflow:hidden;min-height:144px}.metric:hover{box-shadow:0 5px 20px #163c4e18}.metric-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:11px}.metric-icon{display:grid;place-items:center;width:39px;height:39px;border-radius:13px;background:color-mix(in srgb,var(--accent) 15%,var(--surface));color:var(--accent)}.chart-icon{color:var(--muted)}.chart-icon ha-icon{--mdc-icon-size:17px}.metric-label{color:var(--muted);font-size:12px;font-weight:600;overflow-wrap:anywhere}.metric-value{font-size:clamp(24px,3vw,35px);font-weight:700;letter-spacing:-1.1px;line-height:1.4;white-space:nowrap}.metric-value small{font-size:12px;letter-spacing:0;color:var(--muted);font-weight:500}.spark{height:23px;width:100%;display:block;margin-top:3px}.spark:empty{display:none}
    .split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;margin-bottom:15px}.panel{padding:21px;border-radius:20px;border:1px solid var(--line);background:var(--surface);min-width:0;box-shadow:var(--shadow)}.panel h2{font-size:17px;font-weight:750;letter-spacing:-.3px;margin:0 0 15px}.panel .metrics{grid-template-columns:repeat(2,minmax(0,1fr));margin:0}.panel .metric{box-shadow:none;background:var(--soft);min-height:120px;padding:12px}.panel .metric-value{font-size:26px}.control,.climate{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:49px;padding:10px 0;border-bottom:1px solid var(--line)}.control:last-child,.climate:last-child{border-bottom:0}.control strong{text-align:right;font-size:13px;overflow-wrap:anywhere;min-width:0}.control>span:first-child{color:var(--muted);min-width:0}.climate label{display:block;color:var(--muted);font-size:12px;margin-bottom:3px}.climate strong{font-size:24px;letter-spacing:-.6px}.climate-buttons{display:flex;gap:7px}.climate-buttons button{width:45px;height:45px;font-size:22px;padding:0;background:var(--soft)}.control button.active{background:var(--goodbg);color:var(--good)}.text-link{display:flex;align-items:center;gap:5px;border:0;background:transparent;color:var(--brand);padding:10px 0 0;min-height:38px;font-size:13px}.text-link ha-icon{--mdc-icon-size:16px}em{font-size:11px;font-style:normal;color:var(--muted)}
    .schedule-panel{margin-bottom:18px}.schedule-description,.schedule-note,.schedule-day small,.schedule-status{font-size:12px;color:var(--muted)}.schedule-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:15px 0 20px}.schedule-tab.selected{background:var(--goodbg);color:var(--brand);border-color:var(--brand)}.schedule-row{display:grid;grid-template-columns:112px minmax(0,1fr) auto;gap:8px 12px;align-items:center;padding:15px 0;border-top:1px solid var(--line)}.schedule-day strong,.schedule-day small{display:block;overflow-wrap:anywhere}.schedule-day small{margin-top:5px}.schedule-text-field{min-width:0}.schedule-text-field span{display:block;font-size:11px;color:var(--muted);margin-bottom:4px}.schedule-text-field input{width:100%;min-width:0;border:1px solid var(--line);border-radius:9px;background:var(--soft);color:var(--ink);font:inherit;padding:12px}.schedule-save{background:var(--brand);color:var(--surface);border:0;align-self:end}.schedule-status{grid-column:2/-1;min-height:14px}.schedule-note{line-height:1.55;margin-top:14px}.timeline{height:13px;position:relative;background:var(--soft);border:1px solid var(--line);border-radius:5px;overflow:hidden;margin-top:7px}.timeline span{position:absolute;height:100%;background:var(--brand);border-radius:2px}.timeline-labels{display:flex;justify-content:space-between;color:var(--muted);font-size:9px;margin-top:3px}
    .mode-current{display:flex;flex-direction:column;gap:4px;padding:13px 15px;background:var(--goodbg);border-radius:13px;margin:0 0 12px;color:var(--good)}
    .mode-state-label{font-size:11px;font-weight:600}.mode-current strong{font-size:18px;line-height:1.3}
    .mode-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.mode-option{display:flex;align-items:center;text-align:left;gap:8px;min-height:46px;padding:10px;font-size:12px;line-height:1.35;white-space:normal}.mode-option span{flex:1;min-width:0;overflow-wrap:anywhere}.mode-option ha-icon{--mdc-icon-size:18px;color:var(--muted)}.mode-option.selected{background:var(--goodbg);border-color:var(--brand);color:var(--brand)}.mode-option.selected ha-icon{color:var(--brand)}
    .write-status{font-size:12px;color:var(--muted);line-height:1.45;margin:8px 0;min-height:0}.write-status:empty{display:none}
    .curve-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);align-items:start;gap:16px}
    .curve-live{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:16px}.curve-live>div{background:var(--soft);border:1px solid var(--line);border-radius:13px;padding:12px 14px;min-width:0}.curve-live .curve-room-target{background:var(--goodbg);border-color:var(--brand)}.curve-room-target strong{color:var(--brand)}.curve-live small{display:block;color:var(--muted);font-size:12px}.curve-live strong{font-size:clamp(16px,2vw,24px);letter-spacing:-.6px;display:block;margin-top:3px;overflow-wrap:anywhere}
    .curve-svg{display:block;width:100%;height:auto;overflow:visible}.curve-grid line{stroke:var(--line);stroke-width:1}.curve-grid text,.curve-axis{fill:var(--muted);font-family:inherit;font-size:14px}.curve-axis{font-weight:650}.curve-line,.curve-old{fill:none;stroke:var(--brand);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}.curve-old{stroke:var(--muted);stroke-dasharray:6 6;stroke-width:2}.curve-marker{fill:#e87945;stroke:var(--surface);stroke-width:2;vector-effect:non-scaling-stroke}
    .curve-empty{min-height:200px;background:var(--soft);border-radius:14px;display:grid;place-items:center;text-align:center;padding:20px;color:var(--muted)}.curve-legend{display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:center;margin:5px 0 14px;font-size:11px;color:var(--muted)}.curve-legend span{display:inline-flex;align-items:center;gap:6px}.curve-legend i{width:20px;height:3px;border-radius:4px;background:var(--brand)}.curve-legend .legend-old{height:0;border-top:2px dashed var(--muted);background:none}.curve-legend .legend-point{width:9px;height:9px;background:#e87945;border-radius:50%}
    .curve-note{font-size:12px;color:var(--muted);line-height:1.5;margin:12px 0 0}.curve-control{padding:15px 0;border-top:1px solid var(--line)}.curve-control-head{display:flex;justify-content:space-between;align-items:start;gap:12px}.curve-control-head strong{font-size:16px}.curve-control-head p{font-size:12px;color:var(--muted);margin:4px 0 12px}.curve-control output{font-size:28px;color:var(--brand);font-weight:750;white-space:nowrap}
    .curve-adjust{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;align-items:center;gap:9px}.curve-adjust button{padding:0;font-size:22px;background:var(--soft)}.curve-adjust input{width:100%;min-width:0;accent-color:var(--brand);height:32px;margin:0;cursor:pointer}.curve-bounds{display:flex;justify-content:space-between;margin:0 49px 12px;font-size:11px;color:var(--muted)}.curve-control-foot{display:flex;justify-content:space-between;gap:6px;align-items:center;color:var(--muted);font-size:12px}.curve-control-foot button{background:var(--goodbg);color:var(--brand);font-size:12px}.curve-control-foot button:disabled{opacity:.55}
    @media(max-width:1000px){.curve-layout{grid-template-columns:1fr}}.narrow .curve-layout{grid-template-columns:1fr}
    @media(max-width:520px){.curve-live{grid-template-columns:repeat(2,minmax(0,1fr))}.curve-live .curve-room-target{grid-column:1/-1}.curve-live strong{font-size:19px}.curve-live>div{padding:10px}.curve-control output{font-size:24px}.mode-options{grid-template-columns:1fr}.curve-grid text,.curve-axis{font-size:17px}.curve-legend{justify-content:flex-start}}

    .notice{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;margin-bottom:12px;border-radius:12px;background:var(--badbg);color:var(--bad)}
    footer{text-align:right;color:var(--muted);font-size:11px;margin:19px 0 0}
    .history-backdrop{position:fixed;inset:0;z-index:9999;background:#071e2a99;display:grid;place-items:center;padding:16px;backdrop-filter:blur(4px)}.history-dialog{width:min(760px,100%);max-height:90vh;overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:22px;padding:24px;box-shadow:0 24px 80px #0004}.history-head{display:flex;justify-content:space-between;gap:12px}.history-head h2{margin:6px 0;font-size:24px}.history-kicker,.history-sub,.history-foot{font-size:12px;color:var(--muted)}.history-close{font-size:23px;align-self:start}.history-range{display:flex;gap:7px;flex-wrap:wrap;margin-top:18px}.history-range button.selected{background:var(--goodbg);color:var(--brand)}.history-current{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:16px 0}.history-current strong{font-size:32px}.history-current small,.history-current span{font-size:13px;color:var(--muted)}.history-chart{height:245px;background:var(--soft);border-radius:15px;padding:14px}.history-chart svg{width:100%;height:100%;overflow:visible}.history-chart line{stroke:var(--line);stroke-width:1}.history-chart polyline{fill:none;stroke:var(--history-accent);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linecap:round;stroke-linejoin:round}.history-empty{display:grid;place-items:center;height:100%;text-align:center;color:var(--muted)}.history-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:14px 0}.history-stats div{padding:12px;background:var(--soft);border-radius:10px}.history-stats span{display:block;color:var(--muted);font-size:10px;margin-bottom:4px}
    .history-chart{height:auto;min-height:180px;padding:12px 8px}.history-chart svg{height:auto;display:block;overflow:visible}.history-grid line{stroke:var(--line);stroke-width:1}.history-grid text,.history-axis{fill:var(--muted);font-family:inherit;font-size:12px}.history-axis{font-weight:650}.history-series{stroke:var(--history-accent);stroke-width:2.2;fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}.history-band{fill:var(--history-accent);fill-opacity:.14;stroke:none}.history-chart .history-range-line{stroke:var(--history-accent);stroke-opacity:.35;stroke-width:3}.history-point{fill:var(--history-accent);fill-opacity:0}.history-point.visible,.history-point:hover{fill-opacity:1}.history-value-label{display:block;font-size:11px;color:var(--muted);margin-bottom:3px}.history-legend{display:flex;justify-content:center;flex-wrap:wrap;gap:6px 16px;font-size:11px;color:var(--muted);padding:3px 4px 8px}.history-legend span{display:inline-flex;align-items:center;gap:6px}.history-legend i{width:18px;height:3px;border-radius:4px;background:var(--history-accent)}.history-legend i.band{height:9px;opacity:.3}.history-empty{min-height:180px;padding:12px}.history-foot{text-align:left;line-height:1.45}
    @media(max-width:1100px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:700px){.page{padding:15px 12px}.topbar{margin-bottom:14px}.nav{margin-bottom:20px}.nav button{flex:0 0 auto;padding:10px 12px}.split{grid-template-columns:1fr;gap:12px}.hero{grid-template-columns:1fr;gap:15px}.hero-reading{border-left:0;border-top:1px solid #ffffff33;padding:13px 0 0}.metrics{gap:9px}.metric{padding:12px;min-height:126px}.panel{padding:16px}.schedule-row{grid-template-columns:minmax(0,1fr) auto}.schedule-day{grid-column:1/-1}.schedule-status{grid-column:1/-1}.history-dialog{padding:15px}.history-chart{height:auto;min-height:180px}}
    @media(max-width:390px){.brand strong{font-size:23px}.logo{display:none}.connection{font-size:10px;padding:6px 8px}.metric-value{font-size:23px}.titlebar>span{font-size:10px}}
    .narrow .nav button{flex:0 0 auto}
  `; }

  _render() {
    if (!this.shadowRoot || !this._hass) return;
    const page = this._activePage || "overview";
    const tabs = {overview:["Übersicht","view-dashboard-outline"],heating:["Heizung","radiator"],curve:["Heizkurve","chart-line"],hotwater:["Warmwasser","water-outline"],diagnostics:["Diagnose","pulse"],schedules:["Zeitpläne","calendar-clock"]};
    const m = (title,key,icon,color,unit,digits) => this._metric(title,key,icon,color,unit,digits);
    const metrics = (...items) => '<div class="metrics">'+items.join("")+'</div>';
    const outside = () => m("Außentemperatur","outside","weather-partly-cloudy","#478ed9","°C");
    const boiler = () => m("Kesseltemperatur","boiler","fire","#e87945","°C");
    const flow = () => m("Vorlauftemperatur","flow","thermometer-lines","#e87945","°C");
    const power = () => m("Brennerleistung","power","gauge","#d99b37","%",0);
    const room = () => m("Raumtemperatur","room","home-thermometer-outline","#299c88","°C");
    const water = () => m("Speichertemperatur","dhw","water-thermometer-outline","#478ed9","°C");
    const pump = () => m("Pumpendrehzahl","pump","pump","#299c88","%",0);
    const fault = this._state("fault","");
    const connected = this._state("connection","");
    const burner = this._state("burner","");
    const status = this._escape(this._state("status","Heizstatus nicht verfügbar"));
    const connectionLabel = connected==="on"?"Optolink verbunden":connected==="off"?"Optolink getrennt":"Home Assistant";
    const hero = '<section class="hero"><div><div class="hero-kicker">'+this._icon("home-thermometer-outline")+' Heizungsanlage</div><h2>'+status+'</h2><p>'+ (burner==="on"?"Brenner läuft":burner==="off"?"Brenner in Bereitschaft":"Brennerstatus nicht verfügbar")+'</p><span class="hero-chip '+(fault==="on"?"fault":"")+'"><i></i>'+ (fault==="on"?"Störung erkannt":fault==="off"?"Keine Störung":"Störungsstatus unbekannt")+'</span></div><div class="hero-reading"><span>Kesseltemperatur</span><strong>'+this._number("boiler")+'<small> °C</small></strong><div class="hero-meter"><span style="width:'+Math.max(0,Math.min(100,Number(this._state("boiler","0"))||0))+'%"></span></div></div></section>';
    const controls = this._card("Temperaturregelung",this._climate("roomClimate","Raum-Solltemperatur")+this._climate("dhwClimate","Warmwasser-Solltemperatur"));
    const mode = this._card("Betriebsmodus",this._modeControls()+this._switch("eco","Sparbetrieb","☾")+this._switch("party","Partybetrieb","✦")+this._reading("Temperaturmodus","temperatureMode"));
    let body;
    if(page==="overview") body = hero+metrics(outside(),flow(),room(),water())+'<div class="split">'+mode+controls+'</div><div class="split">'+this._card("Anlagenstatus",this._statusRow("Brenner","burner")+this._statusRow("Speicherladepumpe","dhwPump")+this._statusRow("Zirkulationspumpe","circulation")+this._link("diagnostics","Zur Diagnose"))+this._card("Leistung & Betrieb",metrics(power(),pump())+this._link("heating","Heizungsdetails"))+'</div>';
    if(page==="heating") body = metrics(outside(),boiler(),flow(),room(),power(),pump(),m("Interne Pumpe","internalSpeed","pump","#299c88","%",0),m("Volumenstrom","volume","waves","#478ed9","l/h",0))+'<div class="split">'+this._card("Raumtemperatur",this._climate("roomClimate","Raum-Solltemperatur")+this._climate("reducedClimate","Reduzierte Temperatur")+this._climate("comfortClimate","Komforttemperatur"))+mode+'</div><div class="split">'+this._card("Heizkurve",this._reading("Neigung","slope")+this._reading("Niveau","level")+this._reading("Heizungsbetriebsart","heatingMode")+this._link("curve","Heizkurve einstellen"))+this._card("Heizkreis",this._statusRow("Interne Pumpe","internalPump")+this._statusRow("Frostschutz","frost")+this._link("schedules","Heizzeiten bearbeiten"))+'</div>';
    if(page==="hotwater") body = metrics(water(),m("Warmwasser-Austritt","dhwOutlet","water-percent","#478ed9","°C"))+'<div class="split">'+this._card("Warmwasserregelung",this._climate("dhwClimate","Warmwasser-Solltemperatur")+this._reading("Warmwasserbereitung","dhwStatus")+this._link("schedules","Warmwasserzeiten bearbeiten"))+this._card("Pumpen & Zirkulation",this._statusRow("Speicherladepumpe","dhwPump")+this._statusRow("Zirkulationspumpe","circulation"))+'</div>';
    if(page==="diagnostics") body = metrics(m("Brennerstarts","starts","counter","#d99b37","",0),m("Betriebsstunden","runtime","clock-outline","#299c88","h",1),m("Abgastemperatur","exhaust","thermometer","#e87945","°C"),power())+'<div class="split">'+this._card("Systemstatus",this._statusRow("Heizungsstörung","fault",true)+this._statusRow("Feuerungsautomat verriegelt","lockout",true)+this._statusRow("Optolink-Verbindung","connection")+this._reading("Regelungskennung","controller")+this._reading("Heizungsinterne Uhrzeit","boilerClock"))+this._card("Fehlerhistorie",this._reading("Letzter Fehler","lastError")+Array.from({length:10},(_,i)=>this._reading("Eintrag "+(i+1),"error"+(i+1))).join(""))+'</div>';
    if(page==="schedules") body = this._scheduleCard();
    if(page==="curve") body = this._curvePage();
    const previous = this.shadowRoot.activeElement;
    if (previous && previous.matches && previous.matches("[data-schedule-input], [data-curve-input]") && !this._forceRender) return;
    const navScroll=this.shadowRoot.querySelector(".nav")?.scrollLeft || 0;
    this.shadowRoot.innerHTML = '<style>'+this._styles()+'</style><main class="page '+(this._isDark()?"dark ":"")+(this._narrow?"narrow":"")+'"><div class="shell"><header class="topbar"><div class="brand"><button class="menu-toggle" aria-label="Home Assistant Menü öffnen" title="Home Assistant Menü öffnen">'+this._icon("menu")+'</button><span class="logo">'+this._icon("fire")+'</span><div><strong>Vitodens<span class="brand-accent">.</span></strong><small>COCKPIT</small></div></div><div class="connection '+(connected==="off"?"bad":"")+'"><i></i>'+connectionLabel+'</div></header><nav class="nav" aria-label="Cockpit-Navigation">'+Object.entries(tabs).map(([id,[label,icon]])=>'<button data-page="'+id+'" '+(page===id?'class="active" aria-current="page"':'')+'>'+this._icon(icon)+'<span>'+label+'</span></button>').join("")+'</nav>'+(this._notice?'<div role="alert" class="notice">'+this._escape(this._notice)+' <button data-dismiss>Schließen</button></div>':'')+'<div class="titlebar"><h1>'+tabs[page][0]+'</h1><span>Live-Daten · '+new Date().toLocaleDateString("de-DE",{day:"numeric",month:"long"})+'</span></div>'+body+'<footer>Vitodens Cockpit · 2.1.2</footer></div></main>';

    this.shadowRoot.querySelector(".nav").scrollLeft=navScroll;
    this.shadowRoot.querySelector("[data-dismiss]")?.addEventListener("click",()=>{this._notice="";this._render();});
    const menuToggle = this.shadowRoot.querySelector(".menu-toggle");
    if (menuToggle) menuToggle.addEventListener("click", () => {
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true }));
    });
    this.shadowRoot.querySelectorAll("[data-page]").forEach(button => {
      button.addEventListener("click", () => {
        this._activePage = button.dataset.page;
        if (this._activePage==="schedules" && page==="hotwater") this._scheduleType="hotwater";
        if (this._activePage==="schedules" && page==="heating") this._scheduleType="heating";
        this._forceRender=true; this._render(); this._forceRender=false;
      });
    });
    this.shadowRoot.querySelectorAll("[data-heating-mode]").forEach(button=>button.addEventListener("click",()=>this._setHeatingMode(button.dataset.heatingMode)));
    this.shadowRoot.querySelectorAll("[data-curve-input]").forEach(input=>input.addEventListener("input",()=>this._previewCurve(input.dataset.curveInput,Number(input.value))));
    this.shadowRoot.querySelectorAll("[data-curve-step]").forEach(button=>button.addEventListener("click",()=>{const key=button.dataset.curveStep,c=this._curveSetting(key); const next=Math.min(c.max,Math.max(c.min,Math.round((c.value+Number(button.dataset.direction)*c.step)*10000)/10000));this._previewCurve(key,next);}));
    this.shadowRoot.querySelectorAll("[data-curve-save]").forEach(button=>button.addEventListener("click",()=>this._saveCurve(button.dataset.curveSave)));
    this.shadowRoot.querySelectorAll("[data-schedule-type]").forEach(button => button.addEventListener("click", () => { this._scheduleType = button.dataset.scheduleType; this._render(); }));
    this.shadowRoot.querySelectorAll("[data-schedule-input]").forEach(input => input.addEventListener("input", () => {
      const id = input.dataset.scheduleInput;
      this._scheduleDraft[id] = input.value.trim().replace(/\s+/g, " ");
      delete this._scheduleStatus[id];
      const row = input.closest(".schedule-row");
      const save = row && row.querySelector("[data-schedule-save]");
      if (save) save.disabled = !this._validSchedule(this._scheduleDraft[id]) || !!this._schedulePending[id];
      const timeline=row?.querySelector(".timeline"); if(timeline){timeline.outerHTML=this._timeline(input.value).split('<div class="timeline-labels">')[0];}
    }));
    this.shadowRoot.querySelectorAll("[data-schedule-save]").forEach(button => button.addEventListener("click", async () => {
      const id = button.dataset.scheduleSave;
      const value = (this._scheduleDraft[id] || "").trim().replace(/\s+/g, " ");
      if (!id || !id.startsWith("text.") || !this._hass.states[id] || ["unknown","unavailable"].includes(this._hass.states[id].state) || !this._validSchedule(value) || this._schedulePending[id]) return;
      button.disabled = true;
      const pending = {value};
      this._schedulePending[id] = pending;
      this._scheduleStatus[id] = "Schreibbefehl gesendet – warte auf Rücklesen …";
      this._render();
      try {
        await this._hass.callService("text", "set_value", {entity_id:id, value});
        const actual = this._hass.states[id] && this._hass.states[id].state;
        if (actual != null && !["unknown","unavailable"].includes(actual) && this._canonicalSchedule(actual) === this._canonicalSchedule(value)) {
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
        if (!state || !["on","off"].includes(state.state)) return;
        button.disabled = true;
        try {
          await this._hass.callService(entityId.split(".")[0], state.state === "on" ? "turn_off" : "turn_on", {entity_id: entityId});
        } catch (error) {
          this._notice = "Befehl fehlgeschlagen. Bitte Verbindung und Entität prüfen.";
          this._render();
          console.error(error);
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
        if (!state || ["unknown","unavailable"].includes(state.state) || state.attributes.temperature == null) return;
        const step = Number(button.getAttribute("data-step"));
        const increment = Number(state.attributes.target_temp_step) || 1;
        const min = Number(state.attributes.min_temp ?? -Infinity), max=Number(state.attributes.max_temp ?? Infinity);
        const next = Math.min(max,Math.max(min, Math.round((Number(state.attributes.temperature) + step*increment)*100)/100));
        if(!Number.isFinite(next) || next===Number(state.attributes.temperature)) return;
        button.disabled = true;
        try {
          await this._hass.callService("climate", "set_temperature", {entity_id: entityId, temperature: next});
        } catch (error) {
          this._notice = "Befehl fehlgeschlagen. Bitte Verbindung und Entität prüfen.";
          this._render();
          console.error(error);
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




