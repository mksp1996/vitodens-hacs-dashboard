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
    this._weekSelected=null;
    this._weekCopyTargets=[];
    this._weekMessage="";
    this._weekSaving=false;
    this._weekDrag=null;
    this._touchActive=false;
    this._scrollPointer=null;
    this._scrollSettling=false;
    this._scrollRenderQueued=false;
    this._historyRenderQueued=false;
    this._thermoDetailQueued=false;
    this._weekTool="move";
    this._weekTouchMulti=false;
    this._activePage = "overview";
    this._curveDraft = {};
    this._curvePending = {};
    this._curveMessages = {};
    this._thermoPending={};
    this._thermoMessages={};
    this._thermoDrag=null;
    this._modePending = null;
    this._modeMessage = "";
    this._heaterPictureOverrides = new Map();
  }

  connectedCallback() {
    if(this._scrollHandlers)return;
    const passive={capture:true,passive:true};
    const touchStart=()=>{this._touchActive=true;this._scrollActivity();};
    const touchEnd=e=>{this._touchActive=!!e.touches?.length;this._scrollActivity();};
    const pointerDown=e=>{if(e.isPrimary===false)return;this._scrollPointer=e.pointerId;this._scrollActivity();};
    const pointerEnd=e=>{if(this._scrollPointer!==e.pointerId)return;this._scrollPointer=null;this._scrollActivity();};
    const scroll=()=>this._scrollActivity();
    this._scrollHandlers={touchStart,touchEnd,pointerDown,pointerEnd,scroll};
    this.addEventListener("touchstart",touchStart,passive);
    this.addEventListener("touchend",touchEnd,passive);
    this.addEventListener("touchcancel",touchEnd,passive);
    this.addEventListener("pointerdown",pointerDown,passive);
    window.addEventListener("pointerup",pointerEnd,passive);
    window.addEventListener("pointercancel",pointerEnd,passive);
    this.addEventListener("scroll",scroll,passive);
    // Scroll events in the shadow tree do not cross its boundary.
    this.shadowRoot.addEventListener("scroll",scroll,passive);
    if(!this.kind&&typeof setInterval==="function"){
      let last="";
      this._thermoClock=setInterval(()=>{
        if(!this._hass||this.isConnected===false)return;
        const now=this._weekNow(),stamp=now.day+":"+now.minute;
        if(stamp===last)return;last=stamp;
        if(this._activeHistory?.thermoKey||["overview","heating","hotwater"].includes(this._activePage))this._render();
      },15000);
      this._thermoClock?.unref?.();
    }
  }

  disconnectedCallback() {
    if(this._thermoClock!=null){clearInterval(this._thermoClock);this._thermoClock=null;}
    const h=this._scrollHandlers;
    if(!h)return;
    this.removeEventListener("touchstart",h.touchStart,true);
    this.removeEventListener("touchend",h.touchEnd,true);
    this.removeEventListener("touchcancel",h.touchEnd,true);
    this.removeEventListener("pointerdown",h.pointerDown,true);
    window.removeEventListener("pointerup",h.pointerEnd,true);
    window.removeEventListener("pointercancel",h.pointerEnd,true);
    this.removeEventListener("scroll",h.scroll,true);
    this.shadowRoot.removeEventListener("scroll",h.scroll,true);
    clearTimeout(this._scrollIdleTimer);
    this._scrollHandlers=null;this._touchActive=false;this._scrollPointer=null;this._scrollSettling=false;this._weekDrag=null;this._thermoDrag=null;
  }

  _scrollBusy() {
    return this._touchActive||this._scrollPointer!==null||this._scrollSettling;
  }

  _scrollActivity() {
    this._scrollSettling=true;
    clearTimeout(this._scrollIdleTimer);
    this._scrollIdleTimer=setTimeout(()=>{
      this._scrollSettling=false;
      if(this._scrollBusy()||this._weekDrag||this._thermoDrag)return;
      if(this._historyRenderQueued&&this._activeHistory)this._renderHistoryModal();
      if(this._thermoDetailQueued&&this._activeHistory?.thermoKey)this._refreshThermoDetail();
      if(this._scrollRenderQueued&&!this._activeHistory)this._render();
    },220);
  }

  set hass(hass) {
    this._hass = hass;
    this._remember();
    this._reconcileControls();
    this._thermoReconcile();
    this._weekReconcile();
    if(this._activeHistory?.thermoKey){this._scrollRenderQueued=true;this._refreshThermoDetail();return;}
    if(this._weekDrag||this._thermoDrag||this._scrollBusy()||this._activeHistory){this._scrollRenderQueued=true;return;}
    const active = this.shadowRoot && this.shadowRoot.activeElement;
    if (active?.matches?.("[data-curve-input]")) { this._updateCurveLive(); return; }
    if(active?.matches?.("[data-heater-picture]")){this._scrollRenderQueued=true;return;}
    if (active?.matches?.("[data-schedule-input], [data-thermo-mode]")) return;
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

  _scheduleEntity(type, index, allowed=null) {
    const states = this._hass && this._hass.states || {};
    const def = this._scheduleDefinitions()[type];
    if (!def) return undefined;
    // Prefer the exact entity IDs from the user's ESPHome/Home Assistant setup.
    const configuredId = def.ids && def.ids[index];
    if (configuredId && Object.prototype.hasOwnProperty.call(states, configuredId) && (!allowed||allowed(configuredId))) return configuredId;
    const day = ["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"][index];
    const expected = this._normalize(def.prefix + " " + day);
    const expectedId = expected.replace(/\s+/g, "_");
    const entries = Object.entries(states).filter(([id]) => id.startsWith("text.")&&(!allowed||allowed(id)));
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

  _weekDays() { return ["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"]; }

  _weekNow() {
    const options={weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"};
    const zone=this._hass?.config?.time_zone;
    let parts;
    try{parts=new Intl.DateTimeFormat("en-US",{...options,...(zone?{timeZone:zone}:{})}).formatToParts(new Date());}
    catch{parts=new Intl.DateTimeFormat("en-US",options).formatToParts(new Date());}
    const part=k=>parts.find(p=>p.type===k)?.value;
    return {day:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].indexOf(part("weekday")),minute:(Number(part("hour"))%24)*60+Number(part("minute"))};
  }

  _weekMinute(raw) {
    const m=String(raw).match(/^(\d{2}):(\d{2})$/);
    if(!m)return NaN;
    const h=Number(m[1]),min=Number(m[2]);
    return h<24&&min<60?h*60+min:NaN;
  }

  _weekTime(n) {
    if(!Number.isFinite(n))return "";
    return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
  }

  _weekSlots(raw) {
    const normalized=this._canonicalSchedule(raw);
    if(!normalized)return [];
    const slots=normalized.split(" ").map(token=>{
      const match=token.match(/^(\d{2}:\d{2})-(\d{2}:\d{2})$/);
      return match?{start:this._weekMinute(match[1]),end:this._weekMinute(match[2])}:null;
    });
    return slots.every(p=>p&&Number.isFinite(p.start)&&Number.isFinite(p.end))?slots:null;
  }

  _weekSerialize(slots) {
    return slots.length?slots.map(p=>this._weekTime(p.start)+"-"+this._weekTime(p.end)).join(" "):"-";
  }

  _weekDay(index,type=this._scheduleType) {
    const id=this._scheduleEntity(type,index), entity=id&&this._hass.states[id];
    const available=!!entity&&!["unknown","unavailable"].includes(entity.state);
    const raw=available?String(entity.state??""):"";
    const draft=id&&this._scheduleDraft[id]!==undefined?this._scheduleDraft[id]:raw;
    const normalized=this._canonicalSchedule(draft)||"-";
    const dirty=available&&this._canonicalSchedule(draft)!==this._canonicalSchedule(raw);
    return {index,id,available,raw,draft,normalized,dirty,valid:available&&this._validSchedule(normalized),pending:!!this._schedulePending[id],slots:this._weekSlots(draft),status:this._scheduleStatus[id]||""};
  }

  _weekSetDraft(index,value) {
    const d=this._weekDay(index);
    if(!d.available||d.pending||this._weekSaving)return false;
    this._scheduleDraft[d.id]=String(value);
    delete this._scheduleStatus[d.id];
    this._weekMessage="";
    return true;
  }

  _weekSelect(index) {
    this._weekSelected=index;this._weekCopyTargets=[];this._weekMessage="";this._weekRender();
  }

  _weekRender() {
    const old=this._forceRender;this._forceRender=true;
    try{this._render();}finally{this._forceRender=old;}
  }

  _weekChangeSlot(index,slot,field,value) {
    const d=this._weekDay(index),slots=d.slots;
    const minutes=this._weekMinute(value);
    if(!slots||!slots[slot]||!Number.isFinite(minutes))return false;
    slots[slot]={...slots[slot],[field]:minutes};
    // Keep an invalid intermediate draft so start and end can be corrected separately.
    return this._weekSetDraft(index,this._weekSerialize(slots));
  }

  _weekAdd(index) {
    const d=this._weekDay(index),slots=d.slots;
    if(!d.valid||!slots||slots.length>=4)return;
    const sorted=slots.slice().sort((a,b)=>a.start-b.start);
    let at=360;
    const gaps=[];
    let cursor=0;
    for(const slot of sorted){if(slot.start-cursor>=10)gaps.push([cursor,slot.start]);cursor=slot.end;}
    if(1430-cursor>=10)gaps.push([cursor,1430]);
    const gap=gaps.find(([a,b])=>Math.max(at,a)+60<=b)||gaps.find(([a,b])=>b-a>=60)||gaps[0];
    if(!gap){this._weekMessage="Kein freier Zeitraum von mindestens 10 Minuten.";return;}
    at=Math.min(Math.max(at,gap[0]),gap[1]-10);
    if(gap[1]-at<60&&gap[1]-gap[0]>=60)at=gap[1]-60;
    const next=[...slots,{start:at,end:Math.min(at+60,gap[1])}].sort((a,b)=>a.start-b.start);
    this._weekSetDraft(index,this._weekSerialize(next));
  }

  _weekRemove(index,slot) {
    const slots=this._weekDay(index).slots;
    if(!slots||!slots[slot])return;
    this._weekSetDraft(index,this._weekSerialize(slots.filter((_,i)=>i!==slot)));
  }

  _weekDragSlots(index,slot,delta) {
    const d=this._weekDay(index),slots=d.slots;
    if(!d.valid||!slots?.[slot])return null;
    const p=slots[slot],lower=slot?slots[slot-1].end:0,upper=slot<slots.length-1?slots[slot+1].start:1430;
    const shift=Math.max(lower-p.start,Math.min(upper-p.end,Math.round(delta/10)*10));
    return slots.map((s,i)=>i===slot?{start:s.start+shift,end:s.end+shift}:s);
  }

  _weekModes(type=this._scheduleType) {
    const temp=key=>{
      const entity=this._entity(key),raw=entity?.attributes?.temperature;
      if(!entity||["unknown","unavailable"].includes(entity.state)||raw==null||raw===""||!Number.isFinite(Number(raw)))return "";
      return " "+Number(raw).toLocaleString("de-DE",{maximumFractionDigits:1})+" °C";
    };
    if(type==="heating")return {on:"Komfort"+temp("comfortClimate"),off:"Absenkung"+temp("reducedClimate")};
    if(type==="hotwater")return {on:"Warmwasser"+temp("dhwClimate"),off:"Keine Freigabe"};
    return {on:"Zirkulation an",off:"Zirkulation aus"};
  }

  _weekResizeSlots(index,slot,edge,delta) {
    const d=this._weekDay(index),slots=d.slots;
    if(!d.valid||!slots?.[slot]||!["start","end"].includes(edge))return null;
    const p=slots[slot],lower=slot?slots[slot-1].end:0,upper=slot<slots.length-1?slots[slot+1].start:1430;
    const change=Math.round(delta/10)*10;
    const value=edge==="start"?Math.max(lower,Math.min(p.end-10,p.start+change)):Math.max(p.start+10,Math.min(upper,p.end+change));
    return slots.map((s,i)=>i===slot?{...s,[edge]:value}:s);
  }

  _weekPaintSlots(index,mode,start,end) {
    const d=this._weekDay(index);
    if(!d.valid||!d.slots||!["on","off"].includes(mode)||!Number.isFinite(start)||!Number.isFinite(end))return null;
    const low=Math.max(0,Math.min(1420,Math.round(Math.min(start,end)/10)*10));
    const high=Math.max(low+10,Math.min(1430,Math.round(Math.max(start,end)/10)*10));
    let slots;
    if(mode==="on"){
      slots=[];
      for(const p of [...d.slots,{start:low,end:high}].sort((a,b)=>a.start-b.start)){
        const last=slots[slots.length-1];
        if(last&&p.start<=last.end)last.end=Math.max(last.end,p.end);
        else slots.push({...p});
      }
    }else{
      slots=d.slots.flatMap(p=>{
        if(p.end<=low||p.start>=high)return [{...p}];
        const out=[];
        if(p.start<low)out.push({start:p.start,end:low});
        if(p.end>high)out.push({start:high,end:p.end});
        return out;
      });
    }
    return slots.length<=4&&this._validSchedule(this._weekSerialize(slots))?slots:null;
  }

  _weekPointerRange(anchor,position) {
    const snap=n=>Math.max(0,Math.min(1430,Math.round(n/10)*10));
    let start=snap(Math.min(anchor,position)),end=snap(Math.max(anchor,position));
    if(start===end){start=Math.max(0,Math.min(1420,Math.floor(anchor/10)*10));end=start+10;}
    return [start,end];
  }

  _weekPreview(track,drag) {
    const layer=track.querySelector(".week-preview"),status=track.parentElement.querySelector(".week-row-status");
    if(!layer)return;
    const slots=drag.slots;
    track.classList.toggle("previewing",!!slots);
    track.classList.toggle("preview-invalid",!slots);
    layer.innerHTML=slots?slots.map(p=>'<span class="week-preview-slot" style="left:'+p.start/14.4+'%;width:'+(p.end-p.start)/14.4+'%"><span>'+this._weekTime(p.start)+'–'+this._weekTime(p.end)+'</span></span>').join(""):"";
    if(drag.range)layer.innerHTML+='<span class="week-preview-range '+(drag.mode==="off"?"erase":"")+'" style="left:'+drag.range[0]/14.4+'%;width:'+(drag.range[1]-drag.range[0])/14.4+'%"></span>';
    if(status)status.textContent=!slots?(drag.error||"Max. 4 Fenster"):drag.range?this._weekTime(drag.range[0])+"–"+this._weekTime(drag.range[1]):this._weekTime(slots[drag.slot].start)+"–"+this._weekTime(slots[drag.slot].end);
  }

  _weekBindTrack(track) {
    const day=Number(track.dataset.weekTrack),render=()=>this._weekRender();
    const clear=(row,oldStatus)=>{
      row.classList.toggle("previewing",false);
      row.classList.toggle("preview-invalid",false);
      const layer=row.querySelector(".week-preview");if(layer)layer.innerHTML="";
      const label=row.parentElement.querySelector(".week-row-status");
      if(label)label.textContent=oldStatus;
    };
    const clearAll=drag=>{
      for(const row of drag.previewed)clear(row,drag.statuses.get(row));
      drag.previewed.clear();
    };
    const update=(e,finish=false)=>{
      const drag=this._weekDrag;
      if(!drag||drag.track!==track||drag.pointer!==e.pointerId)return;
      const delta=e.clientX-drag.x,dy=(e.clientY??drag.y)-drag.y;
      // Ordinary touch gestures retain native vertical scrolling. The explicit
      // multi-day touch drawing option reserves panning only within the tracks.
      if(drag.touch&&!drag.multi&&!drag.horizontal){
        if(Math.abs(dy)>=5&&Math.abs(dy)>Math.abs(delta)){drag.vertical=true;return;}
        if(drag.vertical)return;
        if(Math.abs(delta)>=7&&Math.abs(delta)>Math.abs(dy))drag.horizontal=true;
        else if(!finish)return;
        else if(Math.abs(dy)>=5||Math.abs(delta)>=7){drag.vertical=true;return;}
      }
      if(drag.vertical)return;
      const moved=drag.moved||Math.abs(delta)>=3;drag.moved=moved;
      if(drag.mode==="on"||drag.mode==="off"){
        drag.range=this._weekPointerRange(drag.anchor,drag.anchor+delta*1440/drag.width);
        let last=day;
        if(drag.multi&&Number.isFinite(e.clientY)){
          let distance=Infinity;
          for(const row of drag.rows){
            const rect=row.getBoundingClientRect();
            if(!Number.isFinite(rect.top)||!Number.isFinite(rect.bottom))continue;
            const d=Math.abs(e.clientY-(rect.top+rect.bottom)/2);
            if(d<distance){distance=d;last=Number(row.dataset.weekTrack);}
          }
        }
        const low=Math.min(day,last),high=Math.max(day,last);
        drag.results=[];
        const next=new Set();
        for(const row of drag.rows){
          const i=Number(row.dataset.weekTrack);
          if(i<low||i>high)continue;
          const current=this._weekDay(i);
          const locked=!current.available||!current.valid||current.pending||this._weekSaving;
          const slots=locked?null:this._weekPaintSlots(i,drag.mode,...drag.range);
          const error=locked?"Nicht bearbeitbar":!slots?"Max. 4 Fenster":"";
          drag.results.push({i,slots,error});next.add(row);
          this._weekPreview(row,{mode:drag.mode,range:drag.range,slots,error});
        }
        for(const row of drag.previewed)if(!next.has(row))clear(row,drag.statuses.get(row));
        drag.previewed=next;
      }else if(moved&&drag.slot!==null){
        const minutes=delta*1440/drag.width;
        drag.slots=drag.edge?this._weekResizeSlots(day,drag.slot,drag.edge,minutes):this._weekDragSlots(day,drag.slot,minutes);
        drag.previewed.add(track);this._weekPreview(track,drag);
      }
    };
    track.addEventListener("pointerdown",e=>{
      if(e.button!==0||e.isPrimary===false||this._weekSaving||this._weekDrag)return;
      const d=this._weekDay(day);
      if(!d.valid||d.pending)return;
      const mode=this._weekTool,block=e.target.closest("[data-week-block]");
      const rect=track.getBoundingClientRect();
      if(!rect.width)return;
      const slot=block?Number(block.dataset.weekBlock.split(":")[1]):null;
      const edge=mode==="move"?e.target.closest("[data-week-edge]")?.dataset.weekEdge:null;
      const anchor=Math.max(0,Math.min(1430,(e.clientX-rect.left)*1440/rect.width));
      const touch=e.pointerType==="touch",multi=mode!=="move"&&(!touch||this._weekTouchMulti);
      const rows=multi?[...this.shadowRoot.querySelectorAll("[data-week-track]")]:[track];
      if(!rows.includes(track))rows.push(track);
      const statuses=new Map(rows.map(row=>[row,row.parentElement.querySelector(".week-row-status")?.textContent||""]));
      this._weekDrag={track,day,slot,edge,mode,x:e.clientX,y:e.clientY??0,width:rect.width,anchor,pointer:e.pointerId,touch,multi,rows,statuses,previewed:new Set(),moved:false,slots:null,results:[]};
      if(!touch||multi)e.preventDefault();
      track.setPointerCapture(e.pointerId);
      if(mode!=="move"&&(!touch||multi))update(e);
    });
    track.addEventListener("pointermove",e=>update(e));
    track.addEventListener("pointerup",e=>{
      const drag=this._weekDrag;
      if(!drag||drag.track!==track||drag.pointer!==e.pointerId)return;
      update(e,true);this._weekDrag=null;
      if(drag.vertical){clearAll(drag);return;}
      this._weekSelected=day;this._weekCopyTargets=[];this._weekMessage="";
      if(drag.mode!=="move"){
        const invalid=drag.results.find(r=>!r.slots);
        if(invalid||!drag.results.length){
          this._weekMessage=invalid?.error==="Nicht bearbeitbar"?"Nicht übernommen: "+this._weekDays()[invalid.i]+" ist nicht bearbeitbar.":"Nicht übernommen: maximal vier Zeitfenster pro Tag.";
        }else{
          let count=0;
          for(const result of drag.results){
            const value=this._weekSerialize(result.slots);
            if(this._canonicalSchedule(value)!==this._canonicalSchedule(this._weekDay(result.i).draft)&&this._weekSetDraft(result.i,value))count++;
          }
          if(drag.results.length>1)this._weekMessage=count+" von "+drag.results.length+" Tagen geändert. Entwürfe noch nicht gespeichert.";
        }
      }else if(drag.slots){const value=this._weekSerialize(drag.slots);if(this._canonicalSchedule(value)!==this._canonicalSchedule(this._weekDay(day).draft))this._weekSetDraft(day,value);}
      clearAll(drag);render();
    });
    const cancel=e=>{
      const drag=this._weekDrag;
      if(drag?.track!==track||drag.pointer!==e.pointerId)return;
      this._weekDrag=null;clearAll(drag);
      // Do not rebuild the touched DOM when the browser takes over vertical scrolling.
      if(!drag.touch)render();
    };
    track.addEventListener("pointercancel",cancel);
    track.addEventListener("lostpointercapture",cancel);
  }

  _weekChooseTargets(kind) {
    const selected=this._weekSelected;
    const candidates=kind==="weekdays"?[0,1,2,3,4]:kind==="weekend"?[5,6]:[0,1,2,3,4,5,6];
    this._weekCopyTargets=candidates.filter(i=>i!==selected&&this._weekDay(i).available&&!this._weekDay(i).pending);
    this._weekMessage="";
  }

  _weekCopy() {
    const source=this._weekDay(this._weekSelected);
    if(!source.valid||source.pending||this._weekSaving)return;
    let count=0;
    for(const i of this._weekCopyTargets){
      if(i!==source.index&&this._weekSetDraft(i,source.normalized))count++;
    }
    this._weekMessage=count?count+" Tag"+(count===1?"":"e")+" als Entwurf übernommen. Noch nicht gespeichert.":"Keine verfügbaren Zieltage ausgewählt.";
    this._weekCopyTargets=[];
  }

  _weekFinish(id,pending,success,message) {
    if(this._schedulePending[id]!==pending)return;
    clearTimeout(pending.timer);delete this._schedulePending[id];
    if(success&&this._scheduleDraft[id]!==undefined&&this._canonicalSchedule(this._scheduleDraft[id])===this._canonicalSchedule(pending.value))delete this._scheduleDraft[id];
    this._scheduleStatus[id]=message;
    pending.resolve(success);
  }

  _weekReconcile() {
    for(const [id,pending] of Object.entries(this._schedulePending)){
      const actual=this._hass.states[id]?.state;
      if(actual!=null&&!["unknown","unavailable"].includes(actual)&&this._canonicalSchedule(actual)===this._canonicalSchedule(pending.value))this._weekFinish(id,pending,true,"Gespeichert und zurückgelesen");
    }
  }

  async _weekSaveDay(index,type=this._scheduleType) {
    const d=this._weekDay(index,type);
    if(!d.available||!d.valid||!d.dirty||d.pending||!d.id?.startsWith("text."))return false;
    let resolve;
    const done=new Promise(r=>resolve=r), pending={value:d.normalized,resolve};
    this._schedulePending[d.id]=pending;
    this._scheduleStatus[d.id]="Warte auf Rücklesen …";
    pending.timer=setTimeout(()=>{
      this._weekFinish(d.id,pending,false,"Keine passende Rückmeldung – Entwurf bleibt erhalten.");
      this._weekRender();
    },20000);
    this._weekRender();
    try{
      // Do not wait for service completion before listening for the device state.
      Promise.resolve(this._hass.callService("text","set_value",{entity_id:d.id,value:d.normalized})).then(()=>this._weekReconcile()).catch(error=>{
        this._weekFinish(d.id,pending,false,"Schreiben fehlgeschlagen – Entwurf bleibt erhalten.");
        this._weekRender();console.error("Vitodens Cockpit: Zeitplan",error);
      });
    }catch(error){this._weekFinish(d.id,pending,false,"Schreiben fehlgeschlagen – Entwurf bleibt erhalten.");}
    const result=await done;
    this._weekRender();return result;
  }

  async _weekSaveAll() {
    if(this._weekSaving)return;
    const type=this._scheduleType, days=this._weekDays().map((_,i)=>this._weekDay(i,type)).filter(d=>d.dirty);
    if(!days.length||days.some(d=>!d.valid||d.pending))return;
    this._weekSaving=true;this._weekMessage="Speichere Änderungen nacheinander …";this._weekRender();
    let count=0;
    try{
      for(const day of days){if(!await this._weekSaveDay(day.index,type))break;count++;}
      this._weekMessage=count===days.length?count+" Tag"+(count===1?"":"e")+" gespeichert und zurückgelesen.":count+" von "+days.length+" Tagen bestätigt. Die übrigen Entwürfe bleiben erhalten.";
    }finally{this._weekSaving=false;this._weekRender();}
  }

  _scheduleCard() {
    const days=this._weekDays(),now=this._weekNow(),type=this._scheduleType,selected=this._weekSelected??Math.max(0,now.day);
    this._weekSelected=selected;
    const week=days.map((_,i)=>this._weekDay(i)), d=week[selected],busy=this._weekSaving;
    const dirty=week.filter(day=>day.dirty),invalid=dirty.some(day=>!day.valid),anyPending=week.some(day=>day.pending);
    const locked=busy||!d.available||d.pending;
    const tabs=Object.entries(this._scheduleDefinitions()).map(([key,item])=>'<button data-schedule-type="'+key+'" class="week-tab '+(type===key?"selected":"")+'" aria-pressed="'+(type===key)+'" '+(busy?"disabled":"")+'>'+this._escape(item.label)+'</button>').join("");
    const modes=this._weekModes(type),tool=this._weekTool;
    const toolOptions=[["move","Verschieben / Größe", "cursor-move"],["on",modes.on,"pencil"],["off",modes.off,"eraser"]];
    const tools='<div class="week-tools"><span>Bearbeiten:</span>'+toolOptions.map(([key,label,icon])=>'<button data-week-tool="'+key+'" class="week-tool '+key+(tool===key?" selected":"")+'" aria-pressed="'+(tool===key)+'" '+(busy?"disabled":"")+'>'+this._icon(icon)+this._escape(label)+'</button>').join("")+'</div>';
    const toolHint=tool==="move"?"Block ziehen · linke oder rechte Kante greifen, um Anfang oder Ende zu ändern.":tool==="on"?"Horizontal oder diagonal über mehrere Tageszeilen ziehen, um aktive Zeiten einzuzeichnen. Überlappungen werden zusammengeführt.":"Horizontal oder diagonal über mehrere Tageszeilen ziehen, um aktive Zeiten zu entfernen oder zu teilen.";
    const multiTouch=tool!=="move"&&this._weekTouchMulti;
    const multiControl=tool!=="move"?'<div class="week-touch-option"><button data-week-touch-multi aria-pressed="'+multiTouch+'" class="week-tool '+(multiTouch?"selected":"")+'" '+(busy?"disabled":"")+'>Mehrere Tage zeichnen (Touch)</button><span class="week-muted">'+(multiTouch?"Aktiv: außerhalb der Zeitbalken scrollen.":"Aktivieren für vertikales Zeichnen auf Touchscreens.")+'</span></div>':"";
    const hourTicks=[0,6,12,18,24];
    const axis='<div class="week-axis"><span></span><div>'+hourTicks.map(h=>'<span style="left:'+h/24*100+'%">'+String(h).padStart(2,"0")+':00</span>').join("")+'</div><span></span></div>';
    const weekRows=week.map(day=>{
      const today=day.index===now.day,confirmed=this._weekSlots(day.raw)||[],active=today&&day.available&&confirmed.some(p=>now.minute>=p.start&&now.minute<p.end);
      const blocks=(day.slots||[]).map((slot,i)=>{
        if(slot.start>=slot.end||slot.start<0||slot.end>1430)return "";
        const isActive=active&&!day.dirty&&now.minute>=slot.start&&now.minute<slot.end;
        return '<button class="week-block '+(day.dirty?"draft ":"")+(isActive?"running":"")+'" style="left:'+slot.start/14.4+'%;width:'+(slot.end-slot.start)/14.4+'%" data-week-block="'+day.index+':'+i+'" title="'+this._weekTime(slot.start)+' – '+this._weekTime(slot.end)+' · Pfeile: verschieben, Alt: Start, Umschalt: Ende" aria-label="'+days[day.index]+' '+this._weekTime(slot.start)+' bis '+this._weekTime(slot.end)+'" '+(!day.valid||day.pending||busy?"disabled":"")+'><span>'+this._weekTime(slot.start)+'–'+this._weekTime(slot.end)+'</span><i class="week-edge start" data-week-edge="start" title="Start verschieben"></i><i class="week-edge end" data-week-edge="end" title="Ende verschieben"></i></button>';
      }).join("");
      const marker=today&&Number.isFinite(now.minute)?'<span class="week-now" style="left:'+now.minute/14.4+'%" title="Jetzt '+this._weekTime(now.minute)+'"></span>':"";
      const failed=day.status.includes("fehlgeschlagen")||day.status.includes("Keine passende");
      const note=!day.available?"Nicht verfügbar":day.pending?"Warte …":day.dirty?(failed?"Nicht bestätigt":day.valid?"Entwurf":"Ungültig"):active?"Jetzt aktiv":day.slots?.length?day.slots.length+" Fenster":type==="heating"?"Absenkung":"Keine Freigabe";
      return '<div class="week-row '+(today?"today ":"")+(day.index===selected?"chosen":"")+'" data-week-row="'+day.index+'"><button class="week-day" data-week-day="'+day.index+'" aria-pressed="'+(day.index===selected)+'" '+(busy?"disabled":"")+'><span class="week-day-long">'+days[day.index]+'</span><span class="week-day-short">'+days[day.index].slice(0,2)+'</span>'+(today?'<i></i>':'')+'</button><div class="week-track tool-'+tool+(multiTouch?" multi-touch":"")+(day.valid&&!day.pending&&!busy?"":" locked")+'" data-week-track="'+day.index+'" aria-label="'+days[day.index]+' · '+this._escape(modes.off)+'">'+blocks+'<div class="week-preview" aria-hidden="true"></div>'+marker+'</div><span class="week-row-status '+(active&&!day.dirty?"week-active":"")+'">'+note+'</span></div>';
    }).join("");
    const slots=d.slots||[];
    const slotRows=slots.map((p,i)=>'<div class="week-slot"><span class="week-slot-number">'+(i+1)+'</span><label>Von<input type="time" step="600" data-week-time="'+i+':start" data-schedule-input value="'+this._weekTime(p.start)+'" '+(locked?"disabled":"")+'></label><label>Bis<input type="time" step="600" data-week-time="'+i+':end" data-schedule-input value="'+this._weekTime(p.end)+'" '+(locked?"disabled":"")+'></label><button data-week-remove="'+i+'" class="week-remove" aria-label="Zeitfenster '+(i+1)+' entfernen" '+(locked?"disabled":"")+'>'+this._icon("close")+'</button></div>').join("");
    const editor='<section class="panel week-editor"><div class="week-editor-head"><div><h2>'+days[selected]+(selected===now.day?' <span class="week-today-label">Heute</span>':'')+'</h2><p class="week-muted">'+(d.available?"Gespeichert: "+this._escape(this._canonicalSchedule(d.raw)||"Keine Zeitfenster"):"Entität nicht verfügbar")+'</p></div><button data-week-add '+(locked||!d.valid||slots.length>=4?"disabled":"")+'>'+this._icon("plus")+' Zeitfenster</button></div>'+(!d.slots?'<p class="week-muted">Der vorhandene Wert kann nicht als Zeitblöcke angezeigt werden. Bearbeite ihn über die Texteingabe.</p>':slots.length?slotRows:'<div class="week-empty">Keine Zeitfenster</div>')+'<details class="week-text" '+(!d.slots?"open":"")+'><summary>Als Text bearbeiten</summary><input type="text" data-week-raw data-schedule-input value="'+this._escape(d.normalized)+'" placeholder="06:30-13:30 21:00-23:30" '+(locked?"disabled":"")+'><button data-week-raw-apply '+(locked?"disabled":"")+'>In Entwurf übernehmen</button></details>'+(!d.valid&&d.available?'<p class="week-error" role="alert">Ungültige Zeiten: maximal 4 sortierte, nicht überlappende Zeitfenster in 10-Minuten-Schritten; Ende spätestens 23:50.</p>':"")+'<div class="week-editor-actions"><button data-week-reset '+(locked||!d.dirty?"disabled":"")+'>Verwerfen</button><button class="week-primary" data-week-save '+(locked||!d.valid||!d.dirty?"disabled":"")+'>Tag speichern</button></div><p class="week-muted" role="status">'+this._escape(d.status||"")+'</p></section>';
    const targets=week.map(day=>'<button data-week-target="'+day.index+'" aria-pressed="'+this._weekCopyTargets.includes(day.index)+'" class="'+(this._weekCopyTargets.includes(day.index)?"selected":"")+'" '+(day.index===selected||!day.available||day.pending||locked?"disabled":"")+'>'+days[day.index].slice(0,2)+'</button>').join("");
    const copy='<section class="panel week-copy"><h2>Auf andere Tage kopieren</h2><p class="week-muted">Zeitfenster von '+days[selected]+' als Entwurf auf ausgewählte Tage übernehmen.</p><div class="week-presets">'+[["weekdays","Mo–Fr"],["weekend","Sa–So"],["all","Alle Tage"]].map(([key,label])=>'<button data-week-preset="'+key+'" '+(locked?"disabled":"")+'>'+label+'</button>').join("")+'</div><div class="week-targets">'+targets+'</div><button class="week-primary" data-week-copy '+(locked||!d.valid||!this._weekCopyTargets.length?"disabled":"")+'>Ausgewählte Tage übernehmen</button></section>';
    return '<div class="week-shell"><section class="panel week-overview"><div class="week-header"><div><h2>Wochenprogramm</h2><p class="week-muted">Zeitfenster im 10-Minuten-Raster bearbeiten</p></div><div class="week-tabs">'+tabs+'</div></div>'+tools+'<p class="week-muted week-tool-hint">'+toolHint+'</p>'+multiControl+axis+weekRows+'<div class="week-legend"><span><i></i>'+this._escape(modes.on)+'</span><span><i class="off"></i>'+this._escape(modes.off)+'</span><span><i class="draft"></i>Entwurf</span><span><i class="running"></i>Aktuelles Zeitfenster laut Plan</span><span><i class="now"></i>Jetzt · '+this._weekTime(now.minute)+'</span></div><div class="week-footer"><div><strong>'+dirty.length+' '+(dirty.length===1?"Tag geändert":"Tage geändert")+'</strong><p class="week-muted">Änderungen werden erst beim Speichern übertragen.</p></div><button class="week-primary" data-week-save-all '+(!dirty.length||invalid||anyPending||busy?"disabled":"")+'>'+(busy?"Speichere …":"Alle Änderungen speichern")+'</button></div><p class="week-muted" role="status">'+this._escape(this._weekMessage||"")+'</p></section><div class="week-edit-grid">'+editor+copy+'</div></div>';
  }

  _bindWeek() {
    const root=this.shadowRoot;
    const render=()=>this._weekRender();
    root.querySelectorAll("[data-schedule-type]").forEach(b=>b.addEventListener("click",()=>{if(this._weekSaving)return;this._scheduleType=b.dataset.scheduleType;this._weekCopyTargets=[];this._weekMessage="";render();}));
    root.querySelectorAll("[data-week-day]").forEach(b=>b.addEventListener("click",()=>this._weekSelect(Number(b.dataset.weekDay))));
    root.querySelectorAll("[data-week-tool]").forEach(b=>b.addEventListener("click",()=>{if(this._weekSaving)return;this._weekTool=b.dataset.weekTool;this._weekMessage="";render();}));
    root.querySelector("[data-week-touch-multi]")?.addEventListener("click",()=>{if(this._weekSaving)return;this._weekTouchMulti=!this._weekTouchMulti;render();});
    root.querySelectorAll("[data-week-track]").forEach(track=>this._weekBindTrack(track));
    root.querySelectorAll("[data-week-time]").forEach(input=>input.addEventListener("change",()=>{const [i,field]=input.dataset.weekTime.split(":");this._weekChangeSlot(this._weekSelected,Number(i),field,input.value);render();}));
    root.querySelector("[data-week-add]")?.addEventListener("click",()=>{this._weekAdd(this._weekSelected);render();});
    root.querySelectorAll("[data-week-remove]").forEach(b=>b.addEventListener("click",()=>{this._weekRemove(this._weekSelected,Number(b.dataset.weekRemove));render();}));
    root.querySelector("[data-week-raw-apply]")?.addEventListener("click",()=>{const input=root.querySelector("[data-week-raw]");if(input){this._weekSetDraft(this._weekSelected,input.value.trim().replace(/\s+/g," ")||"-");render();}});
    root.querySelector("[data-week-reset]")?.addEventListener("click",()=>{const d=this._weekDay(this._weekSelected);if(d.id&&!d.pending&&!this._weekSaving){delete this._scheduleDraft[d.id];delete this._scheduleStatus[d.id];render();}});
    root.querySelector("[data-week-save]")?.addEventListener("click",()=>this._weekSaveDay(this._weekSelected));
    root.querySelector("[data-week-save-all]")?.addEventListener("click",()=>this._weekSaveAll());
    root.querySelectorAll("[data-week-preset]").forEach(b=>b.addEventListener("click",()=>{this._weekChooseTargets(b.dataset.weekPreset);render();}));
    root.querySelectorAll("[data-week-target]").forEach(b=>b.addEventListener("click",()=>{const i=Number(b.dataset.weekTarget);this._weekCopyTargets=this._weekCopyTargets.includes(i)?this._weekCopyTargets.filter(j=>j!==i):[...this._weekCopyTargets,i];render();}));
    root.querySelector("[data-week-copy]")?.addEventListener("click",()=>{this._weekCopy();render();});
    root.querySelectorAll("[data-week-block]").forEach(block=>{
      const [day,slot]=block.dataset.weekBlock.split(":").map(Number);
      block.addEventListener("keydown",e=>{
        if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
          e.preventDefault();const delta=e.key==="ArrowLeft"?-10:10;const slots=e.shiftKey?this._weekResizeSlots(day,slot,"end",delta):e.altKey?this._weekResizeSlots(day,slot,"start",delta):this._weekDragSlots(day,slot,delta);
          if(slots){this._weekSelected=day;this._weekCopyTargets=[];this._weekSetDraft(day,this._weekSerialize(slots));render();root.querySelector('[data-week-block="'+day+':'+slot+'"]')?.focus();}
        }else if(e.key==="Enter"||e.key===" "){e.preventDefault();this._weekSelect(day);}
      });
      block.addEventListener("click",e=>{if(e.detail===0)this._weekSelect(day);});
    });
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

  async _openThermoDetail(key) {
    const titles={roomClimate:"Hauptthermostat",dhwClimate:"Warmwasser",comfortClimate:"Komforttemperatur",reducedClimate:"Absenkung"};
    if(!titles[key]||this._activeHistory||this._thermoDrag)return;
    const sensorKey=key==="roomClimate"?"room":key==="dhwClimate"?"dhw":null;
    const sensor=sensorKey&&this._entity(sensorKey),unit=this._thermoSetting(key).unit;
    const historyKey=sensor&&(!sensor.attributes?.unit_of_measurement||sensor.attributes.unit_of_measurement===unit)?sensorKey:key;
    const active={key:historyKey,thermoKey:key,title:titles[key],color:"#478ed9",range:"24h",data:[],targetData:[],loading:true,error:""};
    this._activeHistory=active;this._renderHistoryModal();await this._loadHistory(active);
  }

  _thermoHistoryRows(rows,bounds,attribute=null) {
    const ordered=(Array.isArray(rows)?rows:[]).map(row=>({row,at:this._historyTimestamp(attribute?(row.last_updated||row.last_changed):(row.last_changed||row.last_updated))})).filter(p=>Number.isFinite(p.at)&&p.at<=bounds.end).sort((a,b)=>a.at-b.at);
    const points=[];let gap=false;
    for(const {row,at:stamp} of ordered){
      const at=Math.max(bounds.start,stamp),value=["unknown","unavailable"].includes(row.state)?null:attribute?this._historyNumeric(row.attributes?.[attribute]):this._historyNumeric(row.state);
      if(value===null){if(attribute==="temperature"&&points.length&&!gap)points[points.length-1].endAt=at;gap=true;continue;}
      if(attribute==="temperature"&&points.length&&!gap&&points[points.length-1].value===value)continue;
      points.push({at,value,min:value,max:value,breakBefore:gap});gap=false;
    }
    if(attribute==="temperature"&&points.length&&!gap)points[points.length-1].endAt=bounds.end;
    return points;
  }

  async _loadThermoRawHistory(active) {
    const bounds=this._historyBounds(active.range);
    Object.assign(active,bounds,{data:[],targetData:[],metric:"raw",loading:true,error:"",targetNote:""});
    const climateId=this._resolvedId(active.thermoKey),sensorId=active.key!==active.thermoKey?this._resolvedId(active.key):null;
    const isMeasured=["roomClimate","dhwClimate"].includes(active.thermoKey);
    this._renderHistoryModal();
    const get=async(id,attributes)=>{
      if(!id)return [];
      const path="history/period/"+encodeURIComponent(new Date(bounds.start).toISOString())+"?filter_entity_id="+encodeURIComponent(id)+"&end_time="+encodeURIComponent(new Date(bounds.end).toISOString())+(attributes?"":"&minimal_response&no_attributes");
      const r=await this._hass.callApi("GET",path);return Array.isArray(r?.[0])?r[0]:[];
    };
    const [climate,sensor]=await Promise.allSettled([get(climateId,true),get(sensorId,false)]);
    if(this._activeHistory!==active)return;
    const climateRows=climate.status==="fulfilled"?climate.value:[],sensorRows=sensor.status==="fulfilled"?sensor.value:[];
    active.targetData=this._thermoHistoryRows(climateRows,bounds,"temperature");
    active.data=isMeasured?this._thermoHistoryRows(sensorRows,bounds):[];
    if(isMeasured&&!active.data.length)active.data=this._thermoHistoryRows(climateRows,bounds,"current_temperature");
    active.loading=false;
    if(!active.data.length&&!active.targetData.length)active.error="Keine aufgezeichneten Temperaturwerte für diesen Zeitraum vorhanden. Prüfe Home Assistant Recorder.";
    else if(!active.targetData.length)active.targetNote="Kein Sollwertverlauf in Recorder vorhanden.";
    else if(isMeasured&&!active.data.length)active.targetNote="Kein Isttemperaturverlauf in Recorder vorhanden.";
    this._renderHistoryModal();
  }

  _refreshThermoDetail(force=false) {
    const active=this._activeHistory;if(!active?.thermoKey)return;
    const holder=this.shadowRoot.querySelector(".thermo-detail-holder");if(!holder)return;
    if(this._thermoDrag||this._scrollBusy()||(!force&&this.shadowRoot.activeElement?.matches?.("[data-thermo-mode]"))){this._thermoDetailQueued=true;return;}
    this._thermoDetailQueued=false;
    const markup=this._climate(active.thermoKey,active.title,true);
    if(holder._thermoMarkup===markup)return;
    const prev=this.shadowRoot.activeElement;
    const selector=prev?.dataset?.thermoDial?'[data-thermo-dial][role="slider"]':prev?.dataset?.thermoStep?'[data-thermo-step][data-direction="'+(prev.dataset.direction==="-1"?"-1":"1")+'"]':null;
    const focused=prev&&holder.contains(prev);
    const previousMarkers=this._thermoCapture(holder);
    holder.innerHTML=markup;holder._thermoMarkup=markup;this._thermoAnimate(holder,previousMarkers);this._bindThermostats(holder);
    if(focused&&selector)holder.querySelector(selector)?.focus({preventScroll:true});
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
    if(active.thermoKey&&active.range==="24h")return this._loadThermoRawHistory(active);
    if(active.thermoKey&&active.key===active.thermoKey){
      Object.assign(active,this._historyBounds(active.range),{data:[],targetData:[],metric:"",loading:false,error:"Für dieses Thermostat gibt es keine zugeordnete Temperatur-Statistikentität. Sollwertverlauf: 24 Stunden."});this._renderHistoryModal();return;
    }
    if(active.thermoKey){active.targetData=[];active.targetNote="Sollwertverlauf nur bei 24 Stunden; hier ausschließlich Langzeitstatistik der Isttemperatur.";}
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
    const data=active.data||[],targets=active.targetData||[];
    if(!data.length&&!targets.length)return '<div class="history-empty">Keine Messpunkte vorhanden.</div>';
    const mobile=this._narrow||typeof window!=="undefined"&&window.innerWidth<650;
    const W=mobile?350:650,H=mobile?240:290,L=mobile?57:66,R=mobile?20:25,T=23,B=49,PW=W-L-R,PH=H-T-B;
    const {min,max}=this._historyExtrema([...data,...targets]), {lo,hi,ticks,digits}=this._historyTicks(min,max);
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
      const gap=p.breakBefore||previous&&active.longTerm&&p.at-previous.at>5400000;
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
    let targetPath="",lastTarget=null;
    for(const p of targets){targetPath+=lastTarget&&!p.breakBefore?" H"+x(p.at).toFixed(2)+" V"+y(p.value).toFixed(2):" M"+x(p.at).toFixed(2)+" "+y(p.value).toFixed(2);if(Number.isFinite(p.endAt))targetPath+=" H"+x(p.endAt).toFixed(2);lastTarget=p;}
    const targetLine=targets.length?'<path class="history-target" d="'+targetPath+'"/>'+targets.map((p,i)=>targets.length<=180||i===0||i===targets.length-1?'<circle class="history-target-point" cx="'+x(p.at)+'" cy="'+y(p.value)+'" r="3"><title>'+this._escape(this._historyFormatDate(p.at,active.range,true))+' · Soll '+p.value.toLocaleString("de-DE",{maximumFractionDigits:2})+' '+unit+'</title></circle>':"").join(""):"";
    return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Messwertverlauf mit Werteskala und Zeitachse"><g class="history-grid">'+grid+'</g><text class="history-axis" x="'+L+'" y="12">'+(unit||"Wert")+'</text><text class="history-axis" x="'+(L+PW/2)+'" y="'+(H-9)+'" text-anchor="middle">'+(active.range==="24h"?"Uhrzeit":"Datum")+'</text>'+bands+'<path class="history-series" d="'+path.trim()+'"/>'+dots+targetLine+'</svg>';
  }


  _renderHistoryModal() {
    if (!this._activeHistory || !this.shadowRoot) return;
    const previousDialog=this.shadowRoot.querySelector(".history-dialog"),previousFocus=this.shadowRoot.activeElement;
    if(previousDialog&&(this._scrollBusy()||this._thermoDrag)){this._historyRenderQueued=true;return;}
    this._historyRenderQueued=false;
    const historyScroll=previousDialog?.scrollTop||0;
    const previousMarkers=this._thermoCapture(previousDialog);
    const active = this._activeHistory;
    const {key, title, color, range} = active;
    const entity = this._entity(active.thermoKey||key);
    const actualData=active.data||[], targetData=active.targetData||[], data=actualData.length?actualData:targetData;
    const current=data.length?data[data.length-1].value:NaN;
    const unit=this._escape(active.thermoKey?this._thermoSetting(active.thermoKey).unit:this._unit(key,({power:"%",pump:"%",internalSpeed:"%",starts:"",runtime:"h",volume:"l/h"})[key]??"°C"));
    const fmt=v=>Number(v).toLocaleString("de-DE",{maximumFractionDigits:2});
    const {min,max}=this._historyExtrema(data);
    const longTerm=range!=="24h", mean=longTerm&&active.metric==="mean";
    const source=longTerm?"LANGZEITSTATISTIKEN · STUNDENWERTE":"HOME ASSISTANT · RECORDER";
    const valueLabel=active.thermoKey&&!actualData.length&&targetData.length?"Letzter Sollwert":longTerm?(mean?"Letzter Stundenmittelwert":"Letzter Stundenwert"):"Letzter Messwert";
    const countLabel=longTerm?"Stundenwerte":"Messpunkte";
    const backdrop=document.createElement("div");
    backdrop.className="history-backdrop"+(this._isDark()?" dark":"");
    const chart=active.loading?'<div class="history-empty">Lade '+(longTerm?'Langzeitstatistiken':'Sensorverlauf')+' aus Home Assistant …</div>':active.error?'<div class="history-empty">'+this._escape(active.error)+'</div>':this._historyChart(active,unit);
    const legend=mean&&data.length?'<div class="history-legend"><span><i></i>Stundenmittelwert</span><span><i class="band"></i>Stunden-Minimum bis -Maximum</span></div>':"";
    const foot=longTerm?'Ausschließlich stündliche Langzeitstatistiken aus Home Assistant Recorder. Keine Rohdaten oder 5-Minuten-Statistiken.':'Rohwerte aus dem Home Assistant Recorder · Zeitachse in der konfigurierten Zeitzone.';
    const detail=active.thermoKey?'<div class="thermo-detail-holder">'+this._climate(active.thermoKey,title,true)+'</div><h3 class="thermo-history-title">Temperaturverlauf</h3>':"";
    const thermoLegend=active.thermoKey&&!longTerm?'<div class="history-legend">'+(actualData.length?'<span><i></i>Isttemperatur</span>':"")+(targetData.length?'<span><i class="target"></i>Solltemperatur</span>':"")+'</div>':"";
    const note=active.targetNote?'<p class="history-sub thermo-history-note">'+this._escape(active.targetNote)+'</p>':"";
    backdrop.innerHTML='<section class="history-dialog'+(active.thermoKey?' thermostat-dialog':'')+'" role="dialog" aria-modal="true" aria-label="'+this._escape(title)+'"><header class="history-head"><div><div class="history-kicker">'+source+'</div><h2>'+this._escape(title)+'</h2><div class="history-sub">'+(entity?this._escape(entity.attributes.friendly_name||this._resolvedId(active.thermoKey||key)):"Entität nicht verfügbar")+'</div></div><button class="history-close" aria-label="Schließen">×</button></header>'+detail+'<div class="history-range">'+[["24h","24 Stunden"],["7d","7 Tage"],["30d","30 Tage"]].map(([id,label])=>'<button data-range="'+id+'" class="'+(range===id?"selected":"")+'">'+label+'</button>').join("")+'</div><div class="history-current"><div><span class="history-value-label">'+valueLabel+'</span><strong>'+(Number.isFinite(current)?fmt(current):"—")+' <small>'+unit+'</small></strong></div><span>'+(active.loading?"Verlauf wird geladen …":data.length+" "+countLabel)+'</span></div><div class="history-chart" style="--history-accent:'+color+'">'+chart+legend+thermoLegend+'</div>'+note+'<div class="history-stats"><div><span>MINIMUM</span><strong>'+(data.length?fmt(min)+" "+unit:"—")+'</strong></div><div><span>MAXIMUM</span><strong>'+(data.length?fmt(max)+" "+unit:"—")+'</strong></div><div><span>'+countLabel.toUpperCase()+'</span><strong>'+data.length+'</strong></div></div><footer class="history-foot">'+foot+'</footer></section>';
    const close = () => {
      this._activeHistory = null;
      if(this._historyKeyHandler) document.removeEventListener("keydown",this._historyKeyHandler);
      backdrop.remove();this._historyRenderQueued=false;this._thermoDetailQueued=false;
      const main=this.shadowRoot.querySelector("main.page");if(main)main.inert=false;
      if(active.thermoKey)this._thermoReturnFocus=active.thermoKey;this._render();
    };
    backdrop.addEventListener("click", event => { if (event.target === backdrop) close(); });
    backdrop.querySelector(".history-close").addEventListener("click", close);
    backdrop.querySelectorAll("[data-range]").forEach(button => {
      button.addEventListener("click", () => {
        if (button.dataset.range === active.range) return;
        const next={...active,range:button.dataset.range,data:[],targetData:[],targetNote:"",metric:"",error:"",loading:true};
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
    if(active.thermoKey){const main=this.shadowRoot.querySelector("main.page");if(main)main.inert=true;}
    if(active.thermoKey){const holder=backdrop.querySelector(".thermo-detail-holder");holder._thermoMarkup=this._climate(active.thermoKey,title,true);this._thermoAnimate(holder,previousMarkers);this._bindThermostats(holder);this._thermoDetailQueued=false;}
    const dialog=backdrop.querySelector(".history-dialog");if(dialog)dialog.scrollTop=historyScroll;
    if(!previousDialog||previousFocus?.matches?.(".history-close"))backdrop.querySelector(".history-close").focus({preventScroll:true});
    else if(previousFocus?.dataset?.range)backdrop.querySelector('[data-range="'+range+'"]')?.focus({preventScroll:true});
    else if(active.thermoKey&&previousFocus?.dataset?.thermoDial)backdrop.querySelector('[data-thermo-dial][role="slider"]')?.focus({preventScroll:true});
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

  _thermoRoomBusy() { return ["roomClimate","reducedClimate","comfortClimate"].some(key=>!!this._thermoPending[key]); }

  _thermoSetting(key) {
    const id=this._resolvedId(key),entity=id&&this._hass?.states?.[id],attr=entity?.attributes||{};
    const numeric=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
    const available=!!entity&&!["unknown","unavailable"].includes(entity.state);
    const target=available?numeric(attr.temperature):null;
    const min=numeric(attr.min_temp),max=numeric(attr.max_temp),step=numeric(attr.target_temp_step);
    const unit=this._hass?.config?.unit_system?.temperature||"°C";
    let actual=available?numeric(attr.current_temperature):null;
    // The additional thermostat entities only control their own setpoint.
    if(key==="reducedClimate"||key==="comfortClimate")actual=null;
    if(actual===null&&["roomClimate","dhwClimate"].includes(key)){
      const sensor=this._entity(key==="roomClimate"?"room":"dhw");
      if(sensor&&!["unknown","unavailable"].includes(sensor.state)&&(!sensor.attributes?.unit_of_measurement||sensor.attributes.unit_of_measurement===unit))actual=numeric(sensor.state);
    }
    const usable=available&&id?.startsWith("climate.")&&target!==null&&min!==null&&max!==null&&max>min&&step!==null&&step>0&&target>=min&&target<=max;
    const mode=key==="roomClimate"?this._state("temperatureMode","")+"|"+this._state("heatingMode",""):"";
    const pending=this._thermoPending[key];
    return {key,id,entity,target,min,max,step,actual,unit,usable,pending,mode,locked:!usable||!!pending||(key!=="dhwClimate"&&(this._thermoRoomBusy()||!!this._modePending))};
  }

  _thermoFormat(value) {
    return Number.isFinite(value)?value.toLocaleString("de-DE",{maximumFractionDigits:2}):"—";
  }

  _thermoStatus(c) {
    if(!c.entity||["unknown","unavailable"].includes(c.entity.state))return "Nicht verfügbar";
    if(c.key==="reducedClimate"||c.key==="comfortClimate")return "Temperaturniveau";
    if(c.key==="dhwClimate"){
      const status=this._state("dhwStatus","");
      if(status==="in Ladung")return "Speicherladung";
      if(status==="im Nachlauf")return "Nachlauf";
    }
    const action=c.entity.attributes?.hvac_action;
    const labels={heating:"Heizt",idle:"Leerlauf",off:"Aus",cooling:"Kühlt",fan:"Lüftung",drying:"Entfeuchtung",defrosting:"Abtauung"};
    if(labels[action])return labels[action];
    if(c.entity.state==="off")return "Aus";
    if(c.key==="dhwClimate"&&this._state("dhwStatus","")==="Ladung inaktiv")return "Leerlauf";
    return "Betriebszustand unbekannt";
  }

  _thermoSnap(c,value) {
    if(!c.usable||!Number.isFinite(value))return null;
    const count=Math.floor((c.max-c.min)/c.step+1e-8);
    const n=Math.max(0,Math.min(count,Math.round((value-c.min)/c.step)));
    return Math.round((c.min+n*c.step)*1e6)/1e6;
  }

  _thermoAngle(c,value) {
    return -135+270*Math.max(0,Math.min(1,(value-c.min)/(c.max-c.min)));
  }

  _thermoPoint(angle) {
    const a=angle*Math.PI/180;
    return {x:110+82*Math.sin(a),y:99-82*Math.cos(a)};
  }

  _thermoArc(angle) {
    const a=this._thermoPoint(-135),b=this._thermoPoint(angle);
    return "M "+a.x.toFixed(2)+" "+a.y.toFixed(2)+" A 82 82 0 "+(angle+135>180?1:0)+" 1 "+b.x.toFixed(2)+" "+b.y.toFixed(2);
  }

  _thermoMotionEnabled() {
    return typeof window.requestAnimationFrame==="function"&&typeof window.performance?.now==="function"&&!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }

  _thermoMarkerAngle(node) {
    if(!node||node.getAttribute?.("visibility")==="hidden")return null;
    const x=node.getAttribute?.("cx"),y=node.getAttribute?.("cy");
    if(x==null||y==null||!Number.isFinite(Number(x))||!Number.isFinite(Number(y)))return null;
    return Math.max(-135,Math.min(135,Math.atan2(Number(x)-110,99-Number(y))*180/Math.PI));
  }

  _thermoCapture(root) {
    const result=new Map();
    if(!this._thermoMotionEnabled())return result;
    for(const dial of root?.querySelectorAll?.("[data-thermo-dial]")||[]){
      const range=[dial.getAttribute("aria-valuemin"),dial.getAttribute("aria-valuemax")].join("|");
      result.set(dial.dataset.thermoDial,{range,target:this._thermoMarkerAngle(dial.querySelector("[data-thermo-knob]")),actual:this._thermoMarkerAngle(dial.querySelector(".thermo-actual-dot")),motion:{...dial._thermoMotion}});
    }
    return result;
  }

  _thermoDrawMarker(dial,kind,angle) {
    const point=this._thermoPoint(angle);
    const markers=kind==="actual"?[".thermo-actual-dot"]:["[data-thermo-knob]","[data-thermo-knob-hit]"];
    for(const selector of markers){const node=dial.querySelector(selector);node?.setAttribute("cx",point.x);node?.setAttribute("cy",point.y);}
    if(kind==="target"){
      const arc=dial.querySelector("[data-thermo-arc]");
      arc?.setAttribute("d",this._thermoArc(angle));arc?.setAttribute("visibility",angle<=-135+1e-7?"hidden":"visible");
    }
  }

  _thermoMotionFrame(dial,now) {
    if(dial.isConnected===false)return;
    const motion=dial._thermoMotion;
    if(!motion)return;
    for(const kind of ["actual","target"]){
      const m=motion[kind];if(!m)continue;
      const t=Math.max(0,Math.min(1,(now-m.start)/m.duration));
      const eased=t*t*(3-2*t);
      this._thermoDrawMarker(dial,kind,m.from+(m.to-m.from)*eased);
      if(t>=1)delete motion[kind];
    }
    if(motion.actual||motion.target)window.requestAnimationFrame(time=>this._thermoMotionFrame(dial,time));
  }

  _thermoAnimate(root,previous) {
    if(!previous?.size||!this._thermoMotionEnabled())return;
    const now=window.performance.now();
    for(const dial of root?.querySelectorAll?.("[data-thermo-dial]")||[]){
      const old=previous.get(dial.dataset.thermoDial);
      if(!old||old.range!==[dial.getAttribute("aria-valuemin"),dial.getAttribute("aria-valuemax")].join("|"))continue;
      const destinations={target:this._thermoMarkerAngle(dial.querySelector("[data-thermo-knob]")),actual:this._thermoMarkerAngle(dial.querySelector(".thermo-actual-dot"))};
      const motion={};
      for(const kind of ["actual","target"]){
        const from=old[kind],to=destinations[kind];
        if(from===null||to===null||Math.abs(from-to)<0.0001)continue;
        const running=old.motion?.[kind];
        // Unchanged destination: resume the same timeline on the replacement DOM.
        motion[kind]=running&&Math.abs(running.to-to)<0.0001&&now<running.start+running.duration?running:{from,to,start:now,duration:650};
      }
      if(motion.actual||motion.target){dial._thermoMotion=motion;this._thermoMotionFrame(dial,now);}
    }
  }

  _thermoDrawing(c,value) {
    const angle=c.usable?this._thermoAngle(c,value):-135;
    const target=this._thermoPoint(angle),actual=c.usable&&c.actual!==null&&c.actual>=c.min&&c.actual<=c.max?this._thermoPoint(this._thermoAngle(c,c.actual)):null;
    return '<svg viewBox="0 0 220 188" aria-hidden="true" class="thermo-svg"><path class="thermo-track" d="'+this._thermoArc(135)+'"/><path class="thermo-fill" data-thermo-arc d="'+this._thermoArc(angle)+'" '+(!c.usable||angle===-135?'visibility="hidden"':"")+'/>'+Array.from({length:7},(_,i)=>{const a=-135+i*45,o=this._thermoPoint(a),r=a*Math.PI/180,x=110+94*Math.sin(r),y=99-94*Math.cos(r);return '<line class="thermo-tick" x1="'+o.x+'" y1="'+o.y+'" x2="'+x+'" y2="'+y+'"/>';}).join("")+(actual?'<circle class="thermo-actual-dot" cx="'+actual.x+'" cy="'+actual.y+'" r="4.3"/>':"")+'<circle data-thermo-knob class="thermo-knob" cx="'+target.x+'" cy="'+target.y+'" r="8" '+(!c.usable?'visibility="hidden"':"")+'/><circle data-thermo-knob-hit class="thermo-knob-hit" cx="'+target.x+'" cy="'+target.y+'" r="15" '+(c.locked?'visibility="hidden"':"")+'/>'+ (c.usable?'<text x="45" y="175" class="thermo-limit" text-anchor="middle">'+this._thermoFormat(c.min)+'°</text><text x="175" y="175" class="thermo-limit" text-anchor="middle">'+this._thermoFormat(c.max)+'°</text>':"")+'</svg>';
  }

  // Show the saved program only: unsaved weekly-plan drafts must not
  // change the thermostat's displayed schedule.
  _thermoDaySchedule(key) {
    if(!["roomClimate","dhwClimate"].includes(key))return "";
    const type=key==="roomClimate"?"heating":"hotwater";
    const now=this._weekNow(),day=this._weekDays()[now.day];
    const title="Zeitprogramm heute"+(day?" · "+day:"");
    const unavailable=message=>'<section class="thermo-day" aria-label="'+this._escape(title)+'"><div class="thermo-day-head"><strong>'+this._escape(title)+'</strong></div><p class="thermo-day-empty">'+this._escape(message)+'</p></section>';
    if(!day||!Number.isFinite(now.minute)||now.minute<0||now.minute>=1440)return unavailable("Aktueller Tag nicht verfügbar.");
    const id=this._thermoScheduleEntity(key,type,now.day),entity=id&&this._hass?.states?.[id];
    if(!entity||entity.state==null||["unknown","unavailable"].includes(entity.state))return unavailable("Zeitprogramm nicht verfügbar.");
    const raw=String(entity.state).trim(),slots=[];
    if(raw&&raw!=="-"&&raw!=="--"){
      for(const token of raw.split(/\s+/)){
        const match=token.match(/^(\d{2}:\d{2})-(\d{2}:\d{2})$/);
        if(!match)return unavailable("Zeitprogramm nicht lesbar.");
        const start=this._weekMinute(match[1]),end=match[2]==="24:00"?1440:this._weekMinute(match[2]);
        if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||start<(slots.at(-1)?.end??0)||slots.length>=4)return unavailable("Zeitprogramm nicht lesbar.");
        slots.push({start,end});
      }
    }
    const active=slots.some(p=>now.minute>=p.start&&now.minute<p.end);
    const status=active?(type==="heating"?"Heizzeit laut Plan":"Warmwasserzeit laut Plan"):(type==="heating"?"Außerhalb der Heizzeit":"Außerhalb der Warmwasserzeit");
    const time=this._weekTime(now.minute),range=p=>this._weekTime(p.start)+"–"+this._weekTime(p.end);
    const label=title+": "+(slots.length?slots.map(range).join(", "):"Keine Zeitfenster")+". Jetzt "+time+". "+status;
    const blocks=slots.map(p=>'<span class="thermo-day-block'+(now.minute>=p.start&&now.minute<p.end?' current':'')+'" style="left:'+p.start/14.4+'%;width:'+(p.end-p.start)/14.4+'%" title="'+range(p)+'"></span>').join("");
    const list=slots.length?slots.map(p=>'<span class="thermo-day-window'+(now.minute>=p.start&&now.minute<p.end?' current':'')+'">'+range(p)+'</span>').join(""):'<span class="thermo-day-empty">Keine Zeitfenster</span>';
    return '<section class="thermo-day" aria-label="'+this._escape(title)+'"><div class="thermo-day-head"><strong>'+this._escape(title)+'</strong><span>Jetzt '+time+'</span></div><div class="thermo-day-track" role="img" aria-label="'+this._escape(label)+'">'+blocks+'<i class="thermo-day-now" style="left:'+now.minute/14.4+'%" title="Jetzt '+time+'"></i></div><div class="thermo-day-axis" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div><div class="thermo-day-windows">'+list+'</div><p class="thermo-day-status'+(active?' active':'')+'">'+status+'</p></section>';
  }

  _thermoScheduleEntity(key,type,day) {
    return this._scheduleEntity(type,day);
  }

  _climate(key,title,detail=false) {
    const c=this._thermoSetting(key),value=c.pending?.value??c.target;
    const color=key==="dhwClimate"?"water":key==="reducedClimate"?"reduced":key==="comfortClimate"?"comfort":"room";
    const status=c.pending?"Warte auf Rückmeldung":this._thermoStatus(c);
    const description=key==="roomClimate"?"Aktiver Raum-Sollwert":key==="dhwClimate"?"Speicher-Sollwert":"Raum-Sollwert";
    const lower=this._thermoSnap(c,(value??0)-(c.step??0)),upper=this._thermoSnap(c,(value??0)+(c.step??0));
    const label=this._escape(title);
    let mode="";
    if(key==="roomClimate"){
      const options=this._modeOptions(),selected=options.find(p=>this._modeConfirmed(p))||"";
      if(options.length)mode='<label class="thermo-mode"><span>Betriebsart</span><select data-thermo-mode aria-label="Heizungsbetriebsart" '+(this._modePending||this._thermoRoomBusy()?"disabled":"")+'>'+(!selected?'<option value="" selected disabled>Modus nicht bestätigt</option>':"")+options.map(p=>'<option value="'+this._escape(p)+'" '+(p===selected?"selected":"")+'>'+this._escape(this._modeLabel(p))+'</option>').join("")+'</select></label>';
    }
    const sliderAttr=c.usable?' role="slider" tabindex="'+(c.locked?"-1":"0")+'" aria-label="'+label+'" aria-valuemin="'+c.min+'" aria-valuemax="'+c.max+'" aria-valuenow="'+value+'" aria-valuetext="'+this._escape(this._thermoFormat(value)+" "+c.unit)+'" aria-disabled="'+c.locked+'"':"";
    const open=detail?"":'<button type="button" class="thermo-open-head" data-thermo-open="'+key+'" aria-label="'+label+' – Thermostat und Verlauf öffnen" title="Thermostat und Verlauf öffnen">'+this._icon("arrow-expand")+'</button>';
    const centerOpen=detail?"":'<button type="button" class="thermo-open-center" data-thermo-open="'+key+'" aria-label="'+label+' – Detailansicht öffnen" title="Thermostat und Verlauf öffnen"></button>';
    return '<article class="thermo-card '+color+'" data-thermo-card="'+key+'"><header class="thermo-head"><span class="thermo-icon">'+this._icon(key==="dhwClimate"?"water-outline":key==="reducedClimate"?"weather-night":key==="comfortClimate"?"white-balance-sunny":"home-thermometer-outline")+'</span><div><h3>'+label+'</h3><span>'+description+'</span></div>'+open+'</header><div class="thermo-dial-wrap"><div class="thermo-dial '+(c.locked?"locked":"")+'" data-thermo-dial="'+key+'"'+sliderAttr+'>'+this._thermoDrawing(c,value)+'<div class="thermo-center"><span class="thermo-status" data-thermo-status>'+this._escape(status)+'</span><strong data-thermo-value>'+this._thermoFormat(value)+' <small>'+this._escape(c.unit)+'</small></strong><span class="thermo-current">'+(c.actual===null?"Solltemperatur":'<i></i> Ist '+this._thermoFormat(c.actual)+" "+this._escape(c.unit))+'</span></div></div>'+centerOpen+'</div><div class="thermo-buttons"><button data-thermo-step="'+key+'" data-direction="-1" aria-label="'+label+' senken" '+(c.locked||lower===value?"disabled":"")+'>−</button><span data-thermo-confirmed>'+ (c.pending?"Bestätigt: "+this._thermoFormat(c.target)+" "+this._escape(c.unit):"Sollwert")+'</span><button data-thermo-step="'+key+'" data-direction="1" aria-label="'+label+' erhöhen" '+(c.locked||upper===value?"disabled":"")+'>+</button></div>'+mode+'<p class="thermo-message" role="status">'+this._escape(!c.usable?"Regelbereich oder Sollwert nicht verfügbar.":this._thermoMessages[key]||"")+'</p>'+this._thermoDaySchedule(key)+'</article>';
  }

  _thermoPreview(dial,c,value,preview) {
    if(dial._thermoMotion)delete dial._thermoMotion.target;
    const angle=this._thermoAngle(c,value),p=this._thermoPoint(angle);
    const arc=dial.querySelector("[data-thermo-arc]"),knob=dial.querySelector("[data-thermo-knob]"),hit=dial.querySelector("[data-thermo-knob-hit]"),text=dial.querySelector("[data-thermo-value]"),status=dial.querySelector("[data-thermo-status]");
    arc?.setAttribute("d",this._thermoArc(angle));arc?.setAttribute("visibility",angle===-135?"hidden":"visible");
    knob?.setAttribute("cx",p.x);knob?.setAttribute("cy",p.y);hit?.setAttribute("cx",p.x);hit?.setAttribute("cy",p.y);
    if(text)text.innerHTML=this._thermoFormat(value)+' <small>'+this._escape(c.unit)+'</small>';
    if(status)status.textContent=preview?"Vorschau":this._thermoStatus(c);
    dial.setAttribute("aria-valuenow",value);dial.setAttribute("aria-valuetext",this._thermoFormat(value)+" "+c.unit);
  }

  _thermoHit(dial,c,x,y,initial=false) {
    const rect=dial.querySelector("svg")?.getBoundingClientRect();
    if(!rect||!rect.width||!rect.height)return null;
    const px=(x-rect.left)*220/rect.width-110,py=(y-rect.top)*188/rect.height-99;
    const r=Math.hypot(px,py);
    if(initial&&(r<62||r>103))return null;
    let angle=Math.atan2(px,-py)*180/Math.PI;
    if(initial&&Math.abs(angle)>145)return null;
    angle=Math.max(-135,Math.min(135,angle));
    return this._thermoSnap(c,c.min+(angle+135)/270*(c.max-c.min));
  }

  _thermoRender() {
    const old=this._forceRender;this._forceRender=true;
    try{this._render();}finally{this._forceRender=old;}
  }

  _thermoReconcile() {
    for(const [key,p] of Object.entries(this._thermoPending)){
      const c=this._thermoSetting(key);
      if(c.id!==p.id||(key==="roomClimate"&&c.mode!==p.mode)){
        clearTimeout(p.timer);delete this._thermoPending[key];this._thermoMessages[key]="Temperaturmodus geändert – Sollwert bitte prüfen.";
      }else if(c.target!==null&&Math.abs(c.target-p.value)<0.0001){
        clearTimeout(p.timer);delete this._thermoPending[key];this._thermoMessages[key]="Sollwert von Home Assistant gemeldet.";
      }
    }
  }

  async _thermoSet(key,value,expected=null) {
    const c=this._thermoSetting(key),next=this._thermoSnap(c,value);
    if(c.locked||next===null||next===c.target)return false;
    if(expected&&(expected.id!==c.id||expected.mode!==c.mode||expected.min!==c.min||expected.max!==c.max||expected.step!==c.step)){
      this._thermoMessages[key]="Temperaturmodus oder Regelbereich geändert. Bitte erneut einstellen.";this._thermoRender();return false;
    }
    const p={id:c.id,value:next,mode:c.mode};
    this._thermoPending[key]=p;this._thermoMessages[key]="";
    p.timer=setTimeout(()=>{
      if(this._thermoPending[key]!==p)return;
      delete this._thermoPending[key];this._thermoMessages[key]="Keine passende Rückmeldung. Sollwert prüfen.";this._render();
    },20000);
    this._thermoRender();
    try{
      await this._hass.callService("climate","set_temperature",{entity_id:c.id,temperature:next});
      this._thermoReconcile();
    }catch(error){
      if(this._thermoPending[key]===p){clearTimeout(p.timer);delete this._thermoPending[key];this._thermoMessages[key]="Sollwert konnte nicht gesendet werden.";}
      console.error("Vitodens Cockpit: Thermostat",error);
      this._render();return false;
    }
    this._render();return true;
  }

  _bindThermostats(root=this.shadowRoot) {
    root.querySelectorAll("[data-thermo-open]").forEach(b=>b.addEventListener("click",()=>this._openThermoDetail(b.dataset.thermoOpen)));
    root.querySelectorAll("[data-thermo-step]").forEach(b=>b.addEventListener("click",()=>{
      const key=b.dataset.thermoStep,c=this._thermoSetting(key);
      if(!c.locked)this._thermoSet(key,c.target+Number(b.dataset.direction)*c.step);
    }));
    root.querySelectorAll("[data-thermo-mode]").forEach(input=>input.addEventListener("change",()=>{const value=input.value;input.blur();if(!this._thermoRoomBusy())this._setHeatingMode(value);}));
    root.querySelectorAll("[data-thermo-dial]").forEach(dial=>{
      const key=dial.dataset.thermoDial;
      dial.addEventListener("keydown",e=>{
        const c=this._thermoSetting(key);if(c.locked)return;
        let next;
        if(["ArrowLeft","ArrowDown"].includes(e.key))next=c.target-c.step;
        else if(["ArrowRight","ArrowUp"].includes(e.key))next=c.target+c.step;
        else if(e.key==="Home")next=c.min;
        else if(e.key==="End")next=c.max;
        else return;
        e.preventDefault();this._thermoSet(key,next);
      });
      dial.addEventListener("pointerdown",e=>{
        if(e.button!==0||e.isPrimary===false||this._thermoDrag)return;
        const c=this._thermoSetting(key);if(c.locked)return;
        const value=this._thermoHit(dial,c,e.clientX,e.clientY,true);
        if(value===null)return;
        const touch=e.pointerType==="touch",thumb=!!e.target?.closest?.("[data-thermo-knob-hit]");
        this._thermoDrag={dial,key,c,value:thumb?c.target:value,pointer:e.pointerId,x:e.clientX,y:e.clientY,touch,thumb,horizontal:!touch||thumb,vertical:false};
        if(!touch)e.preventDefault();if(!touch&&!thumb)this._thermoPreview(dial,c,value,true);
        dial.setPointerCapture(e.pointerId);
      });
      const update=(e,finish=false)=>{
        const d=this._thermoDrag;if(!d||d.dial!==dial||d.pointer!==e.pointerId)return;
        const dx=Math.abs(e.clientX-d.x),dy=Math.abs(e.clientY-d.y);
        if(d.thumb&&Math.hypot(dx,dy)<4&&!d.moved)return;
        d.moved=true;
        if(d.touch&&!d.horizontal){
          if(dy>=6&&dy>dx){d.vertical=true;return;}
          if(d.vertical)return;
          if(dx>=7&&dx>dy)d.horizontal=true;
          else if(!finish)return;
        }
        if(d.vertical)return;
        const value=this._thermoHit(dial,d.c,e.clientX,e.clientY);
        if(value!==null){d.value=value;this._thermoPreview(dial,d.c,value,true);}
      };
      dial.addEventListener("pointermove",e=>update(e));
      const cancel=e=>{
        const d=this._thermoDrag;if(!d||d.dial!==dial||d.pointer!==e.pointerId)return;
        this._thermoDrag=null;const c=this._thermoSetting(key);
        if(c.usable)this._thermoPreview(dial,c,c.target,false);
      };
      dial.addEventListener("pointerup",e=>{
        const d=this._thermoDrag;if(!d||d.dial!==dial||d.pointer!==e.pointerId)return;
        update(e,true);
        if(d.vertical){cancel(e);return;}
        this._thermoDrag=null;
        const live=this._thermoSetting(key);
        if(d.value===live.target||live.locked){if(live.usable)this._thermoPreview(dial,live,live.target,false);return;}
        this._thermoSet(key,d.value,d.c);
      });
      dial.addEventListener("pointercancel",cancel);dial.addEventListener("lostpointercapture",cancel);
    });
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
        return '<button class="mode-option '+(active?"selected":"")+'" type="button" data-heating-mode="'+this._escape(p)+'" aria-pressed="'+active+'" '+((pending||this._thermoRoomBusy())?"disabled":"")+'>'+this._icon(icons[this._normalize(p)] || "thermostat")+'<span>'+this._escape(this._modeLabel(p))+'</span>'+(active?this._icon("check-circle-outline"):"")+'</button>';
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
    if(this._modePending || this._thermoRoomBusy() || !this._modeOptions().includes(preset) || this._modeConfirmed(preset)) return;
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

  _schemaTemperature(key) {
    const entity=this._entity(key),raw=entity?.attributes?.temperature;
    if(!entity||["unknown","unavailable"].includes(entity.state)||raw==null||raw===""||!Number.isFinite(Number(raw)))return "—";
    return Number(raw).toLocaleString("de-DE",{maximumFractionDigits:1})+" °C";
  }

  _schemaSignals() {
    const binary=key=>{
      const state=this._state(key,"");
      return state==="on"?"on":state==="off"?"off":"unknown";
    };
    const connection=binary("connection"),burner=binary("burner"),internal=binary("internalPump"),storage=binary("dhwPump"),circulation=binary("circulation"),fault=binary("fault"),frost=binary("frost");
    const mode=this._state("heatingMode",""),dhw=this._state("dhwStatus",""),flowRaw=this._state("volume","");
    const volume=flowRaw!==""&&Number.isFinite(Number(flowRaw))?Number(flowRaw):null;
    // The internal pump also runs during cylinder charging. Do not equate its
    // state, burner activity or a heating time window with measured heating flow.
    const heatingAllowed=["Heizung und Warmwasser","Nur Nachtabsenkung","Dauerhaft Tagbetrieb"].includes(mode);
    const heating=connection==="on"&&internal==="on"&&dhw==="Ladung inaktiv"&&heatingAllowed&&volume!==null&&volume>0;
    return {connection,burner,internal,storage,circulation,fault,frost,mode,dhw,heating,charging:connection==="on"&&storage==="on",recirculating:connection==="on"&&circulation==="on"};
  }

  _schemaPill(state,on="Aktiv",off="Inaktiv") {
    return '<span class="schema-state '+state+'"><i></i>'+this._escape(state==="on"?on:state==="off"?off:"Nicht verfügbar")+'</span>';
  }

  _schemaRead(label,key,unit,color="#e87945",digits=1,large=false) {
    const value=this._number(key,digits),suffix=this._escape(this._unit(key,unit));
    const valid=value!=="—",available=!!this._entity(key);
    return '<button class="schema-reading'+(large?" big":"")+'" '+(available?'data-history-key="'+key+'" data-history-title="'+this._escape(label)+'" data-history-color="'+color+'" aria-label="'+this._escape(label)+" · "+this._escape(value+(valid?" "+suffix:""))+' · Verlauf öffnen"':'disabled')+'><span>'+this._escape(label)+'</span><strong>'+this._escape(value)+(valid&&suffix?' <small>'+suffix+'</small>':"")+'</strong>'+(available?this._icon("chart-line"):"")+'</button>';
  }

  _schemaStatic(label,value,large=false) {
    return '<div class="schema-reading schema-static'+(large?" big":"")+'"><span>'+this._escape(label)+'</span><strong>'+this._escape(value)+'</strong></div>';
  }

  _schemaPump(label,state,animate,extra="") {
    return '<div class="schema-pump"><span class="schema-pump-icon '+(animate?"spinning":"")+'">'+this._icon("pump")+'</span><div class="schema-pump-name"><strong>'+this._escape(label)+'</strong>'+(extra?'<small>'+this._escape(extra)+'</small>':"")+'</div>'+this._schemaPill(state)+'</div>';
  }

  _heaterIdentity() {
    const entity=this._entity("controller"),raw=this._state("controller","");
    const text=String(raw).trim();
    const code=text.match(/^\s*(?:0x)?([0-9a-f]{4})(?=\s|\(|$)/i)?.[1]?.toUpperCase()||"";
    const family=text.match(/\b(VScotHO1(?:_\d+)*|V200KW[12]|GWG(?:_BT2)?)\b/i)?.[1]?.toUpperCase()||"";
    const attr=entity?.attributes||{};
    const model=[text,attr.model,attr.device_model,attr.product_name].filter(x=>typeof x==="string").join(" ").match(/\bVitodens\s+(\d{3})\s*[-– ]?([WF])\b/i);
    const crossal=[text,attr.model,attr.device_model,attr.product_name].filter(x=>typeof x==="string").join(" ").match(/\bVitocrossal\s+\d{3}\b/i);
    let picture="wall",title="Heizungsanlage",certainty="Regelungskennung nicht eindeutig erkannt",recognized=false;
    if(model){picture=model[2].toUpperCase()==="F"?"compact":"wall";title="Vitodens "+model[1]+"-"+model[2].toUpperCase();certainty="Bauform aus Modellangabe erkannt";recognized=true;}
    else if(crossal){picture="floor";title=crossal[0];certainty="Bauform aus Modellangabe erkannt";recognized=true;}
    else if(["VSCOTHO1_200_20","VSCOTHO1_200_30"].includes(family)){picture="floor";title="Vitocrossal · Reglerfamilie";certainty="Bauform aus Reglerfamilie erkannt";recognized=true;}
    else if(family==="VSCOTHO1_20"){picture="compact";title="Vitodens · Kompaktgeräte";certainty="Bauform aus Reglerfamilie erkannt";recognized=true;}
    else if(family==="VSCOTHO1_70"){picture="wall";title="Vitodens 300-W · Reglerfamilie";certainty="Bauform aus Reglerfamilie erkannt";recognized=true;}
    else if(family.startsWith("VSCOTHO1")||code==="20CB"){picture="wall";title="Vitodens · VScotHO1";certainty="Reglerfamilie erkannt; genaue Bauform nicht eindeutig";recognized=true;}
    else if(["V200KW1","V200KW2"].includes(family)||["2094","2098"].includes(code)){picture="floor";title="Vitotronic · KW-Regler";certainty="Reglerfamilie erkannt; Kesselmodell nicht eindeutig";recognized=true;}
    else if(family==="GWG"||code==="2053"){picture="wall";title="Viessmann · GWG-Regler";certainty="Reglerfamilie erkannt; Modell nicht eindeutig";recognized=true;}
    return {text,code,family,picture,title,certainty,recognized,key:"vitodens-cockpit:heater-picture:"+JSON.stringify([this._resolvedId("controller")||"",code,family,model?.[0]||crossal?.[0]||""])};
  }

  _heaterPicture() {
    const info=this._heaterIdentity(),valid=["wall","compact","floor"];
    let override=this._heaterPictureOverrides.get(info.key);
    if(override===undefined){try{override=window.localStorage?.getItem(info.key)||"auto";}catch{override="auto";}}
    if(!valid.includes(override))override="auto";
    return {...info,override,selected:override==="auto"?info.picture:override};
  }

  _setHeaterPicture(value) {
    if(!["auto","wall","compact","floor"].includes(value))return;
    const {key}=this._heaterIdentity();
    this._heaterPictureOverrides.set(key,value);
    try{if(value==="auto")window.localStorage?.removeItem(key);else window.localStorage?.setItem(key,value);}catch{}
    const old=this._forceRender;this._forceRender=true;
    try{this._render();}finally{this._forceRender=old;}
  }

  _heaterVisual() {
    const info=this._heaterPicture(),labels={wall:"Wandgerät",compact:"Kompaktgerät mit Speicher",floor:"Standkessel"};
    const esc=x=>this._escape(x);
    return '<article class="heater-visual schema-device"><div class="heater-heading"><span class="schema-eyebrow">Geräteansicht</span><h3>'+esc(info.title)+'</h3><span class="heater-detection">'+(info.override==="auto"?(info.recognized?"Automatische Auswahl":"Keine eindeutige Erkennung"):"Manuelle Bildauswahl")+'</span></div><figure class="heater-figure"><div class="heater-photo '+info.selected+'" role="img" aria-label="'+esc("Beispielabbildung: "+labels[info.selected])+'"></div><figcaption>'+esc(labels[info.selected])+' · KI-generierte Beispielabbildung, kein Herstellerfoto</figcaption></figure><div class="heater-identification"><span>Regelungskennung</span><strong>'+esc(info.text||"Nicht verfügbar")+'</strong><p>'+esc(info.certainty)+'.</p></div><label class="heater-picker">Gerätebild<select data-heater-picture aria-label="Gerätebild auswählen">'+[["auto","Automatisch"],...Object.entries(labels)].map(([key,label])=>'<option value="'+key+'"'+(key===info.override?' selected':'')+'>'+esc(label)+'</option>').join("")+'</select></label></article>';
  }

  _schemaPage() {
    const s=this._schemaSignals(),num=(key,digits=0)=>this._number(key,digits);
    const connected=s.connection==="on";
    const speed=num("internalSpeed");
    const pumpInfo=speed==="—"?"":speed+" % Drehzahl";
    const mode=s.mode||"Nicht verfügbar",dhwStatus=s.dhw||"Nicht verfügbar";
    const flameActive=connected&&s.burner==="on",circActive=s.recirculating,storageActive=s.charging;
    const top='<div class="schema-head"><div class="schema-head-title"><h2>Deine Heizungsanlage</h2><p>Geräteansicht und aktuelle Betriebswerte</p></div>'+this._schemaPill(s.connection,"Optolink verbunden","Optolink getrennt")+'</div><div class="schema-context">'+this._schemaRead("Außentemperatur","outside","°C","#478ed9")+this._schemaStatic("Betriebsart",mode)+this._schemaStatic("Anlagenstatus",this._state("status","Nicht verfügbar"))+'</div>';
    const boiler='<article class="schema-device schema-boiler"><div class="schema-device-head"><span class="schema-device-symbol boiler"><span class="schema-boiler-display"><i></i><i></i><i></i></span>'+this._icon("fire")+'</span><div><span class="schema-eyebrow">Wärmeerzeuger</span><h3>Wärmeerzeugung</h3>'+this._schemaPill(s.burner,"Brenner aktiv","Brenner aus")+'</div></div><div class="schema-main-read">'+this._schemaRead("Kesseltemperatur","boiler","°C","#e87945",1,true)+'<span class="schema-flame '+(flameActive?"lit":"")+'" aria-hidden="true">'+this._icon("fire")+'</span></div><div class="schema-read-grid">'+this._schemaRead("Brennerleistung","power","%","#e87945",0)+this._schemaRead("Abgastemperatur","exhaust","°C","#e87945")+'</div><div class="schema-device-foot">'+this._schemaPump("Interne Pumpe",s.internal,connected&&s.internal==="on",pumpInfo)+ '<div class="schema-fault">Störung '+this._schemaPill(s.fault,"Erkannt","Keine")+'</div></div></article>';
    const heat='<article class="schema-device schema-heating"><div class="schema-device-head"><span class="schema-device-symbol radiator">'+this._icon("radiator")+'</span><div><span class="schema-eyebrow">Heizwasser</span><h3>Heizkreis</h3><span class="schema-branch-status '+(s.heating?"lit":"")+'">'+(s.heating?"Volumenstrom im Heizbetrieb":!connected?"Verbindung nicht bestätigt":"Heizfluss nicht bestätigt")+'</span></div></div><div class="schema-read-grid">'+this._schemaRead("Vorlauf","flow","°C","#e87945",1,true)+this._schemaRead("Volumenstrom","volume","l/h","#299c88",0,true)+this._schemaRead("Raumtemperatur","room","°C","#299c88")+this._schemaStatic("Raum-Soll",this._schemaTemperature("roomClimate"))+'</div><div class="schema-tail"><div>Frostschutz '+this._schemaPill(s.frost)+'</div><button class="schema-link" data-page="heating">Heizdetails '+this._icon("arrow-right")+'</button></div></article>';
    const water='<article class="schema-device schema-water"><div class="schema-device-head"><span class="schema-device-symbol tank"><span class="schema-tank-lines"></span>'+this._icon("water")+'</span><div><span class="schema-eyebrow">Trinkwasser</span><h3>Warmwasserspeicher</h3><span class="schema-branch-status '+(storageActive?"lit":"")+'">'+this._escape(dhwStatus)+'</span></div></div><div class="schema-read-grid">'+this._schemaRead("Speicher","dhw","°C","#e87945",1,true)+this._schemaStatic("Warmwasser-Soll",this._schemaTemperature("dhwClimate"),true)+this._schemaRead("WW-Austritt","dhwOutlet","°C","#478ed9")+'</div><div class="schema-device-foot">'+this._schemaPump("Speicherladepumpe",s.storage,storageActive)+'<div class="schema-recirculation '+(circActive?"alive":"")+'"><span class="schema-loop" aria-hidden="true">'+this._icon("sync")+'</span>'+this._schemaPump("Zirkulationspumpe",s.circulation,circActive)+'</div></div><div class="schema-tail right"><button class="schema-link" data-page="hotwater">Warmwasserdetails '+this._icon("arrow-right")+'</button></div></article>';
    const warning=connected?"":'<div class="schema-warning">'+this._icon("information-outline")+' Verbindung nicht bestätigt. Messwerte können zuletzt gemeldete Werte sein.</div>';
    return '<section class="panel schema-panel">'+top+warning+'<div class="heater-layout">'+this._heaterVisual()+'<div class="heater-live">'+boiler+heat+water+'</div></div></section>';
  }

  // Consumption uses recorded meter changes for 24 hours and reset-adjusted
  // cumulative Recorder sums for longer periods, never burner-power estimates.
  _consumptionMeters(){
    return Object.entries(this._hass?.states||{}).filter(([id,e])=>id.startsWith("sensor.")&&["total","total_increasing"].includes(e.attributes?.state_class)&&["m³","m3","kWh","Wh","MWh"].includes(e.attributes?.unit_of_measurement)).map(([id,e])=>({id,unit:e.attributes.unit_of_measurement,name:e.attributes.friendly_name||id,gas:e.attributes.device_class==="gas"||/\b(gas|gasverbrauch|gaszaehler|gaszähler|gasverbrauchszähler)\b/i.test(this._normalize(id+" "+(e.attributes.friendly_name||"")))})).sort((a,b)=>a.name.localeCompare(b.name,"de"));
  }

  _consumptionPrefs(){
    const key="vitodens-consumption-v1:"+ (this._hass?.user?.id||"local");
    if(this._consumptionPrefKey!==key){this._consumptionPrefKey=key;try{const p=JSON.parse(localStorage.getItem(key)||"{}");this._consumptionPref=p&&typeof p==="object"&&!Array.isArray(p)?p:{ };}catch{this._consumptionPref={};}}
    return this._consumptionPref;
  }

  _consumptionSave(patch){
    const prefs=this._consumptionPrefs();Object.assign(prefs,patch);
    try{localStorage.setItem(this._consumptionPrefKey,JSON.stringify(prefs));}catch{}
  }

  _consumptionMeter(){
    const meters=this._consumptionMeters(), explicit=this._extraConfig?.overrides?.entity||this._consumptionPrefs().entity;
    if(explicit)return {meter:meters.find(m=>m.id===explicit),explicit,meters};
    const gas=meters.filter(m=>m.gas);
    return {meter:gas.length===1?gas[0]:undefined,explicit:"",meters};
  }

  _consumptionBounds(range,now=Date.now()){
    const zone=this._hass?.config?.time_zone||"UTC";
    if(range==="24h"){
      // Roll up raw history into 24 one-hour bins; refresh the window at
      // five-minute boundaries, without calling any statistics endpoint.
      const end=now,n=24;
      const slots=Array.from({length:2*n+1},(_,i)=>end+(i-2*n)*3600000);
      return {period:"hour",raw:true,n,slots,start:slots[n],end,zone};
    }
    // Only completed calendar days/months for long-term statistics.
    const parts=at=>Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(at).filter(p=>p.type!=="literal").map(p=>[p.type,Number(p.value)]));
    const localMidnight=(y,m,d)=>{
      const target=Date.UTC(y,m,d);let at=target;
      for(let i=0;i<4;i++){const p=parts(at);const delta=target-Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);if(!delta)break;at+=delta;}
      return at;
    };
    const n=range==="7d"?7:range==="30d"?30:12,period=range==="12m"?"month":"day",p=parts(now);
    const boundary=i=>period==="day"?localMidnight(p.year,p.month-1,p.day+i):localMidnight(p.year,p.month-1+i,1);
    const slots=Array.from({length:2*n+2},(_,i)=>boundary(i-2*n-1));
    return {period,n,slots,start:slots[n+1],end:slots.at(-1),zone};
  }

  _consumptionSeries(rows,bounds){
    const map=new Map();
    for(const row of Array.isArray(rows)?rows:[]){
      const at=this._historyTimestamp(row.start),sum=this._historyNumeric(row.sum);
      if(Number.isFinite(at)&&sum!==null)map.set(at,sum);
    }
    const values=bounds.slots.slice(1,-1).map((at,i)=>{
      const before=map.get(bounds.slots[i]),after=map.get(at);
      // A missing preceding interval is never silently treated as a zero baseline.
      const delta=before===undefined||after===undefined?null:after-before;
      return {at,end:bounds.slots[i+2],value:delta===null||delta< -1e-8?null:Math.max(0,delta)};
    });
    const summarize=series=>{const known=series.filter(p=>p.value!==null);return {series,known:known.length,total:known.length?known.reduce((sum,p)=>sum+p.value,0):null};};
    return {current:summarize(values.slice(bounds.n)),previous:summarize(values.slice(0,bounds.n))};
  }

  _consumptionRawSeries(rows,bounds,meter){
    const normalizeUnit=v=>v==="m3"?"m³":v;
    const points=(Array.isArray(rows)?rows:[]).map(row=>{
      const at=this._historyTimestamp(row.last_updated||row.last_changed);
      const unit=row.attributes?.unit_of_measurement;
      const number=this._historyNumeric(row.state);
      return {at,value:number!==null&&number>=0&&(!unit||normalizeUnit(unit)===normalizeUnit(meter.unit))?number:null,reset:row.attributes?.last_reset??null};
    }).filter(p=>Number.isFinite(p.at)&&p.at<=bounds.end).sort((a,b)=>a.at-b.at);
    // Initial Recorder state is a baseline, never a consumption event.
    // Carry it across constant intervals. A gap/reset invalidates only the
    // affected interval; subsequent verifiable increments are retained.
    let index=0,last=null;
    const values=bounds.slots.slice(0,-1).map((at,i)=>{
      const end=bounds.slots[i+1];
      while(index<points.length&&points[index].at<=at)last=points[index++];
      let complete=last?.value!=null,observed=complete,total=0;
      while(index<points.length&&points[index].at<=end){
        const point=points[index++];
        if(last?.value!=null&&point.value!==null&&last.reset===point.reset&&point.value>=last.value-1e-8){
          total+=Math.max(0,point.value-last.value);observed=true;
        }else{
          complete=false;
          // Even without a baseline, a valid constant segment after the
          // first observation is real, but only a partial interval.
          if(point.value!==null&&point.at<end)observed=true;
        }
        last=point;
      }
      return {at,end,value:observed?total:null,partial:!complete&&observed};
    });
    const summarize=series=>{const known=series.filter(p=>p.value!==null);return {series,known:known.length,total:known.length?known.reduce((sum,p)=>sum+p.value,0):null};};
    return {current:summarize(values.slice(bounds.n)),previous:summarize(values.slice(0,bounds.n))};
  }

  async _consumptionLoad(job){
    try{
      if(job.bounds.raw){
        const path="history/period/"+encodeURIComponent(new Date(job.bounds.slots[0]).toISOString())+"?filter_entity_id="+encodeURIComponent(job.meter.id)+"&end_time="+encodeURIComponent(new Date(job.bounds.end).toISOString())+"&significant_changes_only=0";
        const data=await this._hass.callApi("GET",path);
        if(this._consumptionJob!==job)return;
        Object.assign(job,this._consumptionRawSeries(data?.[0],job.bounds,job.meter),{loading:false,savedAt:Date.now()});
      }else{
      const data=await this._hass.callWS({type:"recorder/statistics_during_period",start_time:new Date(job.bounds.slots[0]).toISOString(),end_time:new Date(job.bounds.end).toISOString(),statistic_ids:[job.meter.id],period:job.bounds.period,types:["sum"]});
      if(this._consumptionJob!==job)return;
      Object.assign(job,this._consumptionSeries(data?.[job.meter.id],job.bounds),{loading:false,savedAt:Date.now()});
      }
    }catch(error){if(this._consumptionJob!==job)return;Object.assign(job,{loading:false,error:job.bounds.raw?"Sensorhistorie konnte nicht geladen werden. Prüfe, ob Recorder den Zähler aufzeichnet.":"Langzeitstatistiken konnten nicht geladen werden.",savedAt:Date.now()});}
    if(this.isConnected!==false&&(this.kind==="consumption"||this._activePage==="consumption"))this._render();
  }

  _consumptionChart(series,unit,bounds,labelText="Verbrauch"){
    const W=640,H=230,L=55,R=15,T=20,B=40,pw=W-L-R,ph=H-T-B;
    const max=Math.max(0,...series.map(p=>p.value??0)),step=max>0?Math.pow(10,Math.floor(Math.log10(max/4))):1,top=Math.max(step*4,Math.ceil(max/(step*4))*step*4);
    const fmt=v=>v.toLocaleString("de-DE",{maximumFractionDigits:4});
    const label=at=>new Intl.DateTimeFormat("de-DE",{timeZone:bounds.zone,...(bounds.period==="hour"?{hour:"2-digit",minute:"2-digit"}:bounds.period==="month"?{month:"short",year:"2-digit"}:{day:"2-digit",month:"2-digit"})}).format(at);
    const bw=pw/series.length;
    let grid="",bars="",labels="";
    for(let i=0;i<=4;i++){const y=T+ph*(1-i/4);grid+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'"/><text x="'+(L-7)+'" y="'+(y+4)+'" text-anchor="end">'+fmt(top*i/4)+'</text>';}
    series.forEach((p,i)=>{
      const x=L+bw*i+bw*.13,w=bw*.74,desc=label(p.at)+": "+(p.value===null?"Keine Daten":fmt(p.value)+" "+unit+(p.partial?" (Teilwert)":""));
      if(p.value===null)bars+='<rect class="cons-missing" x="'+x+'" y="'+(T+ph-5)+'" width="'+w+'" height="5"><title>'+this._escape(desc)+'</title></rect>';
      else {const h=p.value/top*ph;bars+='<rect class="cons-bar'+(p.partial?" cons-partial":"")+'" x="'+x+'" y="'+(T+ph-Math.max(2,h))+'" width="'+w+'" height="'+Math.max(2,h)+'" rx="3"><title>'+this._escape(desc)+'</title></rect>';}
      if(i===0||i===series.length-1||(i%Math.ceil(series.length/5)===0&&i<series.length-2))labels+='<text x="'+(L+bw*(i+.5))+'" y="'+(H-15)+'" text-anchor="'+(i===0?"start":i===series.length-1?"end":"middle")+'">'+this._escape(label(p.at))+'</text>';
    });
    return '<svg class="cons-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+this._escape(labelText)+' je '+(bounds.period==="hour"?"Stunde":bounds.period==="day"?"Tag":"Monat")+' in '+this._escape(unit)+'"><text x="'+L+'" y="12">'+this._escape(unit)+'</text>'+grid+bars+labels+'</svg>';
  }

  // Recognize explicit EUR/cent rates only. Never infer a currency or price
  // denominator from a sensor's name or from a unitless numeric value.
  _consumptionPriceUnit(unit){
    const normalized=String(unit??"").toLowerCase().replace(/\s/g,"").replace(/³/g,"3");
    const match=normalized.match(/^(€|eur|ct|cent|eurocent|¢)\/(kwh|mwh|m3)$/);
    if(!match)return null;
    const currency=["€","eur"].includes(match[1])?1:.01;
    return {basis:match[2]==="m3"?"volume":"energy",scale:currency*(match[2]==="mwh"?.001:1),unit:match[2]==="m3"?"€/m³":"€/kWh"};
  }

  _consumptionPriceEntities(meter){
    const volume=["m³","m3"].includes(meter.unit);
    return Object.entries(this._hass?.states||{}).filter(([id,e])=>{
      const unit=this._consumptionPriceUnit(e.attributes?.unit_of_measurement);
      return /^(sensor|number|input_number)\.[a-z0-9_]+$/.test(id)&&unit&&(unit.basis==="energy"||volume);
    }).map(([id,e])=>({id,name:e.attributes?.friendly_name||id,unit:e.attributes?.unit_of_measurement})).sort((a,b)=>a.name.localeCompare(b.name,"de"));
  }

  _consumptionPrice(meter,prefs){
    const fixed=this._extraConfig?.overrides?.price||"",id=fixed||prefs.priceEntity||"";
    if(!id){
      const value=this._historyNumeric(prefs.tariff);
      return {id:"",fixed:false,rate:value!==null&&value>=0?value:null,basis:"energy",unit:"€/kWh"};
    }
    const entity=this._hass?.states?.[id],unit=this._consumptionPriceUnit(entity?.attributes?.unit_of_measurement),value=this._historyNumeric(entity?.state);
    const name=entity?.attributes?.friendly_name||id;
    const incompatible=unit?.basis==="volume"&&!["m³","m3"].includes(meter.unit);
    const error=!entity||value===null||value<0?"Preissensor nicht verfügbar oder ungültig.":!unit?"Preissensor benötigt eine unterstützte Einheit (z. B. €/kWh oder ct/kWh).":incompatible?"Preis je m³ benötigt einen Verbrauchszähler in m³.":"";
    return {id,fixed:!!fixed,name,rate:error?null:value*unit.scale,basis:unit?.basis,unit:unit?.unit,error};
  }

  _consumptionMarkup(){
    const {meter,meters,explicit}=this._consumptionMeter(),prefs=this._consumptionPrefs().rates?.[meter?.id]||{},range=this._consumptionRange||"7d";
    const ranges={"24h":"24 Stunden","7d":"7 Tage","30d":"30 Tage","12m":"12 Monate"};
    const fixed=!!this._extraConfig?.overrides?.entity,esc=v=>this._escape(String(v??""));
    const options='<option value="">Automatisch (eindeutiger Gaszähler)</option>'+(explicit&&!meters.some(m=>m.id===explicit)?'<option selected value="'+esc(explicit)+'">'+esc(explicit)+' (nicht verfügbar / ungeeignet)</option>':"")+meters.map(m=>'<option value="'+esc(m.id)+'" '+(m.id===explicit?"selected":"")+'>'+esc(m.name+" · "+m.unit+" · "+m.id)+'</option>').join("");
    const head='<section class="panel cons-panel"><div class="cons-head"><h2>'+esc(this._extraConfig?.title||"Energieverbrauch")+'</h2><button data-cons-refresh title="Statistiken aktualisieren" aria-label="Statistiken aktualisieren">'+this._icon("refresh")+'</button></div>'+(fixed?'<p class="cons-note">'+esc(meter?.name||explicit)+'</p>':'<label class="cons-source">Verbrauchszähler<select data-cons-entity>'+options+'</select></label>')+'<div class="cons-tabs">'+Object.entries(ranges).map(([v,label])=>'<button data-cons-range="'+v+'" aria-pressed="'+(v===range)+'" class="'+(v===range?"active":"")+'">'+label+'</button>').join("")+'</div>';
    if(!meter){this._consumptionJob=null;return head+'<div class="cons-empty">Kein eindeutiger geeigneter Verbrauchszähler gefunden. Wähle einen Gas- oder Energiezähler (m³, Wh, kWh oder MWh) mit state_class total / total_increasing. Es werden keine Verbrauchswerte aus der Brennerleistung geschätzt.</div></section>';}
    let bounds=this._consumptionBounds(range);
    const key=JSON.stringify([meter.id,meter.unit,range,bounds.raw?Math.floor(bounds.end/300000):bounds.end,this._consumptionPrefKey]);
    let job=this._consumptionJob;
    if(!job||job.key!==key||!job.loading&&Date.now()-job.savedAt>300000){
      this._consumptionJob=job={key,meter,bounds,loading:true};
      Promise.resolve().then(()=>{if(this._consumptionJob===job&&this.isConnected!==false)this._consumptionLoad(job);});
    }
    bounds=job.bounds;
    const m3=["m³","m3"].includes(meter.unit),factor=m3?this._historyNumeric(prefs.factor):meter.unit==="Wh"?.001:meter.unit==="MWh"?1000:1,price=this._consumptionPrice(meter,prefs);
    const fmt=(n,d=2)=>n===null||!Number.isFinite(n)?"—":n.toLocaleString("de-DE",{maximumFractionDigits:d,minimumFractionDigits:0});
    const unit=m3?"m³":meter.unit;
    const priceEntities=this._consumptionPriceEntities(meter);
    const priceOptions='<option value="">Manueller Arbeitspreis</option>'+(price.id&&!priceEntities.some(p=>p.id===price.id)?'<option value="'+esc(price.id)+'" selected>'+esc(price.name+" (nicht verfügbar / ungeeignet)")+'</option>':"")+priceEntities.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===price.id?"selected":"")+'>'+esc(p.name+" · "+p.unit+" · "+p.id)+'</option>').join("");
    const priceSelection=price.fixed?'<div class="cons-price-source"><span>Preissensor (Karteneinstellung)</span><strong>'+esc(price.name)+'</strong></div>':'<label>Preisquelle<select data-cons-price aria-label="Preissensor wählen">'+priceOptions+'</select></label>';
    const priceValue=price.id?'<div class="cons-price-source"><span>Aktueller Arbeitspreis</span><strong>'+fmt(price.rate,6)+' '+esc(price.rate===null?"":price.unit)+'</strong>'+(price.error?'<small role="status">'+esc(price.error)+'</small>':"")+'</div>':'<label>Arbeitspreis (€/kWh)<input data-cons-pref="tariff" type="number" min="0" step="any" placeholder="Optional" value="'+esc(prefs.tariff??"")+'"></label>';
    const settings='<div class="cons-settings">'+(m3?'<label>Umrechnungsfaktor (kWh/m³)<input data-cons-pref="factor" type="number" min="0.001" step="any" placeholder="Optional" value="'+esc(prefs.factor??"")+'"></label>':"")+priceSelection+priceValue+'</div><p class="cons-note">Kosten sind rechnerische Schätzungen zum '+(price.id?"aktuellen Sensorpreis (keine historischen Tarifwerte)":"eingegebenen Arbeitspreis")+', ohne Grundpreis. Einstellungen werden lokal im Browser gespeichert.</p>';
    if(job.loading||job.error||!job.current?.known)return head+'<div class="cons-empty" role="status">'+(job.loading?(bounds.raw?"Lade Sensorhistorie …":"Lade Langzeitstatistiken …"):job.error||(bounds.raw?"Keine verwertbare Zählerhistorie. Prüfe den Verlauf des ausgewählten Zählers in Home Assistant.":"Keine verwertbaren Zählerstatistiken. Prüfe Recorder → Statistik; mindestens zwei aufeinanderfolgende vollständige Statistikintervalle sind erforderlich."))+'</div>'+settings+'</section>';
    const {current,previous}=job,complete=current.known===bounds.n&&!current.series.some(p=>p.partial),energy=factor!==null&&factor>0?current.total*factor:null,cost=price.rate===null?null:price.basis==="volume"?(m3?current.total*price.rate:null):energy!==null?energy*price.rate:null;
    const comparison=complete&&previous.known===bounds.n&&!previous.series.some(p=>p.partial)&&previous.total>0?(current.total/previous.total-1)*100:null;
    const tile=(label,value,suffix)=>'<div class="cons-tile"><span>'+label+'</span><strong>'+fmt(value)+' <small>'+suffix+'</small></strong></div>';
    const date=at=>this._historyFormatDate(at,"7d",true);
    return head+'<div class="cons-summary"><div class="cons-total"><span>'+ (complete?"Verbrauch":"Erfasster Teilverbrauch")+'</span><strong>'+fmt(current.total)+' <small>'+esc(unit)+'</small></strong><span>'+esc(meter.name)+'</span></div><div class="cons-compare"><span>Vorheriger gleich langer Zeitraum</span><strong>'+ (comparison===null?"—":(comparison>0?"+":"")+fmt(comparison,1)+" %")+'</strong><span>'+ (comparison===null?"Vergleich nicht verfügbar":fmt(previous.total)+" "+esc(unit))+'</span></div></div><div class="cons-tiles">'+tile("Energie"+(m3?" (umgerechnet)":""),energy,"kWh")+tile(price.id?"Kosten (aktueller Tarif)":"Arbeitspreis-Kosten",cost,"€")+tile("Ø je erfasstem Intervall",current.total/current.known,esc(unit))+'</div>'+this._consumptionChart(current.series,unit,bounds)+'<p class="cons-note">'+esc(date(bounds.start)+" – "+date(bounds.end))+' · '+current.known+'/'+bounds.n+(bounds.raw?' Stunden mit Verlaufsdaten. Grau = fehlende Daten; Orange = Teilwert. ':' Statistikintervalle vorhanden. Grau = fehlende Daten. ')+(complete?"":"Teilwerte sind keine vollständige Verbrauchssumme. ")+(bounds.raw?'Recorder-Sensorhistorie · rollierende 24 Stunden.':'Nur abgeschlossene Zeiträume · Recorder-Langzeitstatistik.')+'</p>'+settings+'</section>';
  }

  _bindConsumption(){
    const root=this.shadowRoot,refresh=()=>{this._forceRender=true;try{this._render();}finally{this._forceRender=false;}};
    root.querySelector("[data-cons-refresh]")?.addEventListener("click",()=>{this._consumptionJob=null;refresh();});
    root.querySelectorAll("[data-cons-range]").forEach(b=>b.addEventListener("click",()=>{this._consumptionRange=b.dataset.consRange;refresh();}));
    root.querySelector("[data-cons-entity]")?.addEventListener("change",e=>{this._consumptionSave({entity:e.target.value});this._consumptionJob=null;refresh();});
    root.querySelector("[data-cons-price]")?.addEventListener("change",e=>{
      const id=this._consumptionMeter().meter?.id;if(!id)return;
      const rates=this._consumptionPrefs().rates||{};
      this._consumptionSave({rates:{...rates,[id]:{...rates[id],priceEntity:e.target.value}}});refresh();
    });
    root.querySelectorAll("[data-cons-pref]").forEach(input=>input.addEventListener("change",()=>{
      const v=input.value===""?null:Number(input.value),k=input.dataset.consPref;
      if(v!==null&&(!Number.isFinite(v)||v<0||(k==="factor"&&v===0)))return;
      const id=this._consumptionMeter().meter?.id;if(!id)return;
      const rates=this._consumptionPrefs().rates||{};this._consumptionSave({rates:{...rates,[id]:{...rates[id],[k]:v}}});refresh();
    }));
    root.querySelectorAll("[data-cons-pref],[data-cons-entity],[data-cons-price]").forEach(input=>input.addEventListener("blur",()=>{if(this._scrollRenderQueued)setTimeout(()=>this._render(),0);}));
  }

  // Recorder analysis is read-only. Count only observed OFF -> ON changes,
  // and average only complete OFF -> ON -> OFF runs in the raw history.
  _cyclePoints(rows,bounds,parse){
    return (Array.isArray(rows)?rows:[]).map(r=>({at:this._historyTimestamp(r.last_changed||r.last_updated),value:parse(r.state,r.attributes)}))
      .filter(p=>Number.isFinite(p.at)&&p.at<=bounds.end).sort((a,b)=>a.at-b.at);
  }

  _cycleSegments(points,bounds,connection=null){
    const changes=new Map();
    const add=(rows,key)=>{for(const r of rows){const at=Math.max(bounds.start,r.at);const event=changes.get(at)||{};event[key]=r.value;changes.set(at,event);}};
    add(points,"value");if(connection)add(connection,"connection");
    const times=[...new Set([bounds.start,bounds.end,...changes.keys()])].sort((a,b)=>a-b);
    let value=null,conn=connection?null:1;const segments=[];
    for(let i=0;i<times.length-1;i++){
      const at=times[i],event=changes.get(at)||{};
      if(Object.hasOwn(event,"value"))value=event.value;
      if(Object.hasOwn(event,"connection"))conn=event.connection;
      const v=conn===1?value:null,end=times[i+1],last=segments.at(-1);
      if(last&&last.value===v)last.end=end;else segments.push({at,end,value:v});
    }
    return segments;
  }

  _cycleRawSummary(segments,bounds){
    const starts=[],runs=[];let runningSince=null,previous=null,knownMs=0,onMs=0;
    for(const s of segments){
      const dur=s.end-s.at;
      if(s.value!==null)knownMs+=dur;
      if(s.value===1){onMs+=dur;if(previous===0){starts.push(s.at);runningSince=s.at;}}
      if(s.value===0&&previous===1&&runningSince!==null){runs.push({at:runningSince,end:s.at,minutes:(s.at-runningSince)/60000});runningSince=null;}
      if(s.value===null)runningSince=null;
      previous=s.value;
    }
    const bins=bounds.slots.slice(bounds.n,-1).map((at,i)=>{
      const end=bounds.slots[bounds.n+i+1],overlap=s=>Math.max(0,Math.min(end,s.end)-Math.max(at,s.at));
      let known=0,on=0;
      for(const s of segments){const ms=overlap(s);if(s.value!==null)known+=ms;if(s.value===1)on+=ms;}
      const partial=known>0&&known<end-at;
      return {at,end,starts:known?starts.filter(v=>v>=at&&v<end).length:null,hours:known?on/3600000:null,partial};
    });
    return {segments,starts,runs,knownMs,onMs,bins};
  }

  _cycleRuntimeScale(unit){
    const u=String(unit||"").trim().toLowerCase();
    return ({h:1,hr:1,hrs:1,hour:1,hours:1,stunden:1,stunde:1,min:1/60,s:1/3600,sec:1/3600,d:24})[u]??null;
  }

  _cycleLongSummary(result,job){
    const {bounds,ids,runtimeScale}=job;
    const counter=(key,scale)=>{
      const source=ids[key]&&result?.[ids[key]];
      const s=this._consumptionSeries(source,bounds).current;
      const series=s.series.map(p=>({...p,value:p.value===null||scale===null||(key==="starts"&&Math.abs(p.value-Math.round(p.value))>1e-6)?null:p.value*scale}));
      const known=series.filter(p=>p.value!==null);
      return {series,known:known.length,total:known.length?known.reduce((sum,p)=>sum+p.value,0):null};
    };
    const starts=counter("starts",1),runtime=counter("runtime",runtimeScale);
    const valid=v=>v!==null&&v>=0&&v<=100;
    const raw=job.powerUnit==="%"&&ids.power&&Array.isArray(result?.[ids.power])?result[ids.power]:[];
    const byDate=new Map(raw.map(r=>[this._historyTimestamp(r.start),r]));
    const power=starts.series.map(({at,end})=>{
      const r=byDate.get(at),v=this._historyNumeric(r?.mean),lo=this._historyNumeric(r?.min),hi=this._historyNumeric(r?.max);
      return {at,end,value:valid(v)?v:null,min:valid(lo)?lo:null,max:valid(hi)?hi:null};
    });
    return {starts,runtime,power};
  }

  async _cycleLoad(job){
    const {bounds,ids}=job;
    try{
      if(bounds.raw){
        const bin=v=>v==="on"?1:v==="off"?0:null;
        const percent=(v,attrs)=>{const n=this._historyNumeric(v);return job.powerUnit==="%"&&(!attrs?.unit_of_measurement||attrs.unit_of_measurement==="%")&&n!==null&&n>=0&&n<=100?n:null;};
        const read=async key=>{
          if(!ids[key])return {rows:[]};
          try{
            const path="history/period/"+encodeURIComponent(new Date(bounds.start).toISOString())+"?filter_entity_id="+encodeURIComponent(ids[key])+"&end_time="+encodeURIComponent(new Date(bounds.end).toISOString())+"&significant_changes_only=0";
            const result=await this._hass.callApi("GET",path);
            return {rows:Array.isArray(result?.[0])?result[0]:[]};
          }catch{return {rows:[],error:true};}
        };
        const [burner,power,connection]=await Promise.all(["burner","power","connection"].map(read));
        if(this._cycleJob!==job)return;
        const conn=this._cyclePoints(connection.rows,bounds,bin),hasConn=conn.some(p=>p.value!==null);
        const mask=hasConn?conn:null;
        job.raw=this._cycleRawSummary(this._cycleSegments(this._cyclePoints(burner.rows,bounds,bin),bounds,mask),bounds);
        job.power=this._cycleSegments(this._cyclePoints(power.rows,bounds,percent),bounds,mask);
        job.connectionMissing=!hasConn;
        job.rawErrors=[burner.error?"Brennerstatus":"",power.error?"Modulation":"",connection.error?"Verbindung":""].filter(Boolean);
      }else{
        const selected=[ids.starts,ids.runtime,ids.power].filter(Boolean);
        if(selected.length){
          const result=await this._hass.callWS({type:"recorder/statistics_during_period",start_time:new Date(bounds.slots[bounds.n]).toISOString(),end_time:new Date(bounds.end).toISOString(),statistic_ids:[...new Set(selected)],period:"day",types:["sum","mean","min","max"]});
          if(this._cycleJob!==job)return;
          job.long=this._cycleLongSummary(result,job);
        }else job.long=this._cycleLongSummary({},job);
      }
    }catch{if(this._cycleJob!==job)return;job.error="Recorder-Daten konnten nicht geladen werden.";}
    if(this._cycleJob!==job)return;
    job.loading=false;job.savedAt=Date.now();
    if(this.isConnected!==false&&(this.kind==="cycling"||this._activePage==="cycling"))this._render();
  }

  _cycleTimeAxis(bounds,L,W,H){
    let out="";const n=bounds.raw?4:5;
    for(let i=0;i<=n;i++){const at=bounds.start+(bounds.end-bounds.start)*i/n,x=L+(W-L-15)*i/n;out+='<text x="'+x+'" y="'+(H-9)+'" text-anchor="'+(i===0?"start":i===n?"end":"middle")+'">'+this._escape(this._historyFormatDate(at,bounds.raw?"24h":"7d"))+'</text>';}
    return out;
  }

  _cycleTimeline(segments,bounds){
    const W=640,H=75,L=12,R=15,span=bounds.end-bounds.start,width=W-L-R;
    const rects=segments.map(s=>{const x=L+(s.at-bounds.start)/span*width,w=(s.end-s.at)/span*width,label=s.value===1?"Brenner an":s.value===0?"Brenner aus":"Keine bestätigten Daten";return '<rect class="cycle-segment '+(s.value===1?"on":s.value===0?"off":"unknown")+'" x="'+x+'" y="12" width="'+w+'" height="32"><title>'+this._escape(label+" · "+this._historyFormatDate(s.at,"24h",true)+" – "+this._historyFormatDate(s.end,"24h",true))+'</title></rect>';}).join("");
    return '<svg class="cycle-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Brennerstatus über 24 Stunden">'+rects+this._cycleTimeAxis(bounds,L,W,H)+'</svg><div class="cycle-legend"><span><i class="on"></i>Brenner an</span><span><i class="off"></i>Brenner aus</span><span><i class="unknown"></i>Unbekannt</span></div>';
  }

  _cyclePowerChart(data,bounds){
    if(!data?.some(p=>p.value!==null))return '<div class="cons-empty">Keine Modulationswerte im gewählten Zeitraum vorhanden.</div>';
    const W=640,H=235,L=45,R=15,T=14,B=35,ph=H-T-B,pw=W-L-R,span=bounds.end-bounds.start;
    const x=t=>L+(t-bounds.start)/span*pw,y=v=>T+(100-v)*ph/100;
    let grid="",graph="";
    for(const v of [0,25,50,75,100])grid+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-6)+'" y="'+(y(v)+4)+'" text-anchor="end">'+v+' %</text>';
    if(bounds.raw){
      let previous=null,path="";
      for(const p of data){if(p.value===null){previous=null;continue;}path+=(previous&&previous.end===p.at?" V"+y(p.value).toFixed(2):" M"+x(p.at).toFixed(2)+" "+y(p.value).toFixed(2))+" H"+x(p.end).toFixed(2);previous=p;}
      graph='<path class="cycle-power-line" d="'+path+'"/>';
    }else{
      let path="",previous=null;
      for(const p of data){if(p.value===null){previous=null;continue;}const xx=x((p.at+p.end)/2);
        if(p.min!==null&&p.max!==null&&p.max>=p.min)graph+='<line class="cycle-range" x1="'+xx+'" x2="'+xx+'" y1="'+y(p.min)+'" y2="'+y(p.max)+'"/>';
        graph+='<circle class="cycle-power-dot" cx="'+xx+'" cy="'+y(p.value)+'" r="3"><title>'+this._escape(this._historyFormatDate(p.at,"7d",true)+" · "+p.value.toLocaleString("de-DE",{maximumFractionDigits:1})+" %")+'</title></circle>';
        path+=(previous===p.at?" L":" M")+xx.toFixed(2)+" "+y(p.value).toFixed(2);previous=p.end;
      }
      graph='<path class="cycle-power-line" d="'+path+'"/>'+graph;
    }
    return '<svg class="cycle-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Brennermodulation in Prozent">'+grid+graph+this._cycleTimeAxis(bounds,L,W,H)+'</svg>';
  }

  _cycleMarkup(){
    const range=this._cycleRange||"24h",ids=Object.fromEntries(["burner","connection","starts","runtime","power"].map(k=>[k,this._resolvedId(k)]));
    let bounds=this._consumptionBounds(range),key=JSON.stringify([ids,range,bounds.raw?Math.floor(bounds.end/300000):bounds.end,this._unit("runtime"),this._unit("power")]);
    let job=this._cycleJob;
    if(!job||job.key!==key||!job.loading&&Date.now()-job.savedAt>300000){
      this._cycleJob=job={key,ids,bounds,runtimeScale:this._cycleRuntimeScale(this._unit("runtime")),powerUnit:this._unit("power"),loading:true};
      Promise.resolve().then(()=>{if(this._cycleJob===job&&this.isConnected!==false)this._cycleLoad(job);});
    }
    bounds=job.bounds;
    const esc=v=>this._escape(String(v??"")),fmt=(v,d=1)=>v===null||!Number.isFinite(v)?"—":v.toLocaleString("de-DE",{maximumFractionDigits:d});
    const connected=this._state("connection",""),burner=this._state("burner",""),power=this._historyNumeric(this._state("power",""));
    const status=connected==="off"?"Verbindung getrennt":burner==="on"?"Brenner läuft":burner==="off"?"Brenner in Bereitschaft":"Brennerstatus unbekannt";
    const head='<section class="panel cycle-panel"><div class="cons-head"><h2>'+esc(this._extraConfig?.title||"Brenner- und Taktanalyse")+'</h2><button data-cycle-refresh aria-label="Verlauf aktualisieren" title="Verlauf aktualisieren">'+this._icon("refresh")+'</button></div><div class="cycle-live '+(connected!=="off"&&burner==="on"?"active":"")+'"><span>'+this._icon("fire")+' '+esc(status)+'</span><strong>'+fmt(connected==="off"||job.powerUnit!=="%"||power===null||power<0||power>100?null:power)+' <small>%</small></strong></div><div class="cons-tabs">'+[["24h","24 Stunden"],["7d","7 Tage"],["30d","30 Tage"]].map(([v,label])=>'<button data-cycle-range="'+v+'" aria-pressed="'+(v===range)+'" class="'+(v===range?"active":"")+'">'+label+'</button>').join("")+'</div>';
    if(job.loading||job.error)return head+'<div class="cons-empty" role="status">'+(job.loading?(bounds.raw?"Lade Recorder-Sensorhistorie …":"Lade Langzeitstatistiken …"):esc(job.error))+'</div></section>';
    const tile=(label,v,unit,foot="")=>'<div class="cons-tile"><span>'+label+'</span><strong>'+fmt(v)+' <small>'+unit+'</small></strong>'+(foot?'<span>'+foot+'</span>':"")+'</div>';
    let summary="",charts="",note="";
    if(bounds.raw){
      const r=job.raw,known=r.knownMs>0,full=r.knownMs>=bounds.end-bounds.start-1,avg=r.runs.length?r.runs.reduce((a,b)=>a+b.minutes,0)/r.runs.length:null,threshold=this._cycleThreshold||5,short=r.runs.filter(c=>c.minutes<threshold).length;
      summary='<div class="cycle-kpis">'+tile(full?"Brennerstarts":"Erkannte Starts",known?r.starts.length:null,"",full?"24 Stunden":"Nur aufgezeichnete Übergänge")+tile(full?"Brennerlaufzeit":"Erfasste Laufzeit",known?r.onMs/3600000:null,"h")+tile("Ø vollständiger Brennerlauf",avg,"min",r.runs.length+" vollständig beobachtete Läufe")+tile("Zeitabdeckung",known?100*r.knownMs/(bounds.end-bounds.start):null,"%",full?"Brennerstatus vollständig":"Aufzeichnung unvollständig")+'</div>';
      const pick='<div class="cycle-short-head"><strong>Kurze Brennerläufe</strong><label>Unter <select data-cycle-threshold>'+[3,5,10,15].map(v=>'<option value="'+v+'" '+(v===threshold?"selected":"")+'>'+v+' min</option>').join("")+'</select></label></div>';
      const pct=r.runs.length?100*short/r.runs.length:null;
      const shortCard='<div class="cycle-short">'+pick+'<strong class="cycle-short-value">'+(r.runs.length?short+" von "+r.runs.length:"—")+'</strong><div class="cycle-progress"><i style="width:'+(pct??0)+'%"></i></div><p class="cons-note">'+(pct===null?"Noch keine vollständig beobachteten Brennerläufe.":fmt(pct,0)+" % der vollständigen Läufe unter "+threshold+" Minuten.")+' Die Grenze ist frei gewählt und kein Störungs- oder Effizienznachweis.</p></div>';
      charts='<h3>Brenneraktivität</h3>'+this._cycleTimeline(r.segments,bounds)+shortCard;
      charts+='<div class="cycle-graphs"><div><h3>Starts je Stunde</h3>'+this._consumptionChart(r.bins.map(p=>({...p,value:p.starts})),"Starts",bounds,"Brennerstarts")+'</div><div><h3>Laufzeit je Stunde</h3>'+this._consumptionChart(r.bins.map(p=>({...p,value:p.hours===null?null:p.hours*60})),"min",bounds,"Brennerlaufzeit")+'</div></div><h3>Modulationsverlauf</h3>'+this._cyclePowerChart(job.power,bounds);
      const recent=r.runs.slice(-8).reverse();
      if(recent.length)charts+='<h3>Letzte vollständige Brennerläufe</h3><div class="cycle-recent">'+recent.map(run=>'<div><span>'+esc(this._historyFormatDate(run.at,"24h",true))+' – '+esc(this._historyFormatDate(run.end,"24h"))+'</span><strong class="'+(run.minutes<threshold?"short":"")+'">'+fmt(run.minutes)+' min</strong></div>').join("")+'</div>';
      note='Recorder-Sensorhistorie · Nur bestätigte Zustandswechsel; Randläufe und unterbrochene Läufe zählen nicht zum Durchschnitt. '+(job.connectionMissing?"Verbindungsverlauf fehlt; Brennerzustände konnten nicht zusätzlich bestätigt werden. ":"")+(job.rawErrors.length?"Abruf fehlgeschlagen: "+job.rawErrors.join(", ")+". ":"")+(full?"":"Teilergebnisse sind keine vollständige Summe. Graue Balken: keine Daten, orangefarbene Balken: Teilintervalle.");
    }else{
      const r=job.long,fullStarts=r.starts.known===bounds.n,fullRuntime=r.runtime.known===bounds.n,ratio=fullStarts&&fullRuntime&&r.starts.total>0?r.runtime.total*60/r.starts.total:null;
      summary='<div class="cycle-kpis">'+tile(fullStarts?"Brennerstarts":"Erfasste Starts",r.starts.total,"",r.starts.known+"/"+bounds.n+" Tage")+tile(fullRuntime?"Brennerlaufzeit":"Erfasste Laufzeit",r.runtime.total,"h",r.runtime.known+"/"+bounds.n+" Tage")+tile("Laufzeit pro Start",ratio,"min","Quotient aus Zählerwerten")+tile("Ø Starts pro erfasstem Tag",r.starts.known?r.starts.total/r.starts.known:null,"")+'</div>';
      charts='<div class="cycle-graphs"><div><h3>Starts je Tag</h3>'+this._consumptionChart(r.starts.series,"Starts",bounds,"Brennerstarts")+'</div><div><h3>Laufzeit je Tag</h3>'+this._consumptionChart(r.runtime.series,"h",bounds,"Brennerlaufzeit")+'</div></div><h3>Modulation · Tagesmittel / Min–Max</h3>'+this._cyclePowerChart(r.power,bounds);
      note='Recorder-Langzeitstatistik · abgeschlossene Kalendertage. Laufzeit pro Start ist eine Näherung aus Zählerdifferenzen, keine Auswertung einzelner Brennerläufe. Kurze Läufe sind ausschließlich aus der 24-Stunden-Sensorhistorie erkennbar. Fehlende Tage bleiben grau.'+(job.runtimeScale===null?" Betriebsstundenzähler benötigt eine Zeiteinheit (z. B. h).":"");
    }
    return head+summary+charts+'<p class="cons-note">'+esc(note)+'</p><p class="cons-note">'+esc(this._historyFormatDate(bounds.start,"7d",true)+" – "+this._historyFormatDate(bounds.end,"7d",true))+'</p></section>';
  }

  _bindCycling(){
    const refresh=()=>{const old=this._forceRender;this._forceRender=true;try{this._render();}finally{this._forceRender=old;}},root=this.shadowRoot;
    root.querySelector("[data-cycle-refresh]")?.addEventListener("click",()=>{this._cycleJob=null;refresh();});
    root.querySelectorAll("[data-cycle-range]").forEach(b=>b.addEventListener("click",()=>{this._cycleRange=b.dataset.cycleRange;refresh();}));
    root.querySelector("[data-cycle-threshold]")?.addEventListener("change",e=>{this._cycleThreshold=Number(e.target.value);refresh();});
    root.querySelector("[data-cycle-threshold]")?.addEventListener("blur",()=>{if(this._scrollRenderQueued)setTimeout(()=>this._render(),0);});
  }

  // Read-only optimization: adjacent periods, raw states for 24h and
  // completed daily Recorder statistics for longer ranges.
  _optDate(at){
    const zone=this._hass?.config?.time_zone||"UTC";
    const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(at).map(v=>[v.type,v.value]));
    return p.year+"-"+p.month+"-"+p.day;
  }
  _optBounds(range,change="",now=Date.now()){
    const fallback=this._consumptionBounds(range,now);
    if(range==="24h"||!change)return fallback;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(change)||change>this._optDate(fallback.start))return fallback;
    const [y,m,d]=change.split("-").map(Number),target=Date.UTC(y,m-1,d+fallback.n,12);
    if(!Number.isFinite(target))return fallback;
    // Find an instant on the requested local end date, including DST.
    const expected=new Date(target).toISOString().slice(0,10);
    let at=target;
    for(let i=0;i<3;i++){const actual=this._optDate(at);if(actual===expected)break;at+=Date.parse(expected)-Date.parse(actual);}
    const b=this._consumptionBounds(range,at);
    return this._optDate(b.start)===change&&b.end<=now?b:fallback;
  }
  _optRequest(){
    const keys=["outside","flow","room","power","burner","connection","dhwPump","roomClimate","starts","runtime"];
    const ids=Object.fromEntries(keys.map(k=>[k,this._resolvedId(k)]));
    const units=Object.fromEntries(["outside","flow","room","power","runtime"].map(k=>[k,this._unit(k)]));
    return {ids,units,roomUnit:this._hass?.config?.unit_system?.temperature||"°C"};
  }
  _optNumeric(key,value,units,attrs){
    const n=this._historyNumeric(value),limits={outside:[-80,70],flow:[0,120],room:[-20,60],target:[0,60],power:[0,100]};
    const expected=key==="power"?"%":"°C",lim=limits[key];
    return n!==null&&lim&&units===expected&&(!attrs?.unit_of_measurement||attrs.unit_of_measurement===expected)&&n>=lim[0]&&n<=lim[1]?n:null;
  }
  _optRawSummary(segments,start,end){
    const duration=end-start,clip=s=>Math.max(0,Math.min(end,s.end)-Math.max(start,s.at));
    const mean=(key)=>{let ms=0,total=0;for(const s of segments[key]||[]){const dt=clip(s);if(s.value!==null&&dt){ms+=dt;total+=dt*s.value;}}return {value:ms?total/ms:null,coverage:ms/duration};};
    const b=this._consumptionBounds("24h",end);
    const burner=(segments.burner||[]).filter(s=>clip(s)>0).map(s=>({...s,at:Math.max(s.at,start),end:Math.min(s.end,end)}));
    const cycle=this._cycleRawSummary(burner,b),coverage=cycle.knownMs/duration;
    const metrics={outside:mean("outside"),flow:mean("flow"),room:mean("room"),starts:{value:cycle.knownMs?cycle.starts.length:null,coverage},runtime:{value:cycle.knownMs?cycle.onMs/3600000:null,coverage},ratio:{value:cycle.runs.length?cycle.runs.reduce((a,r)=>a+r.minutes,0)/cycle.runs.length:null,coverage,complete:cycle.runs.length},power:{value:null,coverage:0}};
    const keys=["burner","dhwPump","outside","flow","room","target","power"],times=[...new Set([start,end,...keys.flatMap(k=>(segments[k]||[]).flatMap(s=>[s.at,s.end]).filter(t=>t>start&&t<end))])].sort((a,b)=>a-b);
    const index=Object.fromEntries(keys.map(k=>[k,0])),groups=new Map();
    let heatingMs=0,pairedMs=0,stableMs=0,overMs=0,underMs=0,overFlow=0,powerMs=0,powerSum=0;
    for(let i=0;i<times.length-1;i++){
      const at=times[i],dt=times[i+1]-at,state={},spans={};
      for(const k of keys){const a=segments[k]||[];while(index[k]<a.length&&a[index[k]].end<=at)index[k]++;const s=a[index[k]];spans[k]=s&&s.at<=at&&s.end>at?s:null;state[k]=spans[k]?.value??null;}
      if(state.burner===1&&state.power!==null){powerMs+=dt;powerSum+=dt*state.power;}
      if(state.burner!==1||state.dhwPump!==0)continue;
      heatingMs+=dt;
      if(state.outside===null||state.flow===null)continue;
      pairedMs+=dt;const group=Math.floor(state.outside/2)*2,p=groups.get(group)||{ms:0,x:0,y:0};
      p.ms+=dt;p.x+=state.outside*dt;p.y+=state.flow*dt;groups.set(group,p);
      if(state.room===null||state.target===null||!spans.target)continue;
      const stable=Math.max(0,times[i+1]-Math.max(at,spans.target.at+3600000));
      if(!stable)continue;stableMs+=stable;
      const excess=state.room-state.target;
      if(excess>=1){overMs+=stable;overFlow+=state.flow*stable;}
      if(excess<=-1)underMs+=stable;
    }
    metrics.power={value:powerMs?powerSum/powerMs:null,coverage:cycle.onMs?powerMs/cycle.onMs*coverage:0};
    const points=[...groups.values()].filter(p=>p.ms>=60000).map(p=>({x:p.x/p.ms,y:p.y/p.ms,minutes:p.ms/60000})).sort((a,b)=>a.x-b.x);
    return {metrics,points,cycle,heatingMs,pairedMs,stableMs,overMs,underMs,overFlow:overMs?overFlow/overMs:null};
  }
  _optLongSummary(result,job){
    const {bounds,ids,units}=job,total=bounds.n;
    const dates=bounds.slots.slice(1,-1),meanRows={};
    for(const k of ["outside","flow","room","power"]){
      const rows=Array.isArray(result?.[ids[k]])?result[ids[k]]:[];
      meanRows[k]=new Map(rows.map(r=>[this._historyTimestamp(r.start),this._optNumeric(k,r.mean,units[k])]));
    }
    const counter=(key,scale)=>{const s=this._consumptionSeries(result?.[ids[key]],bounds);return Object.fromEntries(["previous","current"].map(p=>{
      const v=s[p].series.map(q=>q.value===null||scale===null||(key==="starts"&&Math.abs(q.value-Math.round(q.value))>1e-6)?null:q.value*scale).filter(v=>v!==null);
      return [p,{value:v.length?v.reduce((a,b)=>a+b,0):null,coverage:v.length/total}];
    }));};
    const starts=counter("starts",1),runtime=counter("runtime",this._cycleRuntimeScale(units.runtime));
    const summary=(name,selected)=>{
      const metrics={starts:starts[name],runtime:runtime[name]};
      for(const k of ["outside","flow","room","power"]){const v=selected.map(t=>meanRows[k].get(t)).filter(n=>Number.isFinite(n));metrics[k]={value:v.length?v.reduce((a,b)=>a+b,0)/v.length:null,coverage:v.length/total};}
      metrics.ratio={value:metrics.starts.coverage===1&&metrics.runtime.coverage===1&&metrics.starts.value>0?60*metrics.runtime.value/metrics.starts.value:null,coverage:Math.min(metrics.starts.coverage,metrics.runtime.coverage)};
      const points=selected.map(at=>({at,x:meanRows.outside.get(at),y:meanRows.flow.get(at)})).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
      return {metrics,points};
    };
    return {previous:summary("previous",dates.slice(0,total)),current:summary("current",dates.slice(total))};
  }
  async _optLoad(job){
    const {bounds,ids,units,roomUnit}=job;
    try{
      if(bounds.raw){
        const full={start:bounds.slots[0],end:bounds.end};
        const keys=["outside","flow","room","power","burner","connection","dhwPump","roomClimate"];
        const rows={},errors=[];
        await Promise.all(keys.map(async k=>{
          if(!ids[k])return;
          try{
            const path="history/period/"+encodeURIComponent(new Date(full.start).toISOString())+"?filter_entity_id="+encodeURIComponent(ids[k])+"&end_time="+encodeURIComponent(new Date(full.end).toISOString())+"&significant_changes_only=0";
            const result=await this._hass.callApi("GET",path);
            rows[k]=Array.isArray(result?.[0])?result[0]:[];
          }catch{errors.push(k);}
        }));
        if(this._optJob!==job)return;
        const bin=v=>v==="on"?1:v==="off"?0:null,conn=this._cyclePoints(rows.connection,full,bin);
        const hasConn=conn.some(p=>p.value!==null),mask=hasConn?conn:null,segments={};
        for(const k of ["burner","dhwPump"])segments[k]=this._cycleSegments(this._cyclePoints(rows[k],full,bin),full,mask);
        for(const k of ["outside","flow","room","power"])segments[k]=this._cycleSegments(this._cyclePoints(rows[k],full,(value,attrs)=>this._optNumeric(k,value,units[k],attrs)),full,mask);
        const climatePoints=attribute=>(rows.roomClimate||[]).map(r=>({at:this._historyTimestamp(r.last_updated||r.last_changed),value:["unknown","unavailable"].includes(r.state)?null:this._optNumeric(attribute==="temperature"?"target":"room",r.attributes?.[attribute],roomUnit)})).filter(p=>Number.isFinite(p.at)&&p.at<=full.end).sort((a,b)=>a.at-b.at);
        segments.target=this._cycleSegments(climatePoints("temperature"),full,mask);
        if(!ids.room)segments.room=this._cycleSegments(climatePoints("current_temperature"),full,mask);
        job.result={previous:this._optRawSummary(segments,full.start,bounds.start),current:this._optRawSummary(segments,bounds.start,bounds.end)};
        job.connectionMissing=!hasConn;job.errors=errors;
      }else{
        const selected=[...new Set(["outside","flow","room","power","starts","runtime"].map(k=>ids[k]).filter(Boolean))];
        const rows=selected.length?await this._hass.callWS({type:"recorder/statistics_during_period",start_time:new Date(bounds.slots[0]).toISOString(),end_time:new Date(bounds.end).toISOString(),statistic_ids:selected,period:"day",types:["sum","mean","min","max"]}):{};
        if(this._optJob!==job)return;
        job.result=this._optLongSummary(rows,job);
      }
    }catch{if(this._optJob!==job)return;job.error="Recorder-Daten konnten nicht geladen werden.";}
    if(this._optJob!==job)return;job.loading=false;job.savedAt=Date.now();
    if(this.isConnected!==false&&this._activePage==="optimization")this._render();
  }
  _optScatter(result,raw){
    const p=result.previous.points,c=result.current.points,all=[...p,...c];
    if(!all.length)return '<p class="cons-empty">Keine zusammengehörigen Außen- und Vorlaufwerte für diese Auswertung.</p>';
    const W=640,H=286,L=52,R=18,T=24,B=42,loX=Math.min(...all.map(v=>v.x)),hiX=Math.max(...all.map(v=>v.x)),loY=Math.min(...all.map(v=>v.y)),hiY=Math.max(...all.map(v=>v.y));
    const xmin=Math.floor((loX-1)/5)*5,xmax=Math.max(xmin+10,Math.ceil((hiX+1)/5)*5),ymin=Math.max(0,Math.floor((loY-3)/10)*10),ymax=Math.max(ymin+10,Math.ceil((hiY+3)/10)*10);
    const x=v=>L+(v-xmin)/(xmax-xmin)*(W-L-R),y=v=>T+(ymax-v)/(ymax-ymin)*(H-T-B);
    let grid="";
    for(let i=0;i<=4;i++){const u=xmin+(xmax-xmin)*i/4,v=ymin+(ymax-ymin)*i/4;grid+='<line x1="'+x(u)+'" x2="'+x(u)+'" y1="'+T+'" y2="'+(H-B)+'"/><text x="'+x(u)+'" y="'+(H-B+17)+'" text-anchor="middle">'+this._thermoFormat(u)+'</text><line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text x="'+(L-8)+'" y="'+(y(v)+4)+'" text-anchor="end">'+this._thermoFormat(v)+'</text>';}
    const points=(a,cls)=>a.map(v=>'<circle class="'+cls+'" cx="'+x(v.x)+'" cy="'+y(v.y)+'" r="5"><title>'+this._escape((raw?this._thermoFormat(v.minutes)+" min · ":this._historyFormatDate(v.at,"7d")+" · ")+this._thermoFormat(v.x)+" °C außen / "+this._thermoFormat(v.y)+" °C Vorlauf")+'</title></circle>').join("");
    return '<svg class="opt-scatter" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Gemessener Vorlauf in Abhängigkeit von der Außentemperatur"><text x="'+L+'" y="14">Vorlauf (°C)</text><g>'+grid+'</g>'+points(p,"opt-before")+points(c,"opt-after")+'<text x="'+(L+(W-L-R)/2)+'" y="'+(H-6)+'" text-anchor="middle">Außentemperatur (°C)</text></svg><div class="opt-legend"><span><i class="opt-before"></i>Vorher</span><span><i class="opt-after"></i>Nachher / aktuell</span></div>';
  }
  _optAdvice(result,raw,job){
    const a=result.current,b=result.previous,m=a.metrics,prev=b.metrics,fmt=v=>this._thermoFormat(v),hints=[];
    const hint=(kind,title,desc)=>hints.push('<div class="opt-hint '+kind+'"><strong>'+title+'</strong><p>'+desc+'</p></div>');
    if(raw&&a.cycle.runs.length){
      const short=a.cycle.runs.filter(r=>r.minutes<5).length;
      hint(short?"attention":"neutral","Taktverhalten",short+" von "+a.cycle.runs.length+" vollständig beobachteten Brennerläufen waren kürzer als 5 Minuten. "+(short?"Wiederkehrende kurze Läufe im Zeitstrahl prüfen (Heizbedarf, Warmwasserbereitung und Betriebsart berücksichtigen).":"Keine Läufe unter dieser frei gewählten Beobachtungsgrenze.")+" Die Grenze ist keine Herstellervorgabe.");
    }else if(!raw&&m.ratio.value!==null){
      hint("neutral","Taktverhalten","Rechnerisch "+fmt(m.ratio.value)+" Minuten Laufzeit pro Start aus den Zählern. Einzelne Kurzläufe sind in Tagesstatistiken nicht erkennbar; dafür 24 Stunden auswählen.");
    }else hint("neutral","Taktverhalten","Noch nicht genügend vollständige Brennerläufe oder Zählerintervalle erkannt.");
    if(raw&&!job.connectionMissing&&a.stableMs>=3600000){
      const over=a.overMs/60000,under=a.underMs/60000;
      if(over>=60&&over>=under){
        hint("attention","Vorlauf und Heizkurve prüfen","Während "+fmt(over)+" Minuten mit Brenner an, Speicherladepumpe aus und stabilem Raum-Soll lag die Raumtemperatur mindestens 1 K über Soll. Der mittlere Vorlauf dabei betrug "+fmt(a.overFlow)+" °C. Prüfe, ob die Heizkurve zum Gebäude passt; auch Fremdwärme und Zeitprogramm können die Abweichung erklären.");
      }else if(under>=60){
        hint("attention","Raumkomfort prüfen","Während "+fmt(under)+" Minuten lag die Raumtemperatur mindestens 1 K unter stabilem Soll. Prüfe Heizbedarf, Zeitprogramm und Wärmeverteilung vor einer Änderung der Heizkurve.");
      }else hint("neutral","Heizkurve","In den erfassten stabilen Heizphasen wurden weder mindestens 60 Minuten Über- noch Untertemperatur nach der gewählten 1-K-Beobachtungsgrenze erkannt.");
    }else hint("neutral","Heizkurve",raw?"Für eine belastbarere Komfortauswertung fehlen mindestens 60 Minuten mit verbundenem Optolink, Brenner an, Speicherladepumpe aus, stabilen Sollwerten und zugeordneten Messwerten.":"Tagesmittel enthalten auch Warmwasserbereitung und Stillstand; daraus lässt sich keine zu hohe Heizkurve sicher ableiten. Für Heizphasen und Soll-Ist-Abgleich 24 Stunden auswählen.");
    if(m.power.value!==null)hint("neutral","Brennermodulation","Ø "+fmt(m.power.value)+" % "+(raw?"während erfasster Brennerlaufzeit.":"aus verfügbaren Tagesmitteln einschließlich möglicher Stillstandszeiten.")+" Ein hoher oder niedriger Mittelwert allein belegt keine ineffiziente Einstellung.");
    else hint("neutral","Brennermodulation","Keine geeigneten Modulationsdaten vorhanden.");
    const both=m.outside.coverage>=.8&&prev.outside.coverage>=.8;
    if(both&&Math.abs(m.outside.value-prev.outside.value)>2)hint("attention","Vergleich einordnen","Die mittlere Außentemperatur unterscheidet sich um "+fmt(Math.abs(m.outside.value-prev.outside.value))+" K. Änderungen können wetterbedingt sein; der Vergleich ist nicht wetterbereinigt.");
    else if(both)hint("neutral","Vergleich einordnen","Die mittleren Außentemperaturen liegen innerhalb von 2 K. Trotzdem können Wetterverlauf, Nutzung, Warmwasser und Raum-Sollwerte den Vergleich beeinflussen.");
    else hint("neutral","Vergleich einordnen","Für einen Wettervergleich fehlen ausreichende Außentemperaturdaten.");
    return hints.join("");
  }
  _optMarkup(){
    const range=this._optRange||"24h",change=range==="24h"?"":this._optChange||"",bounds=this._optBounds(range,change),request=this._optRequest();
    const key=JSON.stringify([range,change,bounds.raw?Math.floor(bounds.end/300000):bounds.end,request]),maxDate=range==="24h"?"":this._optDate(this._consumptionBounds(range).start);
    let job=this._optJob;
    if(!job||job.key!==key||!job.loading&&Date.now()-job.savedAt>300000){this._optJob=job={key,bounds,...request,loading:true};Promise.resolve().then(()=>{if(this._optJob===job&&this.isConnected!==false)this._optLoad(job);});}
    const b=job.bounds,esc=v=>this._escape(String(v??"")),fmt=v=>this._thermoFormat(v);
    const period=(start,end)=>esc(this._historyFormatDate(start,"7d",true)+" – "+this._historyFormatDate(end,"7d",true));
    const head='<section class="panel opt-panel"><div class="cons-head"><h2>Heizungsoptimierung</h2><button data-opt-refresh title="Aktualisieren" aria-label="Auswertung aktualisieren">'+this._icon("refresh")+'</button></div><div class="cons-tabs">'+[["24h","24 Stunden"],["7d","7 Tage"],["30d","30 Tage"]].map(([v,label])=>'<button data-opt-range="'+v+'" class="'+(range===v?"active":"")+'" aria-pressed="'+(range===v)+'">'+label+'</button>').join("")+'</div>'+(range!=="24h"?'<div class="opt-date"><label>Änderungsdatum (optional)<input type="date" data-opt-date max="'+maxDate+'" value="'+esc(change)+'"></label><button data-opt-reset '+(!change?"disabled":"")+'>Zurücksetzen</button><small>Vergleicht gleich lange, abgeschlossene Zeiträume vor und ab dem Datum. Nur Termine mit vollständigem Nachher-Zeitraum sind wählbar.</small></div>':"")+'<div class="opt-periods"><div><span>Vorher</span><strong>'+period(b.slots[b.raw?0:1],b.start)+'</strong></div><div><span>Nachher / aktuell</span><strong>'+period(b.start,b.end)+'</strong></div></div>';
    if(job.loading||job.error)return head+'<div class="cons-empty" role="status">'+(job.loading?(b.raw?"Lade Sensorhistorie …":"Lade Langzeitstatistiken …"):esc(job.error))+'</div></section>';
    const result=job.result,a=result.current.metrics,p=result.previous.metrics,rows=[["starts","Brennerstarts",""],["runtime","Brennerlaufzeit","h"],["ratio",b.raw?"Ø vollständiger Lauf":"Laufzeit pro Start (Quotient)","min"],["power",b.raw?"Ø Modulation beim Brennerlauf":"Ø Modulation (Tagesmittel)","%"],["outside","Ø Außentemperatur","°C"],["flow","Ø Vorlauf","°C"],["room","Ø Raumtemperatur","°C"]];
    const cell=(r,u)=>'<strong>'+fmt(r.value)+(r.value===null?"":" "+u)+'</strong><small>'+(r.complete!==undefined?r.complete+" volle Läufe":Math.round(r.coverage*100)+" % "+(b.raw?"Abdeckung":"Tage"))+'</small>';
    const compare=rows.map(([k,label,unit])=>{
      const x=p[k],y=a[k],valid=x.value!==null&&y.value!==null&&x.coverage>=.999999&&y.coverage>=.999999&&k!=="ratio";
      const delta=valid?y.value-x.value:null,deltaUnit=unit==="°C"?"K":unit==="%"?"%-Pkt.":unit;
      return '<div class="opt-row"><span>'+label+'</span><div>'+cell(x,unit)+'</div><div>'+cell(y,unit)+'</div><strong class="opt-delta">'+(delta===null?"—":(delta>0?"+":"")+fmt(delta)+(deltaUnit?" "+deltaUnit:""))+'</strong></div>';
    }).join("");
    const stats='<h3>Betriebswerte im Vergleich</h3><div class="opt-table"><div class="opt-row opt-table-head"><span>Messwert</span><span>Vorher</span><span>Nachher</span><span>Δ</span></div>'+compare+'</div><p class="cons-note">Δ nur bei vollständiger Abdeckung; Teilwerte sind keine vollständigen Summen. '+(b.raw?"24 Stunden: Zeitmittel der aufgezeichneten Zustände; Durchschnitt vollständiger Läufe separat.":"7/30 Tage: Mittelwerte der erfassten Tagesmittel und rücksetzungsbereinigte Zählerdifferenzen. Fehlende Stunden innerhalb eines aggregierten Tages sind nicht separat erkennbar.")+'</p>';
    const slope=this._curveSetting("slope").actual,level=this._curveSetting("level").actual,room=this._curveRoomSetpoint();
    const scatter='<h3>Vorlauf bei unterschiedlicher Außentemperatur</h3><div class="opt-current"><span>Neigung jetzt <b>'+fmt(slope)+'</b></span><span>Niveau jetzt <b>'+fmt(level)+' K</b></span><span>Raum-Soll jetzt <b>'+fmt(room)+' °C</b></span></div>'+this._optScatter(result,b.raw)+'<p class="cons-note">'+(b.raw?"Messwerte bei Brenner an und Speicherladepumpe aus, nach Außentemperatur in 2-K-Gruppen zeitgewichtet zusammengefasst.":"Gleichzeitige Tagesmittel (alle Betriebsarten). Keine getrennte Heizkennlinie.")+' Aktuelle Einstellungen sind keine historischen Sollwerte; der gemessene Vorlauf ist nicht die Regler-Sollkennlinie.</p>';
    const notes=b.raw?(job.connectionMissing?"Verbindungsverlauf fehlt; Brennerzustände sind nicht zusätzlich bestätigt. ":"")+(job.errors?.length?"Einige Sensorhistorien konnten nicht geladen werden. ":""):"";
    return head+stats+scatter+'<h3>Hinweise für deine Anlage</h3><div class="opt-hints">'+this._optAdvice(result,b.raw,job)+'</div><p class="cons-note">'+notes+'Rein lesende Beobachtungen, keine automatische Änderung, keine Fehlerdiagnose und keine garantierte Energieeinsparung. Vor einer Einstellung auch Komfort und Anlagenbedingungen berücksichtigen.</p></section>';
  }
  _bindOptimization(){
    const root=this.shadowRoot,refresh=()=>{const old=this._forceRender;this._forceRender=true;try{this._render();}finally{this._forceRender=old;}};
    root.querySelector("[data-opt-refresh]")?.addEventListener("click",()=>{this._optJob=null;refresh();});
    root.querySelectorAll("[data-opt-range]").forEach(b=>b.addEventListener("click",()=>{this._optRange=b.dataset.optRange;this._optChange="";refresh();}));
    root.querySelector("[data-opt-date]")?.addEventListener("change",e=>{this._optChange=e.target.validity?.valid===false?"":e.target.value;refresh();});
    root.querySelector("[data-opt-date]")?.addEventListener("blur",()=>{if(this._scrollRenderQueued)setTimeout(()=>this._render(),0);});
    root.querySelector("[data-opt-reset]")?.addEventListener("click",()=>{this._optChange="";refresh();});
  }

  // Read-only fault monitor: native error memory and independently recorded status.
  _faultCodeInfo(key){
    const raw=this._state(key,""),identity=this._heaterIdentity(),attrs=this._entity(key)?.attributes||{};
    const code=(String(raw).trim().match(/^(?:0x)?([0-9a-f]{2})(?=$|\s|[:;,()])/i)||String(raw).match(/\b(?:Fehlercode|Störungscode|Code)\s*[:=]?\s*(?:0x)?([0-9a-f]{2})\b/i))?.[1]?.toUpperCase()||"";
    const native=[attrs.error_description,attrs.fault_description,attrs.description].find(v=>typeof v==="string"&&v.trim());
    // Manufacturer's overview is only for Vitodens 200/300 series with Vitotronic.
    // 20CB alone does not establish the model: label every match as conditional.
    const applicable=identity.family==="VSCOTHO1"||identity.code==="20CB";
    const table={"10":"Außenfühler: Kurzschluss","18":"Außenfühler: Leitungsunterbrechung","20":"Anlagenvorlauffühler: Kurzschluss","28":"Anlagenvorlauffühler: Unterbrechung","30":"Kesselfühler: Kurzschluss","38":"Kesselfühler: Unterbrechung","50":"Speicherfühler: Kurzschluss","B0":"Abgasfühler: Kurzschluss","B8":"Abgasfühler: Unterbrechung","B1":"Bedienteil-Kommunikation gestört","C5":"Kommunikation mit geregelter Pumpe gestört","F0":"Interner Reglerfehler","F1":"Abgas-Temperaturgrenze überschritten","F2":"Kessel-Temperaturüberwachung ausgelöst","F6":"Abweichende Kesselfühlerwerte","F8":"Brennstoffventil schließt verzögert"};
    return {raw,code,note:native||((applicable&&Object.hasOwn(table,code))?table[code]:null),source:native?"Entitätsbeschreibung":applicable&&Object.hasOwn(table,code)?"Mögliche Bedeutung (Vitodens 200/300 mit Vitotronic)":"",applicable};
  }

  _faultJobFor(){
    const keys=["fault","lockout","connection","boiler","flow","outside","power"];
    const ids=Object.fromEntries(keys.map(k=>[k,this._resolvedId(k)]));
    const end=Date.now(),key=JSON.stringify([ids,Math.floor(end/300000)]);
    if(!this._faultJob||this._faultJob.key!==key){
      const job=this._faultJob={key,ids,bounds:{start:end-86400000,end},loading:true};
      Promise.resolve().then(()=>{if(this._faultJob===job&&this.isConnected!==false)this._faultLoad(job);});
    }
    return this._faultJob;
  }

  async _faultLoad(job){
    const {bounds,ids}=job, bin=v=>v==="on"?1:v==="off"?0:null;
    const read=async k=>{
      if(!ids[k])return [];
      try{
        const path="history/period/"+encodeURIComponent(new Date(bounds.start).toISOString())+"?filter_entity_id="+encodeURIComponent(ids[k])+"&end_time="+encodeURIComponent(new Date(bounds.end).toISOString())+"&significant_changes_only=0";
        const r=await this._hass.callApi("GET",path);
        return Array.isArray(r?.[0])?r[0]:[];
      }catch{(job.errors??=[]).push(k);return [];}
    };
    const [fault,lockout,connection]=await Promise.all(["fault","lockout","connection"].map(read));
    if(this._faultJob!==job)return;
    const conn=this._cyclePoints(connection,bounds,bin);
    job.segments={connection:this._cycleSegments(conn,bounds),fault:this._cycleSegments(this._cyclePoints(fault,bounds,bin),bounds,conn),lockout:this._cycleSegments(this._cyclePoints(lockout,bounds,bin),bounds,conn)};
    // A reconnect while an alarm is on must never be counted as a new onset.
    job.events=[];
    for(const k of ["fault","lockout","connection"]){
      const segments=job.segments[k],active=k==="connection"?0:1;
      segments.forEach((s,i)=>{if(s.value===active&&segments[i-1]?.value===1-active)job.events.push({key:k,at:s.at,end:s.end});});
    }
    job.events.sort((a,b)=>b.at-a.at);
    const latest=job.events.find(e=>e.key==="fault"||e.key==="lockout");
    if(latest){
      const keys=["boiler","flow","outside","power"],rows=await Promise.all(keys.map(read));
      if(this._faultJob!==job)return;
      job.snapshot={at:latest.at,values:keys.map((k,i)=>{
        const points=this._cyclePoints(rows[i],bounds,v=>this._historyNumeric(v));
        const matched=points.filter(p=>p.at<=latest.at).at(-1);
        // Only use values recorded during a continuously confirmed connection.
        const connected=job.segments.connection.find(s=>s.value===1&&s.at<=latest.at&&s.end>latest.at);
        return {key:k,value:matched&&connected&&matched.at>=connected.at?matched.value:null,at:matched?.at};
      })};
    }
    job.loading=false;
    if(this.isConnected!==false&&(this.kind==="fault"||this._activePage==="diagnostics"))this._render();
  }

  _faultMarkup(){
    const job=this._faultJobFor(),esc=v=>this._escape(String(v??"")),conn=this._state("connection",""),fault=this._state("fault",""),lockout=this._state("lockout","");
    const confirmed=conn==="on",alert=confirmed&&(fault==="on"||lockout==="on"),normal=confirmed&&fault==="off"&&lockout==="off";
    const state=alert?(lockout==="on"?"Feuerungsautomat verriegelt":"Störung aktiv"):normal?"Keine gemeldete Störung":conn==="off"?"Optolink getrennt":"Störungsstatus nicht bestätigt";
    const label=(k,v)=>k==="connection"?(v===1?"Verbunden":v===0?"Getrennt":"Unbekannt"):(v===1?"Aktiv":v===0?"Inaktiv":"Unbekannt");
    const bin=v=>v==="on"?1:v==="off"?0:null;
    const tiles=[["Heizungsstörung","fault",fault],["Verriegelung","lockout",lockout],["Optolink","connection",conn]].map(([title,k,v])=>'<div class="fault-tile"><span>'+title+'</span><strong>'+label(k,confirmed||k==="connection"?bin(v):null)+'</strong></div>').join("");
    const head='<section class="panel fault-monitor"><div class="cons-head"><h2>'+esc(this._extraConfig?.title||"Störungsmonitor")+'</h2><button data-fault-refresh title="Verlauf aktualisieren" aria-label="Verlauf aktualisieren">'+this._icon("refresh")+'</button></div><div class="fault-banner '+(alert?"alarm":normal?"clear":"uncertain")+'"><span class="fault-indicator"></span><div><strong>'+state+'</strong><p>'+(alert?"Fehlercode und Anlagenzustand für den Fachbetrieb notieren.":normal?"Störungs- und Verriegelungssensor melden aus.":"Aktuelle Meldungen können nicht sicher beurteilt werden.")+'</p></div></div><div class="fault-tiles">'+tiles+'</div>';
    const card=(k,title)=>{const info=this._faultCodeInfo(k);return '<div class="fault-memory-row"><div><small>'+title+'</small><strong>'+esc(info.raw||"Nicht verfügbar")+'</strong></div><div>'+(info.note?'<strong>'+esc(info.note)+'</strong><small>'+esc(info.source)+'</small>':info.code?'<small>Keine verlässliche Zuordnung für diesen Code.</small>':"")+'</div></div>';};
    const memory='<h3>Fehlerspeicher der Regelung</h3><p class="cons-note">'+(confirmed?"Letzter gespeicherter Fehler und native Speicherplätze – keine Aussage über aktuell aktive Fehler.":"Zuletzt verfügbare Speicherwerte; Verbindung nicht bestätigt.")+' Zeitangaben nur, wenn der Sensor sie liefert.</p><div class="fault-memory">'+card("lastError","Letzter gespeicherter Fehler")+Array.from({length:10},(_,i)=>card("error"+(i+1),"Speicherplatz "+(i+1))).join("")+'</div><p class="cons-note">Regelungskennung: '+esc(this._state("controller","Nicht verfügbar"))+' · Modellabhängige Orientierung, keine gesicherte Diagnose. <a href="https://www.viessmann.de/de/wissen/wartung-und-reparatur/fehlercodes.html" target="_blank" rel="noopener noreferrer">Viessmann-Fehlercodes</a></p>';
    let history='<h3>Störungsverlauf · 24 Stunden</h3>';
    if(job.loading)history+='<div class="cons-empty" role="status">Lade Recorder-Sensorhistorie …</div>';
    else{
      const names={fault:"Störung",lockout:"Verriegelung",connection:"Optolink"},span=job.bounds.end-job.bounds.start;
      const date=at=>this._historyFormatDate(at,"24h",true);
      history+='<div class="fault-timeline">'+Object.entries(names).map(([k,name])=>'<div class="fault-track-row"><span>'+name+'</span><div class="fault-track" aria-label="'+name+'">'+job.segments[k].map(s=>{const cls=s.value===null?"unknown":s.value===(k==="connection"?0:1)?k==="connection"?"disconnected":"danger":"okay",width=(s.end-s.at)/span*100;return '<span class="'+cls+'" style="width:'+width+'%" title="'+esc(date(s.at)+" – "+date(s.end)+" · "+label(k,s.value))+'"></span>';}).join("")+'</div></div>').join("")+'<div class="fault-axis"><span></span><div>'+Array.from({length:5},(_,i)=>'<span>'+esc(this._historyFormatDate(job.bounds.start+span*i/4,"24h"))+'</span>').join("")+'</div></div></div><div class="fault-legend"><span><i class="okay"></i>Inaktiv / verbunden</span><span><i class="danger"></i>Störung / Verriegelung</span><span><i class="disconnected"></i>Getrennt</span><span><i class="unknown"></i>Nicht bestätigt</span></div>';
      history+='<div class="fault-events"><h3>Beobachtete Zustandswechsel</h3>'+(job.events.length?job.events.slice(0,20).map(e=>'<div><strong>'+names[e.key]+(e.key==="connection"?" getrennt":" begonnen")+'</strong><span>'+esc(date(e.at))+'</span></div>').join(""):'<p class="cons-note">Keine eindeutig beobachteten neuen Ereignisse. Das schließt bereits aktive oder nicht aufgezeichnete Störungen nicht aus.</p>')+'</div>';
      if(job.snapshot){const names={boiler:"Kessel",flow:"Vorlauf",outside:"Außen",power:"Brennerleistung"};history+='<h3>Messwerte beim letzten beobachteten Störungsbeginn</h3><p class="cons-note">'+esc(date(job.snapshot.at))+' · zuletzt davor im bestätigten Verbindungsabschnitt aufgezeichnet, keine Live-Ersatzwerte.</p><div class="fault-tiles">'+job.snapshot.values.map(v=>'<div class="fault-tile"><span>'+names[v.key]+'</span><strong>'+(v.value===null?"—":esc(v.value.toLocaleString("de-DE",{maximumFractionDigits:1})+" "+this._unit(v.key,v.key==="power"?"%":"°C")))+'</strong>'+(v.value===null?"":'<small>'+esc(date(v.at))+'</small>')+'</div>').join("")+'</div>';}
      history+='<p class="cons-note">Nur 24-h-Recorder-Historie. Störung und Verriegelung sind bei fehlender Optolink-Bestätigung grau. '+(job.errors?.length?"Einige Recorder-Abfragen sind fehlgeschlagen.":"")+'</p>';
    }
    return head+history+memory+'</section>';
  }

  _bindFault(){
    this.shadowRoot.querySelector("[data-fault-refresh]")?.addEventListener("click",()=>{this._faultJob=null;const old=this._forceRender;this._forceRender=true;try{this._render();}finally{this._forceRender=old;}});
  }

  _styles() { return `
    .fault-monitor{container-type:inline-size;min-width:0}.fault-monitor h3{margin:22px 0 10px;font-size:16px}.fault-monitor a{color:var(--brand);text-decoration:underline}.fault-banner{display:flex;align-items:center;gap:14px;padding:20px;border-radius:14px;border:1px solid var(--line);background:var(--soft)}.fault-banner strong{font-size:clamp(19px,4cqi,27px)}.fault-banner p{margin:4px 0 0;font-size:13px;line-height:1.45;color:inherit}.fault-indicator{width:14px;height:14px;border-radius:50%;background:#dfaa4f;flex:none;box-shadow:0 0 0 6px #dfaa4f25}.fault-banner.alarm{background:#a83638;color:#fff4f4;border-color:#da6164}.fault-banner.alarm .fault-indicator{background:#ffd8d8;box-shadow:0 0 0 6px #fff3}.fault-banner.clear{background:#14765d;color:#e8fff5;border-color:#38a68d}.fault-banner.clear .fault-indicator{background:#a2e8c9;box-shadow:0 0 0 6px #fff3}.fault-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));gap:8px;margin:12px 0}.fault-tile{background:var(--soft);border:1px solid var(--line);border-radius:11px;padding:12px;display:grid;gap:5px;min-width:0}.fault-tile span,.fault-tile small,.fault-memory-row small{color:var(--muted);font-size:12px;overflow-wrap:anywhere}.fault-tile strong{font-size:16px;overflow-wrap:anywhere}.fault-track-row,.fault-axis{display:grid;grid-template-columns:94px minmax(0,1fr);align-items:center;gap:8px;margin:10px 0;font-size:12px;color:var(--muted)}.fault-track{height:25px;border-radius:7px;display:flex;overflow:hidden;background:var(--soft);border:1px solid var(--line)}.fault-track span{height:100%;flex:none}.fault-monitor .okay{background:#329e84}.fault-monitor .danger{background:#e35e60}.fault-monitor .disconnected{background:#e29a42}.fault-monitor .unknown{background:repeating-linear-gradient(135deg,#7b87924d 0 4px,#7b879225 4px 8px)}.fault-axis>div{display:flex;justify-content:space-between;font-size:11px;gap:3px}.fault-legend{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:12px;color:var(--muted)}.fault-legend span{display:flex;align-items:center;gap:6px}.fault-legend i{width:11px;height:11px;border-radius:3px}.fault-memory{border:1px solid var(--line);border-radius:12px;overflow:hidden}.fault-memory-row,.fault-events>div{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;padding:12px;border-bottom:1px solid var(--line);font-size:13px}.fault-memory-row:first-child{background:var(--soft)}.fault-memory-row:last-child,.fault-events>div:last-child{border-bottom:0}.fault-memory-row>div{display:grid;gap:4px;overflow-wrap:anywhere}.fault-events>div span{text-align:right;color:var(--muted)}@container(max-width:450px){.fault-track-row,.fault-axis{grid-template-columns:72px minmax(0,1fr);font-size:10px;gap:5px}.fault-axis>div{font-size:9px}.fault-memory-row{grid-template-columns:1fr;gap:5px}.fault-memory-row>div:empty{display:none}.fault-banner{padding:14px}.fault-tile{padding:10px}}

    .opt-panel{container-type:inline-size;min-width:0}.opt-panel h3{margin:22px 0 10px;font-size:16px}
    .opt-date{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 12px;align-items:end;margin:0 0 13px}.opt-date label{display:grid;gap:5px;font-size:12px;color:var(--muted);max-width:350px}.opt-date input{width:100%;min-width:0;font:inherit;color:var(--ink);background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:10px;min-height:42px}.opt-date small{grid-column:1/-1;color:var(--muted);line-height:1.4}.opt-date button{min-height:42px}
    .opt-periods{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.opt-periods>div{background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:12px;display:grid;gap:5px}.opt-periods span{font-size:12px;color:var(--muted)}.opt-periods strong{font-size:13px;font-weight:650;overflow-wrap:anywhere}
    .opt-table{border:1px solid var(--line);border-radius:12px;overflow:hidden}.opt-row{display:grid;grid-template-columns:minmax(95px,1.35fr) repeat(2,minmax(0,1fr)) minmax(0,.65fr);align-items:center;gap:8px;padding:13px 10px;border-bottom:1px solid var(--line);font-size:13px}.opt-row:last-child{border:0}.opt-row>div{min-width:0;display:grid;gap:4px}.opt-row strong{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.opt-row small{color:var(--muted);font-size:10px}.opt-table-head{background:var(--soft);color:var(--muted);font-weight:650;font-size:12px}.opt-delta{font-weight:600;color:var(--muted)}
    .opt-current{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:12px;color:var(--muted);margin:8px 0 12px}.opt-current b{color:var(--ink)}
    .opt-scatter{width:100%;display:block;background:var(--soft);border-radius:12px}.opt-scatter text{font-size:12px;fill:var(--muted)}.opt-scatter line{stroke:var(--line)}.opt-before{fill:#6494d4;background:#6494d4;opacity:.85}.opt-after{fill:var(--brand);background:var(--brand)}.opt-scatter circle{stroke:var(--surface);stroke-width:1.4}.opt-legend{display:flex;gap:15px;flex-wrap:wrap;margin:8px 0;font-size:12px;color:var(--muted)}.opt-legend span{display:flex;align-items:center;gap:6px}.opt-legend i{width:9px;height:9px}
    .opt-hints{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.opt-hint{border:1px solid var(--line);border-left:3px solid var(--brand);border-radius:10px;background:var(--soft);padding:14px;min-width:0}.opt-hint.attention{border-left-color:#e29945}.opt-hint strong{font-size:14px}.opt-hint p{font-size:13px;line-height:1.5;color:var(--muted);margin:6px 0 0}
    @container(max-width:620px){.opt-hints{grid-template-columns:1fr}.opt-periods strong{font-size:11px}.opt-row{grid-template-columns:minmax(78px,1.2fr) repeat(2,minmax(0,1fr)) minmax(0,.7fr);padding:10px 6px;gap:4px;font-size:11px}.opt-row small{font-size:9px}.opt-scatter text{font-size:15px}}
    .cycle-panel{container-type:inline-size;min-width:0;margin:0 0 16px}.cycle-panel h3{margin:20px 0 8px;font-size:15px}
    .cycle-live{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 18px;border:1px solid var(--line);border-radius:12px;background:var(--soft);color:var(--muted)}
    .cycle-live.active{background:linear-gradient(120deg,#81441b,#b95d29);color:#fff3dc;border-color:#e87945}.cycle-live span{display:flex;gap:8px;align-items:center;font-weight:650}.cycle-live strong{font-size:23px;white-space:nowrap}.cycle-live small{font-size:13px}
    .cycle-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.cycle-kpis .cons-tile{min-height:84px;align-content:center}
    .cycle-chart{display:block;width:100%;background:var(--soft);border-radius:12px}.cycle-chart text{font-size:12px;fill:var(--muted)}.cycle-chart line{stroke:var(--line)}
    .cycle-chart .cycle-power-line{fill:none;stroke:#e87945;stroke-width:2;stroke-linejoin:round;vector-effect:non-scaling-stroke}.cycle-chart .cycle-power-dot{fill:#e87945}.cycle-chart .cycle-range{stroke:#e87945;stroke-opacity:.55;stroke-width:3}
    .cycle-segment.on,.cycle-legend .on{fill:#e87945;background:#e87945}.cycle-segment.off,.cycle-legend .off{fill:var(--brand);background:var(--brand)}.cycle-segment.unknown,.cycle-legend .unknown{fill:var(--muted);background:var(--muted);opacity:.45}
    .cycle-legend{display:flex;flex-wrap:wrap;gap:10px 18px;margin:9px 0;color:var(--muted);font-size:12px}.cycle-legend span{display:flex;align-items:center;gap:6px}.cycle-legend i{width:12px;height:9px;border-radius:3px}
    .cycle-short{background:var(--soft);border-radius:12px;padding:14px;margin:15px 0}.cycle-short-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.cycle-short-head label{font-size:12px;color:var(--muted)}.cycle-short-head select{font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--line);padding:8px;border-radius:8px}.cycle-short-value{display:block;font-size:24px;margin:9px 0}.cycle-progress{height:8px;background:var(--line);border-radius:10px;overflow:hidden}.cycle-progress i{display:block;height:100%;background:#e29945;border-radius:inherit}
    .cycle-graphs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cycle-graphs>div{min-width:0}.cycle-recent{background:var(--soft);border-radius:12px;padding:0 12px}.cycle-recent>div{display:flex;justify-content:space-between;gap:8px;padding:10px 0;border-bottom:1px solid var(--line);font-size:13px}.cycle-recent>div:last-child{border:0}.cycle-recent .short{color:#e29945}
    @container(max-width:720px){.cycle-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.cycle-graphs{grid-template-columns:1fr}}
    @container(max-width:450px){.cycle-chart text{font-size:15px}.cycle-live{padding:10px}.cycle-live strong{font-size:18px}}

    .cons-panel{container-type:inline-size;margin:0 0 16px;min-width:0}
    .cons-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
    .cons-head h2{margin:0}.cons-head button{padding:9px;min-width:42px}
    .cons-source,.cons-settings label{display:grid;gap:6px;color:var(--muted);font-size:13px;min-width:0}
    .cons-source select,.cons-settings select,.cons-settings input{width:100%;min-width:0;font:inherit;color:var(--ink);background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:10px;min-height:44px}
    .cons-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:15px 0}.cons-tabs button{flex:1;padding:10px 8px;white-space:nowrap}.cons-tabs .active{color:var(--brand);background:var(--goodbg);border-color:var(--brand)}
    .cons-summary{display:grid;grid-template-columns:1.55fr 1fr;gap:10px;margin-bottom:10px}
    .cons-total,.cons-compare{display:flex;flex-direction:column;justify-content:center;gap:7px;border-radius:14px;padding:18px;background:var(--soft);color:var(--ink);min-width:0}
    .cons-total{background:linear-gradient(125deg,#104340,#16685c);color:#e8fffa}
    .cons-total strong{font-size:clamp(28px,6cqi,48px);line-height:1.1;overflow-wrap:anywhere}.cons-total small,.cons-tile small{font-size:.45em;font-weight:600}.cons-total span,.cons-compare span{font-size:12px;overflow-wrap:anywhere}.cons-compare span{color:var(--muted)}.cons-compare strong{font-size:clamp(22px,4cqi,32px)}
    .cons-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:16px}
    .cons-tile{padding:12px;background:var(--soft);border-radius:11px;display:grid;gap:6px;min-width:0}.cons-tile span{font-size:12px;color:var(--muted)}.cons-tile strong{font-size:clamp(18px,3cqi,26px);overflow-wrap:anywhere}
    .cons-chart{width:100%;display:block;background:var(--soft);border-radius:12px;min-height:130px}.cons-chart line{stroke:var(--line)}.cons-chart text{font-size:12px;fill:var(--muted)}.cons-bar{fill:var(--brand)}.cons-bar.cons-partial{fill:#e29945}.cons-missing{fill:var(--muted);opacity:.55}
    .cons-note{font-size:12px;color:var(--muted);line-height:1.5;margin:10px 0}.cons-empty{padding:24px 12px;color:var(--muted);background:var(--soft);border-radius:12px;line-height:1.5}
    .cons-price-source{display:grid;gap:6px;min-width:0;color:var(--muted);font-size:13px}.cons-price-source strong{color:var(--ink);font-size:16px;overflow-wrap:anywhere}.cons-price-source small{color:var(--muted);line-height:1.35}
    .cons-settings{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:15px;border-top:1px solid var(--line);padding-top:12px}
    @container(max-width:450px){.cons-summary{grid-template-columns:1fr}.cons-total,.cons-compare{padding:12px}.cons-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.cons-tile{padding:9px}.cons-tabs button{flex:1 0 40%}.cons-chart text{font-size:15px}}

    :host{display:block;font-family:Inter,Roboto,"Segoe UI",sans-serif;font-size:14px;width:100%;min-width:0;min-height:0;height:100%;max-height:100vh;max-height:100dvh;overflow-x:hidden;overflow-y:auto;touch-action:pan-x pan-y pinch-zoom;-webkit-overflow-scrolling:touch;overflow-anchor:none}
    *{box-sizing:border-box}
    .page,.history-backdrop{--bg:#f4f6f8;--surface:#fff;--soft:#f4f7f8;--ink:#172a38;--muted:#607482;--line:#e1e8ec;--brand:#087f72;--good:#11785d;--goodbg:#e6f5ee;--bad:#aa3d37;--badbg:#fff0ed;--shadow:0 3px 16px #163c4e07;color:var(--ink);background:var(--bg)}
    .dark{--bg:#101a21;--surface:#18252e;--soft:#21323d;--ink:#edf5f6;--muted:#a3b8c2;--line:#2c414e;--brand:#66ddc2;--good:#92dfba;--goodbg:#163c34;--bad:#ffaaa0;--badbg:#482a2c;--shadow:0 3px 16px #0001;color-scheme:dark}
    .page{min-height:100%;padding:24px clamp(14px,3vw,42px);overflow:visible}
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
    .nav{display:flex;flex-flow:row nowrap;gap:5px;max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;overscroll-behavior-x:contain;overflow-anchor:none;scroll-behavior:auto;padding:5px;background:var(--surface);border:1px solid var(--line);border-radius:16px;margin-bottom:27px}
    .nav button{display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;flex:1 0 auto;background:transparent;color:var(--muted);border:0;border-radius:11px;padding:11px 16px;font-weight:700}
    .nav button.active{background:var(--goodbg);color:var(--brand)}.nav button:hover{background:var(--soft)}
    .titlebar{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:17px}.titlebar h1{font-size:clamp(25px,3vw,34px);letter-spacing:-1.1px;margin:0;font-weight:750}.titlebar>span{font-size:12px;color:var(--muted);text-align:right}
    .hero{border-radius:23px;background:linear-gradient(112deg,#123c40,#14695e);color:#eafaf4;padding:clamp(21px,3vw,34px);display:grid;grid-template-columns:minmax(0,1fr) clamp(104px,15vw,172px) minmax(0,1fr);gap:clamp(12px,2vw,24px);align-items:center;margin-bottom:18px;box-shadow:0 8px 26px #12594d22}
    .hero{position:relative;isolation:isolate;transition:color 900ms ease-in-out,box-shadow 900ms ease-in-out}
    .hero::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;z-index:-1;background:radial-gradient(ellipse at 82% 45%,#e9782638,transparent 65%),linear-gradient(112deg,#713818,#984019);opacity:0;transition:opacity 900ms ease-in-out}
    .hero.burner-active::before{opacity:1}.hero.burner-active{color:#fff7ed;box-shadow:0 8px 26px #e8794533}
    .hero-kicker,.hero p,.hero-reading>span{transition:color 900ms ease-in-out}.hero-meter span{transition:background-color 900ms ease-in-out}.hero-chip:not(.fault){transition:background-color 900ms ease-in-out,border-color 900ms ease-in-out}
    @media(prefers-reduced-motion:reduce){.hero,.hero::before,.hero-kicker,.hero p,.hero-reading>span,.hero-meter span,.hero-chip{transition:none}}
    .hero.burner-active .hero-kicker,.hero.burner-active p,.hero.burner-active .hero-reading>span{color:#ffe2c7}.hero.burner-active .hero-meter span{background:#ffb86e}.hero.burner-active .hero-chip:not(.fault){background:#fff1df24;border-color:#fff1df40}
    .hero-kicker{display:flex;gap:7px;align-items:center;color:#b9dfd4;font-size:13px;font-weight:600}.hero h2{font-size:clamp(25px,3vw,39px);line-height:1.12;letter-spacing:-1px;margin:13px 0 6px;overflow-wrap:anywhere}.hero p{margin:0 0 15px;color:#c1e6db}.hero-chip{display:inline-flex;align-items:center;gap:7px;background:#ffffff20;border:1px solid #ffffff25;border-radius:30px;font-size:12px;padding:7px 10px}.hero-chip.fault{background:#a53f36;color:#fff4f1}.hero-reading{border-left:1px solid #ffffff33;padding-left:28px;min-width:0}.hero-reading>span{color:#c1e6db;font-size:13px}.hero-reading strong{display:block;font-size:clamp(38px,5vw,62px);font-weight:650;letter-spacing:-2px;white-space:nowrap;margin:5px 0}.hero-reading small{font-size:19px;letter-spacing:0;font-weight:450}.hero-meter{height:6px;border-radius:20px;background:#ffffff25;max-width:220px;overflow:hidden}.hero-meter span{display:block;height:100%;background:#a1e6c6;border-radius:20px}
    .hero-flame{display:grid;justify-items:center;align-content:center;min-width:0;gap:5px;text-align:center}.hero-flame-stage{position:relative;width:min(100%,112px);height:105px;display:grid;place-items:center;isolation:isolate}.hero-flame-idle{position:absolute;inset:0;display:grid;place-items:center;color:#c1e6db;opacity:.20;transition:opacity 700ms ease-in-out}.hero-flame-idle ha-icon{--mdc-icon-size:64px}.hero.burner-active .hero-flame-idle{opacity:0}
    .hero-flame-size{position:absolute;inset:0;display:grid;place-items:center;transform-origin:50% 88%;transform:scale(var(--flame-scale,.14));opacity:0;transition:transform 850ms cubic-bezier(.22,.61,.36,1),opacity 700ms ease-in-out;pointer-events:none}.hero.burner-active .hero-flame-size{opacity:1}.hero-flame-flicker{position:relative;width:98px;height:98px;transform-origin:50% 88%;display:grid;place-items:center}.hero-flame-outer,.hero-flame-core{position:absolute;display:grid;place-items:center}.hero-flame-outer{inset:0;color:#ff8e31;filter:drop-shadow(0 0 10px #ff9a42a0)}.hero-flame-outer ha-icon{--mdc-icon-size:98px}.hero-flame-core{bottom:8px;left:0;right:0;color:#ffe0a2}.hero-flame-core ha-icon{--mdc-icon-size:48px}.hero.burner-active .hero-flame-flicker{animation:hero-flicker 1.65s ease-in-out infinite alternate}.hero.burner-active .hero-flame-core{animation:hero-core-flicker 1.15s ease-in-out infinite alternate}
    @keyframes hero-flicker{0%{transform:scale(.97,1.02) rotate(-1.7deg)}35%{transform:scale(1.02,.96) rotate(1deg)}70%{transform:scale(.97,1.04) rotate(-.6deg)}100%{transform:scale(1.01,1) rotate(1.5deg)}}@keyframes hero-core-flicker{0%{opacity:.84;transform:scale(.97)}100%{opacity:1;transform:scale(1.04)}}.hero-flame-readout{display:grid;gap:3px;justify-items:center}.hero-flame-readout>span{font-size:11px;color:#c1e6db;transition:color 900ms ease-in-out;overflow-wrap:anywhere}.hero-flame-value{font-size:clamp(17px,2vw,23px);font-weight:700;font-variant-numeric:tabular-nums;line-height:1.1}.hero.burner-active .hero-flame-readout>span{color:#ffe2c7}
    @media(prefers-reduced-motion:reduce){.hero-flame-idle,.hero-flame-size,.hero-flame-readout>span{transition:none}.hero.burner-active .hero-flame-flicker,.hero.burner-active .hero-flame-core{animation:none}}
    .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin-bottom:18px}.metric{display:flex;flex-direction:column;align-items:stretch;text-align:left;background:var(--surface);border:1px solid var(--line);border-radius:19px;min-width:0;padding:16px;box-shadow:var(--shadow);overflow:hidden;min-height:144px}.metric:hover{box-shadow:0 5px 20px #163c4e18}.metric-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:11px}.metric-icon{display:grid;place-items:center;width:39px;height:39px;border-radius:13px;background:color-mix(in srgb,var(--accent) 15%,var(--surface));color:var(--accent)}.chart-icon{color:var(--muted)}.chart-icon ha-icon{--mdc-icon-size:17px}.metric-label{color:var(--muted);font-size:12px;font-weight:600;overflow-wrap:anywhere}.metric-value{font-size:clamp(24px,3vw,35px);font-weight:700;letter-spacing:-1.1px;line-height:1.4;white-space:nowrap}.metric-value small{font-size:12px;letter-spacing:0;color:var(--muted);font-weight:500}.spark{height:23px;width:100%;display:block;margin-top:3px}.spark:empty{display:none}
    .split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;margin-bottom:15px}.panel{padding:21px;border-radius:20px;border:1px solid var(--line);background:var(--surface);min-width:0;box-shadow:var(--shadow)}.panel h2{font-size:17px;font-weight:750;letter-spacing:-.3px;margin:0 0 15px}.panel .metrics{grid-template-columns:repeat(2,minmax(0,1fr));margin:0}.panel .metric{box-shadow:none;background:var(--soft);min-height:120px;padding:12px}.panel .metric-value{font-size:26px}.control,.climate{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:49px;padding:10px 0;border-bottom:1px solid var(--line)}.control:last-child,.climate:last-child{border-bottom:0}.control strong{text-align:right;font-size:13px;overflow-wrap:anywhere;min-width:0}.control>span:first-child{color:var(--muted);min-width:0}.climate label{display:block;color:var(--muted);font-size:12px;margin-bottom:3px}.climate strong{font-size:24px;letter-spacing:-.6px}.climate-buttons{display:flex;gap:7px}.climate-buttons button{width:45px;height:45px;font-size:22px;padding:0;background:var(--soft)}.control button.active{background:var(--goodbg);color:var(--good)}.text-link{display:flex;align-items:center;gap:5px;border:0;background:transparent;color:var(--brand);padding:10px 0 0;min-height:38px;font-size:13px}.text-link ha-icon{--mdc-icon-size:16px}em{font-size:11px;font-style:normal;color:var(--muted)}
    .schedule-panel{margin-bottom:18px}.schedule-description,.schedule-note,.schedule-day small,.schedule-status{font-size:12px;color:var(--muted)}.schedule-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:15px 0 20px}.schedule-tab.selected{background:var(--goodbg);color:var(--brand);border-color:var(--brand)}.schedule-row{display:grid;grid-template-columns:112px minmax(0,1fr) auto;gap:8px 12px;align-items:center;padding:15px 0;border-top:1px solid var(--line)}.schedule-day strong,.schedule-day small{display:block;overflow-wrap:anywhere}.schedule-day small{margin-top:5px}.schedule-text-field{min-width:0}.schedule-text-field span{display:block;font-size:11px;color:var(--muted);margin-bottom:4px}.schedule-text-field input{width:100%;min-width:0;border:1px solid var(--line);border-radius:9px;background:var(--soft);color:var(--ink);font:inherit;padding:12px}.schedule-save{background:var(--brand);color:var(--surface);border:0;align-self:end}.schedule-status{grid-column:2/-1;min-height:14px}.schedule-note{line-height:1.55;margin-top:14px}.timeline{height:13px;position:relative;background:var(--soft);border:1px solid var(--line);border-radius:5px;overflow:hidden;margin-top:7px}.timeline span{position:absolute;height:100%;background:var(--brand);border-radius:2px}.timeline-labels{display:flex;justify-content:space-between;color:var(--muted);font-size:9px;margin-top:3px}
    .week-shell{display:flex;flex-direction:column;gap:15px;min-width:0}.week-header,.week-editor-head,.week-footer{display:flex;justify-content:space-between;align-items:center;gap:14px}.week-header h2,.week-editor-head h2{margin-bottom:4px}.week-muted{font-size:12px;color:var(--muted);line-height:1.45;margin:3px 0}.week-tabs,.week-presets,.week-targets{display:flex;gap:6px;flex-wrap:wrap}.week-tabs{justify-content:flex-end}.week-tab.selected,.week-targets button.selected{color:var(--brand);background:var(--goodbg);border-color:var(--brand)}.week-overview{padding:21px}.week-axis,.week-row{display:grid;grid-template-columns:106px minmax(0,1fr) 113px;gap:10px;align-items:center}.week-axis{margin:23px 0 7px}.week-axis>div{height:20px;position:relative;color:var(--muted);font-size:11px}.week-axis>div span{position:absolute;transform:translateX(-50%);white-space:nowrap}.week-axis>div span:first-child{transform:none}.week-axis>div span:last-child{transform:translateX(-100%)}.week-row{padding:8px 0;border-top:1px solid var(--line);border-radius:8px}.week-row.chosen{background:var(--soft)}.week-day{display:flex;align-items:center;justify-content:flex-start;gap:6px;text-align:left;background:transparent;border:0;min-height:36px;padding:8px;font-size:13px;font-weight:650}.week-row.chosen .week-day{color:var(--brand)}.week-day i{background:var(--brand);width:6px;height:6px}.week-day-short{display:none}.week-track{height:38px;position:relative;background:var(--soft);border:1px solid var(--line);border-radius:8px;background-image:repeating-linear-gradient(to right,transparent 0,transparent calc(25% - 1px),var(--line) calc(25% - 1px),var(--line) 25%);overflow:hidden}.week-block{position:absolute;top:3px;bottom:3px;padding:0 3px;min-height:0;min-width:0;border:1px solid transparent;border-radius:5px;background:#087f72;color:#fff;cursor:grab;overflow:hidden;touch-action:pan-y pinch-zoom;text-align:center;display:flex;align-items:center;justify-content:center;user-select:none;transition:none}.week-block span{font-size:10px;white-space:nowrap;pointer-events:none;overflow:hidden;text-overflow:clip}.week-block:hover{background:#09695e}.week-block:active{cursor:grabbing}.week-block.draft{background:#b97724;color:#fff}.week-block.running{background:#159a62;border:1px solid #fff9;box-shadow:0 0 0 1px #159a62}.week-now{position:absolute;top:0;bottom:0;width:2px;background:#e87945;pointer-events:none;z-index:2}.week-row-status{font-size:11px;color:var(--muted);overflow-wrap:anywhere;padding-right:4px}.week-active{color:var(--good);font-weight:750}.week-legend{display:flex;align-items:center;flex-wrap:wrap;gap:9px 16px;font-size:11px;color:var(--muted);margin:14px 0 19px}.week-legend span{display:inline-flex;align-items:center;gap:6px}.week-legend i{width:13px;height:9px;border-radius:3px;background:#087f72}.week-legend i.draft{background:#b97724}.week-legend i.running{background:#159a62}.week-legend i.now{width:2px;height:13px;background:#e87945}.week-footer{border-top:1px solid var(--line);padding-top:15px}.week-footer strong{font-size:14px}.week-primary{background:var(--brand);color:var(--surface);border-color:var(--brand)}.week-primary:hover{background:var(--brand);filter:brightness(.91)}.week-edit-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);align-items:start;gap:15px}.week-editor-head{align-items:flex-start;margin-bottom:16px}.week-today-label{font-size:10px;font-weight:600;background:var(--goodbg);color:var(--good);padding:4px 7px;border-radius:20px;vertical-align:middle}.week-slot{display:grid;grid-template-columns:26px minmax(0,1fr) minmax(0,1fr) 36px;gap:9px;align-items:end;padding:10px 0;border-bottom:1px solid var(--line)}.week-slot-number{color:var(--muted);font-size:12px;font-weight:650;align-self:center}.week-slot label{font-size:11px;color:var(--muted);min-width:0}.week-slot input,.week-text input{display:block;width:100%;min-width:0;padding:8px 9px;margin-top:4px;min-height:40px;border:1px solid var(--line);border-radius:9px;background:var(--soft);color:var(--ink);font:inherit;font-size:15px}.week-remove{padding:0;min-height:40px;color:var(--muted)}.week-empty{padding:22px;text-align:center;color:var(--muted);background:var(--soft);border-radius:10px}.week-text{margin-top:13px;color:var(--muted);font-size:12px}.week-text summary{cursor:pointer;padding:7px 0}.week-text button{margin-top:7px}.week-error{color:var(--bad);background:var(--badbg);border-radius:8px;padding:9px;font-size:12px;line-height:1.4}.week-editor-actions{display:flex;justify-content:flex-end;gap:8px;border-top:1px solid var(--line);padding-top:15px;margin-top:13px}.week-presets{margin:16px 0 10px}.week-presets button{font-size:12px}.week-targets{margin-bottom:15px}.week-targets button{padding:8px;flex:1 0 34px;min-height:38px;font-size:12px}.week-copy>.week-primary{width:100%}
    @media(max-width:850px){.week-header{align-items:flex-start;flex-direction:column;gap:10px}.week-tabs{justify-content:flex-start}.week-edit-grid{grid-template-columns:1fr}.week-axis,.week-row{grid-template-columns:70px minmax(0,1fr) 86px;gap:7px}.week-day{font-size:11px}}
    @media(max-width:520px){.week-overview{padding:12px}.week-axis,.week-row{grid-template-columns:30px minmax(0,1fr) 61px;gap:5px}.week-day{font-size:12px;padding:4px 0}.week-day-long{display:none}.week-day-short{display:block}.week-row-status{font-size:9px;padding-right:0}.week-track{height:34px}.week-block span{display:none}.week-axis>div{font-size:9px}.week-footer{flex-direction:column;align-items:stretch}.week-tabs{width:100%;flex-wrap:nowrap;overflow-x:auto}.week-tab{font-size:11px;flex:1 0 auto;padding:9px}.week-editor-head{flex-wrap:wrap}.week-slot{grid-template-columns:16px minmax(0,1fr) minmax(0,1fr) 34px;gap:5px}.week-slot input{padding:6px;font-size:13px}.week-legend{gap:7px 11px;font-size:10px}.week-editor-actions button{flex:1}}

    .mode-current{display:flex;flex-direction:column;gap:4px;padding:13px 15px;background:var(--goodbg);border-radius:13px;margin:0 0 12px;color:var(--good)}
    .mode-state-label{font-size:11px;font-weight:600}.mode-current strong{font-size:18px;line-height:1.3}
    .mode-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.mode-option{display:flex;align-items:center;text-align:left;gap:8px;min-height:46px;padding:10px;font-size:12px;line-height:1.35;white-space:normal}.mode-option span{flex:1;min-width:0;overflow-wrap:anywhere}.mode-option ha-icon{--mdc-icon-size:18px;color:var(--muted)}.mode-option.selected{background:var(--goodbg);border-color:var(--brand);color:var(--brand)}.mode-option.selected ha-icon{color:var(--brand)}
    .write-status{font-size:12px;color:var(--muted);line-height:1.45;margin:8px 0;min-height:0}.write-status:empty{display:none}
    .curve-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);align-items:start;gap:16px}
    .curve-live{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:16px}.curve-live>div{background:var(--soft);border:1px solid var(--line);border-radius:13px;padding:12px 14px;min-width:0}.curve-live .curve-room-target{background:var(--goodbg);border-color:var(--brand)}.curve-room-target strong{color:var(--brand)}.curve-live small{display:block;color:var(--muted);font-size:12px}.curve-live strong{font-size:clamp(16px,2vw,24px);letter-spacing:-.6px;display:block;margin-top:3px;overflow-wrap:anywhere}
    .curve-svg{display:block;width:100%;height:auto;overflow:visible}.curve-grid line{stroke:var(--line);stroke-width:1}.curve-grid text,.curve-axis{fill:var(--muted);font-family:inherit;font-size:14px}.curve-axis{font-weight:650}.curve-line,.curve-old{fill:none;stroke:var(--brand);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}.curve-old{stroke:var(--muted);stroke-dasharray:6 6;stroke-width:2}.curve-marker{fill:#e87945;stroke:var(--surface);stroke-width:2;vector-effect:non-scaling-stroke}
    .curve-empty{min-height:200px;background:var(--soft);border-radius:14px;display:grid;place-items:center;text-align:center;padding:20px;color:var(--muted)}.curve-legend{display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:center;margin:5px 0 14px;font-size:11px;color:var(--muted)}.curve-legend span{display:inline-flex;align-items:center;gap:6px}.curve-legend i{width:20px;height:3px;border-radius:4px;background:var(--brand)}.curve-legend .legend-old{height:0;border-top:2px dashed var(--muted);background:none}.curve-legend .legend-point{width:9px;height:9px;background:#e87945;border-radius:50%}
    .curve-note{font-size:12px;color:var(--muted);line-height:1.5;margin:12px 0 0}.curve-control{padding:15px 0;border-top:1px solid var(--line)}.curve-control-head{display:flex;justify-content:space-between;align-items:start;gap:12px}.curve-control-head strong{font-size:16px}.curve-control-head p{font-size:12px;color:var(--muted);margin:4px 0 12px}.curve-control output{font-size:28px;color:var(--brand);font-weight:750;white-space:nowrap}
    .week-tools{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:18px}.week-tools>span{font-size:12px;color:var(--muted);margin-right:3px}.week-tool{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;font-size:12px;padding:8px 11px}.week-tool ha-icon{--mdc-icon-size:16px}.week-tool.selected{border-color:var(--brand);background:var(--goodbg);color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}.week-tool.on.selected{background:#087f72;color:#fff;border-color:#087f72}.week-tool.off.selected{background:var(--soft);color:var(--ink)}.week-tool-hint{margin:8px 0 0}.week-axis{margin-top:14px}.week-track{touch-action:pan-y pinch-zoom;user-select:none}.week-track.locked{touch-action:pan-y}.week-track.tool-on,.week-track.tool-on .week-block{cursor:crosshair}.week-track.tool-off,.week-track.tool-off .week-block{cursor:crosshair}.week-block{touch-action:pan-y pinch-zoom}.week-edge{position:absolute;top:0;bottom:0;width:min(15px,34%);border-radius:3px;background:#ffffff28;z-index:1;cursor:ew-resize;touch-action:pan-y pinch-zoom;display:flex;align-items:center;justify-content:center}.week-track.tool-move .week-block>span{max-width:70%}.week-edge:after{content:"";width:3px;height:13px;border-left:1px solid #fffd;border-right:1px solid #fffd}.week-edge.start{left:0}.week-edge.end{right:0}.week-track:not(.tool-move) .week-edge{display:none}.week-track.locked .week-edge{display:none}.week-track.tool-move .week-block{padding:0}.week-preview{position:absolute;inset:0;pointer-events:none;z-index:1}.week-track.previewing>.week-block{visibility:hidden}.week-preview-slot{position:absolute;top:3px;bottom:3px;display:flex;align-items:center;justify-content:center;background:#087f72;border:1px dashed #fff9;border-radius:4px;color:#fff;overflow:hidden;font-size:10px;white-space:nowrap}.week-preview-range{position:absolute;inset-block:0;border:1px dashed var(--brand);background:#2ba99933;border-radius:4px}.week-preview-range.erase{background:#64748b35;border-color:var(--muted)}.week-track.preview-invalid .week-preview-range{border-color:var(--bad);background:#d64e4e33}.week-legend i.off{background:var(--soft);border:1px solid var(--line)}.week-block.draft{background:#087f72;border:2px dashed #f8bb65;box-shadow:inset 0 0 0 1px #0002}.week-legend i.draft{background:#087f72;border:1px dashed #f8bb65}
    .week-touch-option{display:none;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}.week-track.multi-touch:not(.locked),.week-track.multi-touch:not(.locked) .week-block{touch-action:pinch-zoom}@media(any-pointer:coarse){.week-touch-option{display:flex}}
    @media(max-width:520px){.week-tools{gap:5px;margin-top:12px}.week-tools>span{flex-basis:100%}.week-tool{font-size:11px;padding:7px;min-height:39px}.week-edge{width:min(17px,38%)}.week-preview-slot span{display:none}.week-track.tool-move .week-block{padding:0}}
    .curve-adjust{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;align-items:center;gap:9px}.curve-adjust button{padding:0;font-size:22px;background:var(--soft)}.curve-adjust input{touch-action:pan-y pinch-zoom;width:100%;min-width:0;accent-color:var(--brand);height:32px;margin:0;cursor:pointer}.curve-bounds{display:flex;justify-content:space-between;margin:0 49px 12px;font-size:11px;color:var(--muted)}.curve-control-foot{display:flex;justify-content:space-between;gap:6px;align-items:center;color:var(--muted);font-size:12px}.curve-control-foot button{background:var(--goodbg);color:var(--brand);font-size:12px}.curve-control-foot button:disabled{opacity:.55}
    @media(max-width:1000px){.curve-layout{grid-template-columns:1fr}}.narrow .curve-layout{grid-template-columns:1fr}
    @media(max-width:520px){.curve-live{grid-template-columns:repeat(2,minmax(0,1fr))}.curve-live .curve-room-target{grid-column:1/-1}.curve-live strong{font-size:19px}.curve-live>div{padding:10px}.curve-control output{font-size:24px}.mode-options{grid-template-columns:1fr}.curve-grid text,.curve-axis{font-size:17px}.curve-legend{justify-content:flex-start}}

    .notice{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;margin-bottom:12px;border-radius:12px;background:var(--badbg);color:var(--bad)}
    footer{text-align:right;color:var(--muted);font-size:11px;margin:19px 0 0}
    .thermo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start}.thermo-grid.three>.thermo-card:first-child{grid-column:1/-1;width:100%;max-width:330px;justify-self:center}.thermo-grid.single{grid-template-columns:minmax(0,1fr);margin-bottom:13px}.thermo-grid.single .thermo-card{max-width:330px;width:100%;justify-self:center}.thermo-card{min-width:0;background:var(--soft);border:1px solid var(--line);border-radius:16px;padding:12px;--dial-accent:#0d9b8b;--dial-current:#478ed9}.thermo-card.water{--dial-accent:#dd8853;--dial-current:#478ed9}.thermo-card.reduced{--dial-accent:#7895c8}.thermo-card.comfort{--dial-accent:#d8aa4d}.dark .thermo-card.room{--dial-accent:#66ddc2}.thermo-head{display:flex;align-items:center;gap:8px;margin:0 0 6px;min-width:0}.thermo-icon{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;color:var(--dial-accent);background:var(--surface);border:1px solid var(--line)}.thermo-icon ha-icon{--mdc-icon-size:18px}.thermo-head>div{min-width:0}.thermo-head h3{margin:0 0 2px;font-size:13px;font-weight:750;line-height:1.2;overflow-wrap:anywhere}.thermo-head>div>span{display:block;color:var(--muted);font-size:10px;line-height:1.2}.thermo-dial{width:100%;max-width:280px;margin:0 auto;position:relative;aspect-ratio:220/188;touch-action:pan-y pinch-zoom;user-select:none;cursor:pointer;outline:none}.thermo-dial.locked{cursor:default}.thermo-dial:focus-visible{outline:2px solid var(--brand);outline-offset:2px;border-radius:15px}.thermo-svg{width:100%;height:100%;display:block;touch-action:pan-y pinch-zoom}.thermo-track,.thermo-fill{fill:none;stroke-width:12;stroke-linecap:round}.thermo-track{stroke:var(--line)}.thermo-fill{stroke:var(--dial-accent)}.thermo-tick{stroke:var(--muted);stroke-width:1;opacity:.5}.thermo-knob{fill:var(--surface);stroke:var(--dial-accent);stroke-width:3}.thermo-knob-hit{fill:transparent;touch-action:none;cursor:grab}.thermo-actual-dot{fill:var(--dial-current);stroke:var(--surface);stroke-width:1.5}.thermo-limit{fill:var(--muted);font-size:10px;font-weight:500}.thermo-center{position:absolute;left:15%;right:15%;top:29%;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;pointer-events:none;line-height:1.2}.thermo-status{font-size:11px;color:var(--muted);font-weight:650;max-width:100%;overflow-wrap:anywhere}.thermo-center strong{font-size:clamp(27px,3vw,39px);font-weight:760;letter-spacing:-1.6px;white-space:nowrap;line-height:1.1}.thermo-center strong small{font-size:13px;color:var(--muted);letter-spacing:0;font-weight:550;vertical-align:super}.thermo-current{font-size:11px;color:var(--muted);white-space:nowrap;display:flex;align-items:center;gap:5px}.thermo-current i{width:7px;height:7px;color:var(--dial-current)}.thermo-buttons{display:grid;grid-template-columns:36px minmax(0,1fr) 36px;gap:4px;align-items:center;margin-top:-3px}.thermo-buttons button{padding:0;min-height:36px;font-size:20px;line-height:1;border-radius:10px;background:var(--surface);color:var(--dial-accent)}.thermo-buttons>span{text-align:center;color:var(--muted);font-size:10px;line-height:1.2;overflow-wrap:anywhere}.thermo-mode{display:block;font-size:10px;color:var(--muted);margin-top:10px}.thermo-mode select{display:block;width:100%;min-width:0;max-width:100%;margin-top:4px;min-height:34px;padding:6px;border:1px solid var(--line);border-radius:9px;color:var(--ink);background:var(--surface);font:inherit;font-size:11px}.thermo-message{color:var(--muted);font-size:10px;margin:5px 0 0;line-height:1.3}.thermo-message:empty{display:none}.thermo-grid .thermo-card:first-child:only-child{width:100%}

    .thermo-day{margin-top:12px;padding-top:12px;border-top:1px solid var(--line);min-width:0}
    .thermo-day-head{display:flex;align-items:baseline;justify-content:space-between;gap:4px 8px;flex-wrap:wrap;margin-bottom:8px;line-height:1.3}
    .thermo-day-head strong{font-size:11px;color:var(--ink);font-weight:700}.thermo-day-head>span{font-size:10px;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}
    .thermo-day-track{position:relative;height:22px;border-radius:6px;border:1px solid var(--line);background:repeating-linear-gradient(to right,transparent 0,transparent calc(25% - 1px),var(--line) calc(25% - 1px),var(--line) 25%),var(--surface);margin:0 1px}
    .thermo-day-block{position:absolute;top:3px;bottom:3px;border-radius:3px;background:var(--dial-accent);opacity:.63;min-width:1px}.thermo-day-block.current{opacity:1;box-shadow:inset 0 0 0 1px var(--ink)}
    .thermo-day-now{display:block;position:absolute;top:-3px;bottom:-3px;height:auto;width:2px;transform:translateX(-1px);background:var(--ink);border-radius:1px;z-index:1;box-shadow:0 0 0 1px var(--soft);pointer-events:none}
    .thermo-day-axis{display:flex;justify-content:space-between;color:var(--muted);font-size:9px;font-variant-numeric:tabular-nums;line-height:1.3;margin:5px 0 7px}
    .thermo-day-windows{display:flex;flex-wrap:wrap;gap:4px}.thermo-day-window{font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:5px;padding:3px 5px}
    .thermo-day-window.current{border-color:var(--dial-accent);font-weight:650}.thermo-day-status,.thermo-day-empty{font-size:10px;line-height:1.4;color:var(--muted);margin:6px 0 0;overflow-wrap:anywhere}.thermo-day-status.active{color:var(--dial-accent);font-weight:650}.thermo-day-windows .thermo-day-empty{margin:0}
    .thermo-head{position:relative;padding-right:24px}.thermo-open-head{position:absolute;inset:0;display:flex;align-items:center;justify-content:flex-end;background:transparent!important;border:0!important;padding:0 2px;color:var(--muted);cursor:pointer}.thermo-open-head ha-icon{--mdc-icon-size:16px}.thermo-open-head:hover{color:var(--brand)}.thermo-dial-wrap{position:relative;width:100%;max-width:280px;margin:0 auto}.thermo-open-center{position:absolute;top:30%;left:28%;width:44%;height:36%;background:transparent!important;border:0!important;min-height:0;padding:0;cursor:zoom-in;touch-action:pan-y pinch-zoom;border-radius:20px}.thermo-open-center:focus-visible,.thermo-open-head:focus-visible{outline:2px solid var(--brand);outline-offset:2px}.thermo-detail-holder{max-width:450px;margin:14px auto 22px}.thermo-detail-holder>.thermo-card{max-width:none;width:100%;padding:16px;border-radius:18px}.thermo-detail-holder .thermo-head{display:none}.thermo-detail-holder .thermo-dial-wrap,.thermo-detail-holder .thermo-dial{max-width:390px}.thermo-detail-holder .thermo-center{gap:7px}.thermo-detail-holder .thermo-center strong{font-size:clamp(38px,8vw,60px)}.thermo-detail-holder .thermo-center strong small{font-size:17px}.thermo-detail-holder .thermo-current,.thermo-detail-holder .thermo-status{font-size:14px}.thermo-detail-holder .thermo-buttons{grid-template-columns:46px minmax(0,1fr) 46px}.thermo-detail-holder .thermo-buttons button{min-height:44px;font-size:25px}.thermo-detail-holder .thermo-buttons>span,.thermo-detail-holder .thermo-mode,.thermo-detail-holder .thermo-message{font-size:12px}.thermo-detail-holder .thermo-mode select{font-size:14px;min-height:40px}.thermo-history-title{margin:0 0 8px;font-size:18px}.thermostat-dialog .history-range{margin-top:8px}.history-target{stroke:#d98b42;stroke-width:2;stroke-dasharray:6 4;fill:none;stroke-linejoin:round;vector-effect:non-scaling-stroke}.history-target-point{fill:#d98b42;fill-opacity:.6}.history-target-point:hover{fill-opacity:1}.history-legend i.target{background:transparent;border-top:2px dashed #d98b42;height:0}.thermo-history-note{margin-top:8px}.thermostat-dialog{overscroll-behavior:contain}.thermostat-dialog>.history-head{position:sticky;top:-1px;z-index:5;background:var(--surface);padding-bottom:8px}.thermostat-dialog button{touch-action:manipulation}.thermostat-dialog .thermo-open-center{touch-action:pan-y pinch-zoom}@media(max-width:450px){.thermo-detail-holder>.thermo-card{padding:10px}.thermo-detail-holder .thermo-center strong{font-size:clamp(32px,10vw,50px)}.thermo-detail-holder .thermo-status,.thermo-detail-holder .thermo-current{font-size:12px}.thermo-detail-holder .thermo-center{gap:4px}.thermo-head{padding-right:18px}.thermo-open-head ha-icon{--mdc-icon-size:13px}}
    @media(max-width:700px){.thermo-card{padding:9px}.thermo-head h3{font-size:12px}.thermo-head>div>span{font-size:9px}.thermo-icon{width:28px;height:28px}.thermo-icon ha-icon{--mdc-icon-size:16px}.thermo-center strong{font-size:clamp(24px,6.6vw,35px)}.thermo-center strong small{font-size:11px}.thermo-status,.thermo-current{font-size:10px}.thermo-buttons{grid-template-columns:34px minmax(0,1fr) 34px}.thermo-buttons button{min-height:38px}.thermo-grid{gap:7px}}
    @media(max-width:350px){.thermo-grid:not(.single){grid-template-columns:1fr}.thermo-grid.three>.thermo-card:first-child{grid-column:auto}.thermo-card{max-width:280px;width:100%;justify-self:center}}
    .schema-panel{padding:22px;min-width:0}.schema-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:16px}.schema-head h2{margin:0 0 3px;font-size:19px}.schema-head p{margin:0;color:var(--muted);font-size:12px}.schema-state{display:inline-flex;align-items:center;gap:5px;border-radius:20px;padding:5px 8px;white-space:nowrap;font-size:11px;font-weight:650;background:var(--soft);color:var(--muted)}.schema-state.on{background:var(--goodbg);color:var(--good)}.schema-state i{width:6px;height:6px}.schema-fault .schema-state.on{background:var(--badbg);color:var(--bad)}.schema-context{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:24px}.schema-reading{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;padding:10px 12px;border:1px solid var(--line);border-radius:11px;background:var(--soft);color:var(--ink);text-align:left;font-weight:500;overflow-wrap:anywhere;line-height:1.3}.schema-reading>span{font-size:11px;color:var(--muted);padding-right:16px}.schema-reading strong{font-size:17px;font-weight:750;letter-spacing:-.3px}.schema-reading strong small{font-size:11px;color:var(--muted);letter-spacing:0;font-weight:550}.schema-reading>ha-icon{position:absolute;right:9px;top:10px;--mdc-icon-size:14px;color:var(--muted)}.schema-reading.big strong{font-size:clamp(20px,2.4vw,27px);letter-spacing:-.8px}.schema-reading.schema-static>span{padding-right:0}.schema-static{cursor:auto}.schema-context .schema-static strong{font-size:14px;letter-spacing:0}.schema-warning{padding:10px 12px;background:var(--soft);color:var(--muted);border-radius:10px;font-size:12px;margin-bottom:14px;display:flex;gap:8px;align-items:center}.schema-device{background:var(--surface);border:1px solid var(--line);border-radius:15px;box-shadow:0 4px 15px #0000000b;padding:15px;min-width:0;position:relative;z-index:1;align-content:center}.schema-device-head{display:flex;align-items:center;gap:12px;margin-bottom:13px;min-width:0}.schema-device-head>div{min-width:0}.schema-device-head h3{margin:2px 0 5px;font-size:18px;line-height:1.2;letter-spacing:-.4px;overflow-wrap:anywhere}.schema-eyebrow{font-size:10px;color:var(--muted);font-weight:650;letter-spacing:.5px}.schema-device-symbol{display:grid;place-items:center;position:relative;width:52px;height:64px;border-radius:9px;border:1px solid var(--line);background:var(--soft);color:var(--brand);flex:none}.schema-device-symbol ha-icon{--mdc-icon-size:29px}.schema-device-symbol.boiler{background:linear-gradient(160deg,var(--surface),var(--soft));color:#e87945;padding-bottom:12px;border-radius:8px 8px 5px 5px}.schema-boiler-display{position:absolute;bottom:7px;display:flex;gap:3px;border:1px solid var(--line);background:var(--surface);padding:4px 5px;border-radius:3px}.schema-boiler-display i{width:4px;height:4px;color:var(--muted)}.schema-device-symbol.radiator{color:#e87945;border-radius:7px;background:repeating-linear-gradient(90deg,transparent 0 8px,var(--line) 8px 9px),var(--soft)}.schema-device-symbol.tank{color:#478ed9;border-radius:14px 14px 14px 14px;background:linear-gradient(180deg,#e8794524 0 55%,#478ed925 100%),var(--soft);overflow:hidden}.schema-tank-lines{position:absolute;inset:8px 5px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);pointer-events:none}.schema-main-read{position:relative;margin:0 0 8px}.schema-main-read>.schema-reading{width:100%;padding-right:60px}.schema-flame{position:absolute;right:14px;bottom:10px;color:var(--muted);pointer-events:none}.schema-flame ha-icon{--mdc-icon-size:30px}.schema-flame.lit{color:#e87945;filter:drop-shadow(0 0 6px #e8794570)}.schema-read-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.schema-device-foot{margin-top:11px;border-top:1px solid var(--line);padding-top:8px}.schema-pump{display:flex;align-items:center;gap:8px;padding:7px 0;min-width:0}.schema-pump-icon{display:grid;place-items:center;border:1px solid var(--line);background:var(--soft);color:var(--muted);border-radius:50%;width:30px;height:30px;flex:none}.schema-pump-icon ha-icon{--mdc-icon-size:17px}.schema-pump-icon.spinning{color:var(--brand);border-color:var(--brand);background:var(--goodbg)}.schema-pump-icon.spinning ha-icon{animation:schema-spin 3s linear infinite}.schema-pump-name{min-width:0;flex:1;overflow-wrap:anywhere}.schema-pump-name strong{display:block;font-size:12px}.schema-pump-name small{font-size:10px;color:var(--muted);display:block;margin-top:3px}.schema-fault,.schema-tail{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;color:var(--muted);padding-top:6px}.schema-tail>div{display:flex;gap:5px;align-items:center;flex-wrap:wrap}.schema-tail.right{justify-content:flex-end}.schema-link{border:0;background:transparent;color:var(--brand);padding:5px 0;font-size:11px;min-height:30px;display:flex;gap:4px;align-items:center}.schema-link ha-icon{--mdc-icon-size:14px}.schema-branch-status{font-size:11px;color:var(--muted);overflow-wrap:anywhere}.schema-branch-status.lit{color:var(--good);font-weight:650}.schema-recirculation{display:flex;align-items:center;gap:7px;border-top:1px dashed var(--line)}.schema-loop{color:var(--muted);display:inline-flex;align-items:center;flex:none}.schema-loop ha-icon{--mdc-icon-size:16px}.schema-recirculation.alive .schema-loop{color:var(--brand)}.schema-recirculation.alive .schema-loop ha-icon{animation:schema-spin 3s linear infinite}.schema-recirculation .schema-pump{flex:1}@keyframes schema-spin{to{transform:rotate(360deg)}}
    @media(max-width:850px){.schema-panel{padding:16px}.schema-device{padding:12px}.schema-device-head{gap:8px}.schema-device-head h3{font-size:16px}.schema-pump-name strong{font-size:11px}}
    @media(max-width:680px){.schema-head{flex-wrap:wrap}.schema-context{grid-template-columns:minmax(0,1fr) minmax(0,1fr);margin-bottom:16px}.schema-context .schema-static:last-child{grid-column:1/-1}.schema-boiler{margin-bottom:0}.schema-device{padding:12px}.schema-reading{padding:9px}.schema-reading>span{font-size:10px}.schema-reading strong{font-size:15px}.schema-reading.big strong{font-size:21px}.schema-head .schema-state{max-width:100%;white-space:normal}.schema-state{font-size:10px}.schema-pump{gap:6px}.schema-pump-name strong{font-size:11px}}
    @media(max-width:370px){.schema-panel{padding:12px}.schema-device{padding:10px}.schema-device-symbol{width:42px;height:52px}.schema-device-symbol ha-icon{--mdc-icon-size:23px}.schema-reading.big strong{font-size:18px}.schema-reading strong small{font-size:10px}.schema-pump-icon{width:24px;height:24px}.schema-pump .schema-state{white-space:normal}}
    @media(prefers-reduced-motion:reduce){.schema-pump-icon.spinning ha-icon,.schema-recirculation.alive .schema-loop ha-icon{animation:none}}
    .heater-layout{display:grid;grid-template-columns:minmax(0,0.9fr) minmax(0,1.1fr);gap:14px;align-items:start}.heater-live{display:grid;gap:12px;min-width:0}.heater-visual{display:grid;gap:14px;align-content:start;padding:18px}.heater-heading h3{margin:4px 0 7px;font-size:21px;overflow-wrap:anywhere;letter-spacing:-.4px}.heater-detection{font-size:12px;color:var(--brand);font-weight:650}.heater-figure{display:grid;justify-items:center;gap:8px;margin:0;padding:14px;background:#eef0f2;border-radius:12px;overflow:hidden}.heater-photo{width:min(100%,290px);aspect-ratio:400/675;background-image:url("data:image/webp;base64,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");background-size:300% 100%;background-repeat:no-repeat;border-radius:9px}.heater-photo.wall{background-position:left center}.heater-photo.compact{background-position:center}.heater-photo.floor{background-position:right center}.heater-figure figcaption{font-size:11px;text-align:center;color:#566773;line-height:1.45}.heater-identification{display:grid;gap:5px;border-top:1px solid var(--line);padding-top:12px;min-width:0}.heater-identification span,.heater-picker{color:var(--muted);font-size:12px}.heater-identification strong{font-size:13px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.heater-identification p{margin:0;color:var(--muted);font-size:11px;line-height:1.5}.heater-picker{display:grid;gap:6px}.heater-picker select{font:inherit;color:var(--ink);background:var(--soft);border:1px solid var(--line);border-radius:8px;min-height:44px;width:100%;padding:8px 10px}.heater-picker select:focus-visible{outline:2px solid var(--brand);outline-offset:2px}.narrow .heater-layout{grid-template-columns:minmax(0,1fr)}@media(max-width:680px){.heater-layout{grid-template-columns:minmax(0,1fr)}.heater-visual{padding:14px}.heater-photo{width:min(100%,220px)}} 
    .history-backdrop{position:fixed;inset:0;z-index:9999;background:#071e2a99;display:grid;place-items:center;padding:16px;backdrop-filter:blur(4px)}.history-dialog{width:min(760px,100%);max-height:90vh;max-height:calc(100dvh - 32px);overflow-y:auto;overflow-x:hidden;touch-action:pan-y pinch-zoom;-webkit-overflow-scrolling:touch;background:var(--surface);border:1px solid var(--line);border-radius:22px;padding:24px;box-shadow:0 24px 80px #0004}.history-head{display:flex;justify-content:space-between;gap:12px}.history-head h2{margin:6px 0;font-size:24px}.history-kicker,.history-sub,.history-foot{font-size:12px;color:var(--muted)}.history-close{font-size:23px;align-self:start}.history-range{display:flex;gap:7px;flex-wrap:wrap;margin-top:18px}.history-range button.selected{background:var(--goodbg);color:var(--brand)}.history-current{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:16px 0}.history-current strong{font-size:32px}.history-current small,.history-current span{font-size:13px;color:var(--muted)}.history-chart{height:245px;background:var(--soft);border-radius:15px;padding:14px}.history-chart svg{width:100%;height:100%;overflow:visible}.history-chart line{stroke:var(--line);stroke-width:1}.history-chart polyline{fill:none;stroke:var(--history-accent);stroke-width:2;vector-effect:non-scaling-stroke;stroke-linecap:round;stroke-linejoin:round}.history-empty{display:grid;place-items:center;height:100%;text-align:center;color:var(--muted)}.history-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:14px 0}.history-stats div{padding:12px;background:var(--soft);border-radius:10px}.history-stats span{display:block;color:var(--muted);font-size:10px;margin-bottom:4px}
    .history-chart{height:auto;min-height:180px;padding:12px 8px}.history-chart svg{height:auto;display:block;overflow:visible}.history-grid line{stroke:var(--line);stroke-width:1}.history-grid text,.history-axis{fill:var(--muted);font-family:inherit;font-size:12px}.history-axis{font-weight:650}.history-series{stroke:var(--history-accent);stroke-width:2.2;fill:none;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}.history-band{fill:var(--history-accent);fill-opacity:.14;stroke:none}.history-chart .history-range-line{stroke:var(--history-accent);stroke-opacity:.35;stroke-width:3}.history-point{fill:var(--history-accent);fill-opacity:0}.history-point.visible,.history-point:hover{fill-opacity:1}.history-value-label{display:block;font-size:11px;color:var(--muted);margin-bottom:3px}.history-legend{display:flex;justify-content:center;flex-wrap:wrap;gap:6px 16px;font-size:11px;color:var(--muted);padding:3px 4px 8px}.history-legend span{display:inline-flex;align-items:center;gap:6px}.history-legend i{width:18px;height:3px;border-radius:4px;background:var(--history-accent)}.history-legend i.band{height:9px;opacity:.3}.history-empty{min-height:180px;padding:12px}.history-foot{text-align:left;line-height:1.45}
    @media(max-width:1100px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
    @media(max-width:700px){.page{padding:15px 12px}.topbar{margin-bottom:14px}.nav{margin-bottom:20px}.nav button{flex:0 0 auto;padding:10px 12px}.split{grid-template-columns:1fr;gap:12px}.hero{grid-template-columns:1fr;gap:15px}.hero-reading{border-left:0;border-top:1px solid #ffffff33;padding:13px 0 0}.metrics{gap:9px}.metric{padding:12px;min-height:126px}.panel{padding:16px}.schedule-row{grid-template-columns:minmax(0,1fr) auto}.schedule-day{grid-column:1/-1}.schedule-status{grid-column:1/-1}.history-dialog{padding:15px}.history-chart{height:auto;min-height:180px}}
    .narrow .hero{grid-template-columns:minmax(0,1fr) minmax(88px,112px);gap:12px}.narrow .hero-reading{grid-column:1/-1;border-left:0;border-top:1px solid #ffffff33;padding:13px 0 0}.narrow .hero-flame-stage{height:92px}.narrow .hero-flame-flicker{width:85px;height:85px}.narrow .hero-flame-outer ha-icon{--mdc-icon-size:85px}.narrow .hero-flame-core ha-icon{--mdc-icon-size:42px}
    @media(max-width:700px){.hero{grid-template-columns:minmax(0,1fr) minmax(88px,112px);gap:12px}.hero-reading{grid-column:1/-1}.hero-flame-stage{height:92px}.hero-flame-flicker{width:85px;height:85px}.hero-flame-outer ha-icon{--mdc-icon-size:85px}.hero-flame-core ha-icon{--mdc-icon-size:42px}.hero-flame-readout>span{font-size:10px}}
    @media(max-width:390px){.brand strong{font-size:23px}.logo{display:none}.connection{font-size:10px;padding:6px 8px}.metric-value{font-size:23px}.titlebar>span{font-size:10px}}
    .narrow .nav button{flex:0 0 auto}
  `; }

  _heroFlame(burnerActive, connected, burner) {
    const raw=this._state("power","");
    const unit=this._unit("power","%");
    const value=raw==null||String(raw).trim()===""||unit!=="%"?NaN:Number(raw);
    const valid=Number.isFinite(value)&&value>=0&&value<=100;
    // An active burner with missing modulation data has a small flame;
    // a disconnected/unknown burner must not appear to be firing.
    const scale=burnerActive?(valid?0.34+0.66*value/100:0.34):0.14;
    const label=(burnerActive||
      (connected!=="off"&&burner==="off"&&value===0))&&valid?this._thermoFormat(value)+" %":"—";
    return '<div class="hero-flame"><div class="hero-flame-stage" aria-hidden="true"><div class="hero-flame-idle">'+this._icon("fire")+'</div><div class="hero-flame-size" style="--flame-scale:'+scale.toFixed(3)+'"><div class="hero-flame-flicker"><span class="hero-flame-outer">'+this._icon("fire")+'</span><span class="hero-flame-core">'+this._icon("fire")+'</span></div></div></div><div class="hero-flame-readout"><span>Brennerleistung</span><strong class="hero-flame-value">'+label+'</strong></div></div>';
  }

  _patchLiveHero(hero,nextHero) {
    const selectors=["h2","p",".hero-chip",".hero-reading strong",".hero-meter span",".hero-flame-size",".hero-flame-value"];
    const pairs=selectors.map(selector=>[hero.querySelector(selector),nextHero.querySelector(selector)]);
    if(pairs.some(pair=>!pair[0]||!pair[1]))return false;
    for(const [current,next] of pairs){
      if(current.innerHTML!==next.innerHTML)current.innerHTML=next.innerHTML;
      if(current.className!==next.className)current.className=next.className;
      if(current.style.cssText!==next.style.cssText)current.style.cssText=next.style.cssText;
    }
    if(hero.className!==nextHero.className)hero.className=nextHero.className;
    return true;
  }

  _updatePanelMarkup(main,markup,keepHero) {
    // Never detach the horizontal navigation: restoring scrollLeft after
    // replacing it interrupts native scrollbar drags, focus and touch momentum.
    const shell=main.querySelector?.(".shell"),nav=shell?.querySelector(".nav");
    if(!nav||nav.parentElement!==shell||!main.ownerDocument){main.innerHTML=markup;return false;}
    const template=main.ownerDocument.createElement("template");
    template.innerHTML=markup;
    const nextShell=template.content.firstElementChild,nextNav=nextShell?.querySelector(".nav");
    if(!nextNav||nextNav.parentElement!==nextShell){main.innerHTML=markup;return false;}
    const oldTabs=[...nav.querySelectorAll("[data-page]")],newTabs=[...nextNav.querySelectorAll("[data-page]")];
    if(oldTabs.length!==newTabs.length||oldTabs.some((tab,i)=>tab.dataset.page!==newTabs[i].dataset.page)){
      main.innerHTML=markup;return false;
    }
    // Only the active state changes. Retained buttons keep their event
    // listeners, dimensions, and focus throughout live updates.
    for(let i=0;i<oldTabs.length;i++){
      const tab=oldTabs[i],next=newTabs[i];
      if(tab.className!==next.className)tab.className=next.className;
      const current=next.getAttribute("aria-current");
      if(current){if(tab.getAttribute("aria-current")!==current)tab.setAttribute("aria-current",current);}
      else if(tab.hasAttribute("aria-current"))tab.removeAttribute("aria-current");
    }
    const retained=new Map([[nextNav,nav]]);
    if(keepHero){
      const hero=shell.querySelector(".hero"),nextHero=nextShell.querySelector(".hero");
      if(hero&&nextHero&&hero.parentElement===shell&&nextHero.parentElement===nextShell&&this._patchLiveHero(hero,nextHero))retained.set(nextHero,hero);
    }
    const keep=new Set(retained.values());
    for(const child of [...shell.childNodes])if(!keep.has(child))child.remove();
    // Insert fresh siblings around the retained anchors without moving them.
    const children=[...nextShell.childNodes];
    for(let i=0;i<children.length;i++){
      const child=children[i];if(retained.has(child))continue;
      const nextAnchor=children.slice(i+1).find(n=>retained.has(n));
      if(nextAnchor)shell.insertBefore(child,retained.get(nextAnchor));else shell.appendChild(child);
    }
    return true;
  }

  _updateOverviewMarkup(main, markup) {
    // Keep the hero and its colored elements connected across live HA updates.
    // Replacing them would restart or cancel the CSS crossfade on every update.
    const shell=main.querySelector?.(".shell"),hero=shell?.querySelector(".hero");
    if(!hero||hero.parentElement!==shell||!main.ownerDocument){main.innerHTML=markup;return;}
    const template=main.ownerDocument.createElement("template");
    template.innerHTML=markup;
    const nextShell=template.content.firstElementChild,nextHero=nextShell?.querySelector(".hero");
    if(!nextHero||nextHero.parentElement!==nextShell){main.innerHTML=markup;return;}
    if(!this._patchLiveHero(hero,nextHero)){main.innerHTML=markup;return;}
    for(const child of [...shell.childNodes])if(child!==hero)child.remove();
    let before=true;
    for(const child of [...nextShell.childNodes]){
      if(child===nextHero){before=false;continue;}
      if(before)shell.insertBefore(child,hero);else shell.appendChild(child);
    }
  }

  _render() {
    if (!this.shadowRoot || !this._hass) return;
    if(this._activeHistory?.thermoKey){this._scrollRenderQueued=true;this._refreshThermoDetail(this._forceRender);return;}
    if(this._weekDrag||this._thermoDrag||(!this._forceRender&&(this._scrollBusy()||this._activeHistory))){this._scrollRenderQueued=true;return;}
    const page = this._activePage || "overview";
    const tabs = {overview:["Übersicht","view-dashboard-outline"],schema:["Anlage","home-outline"],heating:["Heizung","radiator"],curve:["Heizkurve","chart-line"],hotwater:["Warmwasser","water-outline"],consumption:["Verbrauch","chart-bar"],cycling:["Taktanalyse","chart-timeline-variant"],optimization:["Heizungsoptimierung","chart-areaspline"],diagnostics:["Diagnose","pulse"],schedules:["Zeitpläne","calendar-clock"]};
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
    const burnerActive = burner==="on" && connected!=="off";
    const hero = '<section class="hero'+(burnerActive?" burner-active":"")+'"><div><div class="hero-kicker">'+this._icon("home-thermometer-outline")+' Heizungsanlage</div><h2>'+status+'</h2><p>'+ (connected==="off"?"Brennerstatus nicht bestätigt":burnerActive?"Brenner läuft":burner==="off"?"Brenner in Bereitschaft":"Brennerstatus nicht verfügbar")+'</p><span class="hero-chip '+(fault==="on"?"fault":"")+'"><i></i>'+ (fault==="on"?"Störung erkannt":fault==="off"?"Keine Störung":"Störungsstatus unbekannt")+'</span></div>'+this._heroFlame(burnerActive,connected,burner)+'<div class="hero-reading"><span>Kesseltemperatur</span><strong>'+this._number("boiler")+'<small> °C</small></strong><div class="hero-meter"><span style="width:'+Math.max(0,Math.min(100,Number(this._state("boiler","0"))||0))+'%"></span></div></div></section>';
    const controls = this._card("Temperaturregelung",'<div class="thermo-grid">'+this._climate("roomClimate","Hauptthermostat")+this._climate("dhwClimate","Warmwasser")+'</div>');
    const mode = this._card("Betriebsmodus",this._modeControls()+this._switch("eco","Sparbetrieb","☾")+this._switch("party","Partybetrieb","✦")+this._reading("Temperaturmodus","temperatureMode"));
    let body;
    if(page==="overview") body = hero+metrics(outside(),flow(),room(),water())+'<div class="split">'+mode+controls+'</div><div class="split">'+this._card("Anlagenstatus",this._statusRow("Brenner","burner")+this._statusRow("Speicherladepumpe","dhwPump")+this._statusRow("Zirkulationspumpe","circulation")+this._link("schema","Anlage öffnen")+this._link("diagnostics","Zur Diagnose"))+this._card("Leistung & Betrieb",metrics(power(),pump())+this._link("heating","Heizungsdetails"))+'</div>';
    if(page==="heating") body = metrics(outside(),boiler(),flow(),room(),power(),pump(),m("Interne Pumpe","internalSpeed","pump","#299c88","%",0),m("Volumenstrom","volume","waves","#478ed9","l/h",0))+'<div class="split">'+this._card("Raumtemperatur",'<div class="thermo-grid three">'+this._climate("roomClimate","Hauptthermostat")+this._climate("reducedClimate","Absenkung")+this._climate("comfortClimate","Komforttemperatur")+'</div>')+mode+'</div><div class="split">'+this._card("Heizkurve",this._reading("Neigung","slope")+this._reading("Niveau","level")+this._reading("Heizungsbetriebsart","heatingMode")+this._link("curve","Heizkurve einstellen"))+this._card("Heizkreis",this._statusRow("Interne Pumpe","internalPump")+this._statusRow("Frostschutz","frost")+this._link("schedules","Heizzeiten bearbeiten"))+'</div>';
    if(page==="hotwater") body = metrics(water(),m("Warmwasser-Austritt","dhwOutlet","water-percent","#478ed9","°C"))+'<div class="split">'+this._card("Warmwasserregelung",'<div class="thermo-grid single">'+this._climate("dhwClimate","Warmwasser")+'</div>'+this._reading("Warmwasserbereitung","dhwStatus")+this._link("schedules","Warmwasserzeiten bearbeiten"))+this._card("Pumpen & Zirkulation",this._statusRow("Speicherladepumpe","dhwPump")+this._statusRow("Zirkulationspumpe","circulation"))+'</div>';
    if(page==="diagnostics") body = this._faultMarkup()+metrics(m("Brennerstarts","starts","counter","#d99b37","",0),m("Betriebsstunden","runtime","clock-outline","#299c88","h",1),m("Abgastemperatur","exhaust","thermometer","#e87945","°C"),power())+this._card("Systemdetails",this._reading("Heizungsinterne Uhrzeit","boilerClock"));
    if(page==="schema") body = this._schemaPage();
    if(page==="schedules") body = this._scheduleCard();
    if(page==="curve") body = this._curvePage();
    if(page==="consumption") body = this._consumptionMarkup();
    if(page==="cycling") body = this._cycleMarkup();
    if(page==="optimization") body = this._optMarkup();
    const previous = this.shadowRoot.activeElement;
    if (previous && previous.matches && previous.matches("[data-schedule-input], [data-curve-input], [data-thermo-mode], [data-cons-pref], [data-cons-entity], [data-cons-price], [data-cycle-threshold], [data-opt-date]") && !this._forceRender) {if(page==="consumption"||page==="cycling")this._scrollRenderQueued=true;return;}
    this._scrollRenderQueued=false;
    const samePage=this._renderedPage===page,scrollTop=samePage?(this.scrollTop||0):0;
    const dialKey=samePage?previous?.dataset?.thermoDial:null;
    const navScroll=this.shadowRoot.querySelector(".nav")?.scrollLeft || 0;
    const pageClass="page "+(this._isDark()?"dark ":"")+(this._narrow?"narrow":"");
    const markup='<div class="shell"><header class="topbar"><div class="brand"><button class="menu-toggle" aria-label="Home Assistant Menü öffnen" title="Home Assistant Menü öffnen">'+this._icon("menu")+'</button><span class="logo">'+this._icon("fire")+'</span><div><strong>Vitodens<span class="brand-accent">.</span></strong><small>COCKPIT</small></div></div><div class="connection '+(connected==="off"?"bad":"")+'"><i></i>'+connectionLabel+'</div></header><nav class="nav" aria-label="Cockpit-Navigation">'+Object.entries(tabs).map(([id,[label,icon]])=>'<button data-page="'+id+'" '+(page===id?'class="active" aria-current="page"':'')+'>'+this._icon(icon)+'<span>'+label+'</span></button>').join("")+'</nav>'+(this._notice?'<div role="alert" class="notice">'+this._escape(this._notice)+' <button data-dismiss>Schließen</button></div>':'')+'<div class="titlebar"><h1>'+tabs[page][0]+'</h1><span>'+(page==="consumption"?(this._consumptionRange==="24h"?"Sensorhistorie":"Langzeitstatistik"):page==="cycling"?((this._cycleRange||"24h")==="24h"?"Sensorhistorie":"Langzeitstatistik"):page==="optimization"?((this._optRange||"24h")==="24h"?"Sensorhistorie":"Langzeitstatistik"):"Live-Daten")+' · '+new Date().toLocaleDateString("de-DE",{day:"numeric",month:"long"})+'</span></div>'+body+'<footer>Vitodens Cockpit · 2.17.0</footer></div>';
    const main=this.shadowRoot.querySelector("main.page");
    const previousMarkers=samePage?this._thermoCapture(main):null;
    let navRetained=false;
    if(main){main.className=pageClass;navRetained=this._updatePanelMarkup(main,markup,samePage&&page==="overview");}
    else this.shadowRoot.innerHTML='<style>'+this._styles()+'</style><main class="'+pageClass+'">'+markup+'</main>';
    this._thermoAnimate(this.shadowRoot.querySelector("main.page"),previousMarkers);
    this._renderedPage=page;
    this.scrollTop=scrollTop;

    if(!navRetained){const nav=this.shadowRoot.querySelector(".nav");if(nav&&nav.scrollLeft!==navScroll)nav.scrollLeft=navScroll;}
    this.shadowRoot.querySelector("[data-dismiss]")?.addEventListener("click",()=>{this._notice="";this._render();});
    const menuToggle = this.shadowRoot.querySelector(".menu-toggle");
    if (menuToggle) menuToggle.addEventListener("click", () => {
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true }));
    });
    this.shadowRoot.querySelectorAll("[data-page]").forEach(button => {
      if(button._vitodensPageBound)return;
      button._vitodensPageBound=true;
      button.addEventListener("click", () => {
        const from=this._activePage||"overview";
        this._activePage = button.dataset.page;
        if (!this._weekSaving && this._activePage==="schedules" && from==="hotwater") this._scheduleType="hotwater";
        if (!this._weekSaving && this._activePage==="schedules" && from==="heating") this._scheduleType="heating";
        const force=this._forceRender;this._forceRender=true;
        try{this._render();}finally{this._forceRender=force;}
      });
    });
    if(page==="consumption")this._bindConsumption();
    if(page==="cycling")this._bindCycling();
    if(page==="diagnostics")this._bindFault();
    if(page==="optimization")this._bindOptimization();
    this.shadowRoot.querySelector("[data-heater-picture]")?.addEventListener("change",e=>this._setHeaterPicture(e.target.value));
    this.shadowRoot.querySelector("[data-heater-picture]")?.addEventListener("blur",()=>{if(this._scrollRenderQueued)this._render();});
    this.shadowRoot.querySelectorAll("[data-heating-mode]").forEach(button=>button.addEventListener("click",()=>this._setHeatingMode(button.dataset.heatingMode)));
    this.shadowRoot.querySelectorAll("[data-curve-input]").forEach(input=>input.addEventListener("input",()=>this._previewCurve(input.dataset.curveInput,Number(input.value))));
    this.shadowRoot.querySelectorAll("[data-curve-step]").forEach(button=>button.addEventListener("click",()=>{const key=button.dataset.curveStep,c=this._curveSetting(key); const next=Math.min(c.max,Math.max(c.min,Math.round((c.value+Number(button.dataset.direction)*c.step)*10000)/10000));this._previewCurve(key,next);}));
    this.shadowRoot.querySelectorAll("[data-curve-save]").forEach(button=>button.addEventListener("click",()=>this._saveCurve(button.dataset.curveSave)));
    if(page==="schedules")this._bindWeek();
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
    this._bindThermostats();
    if(this._thermoReturnFocus){const key=this._thermoReturnFocus;this._thermoReturnFocus=null;[...this.shadowRoot.querySelectorAll(".thermo-open-head")].find(el=>el.dataset.thermoOpen===key)?.focus({preventScroll:true});}
    // Preserve keyboard focus when live updates replace the dial's DOM node.
    if(dialKey&&!this._activeHistory){
      const dial=[...this.shadowRoot.querySelectorAll('[data-thermo-dial][role="slider"]')]
        .find(el=>el.dataset.thermoDial===dialKey);
      dial?.focus({preventScroll:true});
    }
  }
}
// The Lovelace card deliberately reuses the panel's thermostat, control and
// recorder implementation so that both views stay in sync without duplicated logic.
class VitodensThermostatCard extends VitodensCockpitPanel {
  static getStubConfig() { return {display:"both"}; }
  static getConfigElement() { return document.createElement("vitodens-thermostat-card-editor"); }

  setConfig(config) {
    if(!config || typeof config!=="object")throw new Error("Konfiguration fehlt.");
    const display=config.display??"both";
    if(!["both","room","water"].includes(display))throw new Error("display muss both, room oder water sein.");
    const aliases={room_entity:["roomClimate","climate"],water_entity:["dhwClimate","climate"],room_sensor:["room","sensor"],water_sensor:["dhw","sensor"],heating_mode_sensor:["heatingMode","sensor"],temperature_mode_sensor:["temperatureMode","sensor"],water_status_sensor:["dhwStatus","sensor"]};
    const overrides={};
    for(const [option,[key,domain]] of Object.entries(aliases)){
      const id=config[option];
      if(id===undefined||id===null||id==="")continue;
      if(typeof id!=="string"||!new RegExp("^"+domain+"\\.[a-z0-9_]+$").test(id))throw new Error(option+": gültige "+domain+"-Entität erforderlich.");
      overrides[key]=id;
    }
    // Explicit climate IDs must not accidentally borrow another appliance's sensors.
    if(overrides.roomClimate)for(const key of ["room","heatingMode","temperatureMode"])if(!(key in overrides))overrides[key]=null;
    if(overrides.dhwClimate)for(const key of ["dhw","dhwStatus"])if(!(key in overrides))overrides[key]=null;
    const next={display,overrides};
    if(JSON.stringify(next)===JSON.stringify(this._cardConfig))return;
    this._clearCardState();
    this._cardConfig=next;
    this._render();
  }

  _resolvedId(key) {
    const overrides=this._cardConfig?.overrides;
    return overrides&&Object.hasOwn(overrides,key)?overrides[key]||undefined:super._resolvedId(key);
  }

  _thermoScheduleEntity(key,type,day) {
    const explicit=this._cardConfig?.overrides?.[key], auto=super._resolvedId(key);
    if(!explicit)return super._thermoScheduleEntity(key,type,day);
    const registry=this._hass?.entities,device=registry?.[explicit]?.device_id;
    if(device){
      const same=id=>registry[id]?.device_id===device;
      const scoped=this._scheduleEntity(type,day,same);
      if(scoped)return scoped;
      // Do not display another appliance's schedule when the registry identifies it.
      const candidate=super._thermoScheduleEntity(key,type,day);
      if(candidate&&registry[candidate]?.device_id)return undefined;
    }
    return explicit===auto?super._thermoScheduleEntity(key,type,day):undefined;
  }

  getCardSize() { return this._cardConfig?.display==="both"?8:6; }
  getGridOptions() { return {columns:12,min_columns:6,rows:"auto",min_rows:4}; }

  connectedCallback() { super.connectedCallback();this._render(); }
  disconnectedCallback() { super.disconnectedCallback();this._clearCardState(); }

  _clearCardState() {
    Object.values(this._thermoPending).forEach(p=>clearTimeout(p.timer));
    this._thermoPending={};this._thermoMessages={};
    if(this._modePending)clearTimeout(this._modePending.timer);
    this._modePending=null;this._modeMessage="";
    this._activeHistory=null;this._thermoDrag=null;
    this._historyRenderQueued=false;this._thermoDetailQueued=false;
    if(this._historyKeyHandler){document.removeEventListener("keydown",this._historyKeyHandler);this._historyKeyHandler=null;}
    this.shadowRoot?.querySelector(".history-backdrop")?.remove();
    const main=this.shadowRoot?.querySelector("main.page");if(main)main.inert=false;
  }

  set hass(hass) {
    this._hass=hass;
    this._reconcileControls();this._thermoReconcile();
    this._render();
  }
  get hass() { return this._hass; }

  _styles() { return super._styles()+`
    :host{height:auto;max-height:none;overflow:visible;display:block;touch-action:pan-y pinch-zoom}
    .page.lovelace-thermo{min-height:0;padding:12px;background:var(--surface);border:1px solid var(--ha-card-border-color,var(--line));border-radius:var(--ha-card-border-radius,18px);box-shadow:var(--ha-card-box-shadow,none);container-type:inline-size}
    .lovelace-thermo .thermo-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0}
    .lovelace-thermo .thermo-grid.single{grid-template-columns:minmax(0,1fr)}
    .lovelace-thermo .thermo-card{max-width:none;width:100%;padding:12px}
    .lovelace-thermo .thermo-grid.single .thermo-card{max-width:none}
    .lovelace-thermo .thermo-head h3{font-size:13px}
    .lovelace-thermo .thermo-head>div>span{font-size:10px}
    .lovelace-thermo .thermo-center strong{font-size:clamp(25px,14cqi,39px)}
    .lovelace-thermo .thermo-grid:not(.single) .thermo-center strong{font-size:clamp(25px,7cqi,39px)}
    @container(max-width:420px){.lovelace-thermo .thermo-grid:not(.single){grid-template-columns:1fr}.lovelace-thermo .thermo-grid:not(.single) .thermo-center strong{font-size:clamp(25px,14cqi,39px)}}
  `; }

  _render() {
    if(!this._cardConfig||!this._hass||!this.shadowRoot||this.isConnected===false)return;
    if(this._activeHistory?.thermoKey){this._scrollRenderQueued=true;this._refreshThermoDetail(this._forceRender);return;}
    if(this._thermoDrag||(!this._forceRender&&(this._scrollBusy()||this._activeHistory))){this._scrollRenderQueued=true;return;}
    const previous=this.shadowRoot.activeElement;
    if(previous?.matches?.("[data-thermo-mode]")&&!this._forceRender){this._scrollRenderQueued=true;return;}
    const display=this._cardConfig.display;
    const markup='<div class="thermo-grid'+(display==="both"?"":" single")+'">'+(display!=="water"?this._climate("roomClimate","Hauptthermostat"):"")+(display!=="room"?this._climate("dhwClimate","Warmwasser"):"")+'</div>';
    const pageClass="page lovelace-thermo"+(this._isDark()?" dark":"");
    let main=this.shadowRoot.querySelector("main.page");
    this._scrollRenderQueued=false;
    if(main&&main._cardMarkup===markup&&main.className===pageClass&&!this._thermoReturnFocus)return;
    const previousMarkers=this._thermoCapture(main);
    if(!main){this.shadowRoot.innerHTML='<style>'+this._styles()+'</style><main class="'+pageClass+'"></main>';main=this.shadowRoot.querySelector("main.page");}
    main.className=pageClass;
    // Carry the current position through refreshes.
    main.innerHTML=markup;main._cardMarkup=markup;
    this._thermoAnimate(main,previousMarkers);
    this._bindThermostats(main);
    main.querySelector("[data-thermo-mode]")?.addEventListener("blur",()=>{if(this._scrollRenderQueued)this._render();});
    const key=this._thermoReturnFocus||previous?.dataset?.thermoDial||previous?.dataset?.thermoOpen;
    const selector=this._thermoReturnFocus||previous?.dataset?.thermoOpen?".thermo-open-head":"[data-thermo-dial][role=slider]";
    this._thermoReturnFocus=null;
    if(key)[...main.querySelectorAll(selector)].find(e=>(e.dataset.thermoOpen||e.dataset.thermoDial)===key)?.focus({preventScroll:true});
  }
}

// Standalone visual Lovelace editor. Uses HA's searchable entity picker when
// available and a native select as a dependency-free fallback.
class VitodensThermostatEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this._config={};
    this._fields=new Map();
  }

  setConfig(config) {
    this._config={...config};
    this._render();
  }

  set hass(hass) {
    this._hass=hass;
    this._render();
  }
  get hass() { return this._hass; }
  connectedCallback() { this._render(); }

  _update(key,value) {
    if(key==="display"&&!["both","room","water"].includes(value))return;
    if(key!=="display"){
      const field=this._fields.get(key);
      if(!field||value&&!(typeof value==="string"&&new RegExp("^"+field.domain+"\\.[a-z0-9_]+$").test(value)))return;
    }
    const current=this._config[key]??(key==="display"?"both":"");
    if((value||"")===current)return;
    const next={...this._config};
    if(value)next[key]=value;else delete next[key];
    this._config=next;
    this._render();
    this.dispatchEvent(new CustomEvent("config-changed",{detail:{config:{...next}},bubbles:true,composed:true}));
  }

  _makeField(group,key,label,domain) {
    const row=document.createElement("div");row.className="field";
    const caption=document.createElement("label");caption.textContent=label;
    const id="vitodens-"+key;caption.htmlFor=id;
    const picker=!!customElements.get("ha-entity-picker");
    const control=document.createElement(picker?"ha-entity-picker":"select");control.id=id;
    const hint=document.createElement("small");
    if(picker){
      control.label=label;control.includeDomains=Array.isArray(domain)?domain:[domain];control.showEntityId=true;
      control.placeholder="Automatisch";control.setAttribute("aria-label",label);
      // The HA picker supplies its own visible label.
      caption.hidden=true;
      control.addEventListener("value-changed",e=>{e.stopPropagation();this._update(key,e.detail?.value??"");});
    }else{
      control.addEventListener("change",()=>this._update(key,control.value));
    }
    row.append(caption,control,hint);
    group.append(row);this._fields.set(key,{control,hint,picker,domain,signature:null});
  }

  _choices(domain) {
    return Object.entries(this._hass?.states||{}).filter(([id])=>(Array.isArray(domain)?domain:[domain]).includes(id.split(".")[0]))
      .map(([id,state])=>[id,String(state.attributes?.friendly_name||id)])
      .sort((a,b)=>a[1].localeCompare(b[1],"de")||a[0].localeCompare(b[0]));
  }

  _render() {
    if(!this.shadowRoot)return;
    if(!this._built){
      this.shadowRoot.innerHTML=`
        <style>
          :host{display:block;color:var(--primary-text-color);font-family:inherit}
          *{box-sizing:border-box}
          .editor{display:grid;gap:14px;padding:4px 0}
          .field{display:grid;gap:6px;min-width:0}
          label{font-size:13px;font-weight:600;color:var(--primary-text-color)}
          select{font:inherit;color:var(--primary-text-color);background:var(--card-background-color,var(--primary-background-color,#fff));border:1px solid var(--divider-color,#aaa);border-radius:8px;min-height:44px;width:100%;padding:8px 10px}
          select:focus-visible,summary:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
          small,.hint{color:var(--secondary-text-color);font-size:12px;line-height:1.45;margin:0}
          small:empty{display:none}
          section{display:grid;gap:12px;padding:14px;border:1px solid var(--divider-color,#ddd);border-radius:12px}
          section[hidden],label[hidden]{display:none}
          h3{margin:0;font-size:15px}
          details{border-top:1px solid var(--divider-color,#ddd);padding-top:10px}
          summary{cursor:pointer;color:var(--primary-text-color);font-size:13px;font-weight:600;min-height:32px}
          .advanced{display:grid;gap:12px;padding-top:8px}
          ha-entity-picker{display:block;width:100%;min-width:0}
        </style>
        <div class="editor">
          <div class="field"><label for="vitodens-display">Thermostate anzeigen</label><select id="vitodens-display"><option value="both">Hauptthermostat und Warmwasser</option><option value="room">Nur Hauptthermostat</option><option value="water">Nur Warmwasser</option></select></div>
          <p class="hint">Ohne manuelle Auswahl werden die passenden Vitodens-Entitäten automatisch gesucht.</p>
          <section id="room"><h3>Hauptthermostat</h3><div id="room-main" class="field"></div><details><summary>Optionale Sensoren</summary><div id="room-advanced" class="advanced"></div></details></section>
          <section id="water"><h3>Warmwasser</h3><div id="water-main" class="field"></div><details><summary>Optionale Sensoren</summary><div id="water-advanced" class="advanced"></div></details></section>
        </div>`;
      const root=this.shadowRoot, el=id=>root.getElementById(id);
      this._display=el("vitodens-display");this._room=el("room");this._water=el("water");
      this._display.addEventListener("change",()=>this._update("display",this._display.value));
      this._makeField(el("room-main"),"room_entity","Raumthermostat","climate");
      this._makeField(el("room-advanced"),"room_sensor","Raumtemperatur (Istwert)","sensor");
      this._makeField(el("room-advanced"),"heating_mode_sensor","Heizungsbetriebsart","sensor");
      this._makeField(el("room-advanced"),"temperature_mode_sensor","Aktueller Temperaturmodus","sensor");
      this._makeField(el("water-main"),"water_entity","Warmwasserthermostat","climate");
      this._makeField(el("water-advanced"),"water_sensor","Speichertemperatur (Istwert)","sensor");
      this._makeField(el("water-advanced"),"water_status_sensor","Warmwasserbereitung (Status)","sensor");
      this._built=true;
    }
    const display=this._config.display??"both";
    if(this._display.value!==display)this._display.value=display;
    this._room.hidden=display==="water";this._water.hidden=display==="room";
    const choices=new Map();
    for(const [key,field] of this._fields){
      const {control,domain,hint,picker}=field;
      const value=this._config[key]||"";
      const explicit=key.startsWith("room_")||key==="heating_mode_sensor"||key==="temperature_mode_sensor"?this._config.room_entity:this._config.water_entity;
      const autoLabel=domain==="climate"||!explicit?"Automatisch erkennen":"Climate-Werte verwenden (kein separater Sensor)";
      hint.textContent=value?"":autoLabel;
      if(picker){
        if(this._hass)control.hass=this._hass;control.placeholder=autoLabel;
        if((control.value||"")!==value)control.value=value;
        continue;
      }
      if(!choices.has(domain))choices.set(domain,this._choices(domain));
      const rows=choices.get(domain);
      const missing=value&&!rows.some(([id])=>id===value)?value:"";
      const signature=JSON.stringify([autoLabel,missing,rows]);
      if(field.signature!==signature){
        const option=(id,label)=>{const node=document.createElement("option");node.value=id;node.textContent=label;return node;};
        const options=[option("",autoLabel)];
        if(missing)options.push(option(missing,missing+" (nicht verfügbar)"));
        for(const [id,name] of rows)options.push(option(id,name===id?id:name+" · "+id));
        control.replaceChildren(...options);field.signature=signature;
      }
      if(control.value!==value)control.value=value;
    }
  }
}

if(!customElements.get("vitodens-thermostat-card-editor")){
  customElements.define("vitodens-thermostat-card-editor",VitodensThermostatEditor);
}

if (!customElements.get("vitodens-thermostat-card")) {
  customElements.define("vitodens-thermostat-card", VitodensThermostatCard);
}
if(typeof window!=="undefined"){
  window.customCards=window.customCards||[];
  if(!window.customCards.some(card=>card.type==="vitodens-thermostat-card")){
    window.customCards.push({type:"vitodens-thermostat-card",name:"Vitodens Thermostate",description:"Hauptthermostat und Warmwasser mit animierten Ringen, Sollwerten und Temperaturverlauf.",preview:false,documentationURL:"https://github.com/mksp1996/vitodens-hacs-dashboard#lovelace-karte"});
  }
}

// Additional Lovelace cards use the same live data, Recorder and schedule
// routines as the cockpit, with independent state for each card instance.
const VITODENS_TEMPERATURES={
  outside:["Außentemperatur","weather-partly-cloudy","#478ed9"],
  boiler:["Kesseltemperatur","fire","#e87945"],
  flow:["Vorlauftemperatur","thermometer-lines","#e87945"],
  room:["Raumtemperatur","home-thermometer-outline","#299c88"],
  dhw:["Speichertemperatur","water-thermometer-outline","#478ed9"],
  dhwOutlet:["Warmwasser-Austritt","water-percent","#478ed9"],
  exhaust:["Abgastemperatur","thermometer","#e87945"]
};
const VITODENS_CARD_FIELDS={
  burner:[["burner","Brennerstatus","binary_sensor"],["power","Brennerleistung","sensor"],["boiler","Kesseltemperatur","sensor"],["connection","Optolink-Verbindung","binary_sensor"],["fault","Heizungsstörung","binary_sensor"],["status","Heizstatus","sensor"]],
  temperature:[["entity","Temperatursensor","sensor"]],
  cycling:[["burner","Brennerstatus","binary_sensor"],["connection","Optolink-Verbindung","binary_sensor"],["power","Modulation (Prozent)","sensor"],["starts","Brennerstarts (Zähler)","sensor"],["runtime","Betriebsstunden (Zähler)","sensor"]],
  consumption:[["entity","Gas- oder Energiezähler","sensor"],["price","Preissensor (optional)",["sensor","input_number","number"]]],
  status:[["status","Heizstatus","sensor"],["connection","Optolink-Verbindung","binary_sensor"],["fault","Heizungsstörung","binary_sensor"],["burner","Brennerstatus","binary_sensor"],["internalPump","Interne Pumpe","binary_sensor"],["dhwPump","Speicherladepumpe","binary_sensor"],["circulation","Zirkulationspumpe","binary_sensor"],["frost","Frostschutz","binary_sensor"]],
  fault:[["fault","Heizungsstörung","binary_sensor"],["lockout","Feuerungsautomat verriegelt","binary_sensor"],["connection","Optolink-Verbindung","binary_sensor"],["controller","Regelungskennung","sensor"],["lastError","Letzter Fehler","sensor"],...Array.from({length:10},(_,i)=>["error"+(i+1),"Speicherplatz "+(i+1),"sensor"]),["boiler","Kesseltemperatur","sensor"],["flow","Vorlauftemperatur","sensor"],["outside","Außentemperatur","sensor"],["power","Brennerleistung","sensor"]],
  schedule:[]
};
const VITODENS_PROGRAMS={all:"Alle Programme",heating:"Heizung",hotwater:"Warmwasser",circulation:"Zirkulation"};
const VITODENS_DAYS=["Montag","Dienstag","Mittwoch","Donnerstag","Freitag","Samstag","Sonntag"];
const VITODENS_EXTRA_CARDS={
  burner:["vitodens-burner-card","Vitodens Brenner","Animierte Brennerflamme, Leistung und Kesseltemperatur."],
  temperature:["vitodens-temperature-card","Vitodens Temperatur","Temperaturanzeige mit Recorder-Verlauf."],
  schedule:["vitodens-schedule-card","Vitodens Zeitpläne","Interaktives Wochenprogramm für Heizung, Warmwasser und Zirkulation."],
  cycling:["vitodens-cycling-card","Vitodens Taktanalyse","Brennerstarts, Laufzeiten, Modulation und kurze Brennerläufe."],
  consumption:["vitodens-consumption-card","Vitodens Verbrauch","Gas- und Energieverbrauch mit automatischer Preisquelle."],
  fault:["vitodens-fault-card","Vitodens Störungsmonitor","Störungsstatus, Optolink-Verlauf und Fehlerspeicher."],
  status:["vitodens-status-card","Vitodens Anlagenstatus","Verbindung, Betriebszustand, Störungen und Pumpen."]
};

class VitodensExtraCard extends VitodensCockpitPanel {
  static getStubConfig(){return {};}
  static getConfigElement(){
    const editor=document.createElement("vitodens-extra-card-editor");
    editor.kind=this.kind;return editor;
  }
  get kind(){return this.constructor.kind;}
  getCardSize(){return this.kind==="schedule"?12:this.kind==="status"?5:this.kind==="burner"?4:3;}
  getGridOptions(){return {columns:this.kind==="schedule"?12:6,min_columns:this.kind==="schedule"?6:3,rows:"auto",min_rows:2};}

  setConfig(config){
    if(!config||typeof config!=="object")throw new Error("Konfiguration fehlt.");
    const kind=this.kind, overrides={}, metric=config.metric??"outside", program=config.program??"all";
    if(kind==="temperature"&&!Object.hasOwn(VITODENS_TEMPERATURES,metric))throw new Error("Unbekannte Temperaturart.");
    if(kind==="schedule"&&!Object.hasOwn(VITODENS_PROGRAMS,program))throw new Error("Unbekanntes Wochenprogramm.");
    const fields=[...VITODENS_CARD_FIELDS[kind]];
    if(kind==="schedule"&&program!=="all")VITODENS_DAYS.forEach((day,i)=>fields.push(["day_"+i,day,"text"]));
    for(const [key,label,domain] of fields){
      const option=vitodensExtraOption(kind,key);
      const id=config[option];
      if(id===undefined||id===null||id==="")continue;
      if(typeof id!=="string"||!(/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id))||!(Array.isArray(domain)?domain:[domain]).includes(id.split(".")[0]))throw new Error(label+": "+domain+"-Entität erforderlich.");
      overrides[kind==="temperature"?metric:key]=id;
    }
    if(kind==="schedule"&&new Set(Object.values(overrides)).size!==Object.values(overrides).length)throw new Error("Eine Zeitplan-Entität darf nur einem Tag zugeordnet werden.");
    const title=typeof config.title==="string"?config.title.trim():"";
    const next={metric,program,overrides,title};
    if(JSON.stringify(next)===JSON.stringify(this._extraConfig))return;
    if(this._weekSaving||Object.keys(this._schedulePending).length)throw new Error("Bitte warte, bis die Zeitplan-Speicherung beendet ist.");
    this._closeExtraHistory();this._history={};this._last={};this._historyCache.clear();
    this._scheduleDraft={};this._scheduleStatus={};this._weekSelected=null;this._weekCopyTargets=[];this._weekMessage="";this._weekTool="move";
    this._extraConfig=next;this._faultJob=null;
    if(kind==="schedule")this._scheduleType=program==="all"?"heating":program;
    this._render();
  }

  _resolvedId(key){
    const map=this._extraConfig?.overrides;
    return map&&Object.hasOwn(map,key)?map[key]:super._resolvedId(key);
  }
  _scheduleEntity(type,index){
    const c=this._extraConfig;
    if(this.kind!=="schedule"||!c||c.program==="all"||c.program!==type)return super._scheduleEntity(type,index);
    const explicit=c.overrides["day_"+index];
    if(explicit)return explicit;
    const auto=super._scheduleEntity(type,index);
    return auto&&Object.values(c.overrides).includes(auto)?undefined:auto;
  }
  async _weekSaveDay(index,type=this._scheduleType){
    // Leaving the card must not initiate further writes in a multi-day batch.
    if(this.isConnected===false)return false;
    return super._weekSaveDay(index,type);
  }
  _closeExtraHistory(){
    this._activeHistory=null;this._historyRenderQueued=false;
    if(this._historyKeyHandler){document.removeEventListener("keydown",this._historyKeyHandler);this._historyKeyHandler=null;}
    this.shadowRoot?.querySelector(".history-backdrop")?.remove();
  }
  connectedCallback(){
    super.connectedCallback();
    if(this.kind==="schedule"&&!this._extraClock)this._extraClock=setInterval(()=>this._render(),30000);
    this._render();
  }
  disconnectedCallback(){
    super.disconnectedCallback();this._consumptionJob=null;this._cycleJob=null;this._faultJob=null;this._closeExtraHistory();clearInterval(this._extraClock);this._extraClock=null;
  }
  set hass(hass){
    this._hass=hass;
    if(this.kind==="temperature"&&this._extraConfig){
      const key=this._extraConfig.metric, raw=this._state(key,""),v=raw===""?NaN:Number(raw);
      if(Number.isFinite(v)&&this._last[key]!==v){const data=this._history[key]??=[];data.push({value:v,at:Date.now()});if(data.length>180)data.shift();this._last[key]=v;}
    }
    if(this.kind==="schedule")this._weekReconcile();
    this._render();
  }
  get hass(){return this._hass;}

  _burnerMarkup(){
    const connected=this._state("connection",""),burner=this._state("burner",""),fault=this._state("fault","");
    const active=burner==="on"&&connected!=="off";
    const status=connected==="off"?"Verbindung getrennt":active?"Brenner läuft":burner==="off"?"Leerlauf":"Brennerstatus unbekannt";
    const sub=connected==="off"?"Brennerstatus nicht bestätigt":this._state("status",active?"Heizbetrieb":burner==="off"?"Brenner in Bereitschaft":"Nicht verfügbar");
    const boiler=this._number("boiler"),unit=this._escape(this._unit("boiler","°C"));
    const faultLabel=connected==="off"?"Störungsstatus unbekannt":fault==="on"?"Störung erkannt":fault==="off"?"Keine Störung":"Störungsstatus unbekannt";
    return '<div class="shell"><section class="hero'+(active?' burner-active':'')+'"><div><div class="hero-kicker">'+this._icon("fire")+' '+this._escape(this._extraConfig.title||"Brenner")+'</div><h2>'+status+'</h2><p>'+this._escape(sub)+'</p><span class="hero-chip '+(fault==="on"&&connected!=="off"?"fault":"")+'"><i></i>'+faultLabel+'</span></div>'+this._heroFlame(active,connected,burner)+'<div class="hero-reading"><span>Kesseltemperatur</span><strong>'+(connected==="off"?"—":boiler)+'<small> '+unit+'</small></strong><div class="hero-meter"><span style="width:'+(connected==="off"?0:Math.max(0,Math.min(100,Number(this._state("boiler","0"))||0)))+'%"></span></div></div></section></div>';
  }
  _temperatureMarkup(){
    const key=this._extraConfig.metric,[label,icon,color]=VITODENS_TEMPERATURES[key];
    const title=this._extraConfig.title||label;
    // The title is used in both HTML text and a quoted attribute.
    const metric=this._metric(this._escape(title),key,icon,color,"°C");
    return '<div class="temp-card">'+metric+'<p class="extra-caption">Mini-Verlauf seit Öffnen der Karte · Tippen für Recorder-Verlauf</p></div>';
  }
  _statusMarkup(){
    const offline=this._state("connection","")==="off";
    const row=(title,key,fault=false)=>offline&&key!=="connection"?'<div class="control"><span>'+title+'</span><span class="pill neutral"><i></i>Nicht bestätigt</span></div>':this._statusRow(title,key,fault);
    return '<section class="panel status-panel"><h2>'+this._escape(this._extraConfig.title||"Anlagenstatus")+'</h2>'+row("Optolink-Verbindung","connection")+ (offline?'<div class="control"><span>Heizstatus</span><strong>Nicht bestätigt</strong></div>':this._reading("Heizstatus","status"))+row("Störung","fault",true)+row("Brenner","burner")+row("Interne Pumpe","internalPump")+row("Speicherladepumpe","dhwPump")+row("Zirkulationspumpe","circulation")+row("Frostschutz","frost")+'</section>';
  }
  _extraMarkup(){
    if(this.kind==="consumption")return this._consumptionMarkup();
    if(this.kind==="cycling")return this._cycleMarkup();
    if(this.kind==="fault")return this._faultMarkup();
    if(this.kind==="burner")return this._burnerMarkup();
    if(this.kind==="temperature")return this._temperatureMarkup();
    if(this.kind==="status")return this._statusMarkup();
    const label=this._extraConfig.title||(this._extraConfig.program!=="all"?VITODENS_PROGRAMS[this._extraConfig.program]+" · Wochenprogramm":"");
    return (label?'<h2 class="extra-title">'+this._escape(label)+'</h2>':"")+this._scheduleCard();
  }
  _styles(){return super._styles()+`
    :host{height:auto;max-height:none;overflow:visible;display:block;touch-action:pan-y pinch-zoom}
    .page.extra-card{min-height:0;padding:0;background:transparent;container-type:inline-size}
    .extra-card .shell{max-width:none}.extra-card .hero{margin:0;padding:18px;grid-template-columns:minmax(0,1fr) minmax(85px,120px);gap:10px;min-width:0}
    .extra-card .hero h2{font-size:clamp(22px,6cqi,31px);overflow-wrap:anywhere}
    .extra-card .hero-chip{white-space:normal}.extra-card .hero-flame-stage{height:94px}.extra-card .hero-flame-flicker{width:85px;height:85px}.extra-card .hero-flame-outer ha-icon{--mdc-icon-size:85px}.extra-card .hero-flame-core ha-icon{--mdc-icon-size:42px}
    .extra-card .hero-reading{grid-column:1/-1;border-left:0;border-top:1px solid #ffffff33;padding:12px 0 0}.extra-card .hero-reading strong{font-size:clamp(28px,10cqi,44px)}
    .extra-card .temp-card{background:var(--surface);border:1px solid var(--line);border-radius:16px;overflow:hidden;padding:0 0 10px}
    .extra-card .temp-card .metric{display:flex;width:100%;border:0;box-shadow:none;background:var(--surface);min-height:110px}
    .extra-card .metric-value{font-size:clamp(25px,11cqi,40px)}.extra-caption{margin:0 14px;color:var(--muted);font-size:11px;line-height:1.35}
    .extra-card .status-panel{margin:0;padding:16px}.extra-card .status-panel .control{gap:8px;flex-wrap:wrap}
    .extra-card .extra-title{margin:0 0 8px;padding:8px 12px;font-size:16px;color:var(--ink);background:var(--surface);border-radius:12px}
    .extra-card.fixed-program .week-tabs{display:none}
    .extra-card .week-shell .panel{margin:0}.extra-card .week-edit-grid{grid-template-columns:1fr}
    @container(max-width:850px){.extra-card .week-header{align-items:flex-start;flex-direction:column;gap:8px}.extra-card .week-tabs{justify-content:flex-start}.extra-card .week-axis,.extra-card .week-row{grid-template-columns:70px minmax(0,1fr) 86px;gap:7px}.extra-card .week-day{font-size:11px}}
    @container(max-width:520px){.extra-card .week-overview{padding:10px}.extra-card .week-axis,.extra-card .week-row{grid-template-columns:30px minmax(0,1fr) 61px;gap:5px}.extra-card .week-day{padding:4px 0}.extra-card .week-day-long{display:none}.extra-card .week-day-short{display:block}.extra-card .week-row-status{font-size:9px}.extra-card .week-block span{display:none}.extra-card .week-axis>div{font-size:9px}.extra-card .week-footer{flex-direction:column;align-items:stretch}.extra-card .week-tabs{width:100%;flex-wrap:wrap}.extra-card .week-tab{font-size:11px;padding:8px}.extra-card .week-editor-head{flex-wrap:wrap}.extra-card .week-slot{grid-template-columns:16px minmax(0,1fr) minmax(0,1fr) 34px;gap:5px}.extra-card .week-slot input{padding:6px;font-size:13px}.extra-card .week-legend{font-size:10px}}
  `;}
  _render(){
    if(!this._extraConfig||!this._hass||!this.shadowRoot||this.isConnected===false)return;
    if(this._weekDrag||(!this._forceRender&&(this._scrollBusy()||this._activeHistory||this.shadowRoot.activeElement?.matches?.("[data-schedule-input], [data-cons-pref], [data-cons-entity], [data-cons-price], [data-cycle-threshold]")))){this._scrollRenderQueued=true;return;}
    const markup=this._extraMarkup(),cls="page extra-card"+(this._isDark()?" dark":"")+(this.kind==="schedule"&&this._extraConfig.program!=="all"?" fixed-program":"");
    let main=this.shadowRoot.querySelector("main.page");
    this._scrollRenderQueued=false;
    if(main&&main._extraMarkup===markup&&main.className===cls)return;
    if(!main){this.shadowRoot.innerHTML='<style>'+this._styles()+'</style><main class="'+cls+'"></main>';main=this.shadowRoot.querySelector("main.page");}
    main.className=cls;
    if(this.kind==="burner"&&main._extraTitle===this._extraConfig.title)this._updateOverviewMarkup(main,markup);else main.innerHTML=markup;
    main._extraTitle=this._extraConfig.title;
    main._extraMarkup=markup;
    if(this.kind==="consumption")this._bindConsumption();
    if(this.kind==="cycling")this._bindCycling();
    if(this.kind==="fault")this._bindFault();
    if(this.kind==="schedule"){
      this._bindWeek();
      main.querySelectorAll("[data-schedule-input]").forEach(input=>input.addEventListener("blur",()=>{if(this._scrollRenderQueued)setTimeout(()=>this._render(),0);}));
    }
    main.querySelectorAll("[data-history-key]").forEach(item=>item.addEventListener("click",()=>this._openHistory(item.dataset.historyKey,item.dataset.historyTitle,item.dataset.historyColor)));
  }
}

class VitodensBurnerCard extends VitodensExtraCard {static kind="burner";}
class VitodensTemperatureCard extends VitodensExtraCard {static kind="temperature";static getStubConfig(){return {metric:"outside"};}}
class VitodensScheduleCard extends VitodensExtraCard {static kind="schedule";static getStubConfig(){return {program:"all"};}}
class VitodensConsumptionCard extends VitodensExtraCard {static kind="consumption";getCardSize(){return 7;}getGridOptions(){return {columns:12,min_columns:6,rows:"auto",min_rows:4};}}
class VitodensCyclingCard extends VitodensExtraCard {static kind="cycling";getCardSize(){return 9;}getGridOptions(){return {columns:12,min_columns:6,rows:"auto",min_rows:4};}}
class VitodensFaultCard extends VitodensExtraCard {static kind="fault";getCardSize(){return 9;}getGridOptions(){return {columns:12,min_columns:6,rows:"auto",min_rows:4};}}
class VitodensStatusCard extends VitodensExtraCard {static kind="status";}

const vitodensExtraOption=(kind,key)=>kind==="temperature"||kind==="consumption"&&key==="entity"?"entity":kind==="schedule"?key:key.replace(/[A-Z]/g,m=>"_"+m.toLowerCase())+"_entity";
class VitodensExtraEditor extends VitodensThermostatEditor {
  _update(key,value){
    const c=this._config;
    if(key==="metric"&&!Object.hasOwn(VITODENS_TEMPERATURES,value))return;
    if(key==="program"&&!Object.hasOwn(VITODENS_PROGRAMS,value))return;
    if(!["metric","program","title"].includes(key)){
      const f=this._fields.get(key);
      if(!f||value&&!(typeof value==="string"&&/^[a-z0-9_]+\.[a-z0-9_]+$/.test(value)&&(Array.isArray(f.domain)?f.domain:[f.domain]).includes(value.split(".")[0])))return;
    }
    const current=c[key]??(key==="metric"?"outside":key==="program"?"all":"");
    if((value||"")===current)return;
    const next={...c};
    if(value)next[key]=value;else delete next[key];
    // Avoid reusing a manually selected sensor for a different measurement or day.
    if(key==="metric")delete next.entity;
    if(key==="program")for(let i=0;i<7;i++)delete next["day_"+i];
    this._config=next;this._render();
    this.dispatchEvent(new CustomEvent("config-changed",{detail:{config:{...next}},bubbles:true,composed:true}));
  }
  _render(){
    if(!this.kind||!this.shadowRoot)return;
    if(!this._built){
      this.shadowRoot.innerHTML=`
        <style>
          :host{display:block;color:var(--primary-text-color);font-family:inherit}
          *{box-sizing:border-box}.editor{display:grid;gap:14px;padding:4px 0}
          .field{display:grid;gap:6px;min-width:0}label{font-size:13px;font-weight:600}
          select,input{font:inherit;color:var(--primary-text-color);background:var(--card-background-color,var(--primary-background-color,#fff));border:1px solid var(--divider-color,#aaa);border-radius:8px;min-height:44px;width:100%;padding:8px 10px}
          select:focus-visible,input:focus-visible{outline:2px solid var(--primary-color);outline-offset:2px}
          small,.hint{color:var(--secondary-text-color);font-size:12px;line-height:1.45;margin:0}
          small:empty{display:none}section{display:grid;gap:12px;padding:14px;border:1px solid var(--divider-color,#ddd);border-radius:12px}
          [hidden]{display:none!important}h3{margin:0;font-size:15px}ha-entity-picker{display:block;width:100%;min-width:0}
        </style>
        <div class="editor">
          <div class="field"><label for="extra-title">Titel (optional)</label><input id="extra-title" type="text" placeholder="Standardtitel"></div>
          <div id="choice-row" class="field" hidden><label id="choice-label" for="extra-choice"></label><select id="extra-choice"></select></div>
          <p class="hint" id="extra-hint">Ohne manuelle Auswahl werden die passenden Vitodens-Entitäten automatisch gesucht.</p>
          <section id="extra-fields"><h3>Entitäten</h3></section>
        </div>`;
      const root=this.shadowRoot,el=id=>root.getElementById(id);
      this._title=el("extra-title");this._choice=el("extra-choice");this._group=el("extra-fields");this._hint=el("extra-hint");
      this._title.addEventListener("change",()=>this._update("title",this._title.value.trim()));
      const choices=this.kind==="temperature"?Object.entries(VITODENS_TEMPERATURES).map(([v,[label]])=>[v,label]):this.kind==="schedule"?Object.entries(VITODENS_PROGRAMS):[];
      if(choices.length){
        el("choice-row").hidden=false;
        el("choice-label").textContent=this.kind==="temperature"?"Temperaturart":"Wochenprogramm";
        for(const [v,label] of choices){const option=document.createElement("option");option.value=v;option.textContent=label;this._choice.append(option);}
        this._choice.addEventListener("change",()=>this._update(this.kind==="temperature"?"metric":"program",this._choice.value));
      }
      const fields=[...VITODENS_CARD_FIELDS[this.kind]];
      if(this.kind==="schedule")VITODENS_DAYS.forEach((day,i)=>fields.push(["day_"+i,day,"text"]));
      for(const [key,label,domain] of fields)this._makeField(this._group,vitodensExtraOption(this.kind,key),label,domain);
      this._built=true;
    }
    if(this.shadowRoot.activeElement!==this._title&&this._title.value!==(this._config.title||""))this._title.value=this._config.title||"";
    const choice=this.kind==="temperature"?this._config.metric??"outside":this._config.program??"all";
    if(this._choice.value!==choice)this._choice.value=choice;
    this._group.hidden=this.kind==="schedule"&&choice==="all";
    this._hint.textContent=this.kind==="schedule"?"Automatische Zuordnung für alle Programme. Wähle ein einzelnes Programm, um die Tages-Entitäten manuell zuzuordnen. Beim Programmwechsel werden manuelle Tages-Zuordnungen zurückgesetzt.":this.kind==="temperature"?"Die Temperaturart bestimmt die automatische Zuordnung. Beim Wechsel wird eine manuell gewählte Entität zurückgesetzt.":"Ohne manuelle Auswahl werden die passenden Vitodens-Entitäten automatisch gesucht.";
    const lists=new Map();
    for(const [key,field] of this._fields){
      const {control,domain,hint,picker}=field,value=this._config[key]||"";
      hint.textContent=key==="price_entity"?"Optional: €/kWh, ct/kWh, €/MWh oder €/m³. Ohne Auswahl gilt die Preisquelle des Cockpits.":value?"":"Automatisch erkennen";
      if(picker){if(this._hass)control.hass=this._hass;if((control.value||"")!==value)control.value=value;continue;}
      if(!lists.has(domain))lists.set(domain,this._choices(domain));
      const rows=lists.get(domain),missing=value&&!rows.some(([id])=>id===value)?value:"";
      const signature=JSON.stringify([missing,rows]);
      if(field.signature!==signature){
        const option=(id,label)=>{const node=document.createElement("option");node.value=id;node.textContent=label;return node;};
        const options=[option("",key==="price_entity"?"Preisquelle des Cockpits":"Automatisch erkennen")];
        if(missing)options.push(option(missing,missing+" (nicht verfügbar)"));
        for(const [id,name] of rows)options.push(option(id,name===id?id:name+" · "+id));
        control.replaceChildren(...options);field.signature=signature;
      }
      if(control.value!==value)control.value=value;
    }
  }
}

if(!customElements.get("vitodens-extra-card-editor"))customElements.define("vitodens-extra-card-editor",VitodensExtraEditor);
for(const [kind,Card] of Object.entries({burner:VitodensBurnerCard,temperature:VitodensTemperatureCard,schedule:VitodensScheduleCard,status:VitodensStatusCard,consumption:VitodensConsumptionCard,cycling:VitodensCyclingCard,fault:VitodensFaultCard})){
  const [type,name,description]=VITODENS_EXTRA_CARDS[kind];
  if(!customElements.get(type))customElements.define(type,Card);
  if(typeof window!=="undefined"){
    window.customCards=window.customCards||[];
    if(!window.customCards.some(card=>card.type===type))window.customCards.push({type,name,description,preview:false,documentationURL:"https://github.com/mksp1996/vitodens-hacs-dashboard#lovelace-karten"});
  }
}

if (!customElements.get("vitodens-cockpit-panel")) {
  customElements.define("vitodens-cockpit-panel", VitodensCockpitPanel);
}





