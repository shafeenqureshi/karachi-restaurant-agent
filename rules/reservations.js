// Reservation rules. Tables, hours and limits come from knowledge_base.md.
const TABLES = [[1,2],[2,2],[3,2],[4,4],[5,4],[6,4],[7,4],[8,6],[9,6],[10,10]]; // [table number, seats], smallest first
const LOCATION = n => n <= 7 ? 'Indoor' : n <= 9 ? 'Family hall' : 'Private room';
const input = $('Start').first().json;
const rows = $('Get Reservations').all().map(i => i.json).filter(r => r.reservation_id);
const now = DateTime.now().setZone('Asia/Karachi');
const text = v => String(v ?? '').trim();
const reply = (ok, message, extra = {}, op = 'none', row = {}) => [{ json: { op, row, result: { ok, message, ...extra } } }];
const validEmail = e => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(e) && e.length <= 254;
const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const LAST = 21 * 60 + 30, HOLD = 90;

if (input.action === 'book') {
  const name = text(input.name), email = text(input.email).toLowerCase(), date = text(input.date), time = text(input.start_time);
  const party = Number(input.party_size);
  if (name.length < 2 || name.length > 80) return reply(false, 'Ask for the customer name.');
  if (!validEmail(email)) return reply(false, 'That email address is not valid. Ask for a correct one.');
  if (!Number.isInteger(party) || party < 1) return reply(false, 'The party size must be a whole number of 1 or more.');
  if (party > 10) return reply(false, 'Parties above 10 must contact the manager. Tables are not joined.');
  const day = DateTime.fromFormat(date, 'yyyy-MM-dd', { zone: 'Asia/Karachi' });
  if (!day.isValid) return reply(false, 'That date is not valid. Use YYYY-MM-DD.');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return reply(false, 'That time is not valid. Use 24-hour HH:MM.');
  const today = now.startOf('day');
  if (day < today) return reply(false, 'That date is in the past.');
  if (day > today.plus({ days: 30 })) return reply(false, 'Bookings open only 30 days ahead.');
  const open = day.weekday === 5 ? 14 * 60 : 12 * 60;
  const start = toMin(time);
  if (start < open || start > LAST) return reply(false, `On ${day.toFormat('cccc')} bookings can start from ${toTime(open)} to 21:30.`);
  const isPast = m => day.plus({ minutes: m }) <= now;
  if (isPast(start)) return reply(false, 'That time has already passed today.');
  const booked = rows.filter(r => r.date === date && r.status === 'confirmed');
  const overlaps = (r, m) => Math.abs(toMin(r.start_time) - m) < HOLD;
  const same = booked.find(r => r.email === email && overlaps(r, start));
  if (same) return reply(false, 'This email already has a booking at an overlapping time.');
  const freeTable = m => TABLES.find(([n, seats]) => seats >= party && !booked.some(r => Number(r.table_no) === n && overlaps(r, m)));
  const table = freeTable(start);
  if (!table) {
    const slots = [];
    for (let m = open; m <= LAST; m += 30) if (!isPast(m) && freeTable(m)) slots.push(m);
    slots.sort((a, b) => Math.abs(a - start) - Math.abs(b - start) || a - b);
    const other = slots.slice(0, 3).sort((a, b) => a - b).map(toTime);
    return reply(false, other.length ? 'No suitable table is free at that time. Offer the other times.' : 'No suitable table is free that day. Suggest another date.', { other_times: other });
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id;
  do { id = `RES-${now.toFormat('yyyyLLdd')}-` + Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (rows.some(r => r.reservation_id === id));
  return reply(true, 'Table booked.', { saved_id: id, reservation_id: id, day: day.toFormat('cccc'), date, start_time: time, end_time: toTime(start + HOLD), party_size: party, table_no: table[0], location: LOCATION(table[0]), note: 'Held for 15 minutes after the start time. Cancel at least 2 hours ahead.' },
    'save_reservation', { reservation_id: id, name, email, date, start_time: time, party_size: party, table_no: table[0], status: 'confirmed' });
}

if (input.action === 'cancel') {
  const id = text(input.reservation_id).toUpperCase(), email = text(input.email).toLowerCase();
  const r = rows.find(x => x.reservation_id === id && x.email === email);
  if (!r) return reply(false, 'No reservation matches that Reservation ID and email together.');
  if (r.status === 'cancelled') return reply(false, 'That reservation is already cancelled.');
  const start = DateTime.fromFormat(`${r.date} ${r.start_time}`, 'yyyy-MM-dd HH:mm', { zone: 'Asia/Karachi' });
  if (start.diff(now, 'minutes').minutes < 120) return reply(false, 'Reservations must be cancelled at least 2 hours ahead. Suggest contacting the manager.');
  return reply(true, 'Reservation cancelled.', { reservation_id: id, status: 'cancelled' }, 'cancel_reservation', { reservation_id: id });
}
return reply(false, 'Unknown action.');
