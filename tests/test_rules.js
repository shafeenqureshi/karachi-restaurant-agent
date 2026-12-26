// Run: npm install luxon && node tests/test_rules.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const { DateTime, Settings } = require('luxon');
const at = s => { const ms = DateTime.fromISO(s, { zone: 'Asia/Karachi' }).toMillis(); Settings.now = () => ms; };
const run = (file, nodes) => new Function('$', 'DateTime', fs.readFileSync(path.join(__dirname, '../rules', file), 'utf8'))(
  n => ({ first: () => ({ json: [].concat(nodes[n])[0] }), all: () => [].concat(nodes[n] || [{}]).map(json => ({ json })) }), DateTime)[0].json;
let n = 0; const t = (name, f) => { f(); n++; console.log('PASS', name); };
at('2026-12-26T19:00'); // Saturday
const base = { action: 'quote', session_id: 's1', turn_id: 't1', name: 'Test User', email: 'Test@Example.com', address: 'House 1, Street 2', area: 'dha', items: 'M3:2, R1:4' };
const O = (i, orders, drafts) => run('orders.js', { Start: { ...base, ...i }, 'Get Orders': orders, 'Get Drafts': drafts });
t('total = 2x550 + 4x40 + 150', () => { const r = O({}); assert.equal(r.op, 'save_draft'); assert.equal(r.result.total, 1410); assert.equal(r.row.used, false); });
for (const [name, i, re] of [
  ['bad email', { email: 'abc@' }, /email/], ['quantity 0', { items: 'M3:0' }, /whole/], ['quantity 1.5', { items: 'M3:1.5' }, /whole/], ['negative', { items: 'M3:-2' }, /whole/],
  ['21 split over two lines', { items: 'R1:11, R1:10' }, /maximum/], ['unknown item', { items: 'Z9:1' }, /not on the menu/], ['below minimum', { items: 'M3:1' }, /minimum/],
  ['area not served', { area: 'Gulshan' }, /only to/], ['prototype area', { area: 'constructor' }, /only to/]])
  t('order refused: ' + name, () => { const r = O(i); assert.equal(r.op, 'none'); assert.match(r.result.message, re); });
t('exactly 20 and exactly Rs 800 allowed', () => { assert(O({ items: 'R1:20' }).result.ok); });
const d = { id: 1, ...O({}).row };
t('cannot confirm in same turn', () => assert.equal(O({ action: 'confirm' }, [], [d]).op, 'none'));
t('cannot confirm another chat draft', () => assert.equal(O({ action: 'confirm', session_id: 's2', turn_id: 't2' }, [], [d]).op, 'none'));
const saved = O({ action: 'confirm', turn_id: 't2' }, [], [d]);
t('confirm in next turn saves', () => { assert.equal(saved.op, 'save_order'); assert.match(saved.row.order_id, /^ORD-20261226-\w{6}$/); });
t('Nazimabad delivery is Rs 300', () => assert.equal(O({ area: 'nazimabad' }).result.total, 1560));
t('no double confirm', () => assert.equal(O({ action: 'confirm', turn_id: 't3' }, [], [{ ...d, used: true }]).op, 'none'));
const o = saved.row;
t('status needs matching email', () => { assert(O({ action: 'status', order_id: o.order_id }, [o]).result.ok); assert(!O({ action: 'status', order_id: o.order_id, email: 'x@y.com' }, [o]).result.ok); });
const pc = { promo_code: ' karachirestaurant123 ' };
t('promo: 20% off food, not delivery', () => { const r = O(pc); assert.equal(r.result.discount, 252); assert.equal(r.result.total, 1158); assert.equal(r.row.payload.includes('KARACHIRESTAURANT123'), true); });
t('promo: wrong code refused', () => { const r = O({ promo_code: 'KARACHI50' }); assert.equal(r.op, 'none'); assert.match(r.result.message, /not valid/); });
t('promo: no code means no discount', () => assert.equal(O({}).result.discount, 0));
const pd = { id: 5, ...O(pc).row }, ps = O({ action: 'confirm', turn_id: 't2' }, [], [pd]);
t('promo: saved with the order', () => { assert.equal(ps.row.promo_code, 'KARACHIRESTAURANT123'); assert.equal(ps.row.discount, 252); assert.equal(ps.row.total, 1158); });
t('promo: second order with same email refused', () => assert.equal(O(pc, [ps.row]).op, 'none'));
t('promo: another customer can use it', () => assert(O({ ...pc, email: 'new@example.com' }, [ps.row]).result.ok));
t('promo: free again after cancelling', () => assert(O(pc, [{ ...ps.row, status: 'cancelled' }]).result.ok));
t('promo: two open quotes cannot both be used', () => assert.equal(O({ action: 'confirm', turn_id: 't9' }, [ps.row], [pd]).op, 'none'));
t('promo: minimum is checked before discount', () => assert(O({ ...pc, items: 'R1:20' }).result.ok));
for (const [code, price, sep] of [['P2', 1600, 1860], ['P3', 2600, 3000], ['P4', 3700, 4320], ['P5', 5400, 6350]])
  t(`deal ${code} costs Rs ${price}, less than its items`, () => {
    const parts = { P2: 'M1:1,R1:4,K3:2', P3: 'M3:3,B2:1,K3:3', P4: 'M1:1,B2:1,M3:2,R1:8,K3:4', P5: 'M2:1,B3:1,M3:3,R1:10,K3:5' }[code];
    assert.equal(O({ items: code + ':1' }).result.subtotal, price); assert.equal(O({ items: parts }).result.subtotal, sep); });
t('promo does not apply to a deal', () => { const r = O({ ...pc, items: 'P2:1' }); assert.equal(r.op, 'none'); assert.match(r.result.message, /deals/); });
t('promo applies only to the other items', () => { const r = O({ ...pc, items: 'P2:1, D1:2' }); assert.equal(r.result.discount, 140); assert.equal(r.result.total, 1600 + 700 - 140 + 150); });
at('2026-12-26T19:04'); t('cancel at 4 min', () => assert.equal(O({ action: 'cancel', order_id: o.order_id }, [o]).op, 'cancel_order'));
at('2026-12-26T19:06'); t('no cancel at 6 min', () => assert.equal(O({ action: 'cancel', order_id: o.order_id }, [o]).op, 'none'));
at('2026-12-26T22:15'); t('order at 22:15 allowed', () => assert(O({}).result.ok));
at('2026-12-26T22:16'); t('order at 22:16 refused', () => assert(!O({}).result.ok));
at('2026-12-25T13:00'); t('Friday 13:00 refused', () => assert(!O({}).result.ok));
at('2026-12-26T19:00');
const rb = { action: 'book', name: 'Test User', email: 'a@example.com', date: '2026-12-27', start_time: '19:00', party_size: 4 };
const R = (i, rows) => run('reservations.js', { Start: { ...rb, ...i }, 'Get Reservations': rows });
for (const [p, tb] of [[1, 1], [2, 1], [3, 4], [5, 8], [7, 10], [10, 10]]) t(`party ${p} gets table ${tb}`, () => assert.equal(R({ party_size: p }).row.table_no, tb));
for (const [name, i] of [['party 11', { party_size: 11 }], ['party 0', { party_size: 0 }], ['party 2.5', { party_size: 2.5 }], ['yesterday', { date: '2026-12-25' }], ['30 February', { date: '2027-02-30' }],
  ['31 days ahead', { date: '2027-01-26' }], ['earlier today', { date: '2026-12-26', start_time: '18:00' }], ['21:31', { start_time: '21:31' }], ['11:59', { start_time: '11:59' }], ['Friday 13:00', { date: '2027-01-01', start_time: '13:00' }], ['bad email', { email: 'nope' }]])
  t('booking refused: ' + name, () => assert.equal(R(i).op, 'none'));
t('30 days ahead allowed', () => assert(R({ date: '2027-01-25' }).result.ok));
const bk = (table_no, start_time, k = {}) => ({ reservation_id: 'R' + table_no, email: 'z@z.com', date: '2026-12-27', status: 'confirmed', start_time, table_no, ...k });
t('double booking moves to next table', () => assert.equal(R({}, [bk(4, '18:00')]).row.table_no, 5));
t('table free after exactly 90 minutes', () => assert.equal(R({}, [bk(4, '17:30')]).row.table_no, 4));
t('cancelled booking frees table', () => assert.equal(R({}, [bk(4, '19:00', { status: 'cancelled' })]).row.table_no, 4));
t('full: offers other times', () => { const r = R({ party_size: 10 }, [bk(10, '19:00')]); assert.equal(r.op, 'none'); assert.deepEqual(r.result.other_times, ['17:00', '17:30', '20:30']); });
t('reservation cancel rules', () => { const x = bk(4, '19:00'); assert.equal(R({ action: 'cancel', reservation_id: 'R4', email: 'z@z.com' }, [x]).op, 'cancel_reservation'); assert.equal(R({ action: 'cancel', reservation_id: 'R4' }, [x]).op, 'none'); assert.equal(R({ action: 'cancel', reservation_id: 'R4', email: 'z@z.com' }, [{ ...x, date: '2026-12-26', start_time: '20:30' }]).op, 'none'); });
const C = (i, orders) => run('complaints.js', { Start: i, 'Get Orders': orders });
t('complaint: wrong Order ID', () => assert.equal(C({ order_id: 'ORD-1', description: 'Food was cold' }, [o]).op, 'none'));
t('complaint: valid', () => assert.equal(C({ order_id: o.order_id.toLowerCase(), description: 'Food was cold' }, [o]).op, 'save_complaint'));
console.log(n + ' tests passed');
