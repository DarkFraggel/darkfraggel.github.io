const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

let Card;
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '..', 'tibber-price-card.js'), 'utf8'),
  {
    HTMLElement: class {},
    customElements: { define: (_name, card) => { Card = card; } },
    window: {},
  },
);

function makeCard(now, ranks, overrides = {}) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  const timestamp = Math.floor(now.getTime() / 3600000) * 3600;
  const encoded = `r${ranks.map(rank => String(rank).padStart(2, '0')).join('')}`;
  const card = new Card();
  card.setConfig({});
  card._hass = {
    states: {
      'input_boolean.goodwe_prisoptimering': { state: 'on' },
      'automation.goodwe_prisoptimering': { state: 'on' },
      'input_text.goodwe_prisplan': { state: `${timestamp}|middle|1|0|1|0|${date}|${encoded}` },
      ...overrides,
    },
  };
  return card;
}

test('marks only cheap charging windows before the first expensive hour and expensive discharge priorities', () => {
  const now = new Date(2026, 11, 24, 14, 15);
  const ranks = Array.from({ length: 24 }, (_, i) => i + 1);
  const plan = makeCard(now, ranks)._batteryPlan(now);
  assert.equal(plan.message, null);
  assert.equal(plan.bands.filter(band => band.type === 'charge').length, 6);
  assert.equal(plan.bands.filter(band => band.type === 'discharge').length, 6);
  assert.ok(plan.bands.every(band => band.start.getDate() === 24));

  const reordered = [24, ...Array.from({ length: 23 }, (_, i) => i + 1)];
  assert.equal(makeCard(now, reordered)._batteryPlan(now).bands.filter(band => band.type === 'charge').length, 0);
});

test('does not display actionable-looking bands when switched off, reserved, stale, or invalid', () => {
  const now = new Date(2026, 11, 24, 14, 15);
  const ranks = Array.from({ length: 24 }, (_, i) => i + 1);
  const disabled = makeCard(now, ranks, { 'input_boolean.goodwe_prisoptimering': { state: 'off' } });
  assert.equal(disabled._batteryPlan(now).bands.length, 0);
  const paused = makeCard(now, ranks, { 'automation.goodwe_prisoptimering': { state: 'off' } });
  assert.equal(paused._batteryPlan(now).bands.length, 0);
  const reserved = makeCard(now, ranks);
  reserved._hass.states['input_text.goodwe_prisplan'].state =
    reserved._hass.states['input_text.goodwe_prisplan'].state.replace('|1|0|2026-', '|1|1|2026-');
  assert.match(reserved._batteryPlan(now).message, /reserveras/);
  assert.equal(reserved._batteryPlan(now).bands.length, 0);
  assert.equal(makeCard(now, ranks)._batteryPlan(new Date(now.getTime() + 3600000)).bands.length, 0);
  ranks[0] = ranks[1];
  assert.equal(makeCard(now, ranks)._batteryPlan(now).bands.length, 0);
});

test('handles 23- and 25-hour days without extending bands into tomorrow', () => {
  for (const [month, day, expected] of [[2, 29, 23], [9, 25, 25]]) {
    const now = new Date(2026, month, day, 14, 15);
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    assert.equal((end - start) / 3600000, expected);
    const plan = makeCard(now, Array.from({ length: expected }, (_, i) => i + 1))._batteryPlan(now);
    assert.equal(plan.message, null);
    assert.ok(plan.bands.every(band => band.start >= start && band.start < end));
  }
});

test('draws battery shading behind the graph without covering tomorrow', () => {
  const now = new Date(2026, 11, 24, 14, 15);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 2);
  const card = makeCard(now, Array.from({ length: 24 }, (_, i) => i + 1));
  const plan = card._batteryPlan(now);
  const box = { innerHTML: '' };
  card.shadowRoot = { querySelector: () => box };
  card.mode = 'two';
  card._renderChart([{ time: start, price: 100 }, { time: now, price: 200 }], start, end, now, 150, plan.bands);
  assert.equal((box.innerHTML.match(/data-battery-band="charge"/g) || []).length, 6);
  assert.equal((box.innerHTML.match(/data-battery-band="discharge"/g) || []).length, 6);
  assert.ok(box.innerHTML.indexOf('data-battery-band=') < box.innerHTML.indexOf('class="line-low"'));
  assert.doesNotMatch(box.innerHTML, /NaN|Infinity/);
});
