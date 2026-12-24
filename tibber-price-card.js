class TibberPriceCard extends HTMLElement {
  setConfig(config) {
    this.config = {
      type: 'custom:tibber-price-card',
      refresh_minutes: 15,
      today_entity: 'input_text.tibber_idag_kompakt',
      tomorrow_entity: 'input_text.tibber_imorgon_kompakt',
      current_entity: 'sensor.electricity_price_bastorp_255',
      battery_plan_entity: 'input_text.goodwe_prisplan',
      battery_optimizer_entity: 'input_boolean.goodwe_prisoptimering',
      battery_automation_entity: 'automation.goodwe_prisoptimering',
      ...config,
    };
    this.mode = 'two';
    this._modeChosen = false;
  }

  set hass(hass) {
    const batteryEntities = [
      this.config.battery_plan_entity,
      this.config.battery_optimizer_entity,
      this.config.battery_automation_entity,
    ];
    const batteryPlanChanged = batteryEntities.some(
      id => this._hass?.states[id]?.state !== hass.states[id]?.state
    );
    this._hass = hass;
    if (!this.shadowRoot) this._renderShell();
    if (batteryPlanChanged && this._rows) this._render();
    if (!this._loading && (!this._rows || Date.now() - (this._lastFetch || 0) > (this.config.refresh_minutes || 15) * 60000)) {
      this._fetchPrices();
    }
  }

  connectedCallback() {
    this._timer = setInterval(() => this._fetchPrices(true), (this.config.refresh_minutes || 15) * 60000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
  }

  _renderShell() {
    this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; --card-bg:#111c2e; --panel-bg:#171f31; --text:#f4f6fa; --muted:#9ca8ba; }
        .card { height:240px; border-radius:18px; background:var(--card-bg); color:var(--text); overflow:hidden; padding:6px 8px; box-sizing:border-box; font-family:system-ui,-apple-system,"Segoe UI",sans-serif; }
        .ring { width:72px; height:72px; margin:0 auto 2px; position:relative; }
        .ring svg { width:100%; height:100%; transform:rotate(-90deg); }
        .ring-track { fill:none; stroke:#26354a; stroke-width:15; }
        .ring-progress { fill:none; stroke:#ef7b32; stroke-width:15; stroke-linecap:round; filter:drop-shadow(0 4px 9px #ef7b3270); transition:stroke-dashoffset .4s; }
        .ring-content { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; }
        .current { font-size:17px; line-height:1; font-weight:760; letter-spacing:-.5px; }
        .current small { font-size:10px; margin-left:3px; letter-spacing:0; font-weight:600; }
        .interval { margin-top:3px; color:#aeb7c4; font-size:9px; }
        .average { position:absolute; left:84px; top:20px; font-size:16px; line-height:1.1; font-weight:650; }
        .taxnote { position:absolute; left:84px; top:44px; color:#9da7b6; font-size:8px; line-height:1.2; white-space:nowrap; }
        .chart-wrap { height:204px; width:100%; position:relative; }
        .chart-wrap svg { width:100%; height:100%; display:block; }
        .legend { height:24px; display:flex; align-items:center; justify-content:center; gap:6px; color:#bac4d1; font-size:10px; white-space:nowrap; }
        .legend-item { display:inline-flex; align-items:center; gap:4px; }
        .legend-swatch { width:9px; height:9px; border-radius:2px; flex:none; }
        .legend-note { color:#9ca8ba; }
        .axis { fill:#bac4d1; font-size:20px; font-weight:600; }
        .grid { stroke:#27384e; stroke-width:1; }
        .divider { stroke:#65748a; stroke-width:1.5; stroke-dasharray:2 2; }
        .area-high { fill:url(#highGradient); }
        .area-low { fill:url(#lowGradient); }
        .line-high { fill:none; stroke:#ef9a61; stroke-width:3; }
        .line-low { fill:none; stroke:#28c9be; stroke-width:3; }
        .now-line { stroke:#8090a5; stroke-width:2; }
        .now-dot-outer { fill:#ef9a61; stroke:#8f5a3d; stroke-width:7; }
        .now-dot-inner { fill:#222a38; }
        .day-label { fill:#d0d6df; font-size:20px; font-weight:600; text-anchor:middle; }
        .status { position:absolute; right:20px; top:18px; color:#718096; font-size:12px; }
        @media (max-width:900px) { .card{height:240px;padding:6px 8px}.chart-wrap{height:204px}.axis{font-size:20px}.day-label{font-size:20px} }
      </style>
      <div class="card">
        <div class="chart-wrap"></div>
        <div class="legend"></div>
      </div>`;
  }

  async _fetchPrices(force = false) {
    if (this._loading || (!force && Date.now() - (this._lastFetch || 0) < 5000)) return;
    this._loading = true;
    try {
      const now = new Date();
      const end = new Date(now);
      end.setHours(0, 0, 0, 0);
      end.setDate(end.getDate() + 3);
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const localIso = d => {
        const off = -d.getTimezoneOffset();
        const sign = off >= 0 ? '+' : '-';
        const pad = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(Math.abs(off)/60))}:${pad(Math.abs(off)%60)}`;
      };
      const result = await this._hass.callWS({
        type: 'call_service',
        domain: 'tibber',
        service: 'get_prices',
        service_data: { start: localIso(start), end: localIso(end) },
        return_response: true,
      });
      const homeName = this._hass.states[this.config.current_entity]?.attributes?.app_nickname;
      const data = result?.response?.prices;
      let rows = homeName && data?.[homeName] ? data[homeName] : (data ? Object.values(data)[0] : null);
      if (!rows?.length) throw new Error('Inga Tibber-priser kunde hämtas');
      this._rows = rows
        .filter(p => p.price !== null && p.price !== '' && Number.isFinite(Number(p.price)))
        .map(p => ({ time: new Date(p.start_time), price: Number(p.price) * 100 }))
        .filter(p => Number.isFinite(p.time.getTime()));
      if (!this._rows.length) throw new Error('Inga giltiga Tibber-priser kunde hämtas');
      this._lastFetch = Date.now();
      this._applyAvailableDefault();
      this._render();
    } catch (error) {
      this._rows = this._rowsFromHelpers();
      if (this._rows.length) {
        this._applyAvailableDefault();
        this._render();
      }
      else {
        const status = this.shadowRoot.querySelector('.status');
        if (status) status.textContent = 'Priser ej tillgängliga';
      }
    } finally {
      this._loading = false;
    }
  }

  _applyAvailableDefault() {
    if (this._modeChosen) return;
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    const hasTomorrow = (this._rows || []).some(p => p.time >= tomorrow);
    this.mode = hasTomorrow ? 'two' : 'today';
  }

  _rowsFromHelpers() {
    if (!this._hass) return [];
    const today = this._hass.states[this.config.today_entity]?.state || '';
    const tomorrow = this._hass.states[this.config.tomorrow_entity]?.state || '';
    const parse = (line, dayOffset) => line.split('|').filter(Boolean).map(entry => {
      const match = entry.match(/^(\d{1,2}):(.*)$/);
      if (!match) return null;
      const date = new Date();
      date.setDate(date.getDate() + dayOffset);
      date.setHours(Number(match[1]), 0, 0, 0);
      return { time: date, price: Number(match[2]) * 100 };
    }).filter(p => p && Number.isFinite(p.price));
    return [...parse(today, 0), ...parse(tomorrow, 1)];
  }

  _batteryPlan(now) {
    const states = this._hass.states;
    if (states[this.config.battery_optimizer_entity]?.state !== 'on'
        || states[this.config.battery_automation_entity]?.state !== 'on') {
      return { bands: [], message: 'Prisoptimering av eller otillgänglig' };
    }

    const fields = (states[this.config.battery_plan_entity]?.state || '').split('|');
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const day = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    const hours = (end - start) / 3600000;
    const timestamp = Number(fields[0]) * 1000;
    const encoded = fields[7] || '';
    const age = now.getTime() - timestamp;
    if (fields.length !== 8 || fields[6] !== day || !Number.isFinite(timestamp)
        || age < 0 || age >= 3600000 || ![23, 24, 25].includes(hours)
        || !new RegExp(`^r\\d{${hours * 2}}$`).test(encoded)
        || !['0', '1'].includes(fields[5])) {
      return { bands: [], message: 'Batteriplan saknas eller är för gammal' };
    }
    const ranks = encoded.slice(1).match(/\d{2}/g).map(Number);
    if (new Set(ranks).size !== hours || ranks.some(rank => rank < 1 || rank > hours)) {
      return { bands: [], message: 'Batteriplan saknas eller är för gammal' };
    }
    if (fields[5] === '1') {
      return { bands: [], message: 'Batteriet reserveras för i morgon' };
    }

    const quartile = Math.floor(hours / 4);
    const firstExpensive = ranks.findIndex(rank => rank > hours - quartile);
    const bands = [];
    for (let i = 0; i < ranks.length; i++) {
      let type;
      if (ranks[i] <= quartile && i < firstExpensive) type = 'charge';
      else if (ranks[i] > hours - quartile) type = 'discharge';
      if (type) bands.push({ start: new Date(start.getTime() + i * 3600000), type });
    }
    return { bands, message: null };
  }

  _render() {
    if (!this._hass || !this.shadowRoot) return;
    const now = new Date();
    const todayStart = new Date(now); todayStart.setHours(0,0,0,0);
    const tomorrowStart = new Date(todayStart); tomorrowStart.setDate(tomorrowStart.getDate() + 1);
    const endStart = new Date(todayStart); endStart.setDate(endStart.getDate() + (this.mode === 'tomorrow' ? 2 : this.mode === 'two' ? 2 : 1));

    let rows = this._rows || this._rowsFromHelpers();
    let start = todayStart;
    let end = tomorrowStart;
    if (this.mode === 'tomorrow') { start = tomorrowStart; end = new Date(tomorrowStart); end.setDate(end.getDate()+1); }
    if (this.mode === 'two') { start = todayStart; end = new Date(tomorrowStart); end.setDate(end.getDate()+1); }
    rows = rows.filter(p => p.time >= start && p.time < end);

    if (!rows.length) return;

    const currentState = this._hass.states[this.config.current_entity];
    let currentPrice = currentState ? Number(currentState.state) * 100 : null;
    const currentRow = rows.find(p => p.time <= now && p.time.getTime() + 15*60000 > now.time || p.time <= now && p.time.getTime() + 60*60000 > now.time);
    if (!Number.isFinite(currentPrice)) currentPrice = currentRow?.price ?? rows[0].price;

    const quarter = new Date(now);
    quarter.setSeconds(0,0);
    quarter.setMinutes(Math.floor(quarter.getMinutes()/15)*15);
    const endQuarter = new Date(quarter); endQuarter.setMinutes(endQuarter.getMinutes()+15);
    const hhmm = d => d.toLocaleTimeString('sv-SE',{hour:'2-digit',minute:'2-digit',hour12:false});

    const prices = rows.map(r => r.price);
    const average = prices.reduce((a,b)=>a+b,0)/prices.length;
    const min = Math.min(...prices);
    const max = Math.max(...prices);

    const batteryPlan = this._batteryPlan(now);
    const legend = this.shadowRoot.querySelector('.legend');
    legend.innerHTML = batteryPlan.message
      ? `<span class="legend-note">${batteryPlan.message}</span>`
      : '<span class="legend-item"><span class="legend-swatch" style="background:#5b9df5"></span>Laddfönster</span><span class="legend-item"><span class="legend-swatch" style="background:#43cf81"></span>Urladdningsprioritet</span><span class="legend-note">Idag · ej faktisk drift</span>';
    this._renderChart(rows, start, end, now, average, batteryPlan.bands);
  }

  _renderChart(rows, start, end, now, average, batteryBands = []) {
    const box = this.shadowRoot.querySelector('.chart-wrap');
    const width = 900, height = 340;
    const left = 82, right = 20, top = 28, bottom = 40;
    const plotW = width-left-right, plotH = height-top-bottom;
    const allPrices = rows.map(r=>r.price);
    const overallMin = Math.min(...allPrices);
    const overallMax = Math.max(...allPrices);
    const minValue = Math.min(0, overallMin);
    const maxValue = Math.max(0, overallMax);
    const range = Math.max(maxValue - minValue, 4);
    const rawStep = range * 1.1 / 5;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const step = Math.max(1, [1, 2, 2.5, 5, 10].find(n => n * magnitude >= rawStep) * magnitude);
    const low = Math.floor((minValue < 0 ? minValue - range * 0.05 : 0) / step) * step;
    const high = maxValue > 0
      ? Math.ceil((maxValue + range * 0.05) / step) * step
      : minValue < 0 ? 0 : step * 4;

    const x = t => left + ((t-start)/(end-start))*plotW;
    const y = v => top + (high-v)/(high-low)*plotH;
    const bandRects = batteryBands.map(band => {
      const from = Math.max(start.getTime(), band.start.getTime());
      const to = Math.min(end.getTime(), band.start.getTime() + 3600000);
      if (to <= from) return '';
      const color = band.type === 'charge' ? '#5b9df5' : '#43cf81';
      return `<rect data-battery-band="${band.type}" x="${x(from)}" y="${top}" width="${x(to) - x(from)}" height="${plotH}" fill="${color}" fill-opacity=".19"/>`;
    }).join('');

    const createPath = values => values.map((r,i) => {
      const px = x(r.time), py = y(r.price);
      return `${i?'L':'M'}${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(' ');

    const line = createPath(rows);
    const baseline = y(low);
    const area = `${line} L${x(rows.at(-1).time).toFixed(1)},${baseline.toFixed(1)} L${x(rows[0].time).toFixed(1)},${baseline.toFixed(1)} Z`;

    const stepTicks = [];
    const tickCount = Math.round((high - low) / step);
    for (let i = 0; i <= tickCount; i++) stepTicks.push(Number((low + i * step).toFixed(2)));
    const grid = stepTicks.map(v=>`<line class="grid" x1="${left}" y1="${y(v)}" x2="${width-right}" y2="${y(v)}"/><text class="axis" x="${left-12}" y="${y(v)+7}" text-anchor="end">${v}</text>`).join('');

    const hourTicks=[];
    for(let d=new Date(start); d<end; d=new Date(d.getTime()+4*3600*1000)) {
      const h=d.getHours();
      if(h%4===0) hourTicks.push(new Date(d));
    }
    const ticks = hourTicks.map((d,i)=>{
      const px=x(d);
      const label=String(d.getHours()).padStart(2,'0');
      return `<line class="grid" x1="${px}" y1="${top}" x2="${px}" y2="${height-bottom}"/><text class="axis" x="${px}" y="${height-10}" text-anchor="middle">${label}</text>`;
    }).join('');

    let labels='';
    if(end-start>22*3600*1000){
      const todayLabelX=x(new Date(start.getTime()+12*3600*1000));
      const tomorrow=new Date(start); tomorrow.setDate(tomorrow.getDate()+1);
      const tomorrowLabelX=x(new Date(tomorrow.getTime()+12*3600*1000));
      labels=`<text class="day-label" x="${todayLabelX}" y="${top-8}">Idag</text><text class="day-label" x="${tomorrowLabelX}" y="${top-8}">Imorgon</text>`;
    } else {
      const label=this.mode==='tomorrow'?'Imorgon':'Idag';
      labels=`<text class="day-label" x="${left+(plotW/2)}" y="${top-8}">${label}</text>`;
    }

    const nowVisible=now>=start&&now<end;
    const nowX=x(now);
    const nowRow=rows.find(r=>r.time<=now&&r.time.getTime()+15*60000>now)||rows[0];
    const marker=nowVisible?`<line class="now-line" x1="${nowX}" y1="${top}" x2="${nowX}" y2="${height-bottom}"/><circle class="now-dot-outer" cx="${nowX}" cy="${y(nowRow.price)}" r="12"/><circle class="now-dot-inner" cx="${nowX}" cy="${y(nowRow.price)}" r="5"/>`:'';

    box.innerHTML=`<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
      <defs>
        <linearGradient id="highGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ef7b32" stop-opacity=".58"/><stop offset="1" stop-color="#ef7b32" stop-opacity=".05"/></linearGradient>
        <linearGradient id="lowGradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#20bdb3" stop-opacity=".55"/><stop offset="1" stop-color="#20bdb3" stop-opacity=".08"/></linearGradient>
      </defs>
      ${labels}${bandRects}${grid}${ticks}<path class="area-high" d="${area}"/><path class="area-low" d="${area}"/><path class="line-high" d="${line}"/><path class="line-low" d="${line}"/>${marker}
    </svg>`;
  }

  getCardSize() { return 3; }
}
customElements.define('tibber-price-card', TibberPriceCard);
window.customCards = window.customCards || [];
window.customCards.push({ type:'tibber-price-card', name:'Tibber elpriser', description:'Elprisgraf i dag, i morgon och två dagar' });
