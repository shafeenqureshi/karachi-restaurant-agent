// Complaint rules: the Order ID must exist before anything is saved.
const input = $('Start').first().json;
const orders = $('Get Orders').all().map(i => i.json).filter(r => r.order_id);
const now = DateTime.now().setZone('Asia/Karachi');
const text = v => String(v ?? '').trim();
const reply = (ok, message, extra = {}, op = 'none', row = {}) => [{ json: { op, row, result: { ok, message, ...extra } } }];
const id = text(input.order_id).toUpperCase(), description = text(input.description);
const order = orders.find(o => o.order_id === id);
if (!order) return reply(false, 'That Order ID does not exist. Ask the customer to check it. No complaint was recorded.');
if (description.length < 5) return reply(false, 'Ask the customer what went wrong.');
if (description.length > 1000) return reply(false, 'Ask for a shorter description (up to 1000 characters).');
const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const complaint_id = `CMP-${now.toFormat('yyyyLLdd')}-` + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
const late = now.diff(DateTime.fromISO(order.created_at), 'hours').hours > 24;
return reply(true, 'Complaint recorded. A manager reviews it within 2 working days. Do not promise a refund, discount or free item.',
  { saved_id: complaint_id, complaint_id, order_id: id, ...(late ? { note: 'Complaints should be made within 24 hours of the order; the manager will see that this one is late.' } : {}) },
  'save_complaint', { complaint_id, order_id: id, description, status: 'open', created_at: now.toISO() });
