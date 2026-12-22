class TibberPriceCard extends HTMLElement {
  setConfig(config) {
    this.config = {
      type: 'custom:tibber-price-card',
      refresh_minutes: 15,
      today_entity: 'input_text.tibber_idag_kompakt',
      tomorrow_entity: 'input_text.tibber_imorgon_kompakt',
      current_entity: 'sensor.electricity_price_bastorp_255',
      ...config,
    };
    this.mode = this.config.default_mode || 'today';
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot) this._renderShell();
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
        .card { height:220px; border-radius:18px; background:var(--card-bg); color:var(--text); overflow:hidden; padding:6px 8px; box-sizing:border-box; font-family:system-ui,-apple-system,"Segoe UI",sans-serif; }
        .top { height:78px; text-align:center; position:relative; }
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
        .chart-wrap { height:96px; width:100%; position:relative; }
        .chart-wrap svg { width:100%; height:100%; display:block; }
        .axis { fill:#8f99a8; font-size:10px; }
        .grid { stroke:#27384e; stroke-width:1; }
        .divider { stroke:#65748a; stroke-width:1.5; stroke-dasharray:2 2; }
        .area-high { fill:url(#highGradient); }
        .area-low { fill:url(#lowGradient); }
        .line-high { fill:none; stroke:#ef9a61; stroke-width:3; }
        .line-low { fill:none; stroke:#28c9be; stroke-width:3; }
        .now-line { stroke:#8090a5; stroke-width:2; }
        .now-dot-outer { fill:#ef9a61; stroke:#8f5a3d; stroke-width:7; }
        .now-dot-inner { fill:#222a38; }
        .day-label { fill:#afb8c5; font-size:11px; font-weight:500; text-anchor:middle; }
        .tabs { height:32px; margin-top:4px; display:grid; grid-template-columns:1fr 1fr 1fr; border-radius:16px; background:#5a606f; overflow:hidden; }
        .tab { appearance:none; border:0; background:transparent; color:#dfe4ec; font-size:11px; line-height:1; font-weight:720; white-space:nowrap; cursor:pointer; }
        .tab.active { background:#1d2638; color:#fff; margin:2px; border-radius:14px; box-shadow:0 1px 5px #0005; }
        .status { position:absolute; right:20px; top:18px; color:#718096; font-size:12px; }
        @media (max-width:900px) { .card{height:220px;padding:6px 8px}.top{height:78px}.ring{width:72px;height:72px}.current{font-size:17px}.interval{font-size:9px}.average{font-size:16px}.taxnote{font-size:8px}.chart-wrap{height:96px}.tab{font-size:11px} }
      </style>
      <div class="card">
        <div class="top">
          <div class="status"></div>
          <div class="ring">
            <svg viewBox="0 0 282 282"><circle class="ring-track" cx="141" cy="141" r="126"></circle><circle class="ring-progress" cx="141" cy="141" r="126"></circle></svg>
            <div class="ring-content"><div class="current">— <small>öre</small></div><div class="interval">—</div></div>
          </div>
          <div class="average">Snittpris: — öre</div>
          <div class="taxnote">Inklusive skatter, påslag och nätavgifter</div>
        </div>
        <div class="chart-wrap"></div>
        <div class="tabs">
          <button class="tab active" data-mode="today">I dag</button>
          <button class="tab" data-mode="tomorrow">I morgon</button>
          <button class="tab" data-mode="two">2 dagar</button>
        </div>
      </div>`;

    this.shadowRoot.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
      this.mode = button.dataset.mode;
      this.shadowRoot.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === button));
      this._render();
    }));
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
      this._rows = rows.map(p => ({ time: new Date(p.start_time), price: Number(p.price) * 100 }));
      this._lastFetch = Date.now();
      this._render();
    } catch (error) {
      this._rows = this._rowsFromHelpers();
      if (this._rows.length) this._render();
      else {
        const status = this.shadowRoot.querySelector('.status');
        if (status) status.textContent = 'Priser ej tillgängliga';
      }
    } finally {
      this._loading = false;
    }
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
    }).filter(Boolean);
    return [...parse(today, 0), ...parse(tomorrow, 1)];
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

    const ringProgress = this.shadowRoot.querySelector('.ring-progress');
    const circumference = 2*Math.PI*126;
    ringProgress.style.strokeDasharray = `${circumference}`;
    const progress = max === min ? 0.5 : Math.max(.05, Math.min(1,(currentPrice-min)/(max-min)));
    ringProgress.style.strokeDashoffset = `${circumference*(1-progress*.92)}`;

    this.shadowRoot.querySelector('.current').innerHTML = `${Math.round(currentPrice)} <small>öre</small>`;
    this.shadowRoot.querySelector('.interval').textContent = `${hhmm(quarter)} – ${hhmm(endQuarter)}`;
    this.shadowRoot.querySelector('.average').textContent = `Snittpris: ${Math.round(average)} öre`;

    this._renderChart(rows, start, end, now, average);
  }

  _renderChart(rows, start, end, now, average) {
    const box = this.shadowRoot.querySelector('.chart-wrap');
    const width = 900, height = 340;
    const left = 58, right = 20, top = 28, bottom = 40;
    const plotW = width-left-right, plotH = height-top-bottom;
    const allPrices = rows.map(r=>r.price);
    const overallMin = Math.min(...allPrices);
    const overallMax = Math.max(...allPrices);
    const low = Math.floor((Math.min(100,overallMin)-50)/50)*50;
    const high = Math.ceil((Math.max(500,overallMax)+50)/50)*50;

    const x = t => left + ((t-start)/(end-start))*plotW;
    const y = v => top + (high-v)/(high-low)*plotH;

    const createPath = values => values.map((r,i) => {
      const px = x(r.time), py = y(r.price);
      return `${i?'L':'M'}${px.toFixed(1)},${py.toFixed(1)}`;
    }).join(' ');

    const line = createPath(rows);
    const baseline = y(low);
    const area = `${line} L${x(rows.at(-1).time).toFixed(1)},${baseline.toFixed(1)} L${x(rows[0].time).toFixed(1)},${baseline.toFixed(1)} Z`;

    const stepTicks = [];
    for(let v=low; v<=high; v+=100) stepTicks.push(v);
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
      ${labels}${grid}${ticks}<path class="area-high" d="${area}"/><path class="area-low" d="${area}"/><path class="line-high" d="${line}"/><path class="line-low" d="${line}"/>${marker}
    </svg>`;
  }

  getCardSize() { return 3; }
}
customElements.define('tibber-price-card', TibberPriceCard);
window.customCards = window.customCards || [];
window.customCards.push({ type:'tibber-price-card', name:'Tibber elpriser', description:'Elprisgraf i dag, i morgon och två dagar' });
