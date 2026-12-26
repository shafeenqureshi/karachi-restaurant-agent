// Order rules. Prices, limits and hours come from knowledge_base.md.
const MENU = {
  S1:['Chicken corn soup',450], S2:['Vegetable spring rolls (6)',550], S3:['Dahi baray',400], S4:['Fish fingers (8)',950],
  M1:['Chicken karahi (half)',1400], M2:['Mutton karahi (half)',2600], M3:['Chicken biryani (single)',550], M4:['Daal makhani (vegetarian)',700],
  M5:['Grilled chicken with vegetables',1250], M6:['Beef burger with fries',900], M7:['Vegetable Alfredo pasta',1100],
  B1:['Chicken tikka (quarter)',500], B2:['Seekh kebab, beef (4)',900], B3:['Malai boti (8 pieces)',950], R1:['Tandoori roti',40], R2:['Garlic naan',180],
  D1:['Gulab jamun (4)',350], D2:['Kheer',300], D3:['Chocolate brownie',500],
  K1:['Mint margarita',350], K2:['Sweet or salted lassi',300], K3:['Soft drink (345 ml)',150], K4:['Mineral water (500 ml)',80],
  P2:['Deal for 2 (1 chicken karahi, 4 roti, 2 soft drinks)',1600], P3:['Deal for 3 (3 chicken biryani, 1 seekh kebab, 3 soft drinks)',2600],
  P4:['Deal for 4 (1 chicken karahi, 1 seekh kebab, 2 chicken biryani, 8 roti, 4 soft drinks)',3700],
  P5:['Deal for 5 (1 mutton karahi, 1 malai boti, 3 chicken biryani, 10 roti, 5 soft drinks)',5400],
};
const AREAS = { CLIFTON:['Clifton',100,'30 to 40 minutes'], DHA:['DHA',150,'35 to 50 minutes'], SADDAR:['Saddar',200,'40 to 55 minutes'], PECHS:['PECHS',250,'45 to 60 minutes'], NAZIMABAD:['Nazimabad',300,'50 to 65 minutes'] };
const PROMO = { code: 'KARACHIRESTAURANT123', percent: 20 }; // 20% off the food except deals, one order per email
const input = $('Start').first().json;
const orders = $('Get Orders').all().map(i => i.json).filter(r => r.order_id);
const drafts = $('Get Drafts').all().map(i => i.json).filter(r => r.session_id);
const now = DateTime.now().setZone('Asia/Karachi');
const text = v => String(v ?? '').trim();
const reply = (ok, message, extra = {}, op = 'none', row = {}) => [{ json: { op, row, result: { ok, message, ...extra } } }];
const validEmail = e => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(e) && e.length <= 254;
const deliveryClosed = () => {
  const mins = now.hour * 60 + now.minute;
  const open = now.weekday === 5 ? 14 * 60 : 12 * 60;
  return (mins < open || mins > 22 * 60 + 15)
    ? `Delivery orders are closed now. Today's order hours are ${now.weekday === 5 ? '14:00' : '12:00'} to 22:15.` : null;
};
const newId = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do { id = `ORD-${now.toFormat('yyyyLLdd')}-` + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (orders.some(o => o.order_id === id));
  return id;
};
// The code counts as used by any order that was not cancelled.
const promoUsed = email => orders.some(o => o.email === email && o.promo_code === PROMO.code && o.status !== 'cancelled');
const session = text(input.session_id);
const turn = text(input.turn_id);

if (input.action === 'quote') {
  const closed = deliveryClosed();
  if (closed) return reply(false, closed);
  const name = text(input.name), email = text(input.email).toLowerCase(), address = text(input.address);
  if (!session || !turn) return reply(false, 'The chat session is missing.');
  if (name.length < 2 || name.length > 80) return reply(false, 'Ask for the customer name.');
  if (!validEmail(email)) return reply(false, 'That email address is not valid. Ask for a correct one.');
  if (address.length < 8 || address.length > 300) return reply(false, 'Ask for the full delivery address (house, street).');
  const area = AREAS[text(input.area).toUpperCase()];
  if (!area) return reply(false, 'We deliver only to Clifton, DHA, Saddar, PECHS and Nazimabad.');
  // items look like "M3:2, K3:1" (menu code : quantity)
  const wanted = {};
  const parts = text(input.items).split(',').map(p => p.trim()).filter(Boolean);
  if (!parts.length) return reply(false, 'Ask which menu items and quantities the customer wants.');
  for (const part of parts) {
    const m = part.match(/^([A-Za-z]\d)\s*:\s*(\S+)$/);
    if (!m) return reply(false, `Could not read "${part}". Use menu code:quantity, for example M3:2.`);
    const code = m[1].toUpperCase();
    if (!Object.hasOwn(MENU, code)) return reply(false, `${code} is not on the menu.`);
    if (!/^\d+$/.test(m[2]) || Number(m[2]) < 1) return reply(false, `The quantity for ${MENU[code][0]} must be a whole number of 1 or more.`);
    wanted[code] = (wanted[code] || 0) + Number(m[2]);
  }
  for (const c of Object.keys(wanted)) if (wanted[c] > 20) return reply(false, `The maximum is 20 of any one item (${MENU[c][0]}). Larger orders must be arranged with the manager.`);
  const lines = Object.entries(wanted).map(([c, q]) => ({ code: c, item: MENU[c][0], quantity: q, unit_price: MENU[c][1], line_total: q * MENU[c][1] }));
  const subtotal = lines.reduce((s, l) => s + l.line_total, 0);
  if (subtotal < 800) return reply(false, `The minimum order is Rs 800 before delivery. These items come to Rs ${subtotal}.`, { subtotal });
  const promo = text(input.promo_code).toUpperCase();
  if (promo && promo !== PROMO.code) return reply(false, 'That promo code is not valid. Ask the customer to check it, or offer to continue without it.');
  if (promo && promoUsed(email)) return reply(false, 'This email has already used the promo code. It works for one order only. Offer to continue without it.');
  // Deals (codes starting with P) are already reduced, so the promo code does not apply to them.
  const promoBase = lines.filter(l => !l.code.startsWith('P')).reduce((s, l) => s + l.line_total, 0);
  if (promo && !promoBase) return reply(false, 'The promo code does not work on deals, because they are already reduced. Offer to continue without it. The code stays unused.');
  const discount = promo ? Math.round(promoBase * PROMO.percent / 100) : 0;
  const total = subtotal - discount + area[1];
  const payload = { name, email, address: `${address}, ${area[0]}`, items: lines.map(l => `${l.quantity} x ${l.item} [${l.code}]`).join('; '),
    quantity: lines.reduce((s, l) => s + l.quantity, 0), subtotal, promo_code: promo, discount, delivery_fee: area[1], total, eta: area[2] };
  return reply(true, 'NOT PLACED YET. Show the items, any discount, delivery fee, total, address and email, then ask the customer to confirm.',
    { lines, ...payload, payment: 'cash on delivery' }, 'save_draft', { session_id: session, turn_id: turn, payload: JSON.stringify(payload), used: false, created_at: now.toISO() });
}

if (input.action === 'confirm') {
  const draft = drafts.filter(d => d.session_id === session).sort((a, b) => b.id - a.id)[0];
  if (!draft || draft.used) return reply(false, 'There is no order waiting for confirmation in this chat. Prepare the order first.');
  // The customer must confirm in a later message, never in the same turn as the quote.
  if (!turn || draft.turn_id === turn) return reply(false, 'The customer has not confirmed yet. Show the total and wait for their next message.');
  if (now.diff(DateTime.fromISO(draft.created_at), 'minutes').minutes > 30) return reply(false, 'That quote is more than 30 minutes old. Prepare the order again.');
  const closed = deliveryClosed();
  if (closed) return reply(false, closed);
  const p = JSON.parse(draft.payload);
  if (p.promo_code && promoUsed(p.email)) return reply(false, 'The promo code was used on another order since this quote. Prepare the order again without it.');
  const order_id = newId();
  return reply(true, 'Order placed.', { saved_id: order_id, order_id, items: p.items, total: p.total, estimated_time: p.eta, payment: 'cash on delivery', cancel_note: 'Can be cancelled within 5 minutes.' },
    'save_order', { draft_id: draft.id, order_id, name: p.name, email: p.email, address: p.address, items: p.items, quantity: p.quantity, promo_code: p.promo_code || '', discount: p.discount || 0, total: p.total, status: 'confirmed', created_at: now.toISO() });
}

if (input.action === 'status' || input.action === 'cancel') {
  const id = text(input.order_id).toUpperCase(), email = text(input.email).toLowerCase();
  const o = orders.find(r => r.order_id === id && r.email === email);
  // Same answer for a wrong ID and a wrong email, so nothing leaks about other customers.
  if (!o) return reply(false, 'No order matches that Order ID and email together.');
  if (input.action === 'status') return reply(true, 'Order found.', { order_id: o.order_id, status: o.status, items: o.items, total: o.total });
  if (o.status === 'cancelled') return reply(false, 'That order is already cancelled.');
  if (now.diff(DateTime.fromISO(o.created_at), 'minutes').minutes > 5) return reply(false, 'Orders can be cancelled only within 5 minutes of confirmation. Suggest contacting the manager.');
  return reply(true, 'Order cancelled.', { order_id: o.order_id, status: 'cancelled' }, 'cancel_order', { order_id: o.order_id });
}
return reply(false, 'Unknown action.');
