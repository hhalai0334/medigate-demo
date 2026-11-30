// MediGate mock backend. Pure JS with no DOM. Every app and the Flow Lab share one instance.
// Commands load the latest state, check role, scope and tenant status, change a copy, then save.
import { seed, makeDevice, makeTariff, ROLES } from './seed.js';

export const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export class AppError extends Error { constructor(code, message, data) { super(message); this.code = code; this.data = data; } }
const fail = (code, message, data) => { throw new AppError(code, message, data); };
const by = (list, id, what = 'record') => list.find((x) => x.id === id || x.ref === id) || fail('NOT_FOUND', `This ${what} could not be found.`);

/* ---------- permissions ---------- */
export const PERMS = {
  'session.read': ['HA', 'PM', 'FM', 'OP', 'SO', 'AU'], 'session.time': ['HA', 'PM'], 'session.plate': ['HA', 'PM', 'OP'], 'session.waive': ['HA', 'PM'],
  'session.cancel': ['HA', 'PM'], 'session.convert': ['HA', 'PM'], 'passage.resolve': ['HA', 'PM'], 'longstay.record': ['HA', 'PM', 'SO'],
  'logs.download': ['HA', 'PM'], 'gate.override': ['HA', 'PM', 'OP', 'SO'], 'gate.unpaid': ['HA', 'PM', 'SO'], 'emergency.release': ['HA', 'SO'], 'emergency.reset': ['HA', 'SO'],
  'refund.request': ['HA', 'FM', 'PM', 'OP'], 'refund.decide': ['HA', 'FM'], 'dispute.submit': ['HA', 'FM', 'PM'], 'dispute.update': ['HA', 'FM'],
  'unpaid.resolve': ['HA', 'PM', 'FM'], 'finexc.resolve': ['HA', 'FM'], 'recon.review': ['HA', 'FM'], 'settlement.import': ['HA', 'FM'],
  'conflict.op': ['HA', 'PM'], 'conflict.fin': ['HA', 'FM'], 'occupancy.edit': ['HA', 'PM'], 'congestion.edit': ['HA', 'PM'],
  'permit.edit': ['HA', 'PM'], 'permit.pay': ['HA', 'FM'], 'product.edit': ['HA'], 'entitlement.manage': ['HA', 'PM'], 'pass.reissue': ['HA', 'PM', 'OP'], 'pass.issue': ['HA', 'PM', 'OP'],
  'tariff.draft': ['HA', 'PM'], 'tariff.publish': ['HA'], 'tariff.vector': ['FM'], 'facility.edit': ['HA', 'PM'], 'facility.create': ['HA'],
  'settings.edit': ['HA'], 'merchant.edit': ['HA'], 'device.register': ['HA', 'PM'], 'device.remote': ['HA'], 'device.replace': ['HA', 'PM'], 'device.report': ['HA', 'PM'], 'device.terminal': ['HA'],
  'user.manage': ['HA'], 'request.decide': ['HA'], 'apiclient.edit': ['HA'], 'alert.ack': ['HA', 'PM', 'FM', 'OP', 'SO'], 'receipt.resend': ['HA', 'FM', 'OP'],
  'report.op': ['HA', 'PM', 'AU'], 'report.fin': ['HA', 'PM', 'FM', 'AU'], 'audit.read': ['HA', 'AU'], 'export.run': ['HA', 'PM', 'FM', 'AU'], 'image.view': ['HA', 'PM'],
  'ticket.issue': ['OP', 'PM'], 'pay.inquire': ['HA', 'PM', 'FM', 'OP'], 'ticket.lost': ['OP', 'PM', 'HA'], 'pay.assist': ['OP'], 'sync.retry': ['PM', 'HA'],
  // platform
  'tenant.create': ['SA', 'MO'], 'tenant.edit': ['SA', 'MO'], 'tenant.activate': ['SA', 'MO'], 'tenant.suspend': ['SA'], 'tenant.disable': ['SA'], 'tenant.invite': ['SA', 'MO'],
  'puser.manage': ['SA'], 'fleet.read': ['SA', 'MO', 'TS'], 'tech.request': ['TS'], 'tech.run': ['TS'], 'revoke.request': ['TS', 'SA'], 'sync.platformRetry': ['TS'], 'logs.read': ['SA', 'MO', 'TS'],
  'preport.op': ['SA', 'MO'], 'preport.fin': ['SA', 'MF'], 'paudit.read': ['SA', 'TS'], 'access.request': ['SA', 'MO', 'MF'], 'platform.settings': ['SA'], 'release.manage': ['SA'], 'keys.manage': ['SA'],
};
const SAFE_WHEN_SUSPENDED = new Set(['gate.override', 'gate.unpaid', 'emergency.release', 'emergency.reset', 'refund.request', 'refund.decide', 'unpaid.submit', 'pay.assist', 'pay.inquire']);
const READS = new Set(['session.read', 'report.op', 'report.fin', 'audit.read', 'image.view']);

export function userOf(s, actor) {
  if (!actor) return null;
  if (actor.type === 'user') return s.users.find((u) => u.id === actor.id);
  if (actor.type === 'platform') return s.platformUsers.find((u) => u.id === actor.id);
  return null;
}
const DEVICE_ONLY = new Set(['emergency.release', 'emergency.reset']);
export function can(s, actor, action, { facilityId, deviceId, tenantId, offlineGrant } = {}) {
  const u = userOf(s, actor);
  if (!u || (u.status !== 'active' && !offlineGrant) || !(PERMS[action] || []).some((r) => u.roles.includes(r))) return false;
  if (actor.type === 'platform') return !tenantId || u.tenants === 'all' || u.tenants.includes(tenantId);
  if (tenantId && u.tenantId !== tenantId) return false;
  if (facilityId) {
    const f = s.facilities.find((x) => x.id === facilityId);
    if (!f || f.tenantId !== u.tenantId) return false;
    if (u.facilities !== 'all' && !u.facilities.includes(facilityId)) return false;
  }
  // Gate scope is closed by default: an OP or SO sees only the devices listed for them. Emergency controls are narrowed even for a PM.
  if (deviceId) { const wide = DEVICE_ONLY.has(action) ? u.roles.includes('HA') : u.roles.some((r) => ['HA', 'PM'].includes(r)); if (!wide && !u.devices.includes(deviceId)) return false; }
  return true;
}
/** Returns null when allowed, or the reason text for a disabled control. */
export function blockedReason(s, actor, action, status) {
  const u = userOf(s, actor); if (!u || actor.type !== 'user') return null;
  const t = { status: status ?? s.tenants.find((x) => x.id === u.tenantId).status };
  if (t.status === 'disabled') return 'This hospital’s account is no longer active.';
  if (t.status === 'suspended' && !SAFE_WHEN_SUSPENDED.has(action) && !READS.has(action)) return 'This hospital is suspended. Only safe-exit controls and refunds are available.';
  return null;
}

/* ---------- time and fees ---------- */
const fmtCache = {};
export function localParts(at, tz = 'America/Toronto') {
  const f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }));
  const o = {}; for (const p of f.formatToParts(at)) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, wd: o.weekday, md: `${o.month}-${o.day}` };
}
export function zoned(y, mo, d, h, mi = 0, tz = 'America/Toronto') {
  const target = Date.UTC(y, mo - 1, d, h, mi);
  let guess = target;
  for (let i = 0; i < 3; i++) { const p = localParts(guess, tz); guess += target - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi); }
  return guess;
}
function bandRate(t, at, tz, holidays) {
  const p = localParts(at, tz);
  const kinds = holidays.some((h) => h.date === p.md) ? ['holiday', ['Sat', 'Sun'].includes(p.wd) ? 'weekend' : 'weekday'] : [['Sat', 'Sun'].includes(p.wd) ? 'weekend' : 'weekday'];
  for (const k of kinds) { const b = t.bands.find((x) => x.days === k && p.h >= x.from && p.h < x.to); if (b) return { rate: b.rate, label: k }; }
  return { rate: t.rate, label: 'standard' };
}
/** Integer-cent fee engine. Rolling 24 h days from entry. */
export function fee(t, from, to, tz = 'America/Toronto', holidays = []) {
  const ms = Math.max(0, to - from), minutes = Math.floor(ms / MIN);
  if (minutes < t.entryGrace) return { minutes, subtotal: 0, tax: 0, total: 0, lines: [], free: true, capped: false };
  const lines = []; let subtotal = 0, capped = false;
  const days = Math.max(1, Math.ceil(ms / DAY));
  for (let day = 0; day < days; day++) {
    const ds = from + day * DAY, de = Math.min(to, ds + DAY);
    let sum = 0; const groups = {};
    for (let x = ds; x < de; x += t.inc * MIN) {
      const b = bandRate(t, x, tz, holidays); sum += b.rate;
      const g = groups[b.rate] || (groups[b.rate] = { day: day + 1, from: x, count: 0, rate: b.rate, label: b.label }); g.count++;
    }
    lines.push(...Object.values(groups).map((g) => ({ ...g, amount: g.count * g.rate })));
    if (sum > t.cap) { lines.push({ day: day + 1, cap: true, amount: t.cap - sum }); sum = t.cap; capped = true; }
    subtotal += sum;
  }
  const tax = Math.round((subtotal * t.taxBp) / 10000);
  return { minutes, subtotal, tax, total: subtotal + tax, lines, free: false, capped, days };
}
export function runVectors(t) {
  return t.vectors.map((v) => { const a = zoned(2026, 10, 5, v.startHour); const actual = fee(t, a, a + v.minutes * MIN).total; return { ...v, actual, pass: actual === v.expected }; });
}
export function validateTariff(t) {
  const out = [];
  const money = [t.rate, t.inc, t.cap, t.entryGrace, t.exitGrace, t.taxBp, t.lostFee];
  if (!money.every((n) => Number.isFinite(n) && n >= 0) || t.taxBp > 10000 || t.bands.some((b) => ![b.from, b.to, b.rate].every(Number.isFinite) || b.from < 0 || b.to > 24)) { out.push('Fill in every price and time with a valid number. Tax can’t be above 100%, and hours must be between 0 and 24.'); return out; }
  if (!(t.rate > 0)) out.push('The standard rate must be more than $0.00.');
  if (!(t.inc > 0)) out.push('The time increment must be at least 1 minute.');
  if (t.cap < t.rate) out.push('The daily maximum is lower than one increment.');
  if (t.entryGrace < 0 || t.exitGrace < 1) out.push('Free entry time can’t be negative, and exit time must be at least 1 minute.');
  if (!t.label.en?.trim() || !t.label.fr?.trim()) out.push('The rate name is needed in English and French.');
  t.bands.forEach((b, i) => {
    if (!(b.from < b.to)) out.push(`Time band ${i + 1} ends before it starts.`);
    if (b.rate < 0) out.push(`Time band ${i + 1} has a negative rate.`);
    t.bands.slice(i + 1).forEach((c, j) => { if (b.days === c.days && b.from < c.to && c.from < b.to) out.push(`Time bands ${i + 1} and ${i + j + 2} overlap.`); });
  });
  return out;
}
export const tariffOf = (s, sess) => s.tariffs.find((t) => t.id === sess.tariffId);
export const currentTariff = (s, fid, at) => s.tariffs.filter((t) => t.facilityId === fid && t.status === 'published' && t.effectiveAt <= at).sort((a, b) => b.effectiveAt - a.effectiveAt || b.version - a.version)[0];
const paidStates = ['captured', 'provisional'];
/** Payments a given device can know about. Online callers know everything that has synced. */
function knownPayments(s, sess, device) {
  return s.payments.filter((p) => p.sessionId === sess.id && p.kind === 'parking' && !p.toPass && paidStates.includes(p.status)
    && (!device || !isOffline(s, device) ? p.synced !== false || (device && p.deviceId === device.id) : p.deviceId === device.id || p.resolvedAt <= Math.max(device.offlineSince, sess.proven?.[device.id] || 0)));
}
function covWindowEnd(s, sess, e, at) {
  // Last moment this pass covers for the session.
  const w = e.days.filter((d) => d.end > sess.entryAt).sort((a, b) => b.end - a.end)[0];
  const base = w ? w.end : (e.type === 'single' && e.activation === 'purchase' ? e.boughtAt : sess.entryAt);
  return base + (e.type === 'single' ? (w ? 0 : e.total * DAY) : Math.max(0, e.total - e.days.length) * DAY);
}
export function quote(s, sess, at, { device = null, proofPaidUntil = null } = {}) {
  const t = tariffOf(s, sess), f = s.facilities.find((x) => x.id === sess.facilityId);
  const from = sess.entryAt ?? sess.issuedAt, end = sess.exitAt ?? at;
  const hol = s.holidays.filter((h) => h.tenantId === sess.tenantId && (h.at ?? 0) <= from); // a new holiday only affects vehicles that enter after it was added
  if (!t) return { status: 'unknownTariff', due: 0, total: 0, lines: [], minutes: 0 };
  const base = fee(t, from, end, f.tz, hol);
  const q = { ...base, gross: base.total, credits: 0, adjust: 0, due: 0, status: 'due', from, to: end, exitGrace: t.exitGrace, tariffVersion: t.version, freeUntil: from + t.entryGrace * MIN, graceUntil: null, coveredUntil: null };
  if (sess.settledLost) return { ...q, status: 'paid', due: 0, graceUntil: end + DAY };
  if (sess.lostNoMatch) { const lf = t.lostFee + Math.round((t.lostFee * t.taxBp) / 10000); return { ...q, gross: lf, total: lf, due: lf, status: 'due', lostFee: true, lines: [] }; }
  if (sess.permitRef) return { ...q, total: 0, status: 'covered', coverage: 'permit' };
  let gross = base.total;
  const e = sess.passRef && s.entitlements.find((x) => x.ref === sess.passRef);
  if (e && e.status !== 'revoked' && e.status !== 'refunded') {
    const until = covWindowEnd(s, sess, e, at); q.coveredUntil = until; q.coverage = 'pass';
    const pre = e.type === 'single' && e.activation === 'purchase' ? fee(t, from, Math.min(end, e.boughtAt), f.tz, hol).total : 0;
    const post = end > until ? fee({ ...t, entryGrace: 0 }, until, end, f.tz, hol).total : 0;
    gross = pre + post;
  } else if (sess.passRef) q.passInactive = true;
  const pays = knownPayments(s, sess, device); q.afterRefund = pays.some((p) => p.refunded > 0);
  q.credits = pays.reduce((n, p) => n + p.amount - p.refunded, 0);
  q.adjust = sess.adjustments.reduce((n, a) => n + a.amount, 0);
  q.gross = gross;
  const outstanding = Math.max(0, gross + q.adjust - q.credits);
  const last = pays.filter((p) => p.amount > p.refunded).sort((a, b) => b.resolvedAt - a.resolvedAt)[0];
  if (last) {
    const ext = Math.max(0, ...s.extensions.filter((x) => !x.endedAt && x.facilities.includes(sess.facilityId) && last.resolvedAt >= x.from && last.resolvedAt <= x.to && (!device || !isOffline(s, device) || x.createdAt <= device.offlineSince)).map((x) => x.minutes));
    q.graceUntil = last.resolvedAt + (t.exitGrace + ext) * MIN; q.extended = ext;
    // Money paid inside the exit period still covers the stay, unless part of it was refunded.
    if (end <= q.graceUntil && !sess.proofInvalid) return { ...q, due: 0, status: 'paid' };
  }
  if (proofPaidUntil && end <= proofPaidUntil) return { ...q, due: 0, status: 'paid', graceUntil: proofPaidUntil };
  const adjAt = Math.max(0, ...sess.adjustments.map((a) => a.at)); // an adjustment starts its own exit period
  if (!last && adjAt && outstanding === 0 && end <= adjAt + t.exitGrace * MIN) return { ...q, due: 0, status: 'paid', graceUntil: adjAt + t.exitGrace * MIN };
  q.due = outstanding;
  if (base.free && !last) return { ...q, due: 0, status: 'free' };
  if (outstanding === 0) return { ...q, status: q.coverage === 'pass' ? 'covered' : 'paid', graceUntil: last || q.adjust ? (adjAt && end <= adjAt + t.exitGrace * MIN ? adjAt + t.exitGrace * MIN : end + t.exitGrace * MIN) : null, zeroTopUp: !!last };
  q.status = last ? 'additional' : 'due';
  return q;
}
export function isOffline(s, d) { return s.outage.cloud || d.net === 'down'; }
export const openAttempt = (s, sid) => s.payments.find((p) => p.sessionId === sid && ['pending', 'unknown', 'authorized'].includes(p.status));
export function policyFor(s, d) {
  // Offline devices follow the policy they last downloaded.
  const t = s.tenants.find((x) => x.id === d.tenantId), f = s.facilities.find((x) => x.id === d.facilityId);
  const live = { tenant: t.status, closed: f.closed, drain: t.drain[f.id]?.state || null, emergency: f.emergency && f.emergency.gates.find((g) => g.deviceId === d.id && g.result === 'opened') ? true : false };
  return isOffline(s, d) && d.cache ? { ...d.cache, emergency: live.emergency || d.cache.emergency } : live;
}
/** What this device can do now. reason is a stable code the UI maps to copy. */
export function deviceState(s, d) {
  if (['revoked', 'retired', 'pending'].includes(d.status)) return { usable: false, reason: d.status };
  const p = policyFor(s, d), off = isOffline(s, d);
  if (p.emergency) return { usable: true, reason: 'emergency', ...p, off }; // an open gate stays open, whatever the hospital status
  if (p.tenant === 'onboarding') return { usable: false, reason: 'notActive', ...p, off };
  if (p.tenant === 'disabled') {
    if (d.mode === 'entry') return { usable: false, reason: 'disabled', ...p, off };
    if (p.drain === 'drained') return { usable: false, reason: 'disabled', ...p, off };
  }
  if (d.status === 'updating') return { usable: false, reason: 'updating', ...p, off };
  if (p.emergency) return { usable: true, reason: 'emergency', ...p, off };
  const x = d.peripherals;
  if (d.mode === 'entry') {
    if (p.tenant === 'suspended') return { usable: false, reason: 'suspended', ...p, off };
    if (p.closed) return { usable: false, reason: 'closed', ...p, off };
    if (x.barrier !== 'ok') return { usable: false, reason: 'barrier', ...p, off };
    if (x.sensors !== 'ok') return { usable: false, reason: 'sensors', ...p, off };
    if (d.storage === 'critical') return { usable: false, reason: 'storage', ...p, off };
    if (!currentTariff(s, d.facilityId, s.lastNow ?? Date.now() + s.offset)) return { usable: false, reason: 'noTariff', ...p, off };
    const f = s.facilities.find((y) => y.id === d.facilityId), o = occupancy(s, f);
    if (o.kind === 'live' && o.available <= 0 && f.fullPolicy === 'deny') return { usable: true, tickets: false, reason: 'full', ...p, off };
    if (x.printer !== 'ok') return { usable: true, tickets: false, reason: 'printer', ...p, off };
    return { usable: true, tickets: true, ...p, off };
  }
  if (d.mode === 'exit') {
    if (x.barrier === 'down') return { usable: false, reason: 'barrier', ...p, off };
    if (x.sensors !== 'ok') return { usable: false, reason: 'sensors', ...p, off };
    if (x.scanner !== 'ok') return { usable: false, reason: 'scanner', ...p, off };
  }
  if (d.mode === 'kiosk' && x.scanner !== 'ok') return { usable: false, reason: 'scanner', ...p, off };
  return { usable: true, ...p, off };
}
export function canCollect(s, d) {
  if (d.storage === 'critical') return { ok: false, reason: 'storage' };
  if (d.peripherals.terminal !== 'ok') return { ok: false, reason: 'terminal' };
  if (s.outage.moneris && d.offlineLeft <= 0) return { ok: false, reason: 'limit' };
  if (isOffline(s, d) && d.mode === 'kiosk' && d.peripherals.printer !== 'ok') return { ok: false, reason: 'printer' };
  if (d.clock !== 'trusted') return { ok: false, reason: 'clock' };
  return { ok: true, offlineCard: s.outage.moneris };
}
export function occupancy(s, f, at) {
  const now = at ?? Date.now() + s.offset;
  const lanes = s.devices.filter((d) => d.facilityId === f.id && ['entry', 'exit'].includes(d.mode) && !['retired', 'pending'].includes(d.status));
  const open = f.capacity - f.reserved - f.unavailable;
  const base = { count: f.count, at: f.countAt, capacity: f.capacity, usable: open, available: open - f.count };
  if (lanes.some((d) => isOffline(s, d) || d.status === 'revoked')) return { ...base, kind: 'unknown', why: 'A lane is offline' };
  if (f.confidence !== 'ok') return { ...base, kind: 'estimate', why: 'Some passages need review' };
  return { ...base, kind: 'live' };
}
export function readiness(s, t) {
  const fs = s.facilities.filter((f) => f.tenantId === t.id), ha = s.users.find((u) => u.tenantId === t.id && u.roles.includes('HA') && u.status === 'active' && u.mfa);
  const now = Date.now() + s.offset;
  const rows = [
    { id: 'ha', label: 'First Hospital Admin has signed in with MFA', ok: !!ha, owner: 'Hospital', page: 'users' },
    { id: 'merchant', label: 'Moneris merchant set up and validated', ok: t.merchant.status === 'valid', owner: 'Hospital', page: 'merchant' },
    { id: 'facility', label: 'At least one facility with a capacity and time zone', ok: fs.some((f) => f.capacity > 0 && f.tz), owner: 'Hospital', page: 'facilities' },
    { id: 'tariff', label: 'Published tariff for every facility, with all test cases passing', ok: fs.length > 0 && fs.every((f) => { const c = currentTariff(s, f.id, now); return c && runVectors(c).filter((v) => v.approved).every((v) => v.pass); }), owner: 'Hospital', page: 'tariffs' },
    { id: 'translations', label: 'English and French text complete', ok: !!(t.name.en && t.name.fr && t.legal.en && t.legal.fr), owner: 'Hospital', page: 'settings' },
    { id: 'recipients', label: 'Notification recipients chosen', ok: t.recipients, owner: 'Hospital', page: 'settings' },
    { id: 'attest', label: 'Hospital policy approvals recorded', ok: t.attested, owner: 'MediGate', page: null },
    { id: 'device', label: 'At least one device activated', ok: s.devices.some((d) => d.tenantId === t.id && d.status === 'online'), owner: 'Hospital', page: 'devices', warn: true },
  ];
  return { rows, ready: rows.every((r) => r.ok || r.warn) };
}
export const plateFor = (s, actor, plate) => {
  if (!plate) return 'Not read';
  const u = userOf(s, actor); if (!u || actor.type !== 'user') return maskPlate(plate);
  return u.roles.some((r) => ['HA', 'PM', 'OP', 'SO'].includes(r)) ? plate : maskPlate(plate);
};
export const maskPlate = (p) => (p ? p.slice(0, 2) + '•••' + p.slice(-2) : '');
export const refundable = (p) => p.amount - p.refunded - p.reserved;
export const norm = (x) => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Random, typeable code without look-alike characters. Used for receipts and pass secrets. */
export function secret(groups = 3) {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = globalThis.crypto.getRandomValues(new Uint8Array(groups * 4));
  return [...b].map((x, i) => (i && i % 4 === 0 ? '-' : '') + abc[x % abc.length]).join('');
}
/** The full pass credential: reference, version and that version's secret. */
export const passCode = (e, v = e.credV) => `PASS:${e.ref}:${v}:${e.keys[v]}`;
const passKeyOk = (e, v, key) => !!key && e.keys[v] === key;
export const taxPart = (amount, bp) => Math.round((amount * bp) / (10000 + bp));

/* ---------- engine ---------- */
export function createEngine({ storage = null, key = 'medigate-demo-v5', clock = () => Date.now() } = {}) {
  let cache = null; const subs = new Set();
  function read() {
    if (storage) { try { const raw = storage.getItem(key); if (raw && (!cache || raw !== cache.raw)) cache = { raw, s: JSON.parse(raw) }; } catch { /* blocked storage: keep in memory */ } }
    if (!cache || cache.s.v !== 5) { const s = seed(clock()); write(s, true); }
    return cache.s;
  }
  function write(s, quiet) {
    const raw = JSON.stringify(s); cache = { raw, s };
    if (storage) { try { storage.setItem(key, raw); } catch { /* private mode */ } }
    if (!quiet) subs.forEach((f) => f());
  }
  const eng = {
    get: () => read(),
    now: () => clock() + read().offset,
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    externalChange() { read(); subs.forEach((f) => f()); },
    reset() { write(seed(clock())); },
    /** Never throws for business errors: returns {ok, data} or {ok:false, code, message}. */
    run(cmd, p = {}, actor = { type: 'system' }) {
      const handler = C[cmd]; if (!handler) throw new Error('Unknown command ' + cmd);
      const before = read();
      if (p.requestId && before.idem[p.requestId]) return before.idem[p.requestId];
      const s = structuredClone(before), x = ctx(s, clock() + s.offset, actor); s.lastNow = x.now;
      try {
        const data = handler(x, p) ?? null, res = { ok: true, data };
        if (p.requestId) s.idem[p.requestId] = JSON.parse(JSON.stringify(res));
        afterAll(x); write(s); return res;
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        if (e.data?.persist) write(s);
        return { ok: false, code: e.code, message: e.message, data: e.data };
      }
    },
  };
  return eng;
}

function ctx(s, now, actor) {
  const u = userOf(s, actor);
  const x = {
    s, now, actor, u,
    id: (pre) => pre + '_' + (++s.seq).toString(36),
    ref: (pre) => pre + (++s.seq * 7919 % 1679616).toString(36).toUpperCase().padStart(4, '0').replace(/[IO]/g, 'X'),
    who: u ? u.name : actor.type === 'device' ? by(s.devices, actor.id).name : actor.type === 'visitor' ? 'Visitor' : 'System',
    need(action, o = {}) {
      // A device that is offline follows the hospital status and staff access it last knew about.
      const dev = o.deviceId && s.devices.find((y) => y.id === o.deviceId), off = !!dev && isOffline(s, dev);
      const why = blockedReason(s, actor, action, off ? (dev.cache?.tenant ?? undefined) : undefined); if (why) fail('SUSPENDED', why);
      if (!can(s, actor, action, { ...o, offlineGrant: off && !!dev.grants[actor.id] })) fail('DENIED', 'You don’t have access to this. Your role or assigned facilities don’t include it.');
    },
    reason(p) { if (!p.reason || p.reason.trim().length < 10) fail('VALIDATION', 'Enter a reason of at least 10 characters.', { field: 'reason' }); },
    reauth(p) { if (!p.reauth) fail('REAUTH', 'Confirm your password and code to continue.'); },
    log(action, target, o = {}) {
      const r = { id: x.id('au'), at: now, actor: x.who, actorId: actor.id || null, role: u ? u.roles.join(', ') : actor.type, action, target, tenantId: o.tenantId ?? u?.tenantId ?? null, facilityId: o.facilityId ?? null, before: o.before ?? null, after: o.after ?? null, reason: o.reason ?? null, technical: !!o.technical, corr: 'COR-' + s.seq.toString(36).toUpperCase() };
      s.audit.unshift(r); return r.corr;
    },
    alert(sev, type, o) {
      const open = s.alerts.find((a) => a.state === 'new' && a.type === type && a.deviceId === (o.deviceId || null) && a.facilityId === (o.facilityId || null) && now - a.at < 30 * MIN && !o.unique);
      if (open) { open.count++; open.at = now; return; }
      s.alerts.unshift({ id: x.id('al'), at: now, sev, type, tenantId: o.tenantId || null, facilityId: o.facilityId || null, deviceId: o.deviceId || null, text: o.text, state: 'new', count: 1 });
    },
    line(sess, type, text, extra = {}) { sess.timeline.push({ at: now, type, text, by: x.who, ...extra }); },
    exception(kind, o) {
      const e = { id: x.id('EX').toUpperCase(), kind, at: now, state: 'Open', tenantId: o.tenantId, facilityId: o.facilityId, sessionId: o.sessionId || null, deviceId: o.deviceId || null, amount: o.amount || 0, text: o.text, reason: o.reason || null, actor: x.who, synced: o.synced !== false, outcome: null, note: null };
      s.exceptions.unshift(e); return e;
    },
    gate(d, kind, o = {}) {
      const g = { id: x.id('g'), at: now, deviceId: d.id, facilityId: d.facilityId, tenantId: d.tenantId, kind, state: o.state || 'Acknowledged', sessionId: o.sessionId || null, reason: o.reason || null, actor: x.who, remote: !!o.remote };
      s.gateEvents.unshift(g); return g;
    },
    queue(d, type, sessionId) { if (isOffline(s, d)) { d.queue.push({ id: x.id('q'), type, sessionId, at: now, state: 'Queued' }); return false; } return true; },
  };
  return x;
}

/* Runs after every command: pass and permit expiry, drain completion, request expiry, deferred remote work. */
function afterAll(x) {
  const { s, now } = x;
  for (const e of s.entitlements) if (e.status === 'active' && e.expiresAt < now && !e.activeSessionId) e.status = 'expired';
  for (const p of s.permits) if (p.status === 'active' && p.end < now) p.status = 'expired';
  for (const r of s.requests) if (r.state === 'approved' && r.expiresAt && r.expiresAt < now) r.state = 'expired';
  // A payment with no answer after 10 minutes becomes "unknown", so staff are told and a person checks it.
  for (const pay of s.payments) if (pay.status === 'pending' && now - pay.at > 10 * MIN) {
    pay.status = 'unknown'; const ss = s.sessions.find((y) => y.id === pay.sessionId);
    if (ss && !ss.flags.includes('Payment unknown')) ss.flags.push('Payment unknown');
    x.exception('paymentUnknown', { tenantId: pay.tenantId, facilityId: pay.facilityId, sessionId: pay.sessionId, deviceId: pay.deviceId, amount: pay.amount, text: 'No answer from Moneris. Check the payment before taking it again', synced: pay.synced !== false });
    x.alert('High', 'Payment unknown', { tenantId: pay.tenantId, facilityId: pay.facilityId, text: 'A payment has no answer from Moneris. Check it before taking payment again.' });
  }
  // A ticket that isn't collected or driven through expires after the facility's timeout. A possible passage is never cancelled.
  for (const ss of s.sessions) if (ss.state === 'Issued' && ss.laneOpen && !ss.flags.includes('Exception')) {
    const f = s.facilities.find((y) => y.id === ss.facilityId), pass = s.gateEvents.some((g) => g.sessionId === ss.id && ['Acknowledged', 'Unknown'].includes(g.state) && g.kind === 'Entry');
    if (!pass && now - ss.issuedAt > (f?.ticketTimeout ?? 10) * MIN) { ss.state = 'Cancelled'; ss.laneOpen = false; x.line(ss, 'cancel', 'Ticket expired. The vehicle never entered'); const e = ss.passRef && s.entitlements.find((y) => y.ref === ss.passRef), pm = ss.permitRef && s.permits.find((y) => y.ref === ss.permitRef); if (e && e.activeSessionId === ss.id) e.activeSessionId = null; if (pm && pm.activeSessionId === ss.id) pm.activeSessionId = null; }
  }
  // A restart or update that was waiting for a safe moment runs once the device is free, or expires if it went offline.
  for (const d of s.devices) if (d.update?.state === 'Waiting for a safe moment') {
    if (isOffline(s, d) || ['revoked', 'retired'].includes(d.status)) { d.update.state = 'Expired'; continue; }
    const busy = s.payments.some((y) => y.deviceId === d.id && ['pending', 'unknown'].includes(y.status)) || s.sessions.some((y) => (y.auth.state === 'reserved' && y.auth.deviceId === d.id) || (y.laneOpen && y.entryDevice === d.id));
    if (!busy) { d.update.state = 'Done'; if (d.update.act === 'update') d.version = '1.9.0'; }
  }
  for (const t of s.tenants) {
    const emergency = s.facilities.some((f) => f.tenantId === t.id && f.emergency);
    // A scheduled change waits while an emergency release is active, so the people who can reset the gates keep access.
    if (t.scheduledDisable && t.scheduledDisable.at <= now) { if (emergency) { x.alert('Critical', 'Scheduled change on hold', { tenantId: t.id, text: 'A scheduled disable is waiting for the emergency release to be reset.', unique: true }); } else { const sd = t.scheduledDisable; t.scheduledDisable = null; if (['active', 'suspended'].includes(t.status)) doDisable(x, t, sd.reason); } }
    if (t.scheduledSuspend && t.scheduledSuspend.at <= now) { if (emergency) { x.alert('Critical', 'Scheduled change on hold', { tenantId: t.id, text: 'A scheduled suspension is waiting for the emergency release to be reset.', unique: true }); } else { const ss = t.scheduledSuspend; t.scheduledSuspend = null; if (t.status === 'active') doSuspend(x, t, ss.reason); } }
    if (t.status !== 'disabled') continue;
    for (const f of s.facilities.filter((y) => y.tenantId === t.id)) {
      const dr = t.drain[f.id]; if (!dr || dr.state !== 'draining') continue;
      const inside = s.sessions.filter((y) => y.facilityId === f.id && (y.state === 'Active' || (y.state === 'Issued' && y.laneOpen))).length;
      // Cars issued tickets by an offline lane are not visible yet, so never finish the drain while one is unsynced.
      const unsynced = s.devices.some((d) => d.facilityId === f.id && !['retired', 'revoked'].includes(d.status) && isOffline(s, d));
      if (inside === 0 && !unsynced) { dr.state = 'drained'; dr.at = now; dr.how = 'Last vehicle left'; }
    }
  }
}

/* ---------- shared operations ---------- */
function newSession(x, d, o = {}) {
  const { s, now } = x, t = currentTariff(s, d.facilityId, now);
  if (!t) fail('UNAVAILABLE', 'No rate has been published for this car park.', { reason: 'noTariff' });
  const online = x.queue(d, 'Ticket issued', null);
  const sess = {
    id: x.id('s'), ref: x.ref('LG') + 'K', token: x.id('tk'), tenantId: d.tenantId, facilityId: d.facilityId, plate: o.plate ?? null, tariffId: t?.id, issuedAt: now, entryAt: null, exitAt: null,
    state: 'Issued', auth: { state: 'none' }, flags: online ? [] : ['Provisional'], synced: online, entryDevice: d.id, exitDevice: null, adjustments: [], passRef: o.passRef || null, permitRef: o.permitRef || null, proofV: 0, proofs: [], timeline: [],
  };
  if (!online) d.queue[d.queue.length - 1].sessionId = sess.id;
  x.line(sess, 'issued', o.text || 'Ticket issued', { device: d.name, offline: !online });
  s.sessions.unshift(sess); return sess;
}
function makeProof(x, sess, q) { sess.proofV += 1; sess.proofInvalid = false; (sess.proofs || (sess.proofs = [])).push({ v: sess.proofV, until: q.graceUntil, at: x.now }); return `P:${sess.ref}:${sess.proofV}`; }
function closeSession(x, sess, d, at = x.now) {
  const { s } = x, f = by(s.facilities, sess.facilityId);
  sess.state = 'Exited'; sess.exitAt = at; sess.exitDevice = d?.id || null; sess.auth = { ...sess.auth, state: 'consumed' };
  f.count -= 1; f.countV++; f.countAt = x.now; if (f.count < 0) f.confidence = 'review';
  const e = sess.passRef && s.entitlements.find((y) => y.ref === sess.passRef);
  if (e) {
    if (e.type === 'multi') { let last = e.days[e.days.length - 1]; while (last && last.end < at && e.days.length < e.total) { last = { start: last.end, end: last.end + DAY, sessionId: sess.id }; e.days.push(last); } }
    if (e.activeSessionId === sess.id) e.activeSessionId = null; if (e.status === 'active' && e.days.length >= e.total && (e.days[e.days.length - 1]?.end ?? 0) < at) e.status = 'exhausted';
    if (e.type === 'single' && e.status === 'active') e.status = 'exhausted';
  }
  const pm = sess.permitRef && s.permits.find((y) => y.ref === sess.permitRef); if (pm && pm.activeSessionId === sess.id) pm.activeSessionId = null;
}
/** A device is revoked or retired: a reservation held there is released, and a payment it was taking goes to review. */
function releaseDevice(x, d) {
  const { s } = x;
  for (const ss of s.sessions) if (ss.state === 'Active' && ss.auth.state === 'reserved' && ss.auth.deviceId === d.id) { ss.auth = ss.auth.prev || { state: 'none' }; x.line(ss, 'exit', `Exit authorization released because ${d.name} was taken out of service`); }
  for (const pay of s.payments) if (pay.deviceId === d.id && pay.status === 'pending') { pay.status = 'unknown'; x.exception('paymentUnknown', { tenantId: pay.tenantId, facilityId: pay.facilityId, sessionId: pay.sessionId, deviceId: d.id, amount: pay.amount, text: `${d.name} was taken out of service while a payment was in progress` }); }
}
function applyCapture(x, pay, status = 'captured') {
  const { s, now } = x; pay.status = status; pay.resolvedAt = now; pay.receipt = pay.receipt || 'R-' + secret();
  if (pay.kind === 'permit') return;
  const sess = s.sessions.find((y) => y.id === pay.sessionId);
  if (pay.kind === 'pass') {
    const cur = by(s.products, pay.productId), pr = cur.version === pay.productV ? cur : (cur.history || []).find((h) => h.version === pay.productV) || cur;
    if (sess && sess.state === 'Exited') { // a pass bought after the vehicle left can't be used for that stay
      x.exception('latePayment', { tenantId: sess.tenantId, facilityId: sess.facilityId, sessionId: sess.id, amount: pay.amount, text: 'A pass was paid for after the vehicle left' }); x.alert('High', 'Duplicate collection', { tenantId: sess.tenantId, facilityId: sess.facilityId, text: 'A pass was paid for after the vehicle left.' }); x.line(sess, 'payment', 'Pass payment confirmed after exit, sent for review'); pay.lateExit = true; return;
    }
    const e = { ref: x.ref('PS-'), tenantId: pay.tenantId, productId: pr.id, version: pr.version, name: pr.name, type: pr.type, total: pr.days, days: [], facilities: pr.facilities, activation: pr.activation, status: 'active', credV: 1, keys: { 1: secret() }, boughtAt: now, expiresAt: now + pr.validDays * DAY, activeSessionId: null, paymentId: pay.id, history: [{ at: now, text: 'Pass issued' }], terms: pr.terms };
    if (sess && sess.state === 'Active') {
      sess.passRef = e.ref; e.activeSessionId = sess.id;
      if (pr.type === 'multi') { const st = pr.activation === 'entry' ? sess.entryAt : now; e.days.push({ start: st, end: st + DAY, sessionId: sess.id }); }
      x.line(sess, 'pass', `Covered by ${pr.name.en}`);
    }
    if (sess) for (const pp of s.payments) if (pp.sessionId === sess.id && pp.kind === 'parking' && paidStates.includes(pp.status) && !pp.toPass) pp.toPass = e.ref; // that money now belongs to the pass
    s.entitlements.unshift(e); pay.entitlementRef = e.ref; return;
  }
  if (!sess) return;
  if (sess.state === 'Exited') {
    x.exception('latePayment', { tenantId: sess.tenantId, facilityId: sess.facilityId, sessionId: sess.id, amount: pay.amount, text: 'Payment confirmed after the vehicle left' });
    x.alert('High', 'Duplicate collection', { tenantId: sess.tenantId, facilityId: sess.facilityId, text: 'A payment was confirmed after the vehicle left.' });
    x.line(sess, 'payment', 'Payment confirmed after exit, sent for review'); return;
  }
  x.line(sess, 'payment', status === 'provisional' ? 'Offline card payment accepted (provisional)' : 'Payment confirmed', { amount: pay.amount });
  sess.proofInvalid = false;
  if (pay.lostFee || sess.lostNoMatch) {
    sess.settledLost = true;
    // The visitor's real ticket, if their plate matches, is closed as settled. It left through this payment, so the count isn't changed twice.
    const orig = sess.plate && s.sessions.find((y) => y.id !== sess.id && y.state === 'Active' && y.facilityId === sess.facilityId && !y.lostNoMatch && norm(y.plate) === norm(sess.plate));
    if (orig) { orig.state = 'Exited'; orig.exitAt = now; orig.auth = { state: 'consumed' }; orig.settledLost = true; orig.flags.push('Settled by lost-ticket payment'); x.line(orig, 'exit', `Settled by lost-ticket payment on ${sess.ref}`); }
  }
  const d = pay.deviceId ? by(s.devices, pay.deviceId) : null, q = quote(s, sess, now, { device: d });
  if (!['reserved', 'review'].includes(sess.auth.state)) sess.auth = { state: 'paid', until: q.graceUntil }; // never overwrite a car at the gate or one under review
  pay.proof = makeProof(x, sess, q);
}
function grantOk(x, d) {
  // Offline employee authority: a signed grant for this user and device, 24 h from the last online sign-in.
  if (!isOffline(x.s, d)) return;
  if (d.clock !== 'trusted') fail('CLOCK', 'This device’s clock isn’t trusted, so offline authority is blocked. Use the hospital’s physical procedure.');
  const g = d.grants[x.actor.id];
  if (!g) fail('GRANT', 'You haven’t signed in online on this device in the last 24 h.');
  if (x.now - g > DAY) fail('GRANT', 'Your offline authority has expired. Use the hospital’s physical procedure.');
}
function reserveExit(x, sess, d, basis) {
  sess.auth = { state: 'reserved', basis, deviceId: d.id, prev: sess.auth.state === 'reserved' ? sess.auth.prev : sess.auth };
  const ok = d.peripherals.barrier === 'ok';
  const g = x.gate(d, 'Exit', { sessionId: sess.id, state: ok ? 'Acknowledged' : 'Failed' });
  if (!ok) { x.alert('Critical', 'Gate fault', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} did not open after authorization.` }); x.exception('gateFailure', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: sess.id, deviceId: d.id, text: 'Gate did not open after authorization' }); return { kind: 'gateProblem', basis, gateId: g.id, sessionId: sess.id }; }
  return { kind: 'proceed', basis, gateId: g.id, sessionId: sess.id };
}
function doSuspend(x, t, reason) {
  t.status = 'suspended'; t.events.unshift({ at: x.now, text: 'Suspended', reason });
  x.s.devices.filter((d) => d.tenantId === t.id && d.status === 'online').forEach((d) => { d.policy = isOffline(x.s, d) ? 'pending' : 'applied'; });
  x.alert('Critical', 'Hospital suspended', { tenantId: t.id, text: 'This hospital is suspended. New entries are blocked. Visitors can still pay and leave.', unique: true });
  return x.log('tenant.suspend', t.code, { tenantId: t.id, before: 'active', after: 'suspended', reason });
}
function doDisable(x, t, reason) {
  const { s, now } = x; t.status = 'disabled'; t.drain = {};
  for (const ss of s.sessions.filter((y) => y.tenantId === t.id && y.state === 'Issued')) { ss.state = 'Cancelled'; x.line(ss, 'cancel', 'Cancelled: hospital disabled before the vehicle entered'); }
  for (const f of s.facilities.filter((y) => y.tenantId === t.id)) t.drain[f.id] = { state: 'draining', startedAt: now };
  for (const d of s.devices.filter((y) => y.tenantId === t.id && !['retired', 'revoked'].includes(y.status))) d.policy = isOffline(s, d) ? 'pending' : 'applied';
  t.sessionsRevokedAt = now; t.events.unshift({ at: now, text: 'Hospital disabled. Exit-only until vehicles have left', reason });
  x.alert('Critical', 'Hospital disabled', { tenantId: t.id, text: `${t.name.en} was disabled. Exits stay on until the last vehicle leaves.`, unique: true });
  x.log('tenant.disable', t.code, { tenantId: t.id, before: 'active', after: 'disabled', reason });
}
function syncDevice(x, d) {
  const { s, now } = x;
  if (d.status === 'revoked') { // records from a revoked device are kept for recovery, never trusted
    d.queue.forEach((q) => { if (q.state === 'Queued') q.state = 'Quarantined'; });
    if (d.queue.length && !d.revokedReported) { d.revokedReported = true; x.exception('revokedDevice', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} is revoked and sent ${d.queue.length} records. They need controlled recovery` }); }
    d.cache = null; d.offlineSince = null; return;
  }
  for (const q of d.queue) {
    if (q.state !== 'Queued') continue;
    const sess = s.sessions.find((y) => y.id === q.sessionId);
    if (q.fault) { q.state = 'Quarantined'; continue; }
    q.state = 'ACKed'; q.ackAt = now;
    if (!sess) continue;
    if (q.type === 'Ticket issued' || q.type === 'Entry passage') { sess.synced = true; sess.flags = sess.flags.filter((f) => f !== 'Provisional'); }
    if (q.type === 'Exit passage' && sess.state === 'Exited' && q.dup) addConflict(x, 'Duplicate redemption', 'op', d, sess, 'The same ticket was accepted at two exits while one was offline.');
    if (q.type === 'Pass entry' && q.dup) addConflict(x, 'Pass used twice offline', 'op', d, sess, 'Two offline lanes accepted the same pass. No automatic charge.');
    if (q.type === 'Permit entry' && q.dup) addConflict(x, 'Permit used twice offline', 'op', d, sess, 'Two offline lanes accepted the same permit.');
  }
  for (const p of s.payments.filter((y) => y.deviceId === d.id && y.synced === false)) {
    p.synced = true;
    const sess = s.sessions.find((y) => y.id === p.sessionId);
    const others = s.payments.filter((y) => y.id !== p.id && y.sessionId === p.sessionId && y.kind === 'parking' && paidStates.includes(y.status) && y.synced !== false);
    if (sess && others.length && p.kind === 'parking' && paidStates.includes(p.status)) { // a declined or unfinished attempt collected nothing
      const qq = quote(s, sess, now), cost = Math.max(0, qq.gross + qq.adjust), got = [...others, p].reduce((n, y) => n + y.amount - y.refunded, 0);
      if (got > cost) {
        const extra = Math.min(p.amount, got - cost);
        addConflict(x, 'Duplicate payment', 'fin', d, sess, 'This parking was paid twice while a device was offline.');
        x.exception('duplicate', { tenantId: p.tenantId, facilityId: p.facilityId, sessionId: p.sessionId, deviceId: d.id, amount: extra, text: 'Collected twice. A refund request was created for approval' });
        p.reserved += extra;
        s.refunds.unshift({ id: x.ref('RF-'), tenantId: p.tenantId, facilityId: p.facilityId, paymentId: p.id, amount: extra, reason: 'Duplicate collection found after sync', by: 'system', byName: 'System', at: now, state: 'Requested', history: [{ at: now, text: 'Created automatically' }] });
        x.alert('High', 'Duplicate collection', { tenantId: p.tenantId, facilityId: p.facilityId, text: 'A visitor was charged twice. A refund is waiting for approval.' });
      }
    }
  }
  for (const e of s.exceptions) if (e.deviceId === d.id) e.synced = true;
  d.queue = d.queue.filter((q) => q.state === 'Quarantined'); d.cache = null; d.offlineSince = null; d.lastSeen = now; d.policy = 'applied';
}
function addConflict(x, type, cls, d, sess, text) {
  x.s.conflicts.unshift({ id: x.ref('CF-'), type, cls, tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, sessionId: sess?.id, at: x.now, state: 'Open', text, resolution: null });
  x.alert('High', 'Sync conflict', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${type} from ${d.name} needs review.` });
}
const editTenant = (x) => x.s.tenants.find((t) => t.id === x.u.tenantId);
const inTenant = (x, rec) => { if (rec.tenantId !== x.u?.tenantId) fail('NOT_FOUND', 'This record could not be found.'); return rec; };
function goOffline(x, d) { if (!d.cache) { const p = policyFor(x.s, d); d.cache = { ...p }; d.offlineSince = x.now; } }

function limiter(x, client) {
  const L = x.s.lookup[client] || (x.s.lookup[client] = { n: 0, until: 0 });
  if (L.until > x.now) fail('RATE', 'Too many attempts. Try again in ' + Math.ceil((L.until - x.now) / MIN) + ' minutes.', { minutes: Math.ceil((L.until - x.now) / MIN) });
  return { miss(code, text) { L.n++; if (L.n >= 5) { L.n = 0; L.until = x.now + 10 * MIN; } fail(code, text, { persist: true }); }, hit() { L.n = 0; } };
}
function sendReceipt(x, { paymentId, to, consent }, system) {
    const { s, now } = x, p = by(s.payments, paymentId, 'receipt');
    if (!system && x.actor.type === 'user') x.need('receipt.resend', { facilityId: p.facilityId });
    const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to || ''), sms = /^\+?1?\d{10}$/.test(String(to || '').replace(/[\s().-]/g, ''));
    if (!email && !sms) fail('VALIDATION', 'Enter an email address or a 10-digit mobile number.', { field: 'to' });
    if (!system && !consent) fail('VALIDATION', 'Confirm we can send the receipt.', { field: 'consent' });
    const st = s.outage.email || !s.platform.sending ? 'Sending' : 'Sent'; if (st === 'Sending') s.platform.queued++;
    p.deliveries.push({ at: now, channel: email ? 'Email' : 'Text', to: email ? to.replace(/^(.).*(@.*)$/, '$1•••$2') : '•••' + to.slice(-4), status: st }); return { status: st };
}
/* ---------- commands ---------- */
const C = {
  /* Visitor web */
  'visitor.lookup'(x, { tenantId, ref, plate, token, mode, client = 'web' }) {
    const { s } = x; if (s.outage.cloud) fail('OFFLINE', 'The service can’t be reached.');
    const lim = limiter(x, client);
    const t = by(s.tenants, tenantId);
    if (t.status === 'disabled' && Object.values(t.drain).every((d) => d.state === 'drained')) fail('GONE', 'Online parking services for this hospital are no longer available.');
    if (t.status === 'onboarding') fail('GONE', 'Online parking services for this hospital aren’t available yet.');
    const hit = s.sessions.find((y) => y.tenantId === tenantId && norm(y.ref) === norm(ref) && (mode !== 'plate' || (y.plate && norm(y.plate) === norm(plate))) && (!token || y.token === token));
    if (!hit || (mode === 'plate' && !norm(plate))) lim.miss('NOT_FOUND', 'We couldn’t find this ticket. Check the reference on your ticket and try again.');
    lim.hit(); return { sessionId: hit.id };
  },
  // A pass reference alone is never enough. The secret is in the pass QR, the pass link and printed on the pass.
  'visitor.passLookup'(x, { tenantId, ref, key, client = 'web' }) {
    const { s } = x; if (s.outage.cloud) fail('OFFLINE', 'The service can’t be reached.'); const lim = limiter(x, client);
    const e = s.entitlements.find((y) => y.tenantId === tenantId && norm(y.ref) === norm(ref)), v = e && Object.keys(e.keys).find((k) => norm(e.keys[k]) === norm(key));
    if (!v) lim.miss('NOT_FOUND', 'We couldn’t find this pass.');
    lim.hit(); if (+v !== e.credV) fail('REPLACED', 'This pass has been replaced.'); return { ref: e.ref, version: e.credV };
  },
  'visitor.receiptLookup'(x, { tenantId, ref, client = 'web' }) {
    const { s } = x; if (s.outage.cloud) fail('OFFLINE', 'The service can’t be reached.'); const lim = limiter(x, client);
    const p = s.payments.find((y) => y.tenantId === tenantId && y.receipt && norm(y.receipt) === norm(ref)); if (!p) lim.miss('NOT_FOUND', 'We couldn’t find this receipt.'); lim.hit(); return { paymentId: p.id };
  },

  /* Payments: start creates one attempt per session, resolve records the provider's answer. */
  'pay.start'(x, p) {
    const { s, now } = x; const d = p.deviceId ? by(s.devices, p.deviceId) : null;
    if (p.channel === 'attended') { x.need(p.productId ? 'pass.issue' : p.lostFee ? 'ticket.lost' : 'pay.assist', { facilityId: d.facilityId }); }
    if (d && ['revoked', 'retired', 'pending'].includes(d.status)) fail('UNAVAILABLE', 'This device is out of service.');
    if (d) { const ds = deviceState(s, d); if (!ds.usable && d.mode !== 'attended') fail('UNAVAILABLE', 'This device can’t take payments now.'); const cc = canCollect(s, d); if (!cc.ok) fail('TERMINAL', 'Card payment isn’t available here.', { reason: cc.reason }); } else {
      if (s.outage.cloud) fail('OFFLINE', 'The service can’t be reached.');
      if (s.outage.moneris) fail('PROVIDER', 'Online payment is temporarily unavailable. Pay at a pay station or the exit, or ask for help.');
    }
    let tenantId, facilityId, amount, sess = null;
    if (p.sessionId) {
      sess = by(s.sessions, p.sessionId, 'parking'); tenantId = sess.tenantId; facilityId = sess.facilityId;
      if (d && d.tenantId !== sess.tenantId) fail('NOT_FOUND', 'We couldn’t find this ticket.');
      if (d && d.facilityId !== sess.facilityId && isOffline(s, d)) fail('FACILITY', 'This ticket is for another facility. Payment here needs a connection.');
      if (sess.state !== 'Active') fail('CLOSED', 'This parking has ended.');
      if (sess.flags.includes('Provisional') && !d) fail('PROVISIONAL', 'Your entry hasn’t reached our system yet. Pay at a pay station or the exit.');
      const open = openAttempt(s, sess.id); if (open && (!d || !isOffline(s, d) || open.deviceId === d.id)) fail('LOCKED', 'A payment for this parking is already in progress. Please wait.', { attemptId: open.id });
    }
    const tenant = by(s.tenants, tenantId || d.tenantId); tenantId = tenant.id; facilityId = facilityId || d.facilityId;
    if (d) { const held = s.payments.find((y) => y.deviceId === d.id && ['pending', 'unknown'].includes(y.status)); if (held) fail('LOCKED', 'A payment is already in progress on this terminal. Check it first.', { attemptId: held.id }); }
    if (p.productId && tenant.status !== 'active') fail('UNAVAILABLE', 'Passes can’t be bought right now.');
    if (sess && tenant.status === 'disabled' && tenant.drain[sess.facilityId]?.state === 'drained') fail('GONE', 'Online parking services for this hospital are no longer available.');
    if (tenant.merchant.status !== 'valid') fail('PROVIDER', 'Online payment is temporarily unavailable.');
    let product = null, zeroPass = false;
    if (p.productId) {
      product = by(s.products, p.productId);
      if (product.tenantId !== tenantId || product.status !== 'published') fail('CHANGED', 'This pass has changed. Review the passes again.');
      if (p.productV !== product.version) fail('CHANGED', 'This pass has changed. Review the new price and terms.');
      if (!p.terms) fail('VALIDATION', 'Read and accept the pass terms.', { field: 'terms' });
      if (sess?.passRef) fail('COVERED', 'This parking is already covered by a pass.');
      if (sess && !product.facilities.includes(facilityId)) fail('FACILITY', 'This pass isn’t valid at this parking.');
      if (!sess) { if (!product.preEntry || product.type !== 'multi') fail('VALIDATION', 'This pass needs an active parking ticket.'); x.need('pass.issue', { facilityId }); }
      if (d && isOffline(s, d)) fail('OFFLINE', 'Pass purchase is unavailable right now.');
      const q = sess && quote(s, sess, now); amount = Math.max(0, product.price - (q ? q.credits : 0)); // what's already paid counts once toward the pass
      if (amount === 0) zeroPass = true;
    } else if (p.lostFee) { x.need('ticket.lost', { facilityId }); const tf = tariffOf(s, sess); if (!tf) fail('TARIFF', 'We can’t calculate this fee. Ask for help.'); amount = tf.lostFee; amount += Math.round(amount * tf.taxBp / 10000); } else {
      const q = quote(s, sess, now, { device: d }); amount = q.due;
      if (q.status === 'unknownTariff') fail('TARIFF', 'We can’t calculate this fee. Ask for help.');
      if (amount <= 0) fail('NOTHING_DUE', 'No payment is needed.');
      const held = p.amount != null && sess.holds?.find((h) => h.amount === p.amount && h.until >= now);
      if (held) amount = held.amount; // the amount shown stays valid until its hold ends
      else if (p.amount != null && p.amount !== amount) fail('CHANGED', 'The amount changed. Review the new amount.', { amount });
      if (sess.auth.state === 'reserved' && sess.auth.deviceId !== p.deviceId) fail('LOCKED', 'This ticket is being used at an exit.');
    }
    if (d && s.outage.moneris && (amount > 5000 || amount > d.offlineLeft)) fail('LIMIT', 'This amount is over the offline card limit.', { reason: 'limit' });
    const a = { id: x.id('pay'), tenantId, facilityId, sessionId: sess?.id || null, channel: p.channel, method: p.method || (d ? 'Card' : 'Visa'), amount, status: 'pending', at: now, resolvedAt: null, receipt: null, deviceId: d?.id || null, merchantV: tenant.merchant.version, synced: d ? !isOffline(s, d) : true, refunded: 0, reserved: 0, kind: product ? 'pass' : 'parking', productId: product?.id, productV: product?.version, lostFee: !!p.lostFee, deliveries: [], contact: p.contact || null };
    a.taxBp = (sess ? tariffOf(s, sess) : currentTariff(s, facilityId, now))?.taxBp ?? 0; a.tax = taxPart(amount, a.taxBp);
    s.payments.unshift(a); if (sess) x.line(sess, 'attempt', 'Payment started', { amount, channel: p.channel });
    if (zeroPass) { applyCapture(x, a); return { attemptId: a.id, amount: 0 }; } // already paid in full, so the pass is issued with no charge
    if (d && isOffline(s, d)) d.queue.push({ id: x.id('q'), type: 'Payment', sessionId: sess?.id, at: now, state: 'Queued' });
    return { attemptId: a.id, amount };
  },
  'quote.hold'(x, { sessionId, amount }) {
    const sess = by(x.s.sessions, sessionId, 'parking'), q = quote(x.s, sess, x.now);
    if (q.due !== amount) return { until: null };
    const until = x.now + 5 * MIN; sess.holds = [...(sess.holds || []).filter((h) => h.until >= x.now), { amount, until }]; return { until };
  },
  // Staff ask Moneris what happened to a payment that never answered. In the demo, the answer is chosen.
  'pay.inquire'(x, { attemptId, outcome }) {
    const a = inTenant(x, by(x.s.payments, attemptId, 'payment')); x.need('pay.inquire', { facilityId: a.facilityId });
    if (!['pending', 'unknown', 'authorized'].includes(a.status)) return { status: a.status };
    if (!['approved', 'declined'].includes(outcome)) fail('VALIDATION', 'Choose what Moneris says.', { field: 'outcome' });
    const r = C['pay.resolve'](x, { attemptId, outcome });
    for (const e of x.s.exceptions) if (e.kind === 'paymentUnknown' && e.sessionId === a.sessionId && e.state !== 'Resolved') { e.state = 'Resolved'; e.outcome = 'Checked with Moneris'; e.resolvedBy = x.who; e.resolvedAt = x.now; }
    return { ...r, corr: x.log('pay.inquire', a.receipt || a.id, { facilityId: a.facilityId, after: outcome }) };
  },
  'pay.resolve'(x, { attemptId, outcome }) {
    const { s, now } = x, a = by(s.payments, attemptId, 'payment');
    if (!['pending', 'unknown', 'authorized'].includes(a.status)) return { status: a.status, receipt: a.receipt }; // duplicate callbacks have one effect
    const d = a.deviceId ? by(s.devices, a.deviceId) : null, sess = s.sessions.find((y) => y.id === a.sessionId);
    if (outcome === 'approved') {
      if (d && s.outage.moneris) { d.offlineLeft -= a.amount; applyCapture(x, a, 'provisional'); if (d.offlineLeft <= 0) x.alert('Critical', 'Offline card limit reached', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} reached its offline card limit.` }); } else applyCapture(x, a);
      if (a.contact) sendReceipt(x, { paymentId: a.id, to: a.contact }, true);
    } else if (outcome === 'unknown' || outcome === 'authorized') { a.status = outcome; if (sess && !sess.flags.includes('Payment unknown')) sess.flags.push('Payment unknown'); } else { a.status = outcome; a.resolvedAt = now; if (sess) x.line(sess, 'attempt', outcome === 'declined' ? 'Payment declined' : 'Payment cancelled'); }
    if (sess && !['unknown', 'authorized'].includes(a.status)) sess.flags = sess.flags.filter((f) => f !== 'Payment unknown');
    return { status: a.status, receipt: a.receipt, proof: a.proof, entitlementRef: a.entitlementRef };
  },
  'receipt.send'(x, p) { return sendReceipt(x, p, false); },

  /* Entry device */
  'entry.issue'(x, { deviceId, plate, vehicle = true }) {
    const { s, now } = x, d = by(s.devices, deviceId); if (d.mode !== 'entry') fail('MODE', 'This is not an entry device.');
    if (!vehicle) fail('NO_VEHICLE', 'Please drive up to the machine.');
    const open = s.sessions.find((y) => y.entryDevice === d.id && y.state === 'Issued' && y.laneOpen); if (open) return { sessionId: open.id, reused: true };
    const ds = deviceState(s, d); if (ds.reason === 'emergency') fail('EMERGENCY', 'The gate is open. Proceed with caution.'); if (!ds.usable || !ds.tickets) fail('UNAVAILABLE', 'Tickets aren’t available here.', { reason: ds.reason });
    if (!currentTariff(s, d.facilityId, now)) fail('UNAVAILABLE', 'Tickets aren’t available here.', { reason: 'noTariff' });
    const sess = newSession(x, d, { plate: d.peripherals.camera === 'ok' ? plate || null : null }); sess.laneOpen = true;
    return { sessionId: sess.id };
  },
  'entry.credential'(x, { deviceId, code, plate }) {
    const { s, now } = x, d = by(s.devices, deviceId), ds = deviceState(s, d), off = isOffline(s, d);
    if (!ds.usable) fail('UNAVAILABLE', 'Entry isn’t available.', { reason: ds.reason });
    if (d.peripherals.scanner !== 'ok') fail('UNREADABLE', 'We couldn’t read this code. Try again or take a ticket.');
    const [kind, ref, v, key] = String(code).trim().split(':');
    if (kind === 'PERMIT') {
      const pm = s.permits.find((y) => y.ref === ref); if (!pm || pm.tenantId !== d.tenantId) fail('UNREADABLE', 'We couldn’t read this code. Try again or take a ticket.');
      if (!off && +v !== pm.credV) fail('REVOKED', 'This permit is no longer valid.', { staff: `Version ${v}; current version is ${pm.credV}` });
      if (pm.end < now || pm.status === 'expired') fail('EXPIRED', 'This permit has expired.');
      if (pm.status === 'draft') fail('REVOKED', 'This permit isn’t active yet.');
      // Offline, a change made after the outage began isn't known yet. A change made before it is.
      let stale = false; if (pm.status !== 'active') { if (!off || (pm.statusAt ?? 0) <= d.offlineSince) fail('REVOKED', 'This permit is no longer valid.'); stale = true; }
      if (!pm.facilities.includes(d.facilityId)) fail('FACILITY', 'Not valid at this parking.');
      const inUse = pm.activeSessionId && s.sessions.find((y) => y.id === pm.activeSessionId), known = !off || (inUse && (inUse.entryDevice === d.id || (inUse.synced && inUse.issuedAt <= d.offlineSince)));
      if (inUse && known) fail('IN_USE', 'This permit is already in use.');
      if (plate && !pm.plates.some((y) => norm(y) === norm(plate))) fail('VEHICLE', 'This vehicle isn’t registered on the permit.', { staff: `Read ${plate}` });
      const sess = newSession(x, d, { plate, permitRef: pm.ref, text: 'Staff permit accepted' }); sess.laneOpen = true; if (!plate) sess.flags.push('Plate not read');
      if (stale || +v !== pm.credV) sess.flags.push('Stale permit'); // accepted offline, risk recorded
      if (off) d.queue.push({ id: x.id('q'), type: 'Permit entry', sessionId: sess.id, at: now, state: 'Queued', dup: !!inUse });
      if (!inUse) pm.activeSessionId = sess.id; return { sessionId: sess.id, kind: 'permit' };
    }
    if (kind === 'PASS') {
      const e = s.entitlements.find((y) => y.ref === ref); if (!e || e.tenantId !== d.tenantId || !passKeyOk(e, v, key)) fail('UNREADABLE', 'We couldn’t read this code. Try again or take a ticket.');
      if (e.expiresAt < now || e.status === 'expired') fail('EXPIRED', 'This pass has expired.');
      if (!off && (+v !== e.credV || ['revoked', 'refunded', 'conflict'].includes(e.status))) fail('REVOKED', 'This pass is no longer valid.');
      if (!e.facilities.includes(d.facilityId)) fail('FACILITY', 'Not valid at this parking.');
      const usedElsewhere = e.activeSessionId && s.sessions.find((y) => y.id === e.activeSessionId);
      const knows = !off || (usedElsewhere && (usedElsewhere.entryDevice === d.id || (usedElsewhere.synced && usedElsewhere.issuedAt <= d.offlineSince)));
      if (usedElsewhere && knows) fail('IN_USE', 'This pass is already in use.');
      if (e.type === 'single' || e.status === 'exhausted' || (e.days.length >= e.total && !e.days.some((w) => w.end > now))) fail('EXHAUSTED', 'No days left on this pass.');
      const sess = newSession(x, d, { plate, passRef: e.ref, text: 'Patient pass accepted' }); sess.laneOpen = true;
      if (off) d.queue.push({ id: x.id('q'), type: 'Pass entry', sessionId: sess.id, at: now, state: 'Queued', dup: !!usedElsewhere });
      e.activeSessionId = sess.id; return { sessionId: sess.id, kind: 'pass' };
    }
    if (kind === 'T' || kind === 'P') fail('PURPOSE', 'This code isn’t for entry.');
    fail('UNREADABLE', 'We couldn’t read this code. Try again or take a ticket.');
  },
  'entry.release'(x, { deviceId, sessionId }) {
    const { s } = x, d = by(s.devices, deviceId), sess = by(s.sessions, sessionId);
    if (['revoked', 'retired', 'pending'].includes(d.status) || sess.state !== 'Issued' || !sess.laneOpen || sess.entryDevice !== d.id) fail('STATE', 'This ticket can’t open this gate.');
    const last = s.gateEvents.find((g) => g.deviceId === d.id && g.sessionId === sessionId); if (last?.state === 'Acknowledged') return { state: last.state };
    const ok = d.peripherals.barrier === 'ok'; x.gate(d, 'Entry', { sessionId, state: ok ? 'Acknowledged' : 'Failed' });
    if (!ok) {
      x.alert('Critical', 'Gate fault', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} did not open after a ticket was issued.` });
      if (!s.exceptions.some((e) => e.kind === 'gateFailure' && e.sessionId === sessionId)) x.exception('gateFailure', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId, deviceId: d.id, text: 'Entry gate did not open', synced: !isOffline(s, d) });
    }
    return { state: ok ? 'Acknowledged' : 'Failed' };
  },
  'entry.passage'(x, { deviceId, sessionId, outcome }) {
    const { s, now } = x, d = by(s.devices, deviceId), sess = by(s.sessions, sessionId), f = by(s.facilities, d.facilityId);
    if (sess.state !== 'Issued') return { state: sess.state };
    const cmd = s.gateEvents.find((g) => g.deviceId === d.id && g.sessionId === sessionId);
    if (outcome !== 'none' && cmd?.state !== 'Acknowledged') fail('NO_AUTH', 'The gate hasn’t opened for this ticket.');
    const e = sess.passRef && s.entitlements.find((y) => y.ref === sess.passRef), pm = sess.permitRef && s.permits.find((y) => y.ref === sess.permitRef);
    if (cmd) cmd.state = outcome === 'passed' ? 'Passage confirmed' : outcome === 'none' ? 'No passage' : 'Unknown';
    x.queue(d, 'Entry passage', sessionId);
    if (outcome === 'passed') {
      sess.state = 'Active'; sess.entryAt = now; sess.laneOpen = false; f.count++; f.countV++; f.countAt = now; x.line(sess, 'passage', 'Entry passage confirmed', { device: d.name });
      if (e && !e.days.some((w) => w.end > now)) e.days.push({ start: now, end: now + DAY, sessionId });
      const o = occupancy(s, f, now); if (o.available <= o.usable * (1 - by(s.tenants, d.tenantId).notify.occupancy / 100)) x.alert('Medium', 'Occupancy', { tenantId: d.tenantId, facilityId: f.id, text: `${f.name.en} is almost full.` });
    } else if (outcome === 'none') {
      sess.laneOpen = false; x.line(sess, 'passage', 'No vehicle passage. Ticket not used');
      if (e || pm) { sess.state = 'Cancelled'; if (e && e.activeSessionId === sess.id) e.activeSessionId = null; if (pm && pm.activeSessionId === sess.id) pm.activeSessionId = null; }
      if (!e && !pm) sess.state = 'Cancelled';
    } else { sess.laneOpen = false; sess.flags.push('Exception'); f.confidence = 'review'; x.line(sess, 'passage', 'Entry passage unclear. Needs review'); x.exception('ambiguous', { tenantId: d.tenantId, facilityId: f.id, sessionId, deviceId, text: 'Entry passage unclear' }); }
    return { state: sess.state };
  },

  /* Exit device */
  'exit.scan'(x, { deviceId, code }) {
    const { s, now } = x, d = by(s.devices, deviceId), ds = deviceState(s, d), off = isOffline(s, d);
    if (ds.reason === 'emergency') return { kind: 'emergency' };
    const barrierDown = !ds.usable && ds.reason === 'barrier'; // only a payment taken here a moment ago may still try the gate
    if (!ds.usable && !barrierDown) return { kind: 'unavailable', reason: ds.reason };
    const [kind, ref, v, key] = String(code).trim().split(':'); let sess = null, proofPaidUntil = null;
    const problem = (c, extra) => ({ kind: 'problem', code: c, ...extra });
    if (kind === 'T') sess = s.sessions.find((y) => norm(y.ref) === norm(ref));
    else if (kind === 'P') {
      sess = s.sessions.find((y) => norm(y.ref) === norm(ref)); if (!sess) return problem('unreadable');
      if (+v < sess.proofV && !off) return problem('superseded');
      if (sess.proofInvalid && !off) return problem('revoked', { sessionId: sess.id });
      const pr = (sess.proofs || []).find((y) => y.v === +v); if (!pr) return problem('unreadable'); proofPaidUntil = pr.until; (sess.proven || (sess.proven = {}))[d.id] = pr.at; // a signed proof carries its payments to an offline lane
    } else if (kind === 'PASS') { const e = s.entitlements.find((y) => y.ref === ref); if (!e || !passKeyOk(e, v, key)) return problem('unreadable'); if (!off && +v !== e.credV) return problem('revoked'); sess = s.sessions.find((y) => y.id === e.activeSessionId); if (!sess) return problem('notInside'); } else if (kind === 'PERMIT') { const pm = s.permits.find((y) => y.ref === ref); if (!pm) return problem('unreadable'); if (!off && +v !== pm.credV) return problem('revoked'); sess = s.sessions.find((y) => y.id === pm.activeSessionId); if (!sess) return problem('notInside'); } else return problem(kind === 'PLATE' ? 'plateOnly' : 'unreadable');
    if (!sess || sess.tenantId !== d.tenantId) return problem('unreadable');
    if (barrierDown && !s.payments.some((y) => y.sessionId === sess.id && y.deviceId === d.id && paidStates.includes(y.status) && now - y.resolvedAt < 5 * MIN)) return { kind: 'unavailable', reason: 'barrier' };
    if (sess.facilityId !== d.facilityId) return problem('facility', { facility: by(s.facilities, sess.facilityId).name });
    if (sess.state === 'Cancelled' || sess.state === 'Issued') return problem('cancelled');
    if (sess.state === 'Exited') {
      const local = sess.shadow?.[d.id];
      if (local === 'passed') return problem('used'); // this device's own record, so it works offline too
      const unseen = off && sess.exitAt > d.offlineSince && sess.exitDevice !== d.id && s.sessions.length;
      if (!unseen) return problem(sess.settledLost ? 'settled' : 'used');
      // The offline device can't know another exit already accepted this ticket. Both events are kept.
      if (!local) d.queue.push({ id: x.id('q'), type: 'Exit passage', sessionId: sess.id, at: now, state: 'Queued', dup: true });
      (sess.shadow || (sess.shadow = {}))[d.id] = 'authorized';
      const ok = d.peripherals.barrier === 'ok'; x.gate(d, 'Exit', { sessionId: sess.id, state: ok ? 'Acknowledged' : 'Failed' });
      if (!ok) {
        x.alert('Critical', 'Gate fault', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} did not open after authorization.` });
        if (!s.exceptions.some((e) => e.kind === 'gateFailure' && e.sessionId === sess.id && e.deviceId === d.id)) x.exception('gateFailure', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: sess.id, deviceId: d.id, text: 'Gate did not open after authorization', synced: false });
      }
      return { kind: ok ? 'proceed' : 'gateProblem', basis: 'paid', sessionId: sess.id, shadow: true };
    }
    if (sess.auth.state === 'review') return problem('review');
    if (sess.auth.state === 'reserved' && sess.auth.deviceId !== d.id && !off) return problem('otherExit');
    const open = openAttempt(s, sess.id); if (open && (!off || open.deviceId === d.id)) return { kind: 'pending', attemptId: open.id, sessionId: sess.id };
    const q = quote(s, sess, now, { device: d, proofPaidUntil });
    if (q.status === 'unknownTariff') return problem('tariff');
    if (q.due > 0) return { kind: 'due', sessionId: sess.id, amount: q.due, additional: q.status === 'additional', collect: canCollect(s, d) };
    return reserveExit(x, sess, d, q.coverage || q.status);
  },
  'exit.passage'(x, { deviceId, sessionId, outcome }) {
    const { s } = x, d = by(s.devices, deviceId), sess = by(s.sessions, sessionId);
    if (sess.state !== 'Active') return { state: sess.state };
    if (sess.auth.state !== 'reserved' || sess.auth.deviceId !== d.id) fail('NO_AUTH', 'This vehicle has no exit authorization at this gate.');
    const g = s.gateEvents.find((y) => y.deviceId === d.id && y.sessionId === sessionId); const set = (st) => { if (g) g.state = st; };
    if (outcome === 'passed' || outcome === 'tailgate') {
      set('Passage confirmed'); closeSession(x, sess, d); x.queue(d, 'Exit passage', sessionId); x.line(sess, 'exit', 'Exit passage confirmed', { device: d.name });
      if (outcome === 'tailgate') { by(s.facilities, d.facilityId).confidence = 'review'; x.exception('tailgate', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId, text: 'A second vehicle followed through the gate. Not matched to a ticket' }); x.alert('High', 'Unmatched passage', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId, text: `A second vehicle followed through ${d.name}.` }); }
    } else if (outcome === 'reversed') {
      set('Unknown'); sess.auth = { ...sess.auth, state: 'review' }; sess.flags.push('Exception'); x.line(sess, 'exit', 'Vehicle reversed after the gate opened. Needs review');
      x.exception('ambiguous', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId, deviceId, text: 'Vehicle reversed after the gate opened', synced: !isOffline(s, d) });
    } else if (outcome === 'none') { set('No passage'); sess.auth = sess.auth.prev || { state: 'none' }; x.line(sess, 'exit', 'Vehicle did not leave. Authorization released'); } else { set('Unknown'); sess.auth = { ...sess.auth, state: 'review' }; sess.flags.push('Exception'); by(s.facilities, d.facilityId).confidence = 'review'; x.line(sess, 'exit', 'Exit passage unclear. Needs review'); x.exception('ambiguous', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId, deviceId, text: 'Exit passage unclear', synced: !isOffline(s, d) }); }
    return { state: sess.state };
  },
  // A second vehicle used a ticket that another exit had already closed while this one was offline. It leaves the record and count alone.
  'exit.shadowPassage'(x, { deviceId, sessionId }) {
    const { s } = x, d = by(s.devices, deviceId), sess = by(s.sessions, sessionId), g = s.gateEvents.find((y) => y.deviceId === d.id && y.sessionId === sessionId);
    if (sess.shadow?.[d.id] !== 'authorized' || g?.state !== 'Acknowledged') fail('NO_AUTH', 'The gate hasn’t opened for this ticket.');
    sess.shadow[d.id] = 'passed'; g.state = 'Passage confirmed';
  },
  'gate.retry'(x, { deviceId, sessionId }) {
    const { s } = x, d = by(s.devices, deviceId), sess = by(s.sessions, sessionId);
    if (sess.auth.state !== 'reserved' || sess.auth.deviceId !== d.id) fail('NO_AUTH', 'No preserved authorization at this gate.');
    if (d.peripherals.barrier !== 'ok') return { kind: 'gateProblem', sessionId }; x.gate(d, 'Exit retry', { sessionId }); return { kind: 'proceed', sessionId, basis: sess.auth.basis };
  },
  'emergency.vehicle'(x, { deviceId }) {
    const { s, now } = x, d = by(s.devices, deviceId), f = by(s.facilities, d.facilityId);
    if (!f.emergency?.gates.some((g) => g.deviceId === d.id && g.result === 'opened')) fail('STATE', 'Emergency release isn’t active at this gate.');
    x.gate(d, 'Emergency passage', { state: 'Passage confirmed' }); f.confidence = 'review';
    if (d.mode === 'exit') x.exception('emergencyExit', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId, text: 'Vehicle left during emergency release. Ticket not scanned', synced: !isOffline(s, d) });
    f.emergency.passages = (f.emergency.passages || 0) + 1;
  },

  'kiosk.scan'(x, { deviceId, code }) {
    const { s, now } = x, d = by(s.devices, deviceId), ds = deviceState(s, d), off = isOffline(s, d); if (!ds.usable) fail('UNAVAILABLE', 'This pay station is out of service.', { reason: ds.reason });
    const [kind, ref, v] = String(code).trim().split(':'); const sess = ['T', 'P'].includes(kind) && s.sessions.find((y) => norm(y.ref) === norm(ref));
    if (!sess || sess.tenantId !== d.tenantId) fail('UNREADABLE', 'We couldn’t read this ticket. Try again.');
    if (sess.facilityId !== d.facilityId && off) fail('FACILITY', 'We can’t take payment for this parking now. Press Help.');
    if (kind === 'P') { const pr = (sess.proofs || []).find((y) => y.v === +v); if (!pr) fail('UNREADABLE', 'We couldn’t read this ticket. Try again.'); (sess.proven || (sess.proven = {}))[d.id] = pr.at; }
    if (sess.state === 'Exited') fail('USED', 'This ticket has already been used to exit.'); if (sess.state !== 'Active') fail('CANCELLED', 'This ticket isn’t active.');
    const open = openAttempt(s, sess.id); if (open && (!off || open.deviceId === d.id)) fail('LOCKED', 'A payment is in progress for this ticket. Please wait.');
    return { sessionId: sess.id, status: quote(s, sess, now, { device: d }).status };
  },

  /* Printing (kiosk and exit) */
  /* A restart: anything unfinished is recovered, never repeated. */
  'device.boot'(x, { deviceId }) {
    const { s } = x, d = by(s.devices, deviceId);
    for (const ss of s.sessions) {
      if (ss.state === 'Active' && ss.auth.state === 'reserved' && ss.auth.deviceId === d.id) { ss.auth = { ...ss.auth, state: 'review' }; ss.flags.includes('Exception') || ss.flags.push('Exception'); x.line(ss, 'exit', 'Device restarted with a gate open. Passage unknown, needs review'); x.exception('ambiguous', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: ss.id, deviceId: d.id, text: 'Device restarted before the passage was recorded', synced: !isOffline(s, d) }); by(s.facilities, d.facilityId).confidence = 'review'; }
      if (ss.state === 'Issued' && ss.laneOpen && ss.entryDevice === d.id && s.gateEvents.some((g) => g.sessionId === ss.id && g.state === 'Acknowledged')) { ss.laneOpen = false; ss.flags.push('Exception'); x.line(ss, 'passage', 'Device restarted with the gate open. Passage unknown, needs review'); x.exception('ambiguous', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: ss.id, deviceId: d.id, text: 'Device restarted before the entry passage was recorded', synced: !isOffline(s, d) }); }
    }
    for (const pay of s.payments) if (pay.deviceId === d.id && pay.status === 'pending') { pay.status = 'unknown'; x.exception('paymentUnknown', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: pay.sessionId, deviceId: d.id, amount: pay.amount, text: 'Device restarted during a payment. Check it before taking payment again', synced: !isOffline(s, d) }); }
  },
  'proof.print'(x, { deviceId, sessionId }) {
    const { s, now } = x, d = by(s.devices, deviceId), sess = by(s.sessions, sessionId);
    if (sess.state !== 'Active') fail('CLOSED', 'This parking has ended.');
    const q = quote(s, sess, now, { device: d }); if (q.due > 0 || !['paid'].includes(q.status)) fail('NOT_PAID', q.status === 'additional' ? 'More time has passed. Pay the extra amount first.' : 'There’s no exit pass for this ticket.');
    if (d.peripherals.printer !== 'ok') { if (!s.exceptions.some((e) => e.kind === 'printFailed' && e.sessionId === sessionId && e.state !== 'Resolved')) x.exception('printFailed', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId, deviceId, text: 'Exit pass did not print after payment' }); x.alert('Critical', 'Printer fault', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId, text: `${d.name} could not print an exit pass.` }); return { printed: false }; }
    const cur = (sess.proofs || []).find((y) => y.v === sess.proofV && y.until >= now);
    return { printed: true, code: cur ? `P:${sess.ref}:${cur.v}` : makeProof(x, sess, q) }; // same proof when still valid
  },

  /* Employee mode on a device */
  'device.login'(x, { deviceId, userId, password, mfa }) {
    const { s, now } = x, d = by(s.devices, deviceId), u = s.users.find((y) => y.id === userId), t = by(s.tenants, d.tenantId);
    if (policyFor(s, d).tenant === 'disabled') fail('DISABLED', 'This hospital’s account is no longer active. Contact MediGate.');
    const keepsGrant = isOffline(s, d) && u && d.grants[u.id] && x.now - d.grants[u.id] <= DAY; // access that was already granted lasts until it expires
    if (!u || (u.status !== 'active' && !keepsGrant) || u.locked || password !== 'demo' || u.tenantId !== t.id) fail('AUTH', 'Username or password incorrect.');
    if (!u.roles.some((r) => ['OP', 'SO', 'PM', 'HA'].includes(r))) fail('DENIED', 'Your role doesn’t use this device.');
    if (u.facilities !== 'all' && !u.facilities.includes(d.facilityId)) fail('SCOPE', 'You’re not assigned to this device.');
    if (u.devices.length && !u.devices.includes(d.id) && !u.roles.some((r) => ['HA', 'PM'].includes(r))) fail('SCOPE', 'You’re not assigned to this device.');
    if (isOffline(s, d)) { grantOk({ s, now, actor: { id: userId } }, d); if (u.status !== 'active') x.log('device.login.offline', d.name, { tenantId: d.tenantId, after: 'Deactivated user signed in with a grant that hasn’t expired' }); return { offline: true, until: d.grants[userId] + DAY }; }
    if (u.roles.some((r) => ['HA', 'PM'].includes(r)) && mfa !== '123456') fail('MFA', 'Enter the 6-digit code from your authenticator.');
    d.grants[userId] = now; return { offline: false, until: now + DAY };
  },
  'gate.override'(x, p) {
    if (!p.deviceId) fail('VALIDATION', 'Choose a gate.', { field: 'deviceId' });
    const { s } = x, d = by(s.devices, p.deviceId); x.need('gate.override', { facilityId: d.facilityId, deviceId: d.id }); if (d.status !== 'online') fail('STATE', 'This device isn’t in service.'); if (!['authorized', 'operational'].includes(p.purpose)) fail('VALIDATION', 'Choose why you’re opening the gate.', { field: 'purpose' }); x.reason(p);
    if (p.remote && isOffline(s, d)) fail('OFFLINE', 'This device is offline. Remote commands aren’t available.'); if (!p.remote) grantOk(x, d);
    if (p.atDevice && p.atDevice !== d.id) { const o = by(s.devices, p.atDevice); if (isOffline(s, o)) fail('OFFLINE', 'This device is offline, so it can’t open another gate.'); grantOk(x, o); }
    if (!['entry', 'exit'].includes(d.mode)) fail('MODE', 'This device has no gate.');
    if (p.sessionId) {
      const sess = inTenant(x, by(s.sessions, p.sessionId)); const q = quote(s, sess, x.now, { device: p.remote ? null : d });
      if (sess.facilityId !== d.facilityId) fail('FACILITY', 'That ticket is for another facility.');
      const mine = sess.auth.state === 'reserved' && sess.auth.deviceId === d.id; // already authorized at this gate, so it can be opened
      if (sess.auth.state === 'review') fail('REVIEW', 'This ticket is under review. A manager needs to decide first.');
      if (sess.auth.state === 'reserved' && !mine) fail('LOCKED', 'This ticket is being used at another exit.');
      if (sess.state === 'Active' && q.due > 0 && !mine) fail('UNPAID', 'This ticket has a balance. An override can’t waive it. Take payment or use an unpaid exit.');
      if (sess.state === 'Active' && d.mode === 'exit' && !mine) sess.auth = { state: 'reserved', basis: 'override', deviceId: d.id, prev: sess.auth.state === 'reserved' ? sess.auth.prev : sess.auth };
    } else if (d.mode === 'exit' && s.sessions.some((y) => y.auth.state === 'reserved' && y.auth.deviceId === d.id)) fail('LINK', 'A ticket is waiting at this gate. Link it to the override.');
    const ok = d.peripherals.barrier === 'ok'; const g = x.gate(d, 'Override', { state: ok ? 'Acknowledged' : 'Failed', sessionId: p.sessionId, reason: p.reason, remote: p.remote });
    return { state: g.state, corr: x.log('gate.override', d.name, { facilityId: d.facilityId, reason: `${p.purpose}. ${p.reason}`, after: g.state, tenantId: d.tenantId }) };
  },
  'gate.unpaid'(x, p) {
    const { s } = x, d = by(s.devices, p.deviceId); x.need('gate.unpaid', { facilityId: d.facilityId, deviceId: d.id }); x.reason(p); grantOk(x, d);
    if (d.mode !== 'exit' && d.mode !== 'attended') fail('MODE', 'Use an exit device.');
    const gateDev = d.mode === 'exit' ? d : by(s.devices, p.gateId || s.devices.find((y) => y.facilityId === d.facilityId && y.mode === 'exit')?.id); let amount = 0, sess = null;
    if (gateDev.tenantId !== d.tenantId || gateDev.facilityId !== d.facilityId || gateDev.mode !== 'exit' || gateDev.status !== 'online') fail('FACILITY', 'That gate isn’t available for this exit.');
    if (gateDev.id !== d.id && (isOffline(s, d) || isOffline(s, gateDev))) fail('OFFLINE', 'An offline device can only open its own gate.');
    if (d.mode === 'attended' && !x.u.roles.includes('HA') && !x.u.roles.includes('PM') && !can(s, x.actor, 'gate.unpaid', { facilityId: d.facilityId, deviceId: gateDev.id })) fail('DENIED', 'That gate isn’t assigned to you.');
    if (p.sessionId) {
      sess = by(s.sessions, p.sessionId); if (sess.tenantId !== d.tenantId || sess.facilityId !== d.facilityId) fail('FACILITY', 'That ticket is for another facility.');
      if (sess.state !== 'Active') fail('STATE', 'This vehicle is not inside.');
      amount = quote(s, sess, x.now, { device: d }).due; sess.auth = { state: 'reserved', basis: 'unpaid', deviceId: gateDev.id, prev: sess.auth }; x.line(sess, 'unpaid', 'Unpaid exit authorized. This is not a payment', { reason: p.reason });
    } else if (!norm(p.plate)) fail('VALIDATION', 'Enter the plate when there’s no ticket.', { field: 'plate' });
    const e = x.exception('unpaid', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: sess?.id, deviceId: d.id, amount, reason: p.reason, text: sess ? 'Unpaid exit' : 'Unpaid exit, no ticket', synced: !isOffline(s, d) });
    if (p.plate) e.plate = p.plate; x.queue(d, 'Unpaid exit', sess?.id);
    const ok = gateDev.peripherals.barrier === 'ok'; x.gate(gateDev, 'Unpaid exit', { sessionId: sess?.id, reason: p.reason, state: ok ? 'Acknowledged' : 'Failed' });
    return { exceptionId: e.id, state: ok ? 'Acknowledged' : 'Failed', gateId: gateDev.id, sessionId: sess?.id, corr: x.log('gate.unpaid', gateDev.name, { facilityId: d.facilityId, reason: p.reason, after: e.id, tenantId: d.tenantId }) };
  },
  'emergency.release'(x, p) {
    const { s, now } = x; const ids = p.deviceIds || []; const f = by(s.facilities, p.facilityId); x.need('emergency.release', { facilityId: f.id });
    if (!p.category) fail('VALIDATION', 'Choose a reason.', { field: 'category' }); if (p.remote) x.reauth(p); else grantOk(x, by(s.devices, p.atDevice));
    const isHA = x.u.roles.includes('HA'); const all = s.devices.filter((d) => d.facilityId === f.id && ['entry', 'exit'].includes(d.mode) && !['retired', 'pending', 'revoked'].includes(d.status));
    const targets = p.all ? all : all.filter((d) => ids.includes(d.id));
    if (p.all && !isHA) fail('DENIED', 'Only a Hospital Admin can release every gate in a facility.');
    if (!targets.length) fail('VALIDATION', 'Choose at least one gate.'); if (!isHA) targets.forEach((d) => x.need('emergency.release', { facilityId: f.id, deviceId: d.id }));
    const local = p.atDevice && by(s.devices, p.atDevice);
    const gates = targets.map((d) => ({ deviceId: d.id, result: d.id !== p.atDevice && (isOffline(s, d) || (local && isOffline(s, local))) ? 'unreachable' : d.peripherals.barrier === 'ok' ? 'opened' : 'failed' }));
    gates.forEach((g) => { if (f.emergency?.gates.find((y) => y.deviceId === g.deviceId)?.result === 'opened') g.result = 'opened'; }); // a gate that's open stays open
    const prev = f.emergency?.gates.filter((g) => !targets.some((d) => d.id === g.deviceId)) || [];
    f.emergency = { at: f.emergency?.at || now, by: x.who, category: p.category, note: p.note || '', gates: [...prev, ...gates], passages: f.emergency?.passages || 0 };
    for (const g of gates) x.gate(by(s.devices, g.deviceId), 'Emergency release', { state: g.result === 'opened' ? 'Acknowledged' : g.result === 'failed' ? 'Failed' : 'Expired', reason: p.category, remote: p.remote });
    x.alert('Critical', 'Emergency mode', { tenantId: f.tenantId, facilityId: f.id, text: `Emergency release is active at ${f.name.en}.`, unique: true });
    return { gates, corr: x.log('emergency.release', f.name.en, { facilityId: f.id, reason: p.category + (p.note ? ': ' + p.note : ''), after: gates.map((g) => g.deviceId + ' ' + g.result).join(', '), tenantId: f.tenantId }) };
  },
  'emergency.reset'(x, p) {
    const { s, now } = x, f = by(s.facilities, p.facilityId); x.need('emergency.reset', { facilityId: f.id }); x.reason(p);
    if (!f.emergency) fail('STATE', 'There’s no active emergency at this facility.'); if (!p.checklist) fail('VALIDATION', 'Complete the safety checklist.', { field: 'checklist' });
    const isHA = x.u.roles.includes('HA'); const mine = f.emergency.gates.filter((g) => isHA || can(s, x.actor, 'emergency.reset', { facilityId: f.id, deviceId: g.deviceId }));
    if (!mine.length) fail('DENIED', 'None of these gates are assigned to you.');
    const local = !p.remote && p.atDevice ? by(s.devices, p.atDevice) : null; if (local) grantOk(x, local);
    const unreachable = (g) => { const gd = by(s.devices, g.deviceId); if (p.remote) return isOffline(s, gd); if (local) return g.deviceId !== local.id && (isOffline(s, local) || isOffline(s, gd)); return false; };
    // Only a gate that actually opened needs a reset. One that never opened, or was retired, doesn't hold the emergency open.
    const left = f.emergency.gates.filter((g) => g.result === 'opened' && by(s.devices, g.deviceId).status !== 'retired' && (!mine.includes(g) || unreachable(g)));
    const results = mine.map((g) => ({ deviceId: g.deviceId, result: left.includes(g) ? 'unreachable' : 'reset' }));
    if (!left.length) { f.postEmergency = { from: f.emergency.at, to: now, passages: f.emergency.passages || 0 }; f.emergency = null; } else f.emergency.gates = left;
    for (const r of results) x.gate(by(s.devices, r.deviceId), 'Emergency reset', { state: r.result === 'reset' ? 'Acknowledged' : 'Expired', reason: p.reason, remote: p.remote });
    return { results, corr: x.log('emergency.reset', f.name.en, { facilityId: f.id, reason: p.reason, tenantId: f.tenantId }) };
  },
  'ticket.manual'(x, p) {
    const { s, now } = x, d = by(s.devices, p.deviceId); x.need('ticket.issue', { facilityId: d.facilityId }); x.reason(p); grantOk(x, d);
    const st = by(s.tenants, d.tenantId).status; if (st !== 'active') fail('SUSPENDED', 'New entries are blocked.'); if (d.peripherals.printer !== 'ok') fail('PRINTER', 'The printer isn’t ready.');
    const at = p.minutesAgo ? now - p.minutesAgo * MIN : now; if (p.minutesAgo && !x.u.roles.some((r) => ['PM', 'HA'].includes(r))) fail('DENIED', 'Only a Parking Manager or Hospital Admin can set an earlier entry time.');
    const sess = newSession(x, d, { plate: p.plate, text: 'Ticket issued by staff' }); sess.state = 'Active'; sess.issuedAt = at; sess.entryAt = at; x.line(sess, 'correction', 'Manual ticket', { reason: p.reason });
    const f = by(s.facilities, d.facilityId); f.count++; f.countV++; x.log('ticket.manual', sess.ref, { facilityId: f.id, reason: p.reason, tenantId: d.tenantId }); return { sessionId: sess.id };
  },
  'ticket.lost'(x, p) {
    // A match keeps its own fee. No match creates one exception session that owes the lost-ticket fee.
    const { s, now } = x, d = by(s.devices, p.deviceId); x.need('ticket.lost', { facilityId: d.facilityId }); x.reason(p); grantOk(x, d);
    if (d.mode !== 'attended') fail('MODE', 'Lost tickets need a staffed booth.');
    if (p.sessionId) { const ss = inTenant(x, by(s.sessions, p.sessionId)); ss.flags.push('Lost ticket'); x.line(ss, 'lost', 'Matched as a lost ticket', { reason: p.reason }); x.log('ticket.lost', ss.ref, { facilityId: ss.facilityId, reason: p.reason }); return { sessionId: ss.id, lostFee: false }; }
    const sess = newSession(x, d, { plate: p.plate?.trim() || null, text: 'Lost ticket, no match found' }); sess.state = 'Active'; sess.entryAt = now; sess.flags.push('Lost ticket', 'Exception'); sess.lostNoMatch = true;
    x.exception('lostTicket', { tenantId: d.tenantId, facilityId: d.facilityId, sessionId: sess.id, deviceId: d.id, text: 'Lost ticket with no matching session', reason: p.reason }); x.log('ticket.lost', sess.ref, { facilityId: d.facilityId, reason: p.reason });
    return { sessionId: sess.id, lostFee: true };
  },
  'exception.note'(x, { id, note }) { const e = by(x.s.exceptions, id); if (!x.u) fail('DENIED', 'Sign in first.'); inTenant(x, e); x.need('session.read', { facilityId: e.facilityId }); if (!['HA', 'PM', 'FM', 'OP', 'SO'].some((r) => x.u.roles.includes(r))) fail('DENIED', 'You can read this, but not change it.'); if (e.state === 'Resolved') fail('CONFLICT', 'This was already resolved.'); e.note = (e.note ? e.note + '\n' : '') + note; e.state = e.state === 'Open' ? 'In review' : e.state; },

  /* Sessions (portal and booth) */
  'session.viewImage'(x, p) { const sess = inTenant(x, by(x.s.sessions, p.sessionId)); x.need('image.view', { facilityId: sess.facilityId }); return { corr: x.log('plate.image.view', sess.ref, { facilityId: sess.facilityId }) }; },
  'session.plate'(x, p) {
    const sess = inTenant(x, by(x.s.sessions, p.sessionId)); x.need('session.plate', { facilityId: sess.facilityId }); x.reason(p);
    if (!norm(p.value)) fail('VALIDATION', 'Enter the plate.', { field: 'value' }); const before = sess.plate; sess.plate = p.value.toUpperCase().trim(); sess.flags.includes('Correction') || sess.flags.push('Correction');
    x.line(sess, 'correction', 'Plate corrected', { before, after: sess.plate, reason: p.reason }); return { corr: x.log('session.plate', sess.ref, { facilityId: sess.facilityId, before, after: sess.plate, reason: p.reason }) };
  },
  'session.time'(x, p) {
    const sess = inTenant(x, by(x.s.sessions, p.sessionId)); x.need('session.time', { facilityId: sess.facilityId }); x.reason(p); const f = p.field, before = sess[f];
    if (!['entryAt', 'exitAt'].includes(f) || !Number.isFinite(p.value)) fail('VALIDATION', 'Enter a valid date and time.', { field: 'value' });
    if (p.seen !== undefined && p.seen !== before) fail('CONFLICT', 'This record changed. Reload to review.');
    if (p.value > x.now) fail('VALIDATION', 'The time can’t be in the future.', { field: 'value' }); if (f === 'exitAt' && p.value < sess.entryAt) fail('VALIDATION', 'Exit can’t be before entry.', { field: 'value' }); if (f === 'entryAt' && sess.exitAt && p.value > sess.exitAt) fail('VALIDATION', 'Entry can’t be after exit.', { field: 'value' });
    if (f === 'exitAt' && sess.state !== 'Exited') { if (sess.state !== 'Active') fail('STATE', 'This ticket was never used.'); closeSession(x, sess, null, p.value); } else sess[f] = p.value;
    sess.flags.includes('Correction') || sess.flags.push('Correction'); x.line(sess, 'correction', f === 'entryAt' ? 'Entry time corrected' : 'Exit time corrected', { before, after: p.value, reason: p.reason });
    return { corr: x.log('session.time', sess.ref, { facilityId: sess.facilityId, before, after: p.value, reason: p.reason }) };
  },
  'session.waive'(x, p) {
    const sess = inTenant(x, by(x.s.sessions, p.sessionId)); x.need('session.waive', { facilityId: sess.facilityId }); x.reason(p); const q = quote(x.s, sess, x.now);
    if (!(p.newAmount >= 0)) fail('VALIDATION', 'The new amount can’t be less than $0.00.', { field: 'newAmount' }); if (p.newAmount >= q.due) fail('VALIDATION', 'Enter an amount lower than the amount due.', { field: 'newAmount' });
    sess.adjustments.push({ at: x.now, amount: p.newAmount - q.due, by: x.who, reason: p.reason }); x.line(sess, 'adjustment', 'Amount adjusted. This is not a payment', { before: q.due, after: p.newAmount, reason: p.reason, money: true });
    return { corr: x.log('session.waive', sess.ref, { facilityId: sess.facilityId, before: q.due, after: p.newAmount, reason: p.reason }) };
  },
  'session.cancel'(x, p) {
    const sess = inTenant(x, by(x.s.sessions, p.sessionId)); x.need('session.cancel', { facilityId: sess.facilityId }); x.reason(p); if (sess.state !== 'Issued') fail('STATE', 'Only an unused ticket can be cancelled.');
    sess.state = 'Cancelled'; sess.laneOpen = false; const ce = sess.passRef && x.s.entitlements.find((y) => y.ref === sess.passRef), cp = sess.permitRef && x.s.permits.find((y) => y.ref === sess.permitRef); if (ce && ce.activeSessionId === sess.id) ce.activeSessionId = null; if (cp && cp.activeSessionId === sess.id) cp.activeSessionId = null;
    x.line(sess, 'cancel', 'Ticket cancelled', { reason: p.reason }); return { corr: x.log('session.cancel', sess.ref, { facilityId: sess.facilityId, reason: p.reason }) };
  },
  'session.convert'(x, p) {
    const { s } = x, sess = inTenant(x, by(s.sessions, p.sessionId)); x.need('session.convert', { facilityId: sess.facilityId }); x.reason(p); const pm = inTenant(x, by(s.permits, p.permitRef, 'permit'));
    if (sess.state !== 'Active') fail('STATE', 'Only active parking can be converted.'); if (pm.activeSessionId) fail('IN_USE', 'This permit already has a vehicle inside.');
    if (!pm.facilities.includes(sess.facilityId) || pm.start > sess.entryAt || pm.end < sess.entryAt || !['active'].includes(pm.status)) fail('ELIGIBLE', 'This permit wasn’t valid here when the vehicle entered.');
    sess.permitRef = pm.ref; pm.activeSessionId = sess.id; sess.flags.push('Converted'); x.line(sess, 'correction', `Converted to staff permit ${pm.ref}`, { reason: p.reason });
    const paid = s.payments.filter((y) => y.sessionId === sess.id && y.status === 'captured' && refundable(y) > 0); return { paid: paid.map((y) => y.id), corr: x.log('session.convert', sess.ref, { facilityId: sess.facilityId, after: pm.ref, reason: p.reason }) };
  },
  'passage.resolve'(x, p) {
    const { s, now } = x, e = inTenant(x, by(s.exceptions, p.exceptionId)); x.need('passage.resolve', { facilityId: e.facilityId }); x.reason(p); if (e.kind !== 'ambiguous') fail('STATE', 'This exception isn’t about a passage.'); if (e.state === 'Resolved') fail('CONFLICT', 'This was already decided. Reload to review.');
    const sess = by(s.sessions, e.sessionId), f = by(s.facilities, e.facilityId), entry = sess.state === 'Issued';
    if (p.decision === 'review') { e.state = 'In review'; e.note = p.reason; return; }
    if (entry) { const ee = sess.passRef && s.entitlements.find((y) => y.ref === sess.passRef), pp = sess.permitRef && s.permits.find((y) => y.ref === sess.permitRef); if (p.decision === 'passed') { sess.state = 'Active'; sess.entryAt = e.at; f.count++; f.countV++; if (ee && !ee.days.some((w) => w.end > e.at)) ee.days.push({ start: e.at, end: e.at + DAY, sessionId: sess.id }); } else { sess.state = 'Cancelled'; if (ee && ee.activeSessionId === sess.id) ee.activeSessionId = null; if (pp && pp.activeSessionId === sess.id) pp.activeSessionId = null; } } else if (sess.state === 'Active') { if (p.decision === 'passed') closeSession(x, sess, null, e.at); else sess.auth = sess.auth.prev || { state: 'none' }; }
    sess.flags = sess.flags.filter((y) => y !== 'Exception'); e.state = 'Resolved'; e.outcome = p.decision === 'passed' ? 'Passage confirmed' : 'No passage confirmed'; e.note = p.reason;
    if (!s.exceptions.some((y) => y.facilityId === f.id && ['ambiguous', 'tailgate'].includes(y.kind) && y.state !== 'Resolved')) f.confidence = 'ok';
    x.line(sess, 'correction', e.outcome, { reason: p.reason }); return { corr: x.log('passage.resolve', sess.ref, { facilityId: f.id, after: e.outcome, reason: p.reason }) };
  },
  'longstay.record'(x, p) { const sess = inTenant(x, by(x.s.sessions, p.sessionId)); x.need('longstay.record', { facilityId: sess.facilityId }); x.reason(p); if (!p.outcome) fail('VALIDATION', 'Choose an outcome.', { field: 'outcome' }); x.s.investigations[sess.id] = { at: x.now, outcome: p.outcome, note: p.reason, by: x.who }; x.line(sess, 'note', 'Long stay: ' + p.outcome, { reason: p.reason }); return { corr: x.log('longstay.record', sess.ref, { facilityId: sess.facilityId, after: p.outcome, reason: p.reason }) }; },

  /* Live operations */
  'occupancy.set'(x, p) {
    const f = inTenant(x, by(x.s.facilities, p.facilityId)); x.need('occupancy.edit', { facilityId: f.id }); x.reason(p);
    if (!Number.isInteger(p.count) || p.count < 0) fail('VALIDATION', 'Enter a whole number, 0 or more.', { field: 'count' }); if (p.seen !== f.countV) fail('CONFLICT', `The count changed to ${f.count} while you were editing. Review and submit again.`, { v: f.countV });
    const before = f.count; f.count = p.count; f.countV++; f.countAt = x.now; f.confidence = 'ok'; f.history.unshift({ at: x.now, text: `Count set from ${before} to ${p.count}`, by: x.who, reason: p.reason });
    return { corr: x.log('occupancy.set', f.name.en, { facilityId: f.id, before, after: p.count, reason: p.reason }) };
  },
  'congestion.add'(x, p) {
    (p.facilities || []).forEach((f) => x.need('congestion.edit', { facilityId: f })); if (!p.facilities?.length) fail('VALIDATION', 'Choose a facility.', { field: 'facilities' }); x.reason(p); if (!(p.minutes > 0)) fail('VALIDATION', 'Enter how many minutes to add.', { field: 'minutes' });
    const ex = { id: x.id('ext'), tenantId: x.u.tenantId, facilities: p.facilities, minutes: p.minutes, from: p.from ?? x.now - 30 * MIN, to: p.to ?? x.now + 60 * MIN, createdAt: x.now, by: x.who, reason: p.reason, endedAt: null }; x.s.extensions.unshift(ex);
    for (const ss of x.s.sessions.filter((y) => y.state === 'Active' && p.facilities.includes(y.facilityId))) { const q = quote(x.s, ss, x.now); if (q.status === 'paid' && q.extended) { const last = (ss.proofs || []).at(-1); if (last) last.until = q.graceUntil; } }
    return { corr: x.log('congestion.add', p.facilities.join(', '), { after: p.minutes + ' min', reason: p.reason }) };
  },
  'congestion.end'(x, p) { const ex = inTenant(x, by(x.s.extensions, p.id)); ex.facilities.forEach((f) => x.need('congestion.edit', { facilityId: f })); x.reason(p); ex.endedAt = x.now; return { corr: x.log('congestion.end', p.id, { reason: p.reason }) }; },
  'alert.ack'(x, { id, resolve, note }) { const a = by(x.s.alerts, id); if (x.actor.type === 'user') { inTenant(x, a); x.need('alert.ack'); } a.state = resolve ? 'resolved' : 'acknowledged'; a.note = note; a.ackBy = x.who; },
  'postEmergency.close'(x, { facilityId }) { x.need('passage.resolve', { facilityId }); by(x.s.facilities, facilityId).postEmergency = null; x.log('emergency.review', facilityId, { facilityId }); },

  /* Refunds, disputes, finance */
  'refund.request'(x, p) {
    const { s, now } = x, pay = inTenant(x, by(s.payments, p.paymentId, 'payment')); x.need('refund.request', { facilityId: pay.facilityId }); x.reason(p);
    if (pay.status !== 'captured') fail('STATE', 'Only a confirmed payment can be refunded.'); if (pay.toPass) fail('STATE', 'This payment was applied to a pass. Refund the pass instead.');
    if (s.disputes.some((y) => y.paymentId === pay.id && y.status !== 'Won')) fail('DISPUTE', 'This payment has a chargeback, so it can’t be refunded.');
    const sess = s.sessions.find((y) => y.id === pay.sessionId); if (sess?.auth.state === 'reserved') fail('CONFLICT', 'The vehicle is at an exit now. Try again when it has left.');
    if (!Number.isInteger(p.amount) || p.amount <= 0) fail('VALIDATION', 'Enter an amount more than $0.00.', { field: 'amount' }); if (p.amount > refundable(pay)) fail('BALANCE', 'This is more than the amount left to refund.', { field: 'amount' });
    const e = pay.entitlementRef && s.entitlements.find((y) => y.ref === pay.entitlementRef); if (e?.activeSessionId) fail('STATE', 'This pass is in use. Request the refund after the vehicle leaves.');
    pay.reserved += p.amount; const r = { id: x.ref('RF-'), tenantId: pay.tenantId, facilityId: pay.facilityId, paymentId: pay.id, amount: p.amount, reason: p.reason, by: x.actor.id, byName: x.who, at: now, state: 'Requested', history: [{ at: now, text: 'Requested by ' + x.who }] };
    s.refunds.unshift(r); x.alert('Medium', 'Refund waiting', { tenantId: pay.tenantId, facilityId: pay.facilityId, text: 'A refund request needs approval.' }); return { refundId: r.id, corr: x.log('refund.request', r.id, { facilityId: pay.facilityId, after: p.amount, reason: p.reason }) };
  },
  'refund.decide'(x, p) {
    const { s, now } = x, r = inTenant(x, by(s.refunds, p.refundId, 'refund')); x.need('refund.decide', { facilityId: r.facilityId }); if (r.by === x.actor.id) fail('SELF', 'You can’t approve or reject your own refund request.');
    if (r.state !== 'Requested') fail('CONFLICT', 'This refund has already been decided. Reload to review.'); x.reason(p); x.reauth(p); const pay = by(s.payments, r.paymentId);
    if (p.approve) recheckRefund(x, r, pay);
    if (!p.approve) { pay.reserved -= r.amount; r.state = 'Rejected'; } else if (s.outage.moneris) { r.state = 'Pending'; x.alert('High', 'Refund pending', { tenantId: r.tenantId, facilityId: r.facilityId, text: 'A refund has no answer from Moneris yet. Check it before trying again.' }); } else finishRefund(x, r, pay);
    r.decidedBy = x.who; r.history.push({ at: now, text: (p.approve ? 'Approved by ' : 'Rejected by ') + x.who, note: p.reason }); return { state: r.state, corr: x.log('refund.decide', r.id, { facilityId: r.facilityId, after: r.state, reason: p.reason }) };
  },
  'refund.check'(x, { refundId }) { const r = inTenant(x, by(x.s.refunds, refundId)); x.need('refund.decide', { facilityId: r.facilityId }); if (r.state !== 'Pending') return { state: r.state }; recheckRefund(x, r, by(x.s.payments, r.paymentId)); if (x.s.outage.moneris) fail('PROVIDER', 'Moneris still can’t be reached. Nothing was sent again.'); finishRefund(x, r, by(x.s.payments, r.paymentId)); return { state: r.state }; },
  'dispute.add'(x, p) {
    const pay = inTenant(x, by(x.s.payments, p.paymentId, 'payment')); x.need('dispute.submit', { facilityId: pay.facilityId }); x.reason(p); if (!p.caseRef?.trim()) fail('VALIDATION', 'Enter the provider’s case number.', { field: 'caseRef' }); if (x.s.disputes.some((y) => y.tenantId === pay.tenantId && norm(y.caseRef) === norm(p.caseRef))) fail('DUPLICATE', 'This case is already recorded.', { field: 'caseRef' });
    const d = { id: x.ref('DP-'), tenantId: pay.tenantId, facilityId: pay.facilityId, paymentId: pay.id, amount: pay.amount, caseRef: p.caseRef, status: 'Open', at: x.now, reason: p.reason, by: x.who }; x.s.disputes.unshift(d);
    const ss = x.s.sessions.find((y) => y.id === pay.sessionId); if (ss && !ss.flags.includes('Chargeback')) ss.flags.push('Chargeback'); return { corr: x.log('dispute.add', d.id, { facilityId: pay.facilityId, reason: p.reason }) };
  },
  'dispute.update'(x, p) { const d = inTenant(x, by(x.s.disputes, p.id)); x.need('dispute.update', { facilityId: d.facilityId }); x.reason(p); const before = d.status; if (!['Evidence sent', 'Won', 'Lost', 'Closed'].includes(p.status)) fail('VALIDATION', 'Choose a status.', { field: 'status' }); d.status = p.status; return { corr: x.log('dispute.update', d.id, { before, after: p.status, reason: p.reason }) }; },
  'exception.resolve'(x, p) {
    const e = inTenant(x, by(x.s.exceptions, p.id)); const act = ['unpaid', 'emergencyExit', 'lostTicket', 'gateFailure', 'printFailed', 'tailgate'].includes(e.kind) ? 'unpaid.resolve' : 'finexc.resolve'; x.need(act, { facilityId: e.facilityId }); if (e.kind === 'ambiguous') fail('STATE', 'Decide the passage instead.'); if (e.state === 'Resolved') fail('CONFLICT', 'This was already resolved. Reload to review.'); if (!p.outcome) fail('VALIDATION', 'Choose an outcome.', { field: 'outcome' }); x.reason(p);
    e.state = 'Resolved'; e.outcome = p.outcome; e.note = p.reason; e.resolvedBy = x.who; e.resolvedAt = x.now; const f = by(x.s.facilities, e.facilityId);
    if (!x.s.exceptions.some((y) => y.facilityId === f.id && ['ambiguous', 'tailgate'].includes(y.kind) && y.state !== 'Resolved') && !f.emergency) f.confidence = 'ok'; return { corr: x.log('exception.resolve', e.id, { facilityId: e.facilityId, after: p.outcome, reason: p.reason }) };
  },
  'recon.review'(x, p) { x.need('recon.review'); x.reason(p); const pay = inTenant(x, by(x.s.payments, p.paymentId)); pay.reviewed = { by: x.who, at: x.now, note: p.reason }; return { corr: x.log('recon.review', pay.receipt || pay.id, { reason: p.reason }) }; },
  'settlement.import'(x, { name }) {
    x.need('settlement.import', { facilityId: undefined }); const hash = norm(name); if (!hash) fail('VALIDATION', 'Choose a settlement file.', { field: 'name' }); if (x.s.settlements.some((y) => y.hash === hash && y.tenantId === x.u.tenantId)) return { duplicate: true };
    const open = x.s.payments.filter((y) => y.tenantId === x.u.tenantId && y.status === 'captured' && !y.settled); open.forEach((y) => { y.settled = true; });
    x.s.settlements.unshift({ id: x.ref('SB-'), tenantId: x.u.tenantId, at: x.now, source: 'File', status: 'Imported', hash, total: open.reduce((n, y) => n + y.amount, 0) }); x.log('settlement.import', name); return { matched: open.length };
  },
  'conflict.resolve'(x, p) { const c = inTenant(x, by(x.s.conflicts, p.id)); x.need(c.cls === 'fin' ? 'conflict.fin' : 'conflict.op', { facilityId: c.facilityId }); if (!p.resolution) fail('VALIDATION', 'Choose a resolution.', { field: 'resolution' }); x.reason(p); if (c.state === 'Resolved') fail('CONFLICT', 'This was already resolved. Reload to review.'); c.state = 'Resolved'; c.resolution = p.resolution; c.note = p.reason; return { corr: x.log('conflict.resolve', c.id, { facilityId: c.facilityId, after: p.resolution, reason: p.reason }) }; },

  /* Passes and permits */
  'pass.reissue'(x, p) { const { s } = x, e = by(s.entitlements, p.ref, 'pass'); if (e.tenantId !== x.u?.tenantId) fail('NOT_FOUND', 'This pass could not be found.'); x.need('pass.reissue'); if (p.deviceId && isOffline(s, by(s.devices, p.deviceId))) fail('OFFLINE', 'A pass can’t be replaced while this device is offline.'); x.reason(p); if (e.status !== 'active') fail('STATE', 'Only an active pass can be replaced.'); e.credV++; e.keys[e.credV] = secret(); e.history.unshift({ at: x.now, text: `Version ${e.credV} issued. Earlier versions no longer work online`, reason: p.reason }); return { code: passCode(e), corr: x.log('pass.reissue', e.ref, { before: e.credV - 1, after: e.credV, reason: p.reason }) }; },
  'pass.revoke'(x, p) { const e = inTenant(x, by(x.s.entitlements, p.ref, 'pass')); x.need('entitlement.manage'); x.reason(p); e.status = 'revoked'; e.history.unshift({ at: x.now, text: 'Pass revoked', reason: p.reason }); return { corr: x.log('pass.revoke', e.ref, { reason: p.reason }) }; },
  'product.save'(x, p) {
    x.need('product.edit'); const v = p.value; const req = [['name', v.name?.en && v.name?.fr, 'The name is needed in English and French.'], ['terms', v.terms?.en && v.terms?.fr, 'Terms are needed in English and French.'], ['price', v.price > 0, 'The price must be more than $0.00.'], ['days', v.days > 0, 'Enter at least 1 day.'], ['validDays', v.validDays > 0, 'Enter how many days the pass can be used for.'], ['facilities', v.facilities?.length, 'Choose a facility.'], ['policy', !p.publish || v.policyOk, 'Confirm the hospital policy review.']];
    const bad = req.filter((r) => !r[1]); if (p.publish && bad.length) fail('VALIDATION', bad[0][2], { field: bad[0][0], all: bad.map((b) => b[2]) });
    let pr = v.id && x.s.products.find((y) => y.id === v.id); if (pr) inTenant(x, pr);
    if (!pr) { pr = { id: x.id('pp'), tenantId: x.u.tenantId, version: 0, status: 'draft' }; x.s.products.push(pr); }
    // Saving a draft of a published pass never changes what's on sale. Publishing makes a new version, and old versions are kept.
    if (pr.status === 'published' && !p.publish) { pr.draft = { ...v, id: pr.id }; return { id: pr.id, corr: x.log('product.save', pr.name.en, { after: 'draft of v' + (pr.version + 1) }) }; }
    if (pr.status === 'published') (pr.history || (pr.history = [])).push(structuredClone({ ...pr, history: undefined, draft: undefined }));
    delete pr.draft; Object.assign(pr, { ...v, id: pr.id, tenantId: pr.tenantId, version: pr.version + (p.publish ? 1 : 0), status: p.publish ? 'published' : pr.status }); return { id: pr.id, corr: x.log(p.publish ? 'product.publish' : 'product.save', pr.name.en, { after: 'v' + pr.version }) };
  },
  'product.retire'(x, p) { x.need('product.edit'); x.reason(p); const pr = inTenant(x, by(x.s.products, p.id)); pr.status = 'retired'; return { corr: x.log('product.retire', pr.name.en, { reason: p.reason }) }; },
  'permit.issue'(x, p) {
    const { s, now } = x; (p.facilities || []).forEach((f) => x.need('permit.edit', { facilityId: f })); if (!p.holder?.trim()) fail('VALIDATION', 'Enter the holder’s name.', { field: 'holder' }); const plates = (p.plates || []).map((y) => y.trim().toUpperCase()).filter(Boolean);
    if (!plates.length) fail('VALIDATION', 'Add at least one plate.', { field: 'plates' }); if (!p.facilities?.length) fail('VALIDATION', 'Choose a facility.', { field: 'facilities' });
    const shared = s.permits.find((y) => y.tenantId === x.u.tenantId && y.status === 'active' && y.plates.some((z) => plates.some((w) => norm(w) === norm(z)))); if (shared && !p.sharedReason?.trim()) fail('SHARED', `A vehicle is already on ${shared.ref}. Add a reason to share it.`, { field: 'sharedReason' });
    const pm = { ref: x.ref('SP-'), tenantId: x.u.tenantId, holder: p.holder, staffId: p.staffId || '', dept: p.dept || '', email: p.email || '', plates, facilities: p.facilities, start: now, end: now + (p.days || 365) * DAY, type: p.type || 'free', status: p.type === 'paid' ? 'draft' : 'active', credV: 1, payRef: null, activeSessionId: null, history: [{ at: now, text: 'Created by ' + x.who }] };
    s.permits.unshift(pm); return { ref: pm.ref, corr: x.log('permit.issue', pm.ref, { after: pm.status, reason: p.sharedReason }) };
  },
  'permit.pay'(x, p) { const pm = inTenant(x, by(x.s.permits, p.ref, 'permit')); x.need('permit.pay'); if (!p.payRef?.trim()) fail('VALIDATION', 'Enter the payment reference.', { field: 'payRef' }); if (pm.status === 'revoked') fail('STATE', 'A revoked permit can’t be reactivated by a payment.'); if (x.s.permits.some((y) => y.tenantId === pm.tenantId && [y.payRef, ...(y.payRefs || [])].some((z) => z && norm(z) === norm(p.payRef)))) fail('DUPLICATE', 'This payment reference has already been used.', { field: 'payRef' }); if (!['Card', 'Electronic transfer'].includes(p.method)) fail('VALIDATION', 'Choose an electronic payment method.', { field: 'method' }); if (!(p.amount > 0)) fail('VALIDATION', 'Enter an amount more than $0.00.', { field: 'amount' }); pm.payRef = p.payRef; pm.payment = { amount: p.amount, method: p.method, by: x.who, at: x.now }; pm.renewalDue = false; if (pm.status === 'draft' || pm.status === 'expired') { pm.status = 'active'; pm.statusAt = x.now; } pm.history.unshift({ at: x.now, text: `Payment ${p.payRef} recorded` }); return { corr: x.log('permit.pay', pm.ref, { after: p.payRef }) }; },
  'permit.action'(x, p) {
    const pm = inTenant(x, by(x.s.permits, p.ref, 'permit')); pm.facilities.forEach((f) => x.need('permit.edit', { facilityId: f })); x.reason(p); const before = pm.status;
    if (p.act === 'suspend' && pm.status === 'active') pm.status = 'suspended'; else if (p.act === 'reactivate' && pm.status === 'suspended') pm.status = 'active'; else if (p.act === 'revoke' && pm.status !== 'revoked') pm.status = 'revoked'; else if (p.act === 'reissue' && pm.status === 'active') pm.credV++; else if (p.act === 'renew' && pm.status !== 'revoked') { const wasActive = pm.status === 'active'; pm.end = Math.max(pm.end, x.now) + 365 * DAY; if (pm.type === 'paid') { pm.renewalDue = true; if (!wasActive) pm.status = 'draft'; } else if (pm.status === 'expired' || pm.status === 'draft') pm.status = 'active'; (pm.payRefs || (pm.payRefs = [])).push(pm.payRef); pm.payRef = null; } else if (p.act === 'vehicles') { const pl = (p.plates || []).map((y) => y.trim().toUpperCase()).filter(Boolean); if (!pl.length) fail('VALIDATION', 'Keep at least one plate.', { field: 'plates' }); pm.plates = pl; } else fail('STATE', 'This isn’t available for this permit.');
    pm.statusAt = x.now; pm.history.unshift({ at: x.now, text: p.act[0].toUpperCase() + p.act.slice(1), reason: p.reason, by: x.who }); return { corr: x.log('permit.' + p.act, pm.ref, { before, after: pm.status + ' v' + pm.credV, reason: p.reason }) };
  },

  /* Tariffs */
  'tariff.newDraft'(x, { facilityId }) { x.need('tariff.draft', { facilityId }); if (x.s.tariffs.some((t) => t.facilityId === facilityId && ['draft', 'submitted'].includes(t.status))) fail('STATE', 'This facility already has a draft. Edit or publish that one first.'); const cur = currentTariff(x.s, facilityId, x.now); const max = Math.max(0, ...x.s.tariffs.filter((t) => t.facilityId === facilityId).map((t) => t.version)); const t = { ...structuredClone(cur || makeTariff('tmp', facilityId, 0, 'draft', x.now)), id: x.id('t'), version: max + 1, status: 'draft', effectiveAt: x.now + 2 * DAY, rev: 1 }; x.s.tariffs.push(t); x.log('tariff.draft', 'v' + t.version, { facilityId }); return { id: t.id }; },
  'tariff.save'(x, { id, patch, rev }) { const t = by(x.s.tariffs, id); x.need('tariff.draft', { facilityId: t.facilityId }); if (t.status === 'published') fail('STATE', 'Published tariffs can’t be changed. Start a new version.'); if (rev !== t.rev) fail('CONFLICT', 'Someone else saved this draft. Reload to review their changes.'); const allowed = ['rate', 'inc', 'cap', 'entryGrace', 'exitGrace', 'taxBp', 'lostFee', 'label', 'effectiveAt', 'bands', 'dayBasis']; for (const k of Object.keys(patch)) if (!allowed.includes(k)) delete patch[k]; Object.assign(t, patch, { rev: t.rev + 1, status: 'draft' }); return { rev: t.rev }; },
  'tariff.submit'(x, { id }) { const t = by(x.s.tariffs, id); x.need('tariff.draft', { facilityId: t.facilityId }); const v = validateTariff(t); if (v.length) fail('VALIDATION', v[0]); t.status = 'submitted'; x.log('tariff.submit', 'v' + t.version, { facilityId: t.facilityId }); },
  'tariff.vector'(x, { id, vectorId, expected, add }) { const t = by(x.s.tariffs, id); x.need('tariff.vector', { facilityId: t.facilityId }); if (t.status === 'published') fail('STATE', 'Published tariffs can’t be changed.'); if (add) t.vectors.push({ id: x.id('gv'), ...add, approved: true }); else { const v = by(t.vectors, vectorId); v.expected = expected; v.approved = true; } x.log('tariff.vector', 'v' + t.version, { facilityId: t.facilityId, after: expected ?? add?.expected }); },
  'tariff.publish'(x, p) {
    const t = by(x.s.tariffs, p.id); x.need('tariff.publish', { facilityId: t.facilityId }); x.reason(p); if (p.rev != null && p.rev !== t.rev) fail('CONFLICT', 'This draft changed after you opened it. Reload to review.'); if (t.status === 'published') fail('CONFLICT', 'This version is already published.');
    const v = validateTariff(t); if (v.length) fail('VALIDATION', v[0]); if (!t.vectors.some((y) => y.approved)) fail('VECTORS', 'Add at least one approved test case before publishing.'); const bad = runVectors(t).filter((y) => !y.approved || !y.pass); if (bad.length) fail('VECTORS', `${bad.length} test ${bad.length === 1 ? 'case is' : 'cases are'} not passing. A Finance Manager needs to review ${bad.length === 1 ? 'it' : 'them'}.`);
    if (t.effectiveAt < x.now && by(x.s.tenants, by(x.s.facilities, t.facilityId).tenantId).status !== 'onboarding') fail('VALIDATION', 'Choose a start time in the future.', { field: 'effectiveAt' }); t.status = 'published'; return { corr: x.log('tariff.publish', 'v' + t.version, { facilityId: t.facilityId, reason: p.reason }) };
  },

  /* Facilities and settings */
  'facility.save'(x, p) {
    const { s } = x, v = p.value; if (v.id) x.need('facility.edit', { facilityId: v.id }); else x.need('facility.create');
    const bad = [['name', v.name?.en?.trim() && v.name?.fr?.trim(), 'The name is needed in English and French.'], ['code', v.code?.trim(), 'Enter a code.'], ['assistEn', !v.assist || !!v.assist.en?.trim() === !!v.assist.fr?.trim(), 'Write the help message in both languages, or leave both empty.'], ['capacity', Number.isInteger(v.capacity) && v.capacity > 0, 'Capacity must be a whole number above 0.'], ['reserved', Number.isInteger(v.reserved) && v.reserved >= 0 && v.reserved <= v.capacity, 'Reserved spaces can’t be more than capacity.']].find((y) => !y[1]); if (bad) fail('VALIDATION', bad[2], { field: bad[0] });
    if (s.facilities.some((f) => f.tenantId === x.u.tenantId && f.id !== v.id && norm(f.code) === norm(v.code))) fail('DUPLICATE', 'Another facility already uses this code.', { field: 'code' });
    let f = v.id && by(s.facilities, v.id); if (f && f.tz !== v.tz && s.sessions.some((y) => y.facilityId === f.id && y.state === 'Active')) fail('STATE', 'The time zone can’t change while vehicles are inside.', { field: 'tz' });
    if (!f) { f = { id: x.id('f'), tenantId: x.u.tenantId, unavailable: 0, count: 0, countV: 1, countAt: x.now, confidence: 'ok', closed: false, emergency: null, history: [], ticketTimeout: 10, retired: false, postEmergency: null, assist: { en: '', fr: '' }, fullPolicy: 'deny', longStayH: 48 }; s.facilities.push(f); }
    const before = f.capacity; Object.assign(f, { ...v, id: f.id }); f.history.unshift({ at: x.now, text: before !== f.capacity ? `Capacity set to ${f.capacity}` : 'Facility details changed', by: x.who, reason: p.reason }); return { id: f.id, corr: x.log('facility.save', f.name.en, { facilityId: f.id, before, after: f.capacity, reason: p.reason }) };
  },
  'facility.close'(x, p) { const f = inTenant(x, by(x.s.facilities, p.facilityId)); x.need('facility.edit', { facilityId: f.id }); x.reason(p); f.closed = p.closed; f.closeReason = p.reason; const ds = x.s.devices.filter((d) => d.facilityId === f.id && d.status === 'online'); ds.forEach((d) => { d.policy = isOffline(x.s, d) ? 'pending' : 'applied'; }); return { updated: ds.filter((d) => d.policy === 'applied').map((d) => d.name), pending: ds.filter((d) => d.policy === 'pending').map((d) => d.name), corr: x.log(p.closed ? 'facility.close' : 'facility.reopen', f.name.en, { facilityId: f.id, reason: p.reason }) }; },
  'settings.save'(x, { patch }) { x.need('settings.edit'); const t = editTenant(x); if ((patch.name && !(patch.name.en && patch.name.fr)) || (patch.legal && !(patch.legal.en && patch.legal.fr))) fail('VALIDATION', 'English and French text are both needed.', { field: 'translations' }); if ('phone' in patch && !String(patch.phone).trim()) fail('VALIDATION', 'Enter the parking office phone number.', { field: 'phone' }); if (patch.notify && !(Number(patch.notify.occupancy) >= 1 && Number(patch.notify.occupancy) <= 100 && Number(patch.notify.backlog) >= 1)) fail('VALIDATION', 'Use a number from 1 to 100 for occupancy, and 1 or more for records waiting.', { field: 'notify' });
    const allowed = ['name', 'legal', 'phone', 'taxNo', 'lang', 'notify', 'recipients']; for (const k of Object.keys(patch)) if (allowed.includes(k)) t[k] = patch[k]; return { corr: x.log('settings.save', t.code, { after: Object.keys(patch).join(', ') }) }; },
  'retention.change'(x, p) {
    x.need('settings.edit'); const t = editTenant(x); if (p.confirm) { const pe = t.retention.pending; if (!pe) fail('STATE', 'There’s no change to confirm.'); if (pe.by === x.actor.id) fail('SELF', 'A second Hospital Admin must confirm this change.'); t.retention = { images: pe.images, records: pe.records, pending: null }; return { corr: x.log('retention.confirm', t.code, { after: `${pe.images}/${pe.records} days` }) }; }
    x.reason(p); if (!p.attest?.trim()) fail('VALIDATION', 'Enter the privacy officer’s statement.', { field: 'attest' }); if (!(p.images > 0 && p.records > 0)) fail('VALIDATION', 'Enter a number of days above 0.', { field: 'images' }); t.retention.pending = { images: p.images, records: p.records, by: x.actor.id, byName: x.who, attest: p.attest }; return { corr: x.log('retention.request', t.code, { reason: p.reason }) };
  },
  'merchant.save'(x, p) {
    x.need('merchant.edit'); x.reason(p); x.reauth(p); const t = editTenant(x); if (!/^\d{6,}$/.test(p.storeId || '') || !p.secret) fail('VALIDATION', 'Enter the store ID (6 digits or more) and API token.', { field: 'storeId' }); if (x.s.outage.moneris) fail('PROVIDER', 'Moneris can’t be reached, so the details can’t be validated. Nothing changed.'); if (p.storeId.startsWith('000')) fail('INVALID', 'Moneris didn’t accept this store ID. Nothing changed.', { field: 'storeId' });
    // The token is never stored. Only the last digits of the store ID are kept.
    t.merchant = { status: 'valid', id: '•••• ' + p.storeId.slice(-4), validatedAt: x.now, version: t.merchant.version + 1 }; x.alert('Critical', 'Merchant changed', { tenantId: t.id, text: 'Moneris merchant settings changed. All Hospital Admins and Finance Managers were notified.', unique: true }); return { corr: x.log('merchant.save', t.code, { after: t.merchant.id, reason: p.reason }) };
  },
  'record.add'(x, p) {
    // Small settings lists: legal holds, privacy requests, API clients, exports, schedules, holidays.
    const map = { holds: 'settings.edit', privacy: 'settings.edit', apiClients: 'apiclient.edit', exports: 'export.run', schedules: 'export.run', holidays: 'tariff.publish' }; if (!map[p.list]) fail('DENIED', 'Not available.'); x.need(map[p.list]); if (p.list === 'holidays' && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(p.value?.date || '')) fail('VALIDATION', 'Use month and day, like 12-25.', { field: 'date' });
    const miss = Object.entries(p.value).find(([, v]) => v === '' || v == null || (Array.isArray(v) && !v.length)); if (miss) fail('VALIDATION', 'Complete every field.', { field: miss[0] });
    const r = { ...p.value, id: x.ref('ID-'), tenantId: x.u.tenantId, at: x.now, by: x.who, byId: x.actor.id }; if (p.list === 'apiClients') { r.status = 'active'; r.calls = 0; } if (p.list === 'exports') r.status = 'Ready'; x.s[p.list].unshift(r); x.log(p.list + '.add', r.id, { reason: r.reason }); return { id: r.id, secretOnce: p.list === 'apiClients' ? 'demo-' + x.id('key') : undefined };
  },
  'record.patch'(x, p) { const map = { holds: 'settings.edit', privacy: 'settings.edit', apiClients: 'apiclient.edit', schedules: 'export.run' }; if (!map[p.list]) fail('DENIED', 'Not available.'); x.need(map[p.list]); x.reason(p); const r = inTenant(x, by(x.s[p.list], p.id)); const { tenantId: _t, id: _i, ...safe } = p.patch || {}; Object.assign(r, safe); return { corr: x.log(p.list + '.update', r.id, { after: JSON.stringify(p.patch), reason: p.reason }) }; },

  /* Devices */
  'device.register'(x, p) { const f = by(x.s.facilities, p.facilityId); let approval = null; if (x.actor.type === 'platform') { approval = needApproval(x, 'register', null, f.tenantId); } else x.need('device.register', { facilityId: f.id }); if (!p.name?.trim()) fail('VALIDATION', 'Enter a device name.', { field: 'name' }); if (!['entry', 'exit', 'kiosk', 'attended'].includes(p.mode)) fail('VALIDATION', 'Choose a mode.', { field: 'mode' }); const d = makeDevice(x.id('dev'), f.tenantId, f.id, p.mode, p.name, { status: 'pending' }); d.code = x.ref('AC') + '-' + x.ref(''); d.codeExp = x.now + DAY; d.serial = p.serial || ''; x.s.devices.push(d); if (approval) approval.state = 'done'; x.log('device.register', d.name, { facilityId: f.id, tenantId: f.tenantId, technical: true }); return { deviceId: d.id, code: d.code }; },
  'device.activate'(x, { code, confirm }) { if (x.s.outage.cloud) fail('OFFLINE', 'Activation needs a connection. Try again when you’re connected.'); const d = x.s.devices.find((y) => y.status === 'pending' && norm(y.code) === norm(code) && y.codeExp > x.now); if (!d) fail('CODE', 'This code isn’t valid. Ask your administrator for a new one.'); if (!confirm) return { deviceId: d.id }; if (d.serial && x.s.devices.some((y) => y.id !== d.id && y.serial === d.serial && !['retired', 'revoked'].includes(y.status))) fail('SERIAL', 'This hardware is already registered. Retire the old device first.'); d.status = 'online'; d.code = null; d.lastSeen = x.now; x.log('device.activate', d.name, { facilityId: d.facilityId, tenantId: d.tenantId, technical: true }); return { deviceId: d.id }; },
  'device.remote'(x, p) {
    const d = by(x.s.devices, p.deviceId); let approval = null; if (x.actor.type === 'platform') approval = needApproval(x, p.act, d.id, d.tenantId); else x.need('device.remote', { facilityId: d.facilityId }); x.reason(p); if (isOffline(x.s, d)) fail('OFFLINE', 'This device is offline. The command won’t be saved for later.'); if (['revoked', 'retired', 'pending'].includes(d.status)) fail('STATE', 'This device isn’t in service.');
    const busy = x.s.payments.some((y) => y.deviceId === d.id && y.status === 'pending') || x.s.sessions.some((y) => (y.auth.state === 'reserved' && y.auth.deviceId === d.id) || (y.laneOpen && y.entryDevice === d.id)); d.update = { act: p.act, at: x.now, state: busy ? 'Waiting for a safe moment' : 'Done' }; if (!busy && p.act === 'update') d.version = '1.9.0'; if (approval) approval.state = 'done';
    return { state: d.update.state, corr: x.log('device.' + p.act, d.name, { facilityId: d.facilityId, tenantId: d.tenantId, reason: p.reason, technical: true }) };
  },
  'device.retire'(x, p) { const d = by(x.s.devices, p.deviceId); let approval = null; if (x.actor.type === 'platform') approval = needApproval(x, 'replace', d.id, d.tenantId); else x.need('device.replace', { facilityId: d.facilityId }); x.reason(p); if (d.queue.length && !p.incident) fail('UNSYNCED', `${d.queue.length} records haven’t synced. Sync the device first, or retire it with an incident.`, { n: d.queue.length }); if (d.queue.length) d.incident = { at: x.now, n: d.queue.length, reason: p.reason }; d.status = 'retired'; releaseDevice(x, d); const nd = p.replace ? makeDevice(x.id('dev'), d.tenantId, d.facilityId, d.mode, d.name, { status: 'pending' }) : null; if (nd) { nd.code = x.ref('AC') + '-' + x.ref(''); nd.codeExp = x.now + DAY; nd.serial = ''; x.s.devices.push(nd); } if (approval) approval.state = 'done'; return { newId: nd?.id, code: nd?.code, corr: x.log('device.retire', d.name, { facilityId: d.facilityId, tenantId: d.tenantId, reason: p.reason, after: d.incident ? 'incident' : 'retired', technical: true }) }; },
  'device.logs'(x, p) {
    const d = by(x.s.devices, p.deviceId); let approval = null;
    if (x.actor.type === 'platform') approval = needApproval(x, 'logs', d.id, d.tenantId, 'logs.read'); else x.need('logs.download', { facilityId: inTenant(x, d).facilityId });
    if (approval) approval.state = 'done'; return { corr: x.log('device.logs', d.name, { tenantId: d.tenantId, facilityId: d.facilityId, technical: true }) };
  },
  'device.report'(x, p) { const d = inTenant(x, by(x.s.devices, p.deviceId)); x.need('device.report', { facilityId: d.facilityId }); x.reason(p); d.status = 'revoked'; releaseDevice(x, d); x.alert('Critical', 'Device revoked', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} was reported lost, stolen or compromised.`, unique: true }); return { corr: x.log('device.revoke', d.name, { facilityId: d.facilityId, reason: p.reason, technical: true }) }; },
  'device.terminal'(x, p) { const d = inTenant(x, by(x.s.devices, p.deviceId)); x.need('device.terminal', { facilityId: d.facilityId }); if (x.s.payments.some((y) => y.deviceId === d.id && ['pending', 'unknown'].includes(y.status))) fail('STATE', 'A payment is in progress on this terminal.'); if (!/^TERM-/.test(p.terminal || '')) fail('VALIDATION', 'This terminal isn’t on the hospital’s merchant account.', { field: 'terminal' }); if (x.s.devices.some((y) => y.id !== d.id && y.terminal === p.terminal && y.status !== 'retired')) fail('DUPLICATE', 'Another device uses this terminal.', { field: 'terminal' }); const before = d.terminal; d.terminal = p.terminal; return { corr: x.log('device.terminal', d.name, { before, after: p.terminal, facilityId: d.facilityId }) }; },
  'device.sync'(x, { deviceId }) { const d = by(x.s.devices, deviceId); x.need('sync.retry', { facilityId: d.facilityId }); if (isOffline(x.s, d)) fail('OFFLINE', 'This device is offline. It will sync when it reconnects.'); d.queue.forEach((q) => { if (q.state === 'Quarantined') { q.state = 'Queued'; q.fault = false; } }); syncDevice(x, d); return { left: d.queue.length }; },

  /* Users */
  'user.invite'(x, p) {
    const { s } = x; const platform = x.actor.type === 'platform'; if (platform) { x.need('tenant.invite', { tenantId: p.tenantId }); if (s.users.some((u) => u.tenantId === p.tenantId && u.roles.includes('HA') && u.status === 'active')) fail('STATE', 'This hospital already has an active Hospital Admin.'); if (!p.verified) fail('VALIDATION', 'Confirm you checked the hospital’s contact.', { field: 'verified' }); } else x.need('user.manage');
    if (!p.name?.trim()) fail('VALIDATION', 'Enter a name.', { field: 'name' }); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email || '')) fail('VALIDATION', 'Enter an email address.', { field: 'email' }); const roles = platform ? ['HA'] : p.roles; if (!roles?.length || roles.some((r) => !['HA', 'PM', 'FM', 'OP', 'SO', 'AU'].includes(r))) fail('VALIDATION', 'Choose at least one role.', { field: 'roles' });
    const same = [...s.users, ...s.platformUsers].find((u) => u.email.toLowerCase() === p.email.toLowerCase() && u.status !== 'revoked' && !(u.status === 'invited' && u.inviteExp < x.now)); if (same) fail('EMAIL', 'This email can’t be used.', { field: 'email' });
    if (platform) for (const o of s.users) if (o.tenantId === p.tenantId && o.status === 'invited' && o.roles.includes('HA')) o.status = 'revoked'; // a new first admin replaces earlier invitations
    const u = { id: x.id('u'), tenantId: platform ? p.tenantId : x.u.tenantId, name: p.name, email: p.email, roles, facilities: p.facilities || 'all', devices: p.devices || [], status: 'invited', inviteExp: x.now + 7 * DAY, lang: p.lang || 'en', mfa: false, locked: false }; s.users.push(u); return { userId: u.id, corr: x.log('user.invite', u.name, { tenantId: u.tenantId, after: roles.join(', ') }) };
  },
  'user.accept'(x, { userId, password, mfa }) { const u = by([...x.s.users, ...x.s.platformUsers], userId, 'invitation'); if (u.status !== 'invited') fail('USED', 'This invitation has already been used. Sign in instead.'); if (u.inviteExp < x.now) fail('EXPIRED', 'This invitation has expired. Ask your administrator to send a new one.'); if ((password || '').length < 4) fail('VALIDATION', 'Choose a password.', { field: 'password' }); if (mfa !== '123456') fail('MFA', 'That code isn’t right. Try the newest one.', { field: 'mfa' }); u.status = 'active'; u.mfa = true; },
  'user.update'(x, p) {
    const u = inTenant(x, by(x.s.users, p.userId, 'user')); x.need('user.manage'); x.reason(p); const lastHA = (w) => w.roles.includes('HA') && w.status === 'active' && x.s.users.filter((y) => y.tenantId === w.tenantId && y.roles.includes('HA') && y.status === 'active').length === 1; const before = `${u.roles.join(', ')} · ${u.status}`;
    if ((p.status === 'inactive' || (p.roles && !p.roles.includes('HA'))) && lastHA(u)) fail('LAST_HA', 'The last active Hospital Admin can’t be removed, deactivated or changed.'); if (p.roles && u.id === x.actor.id) fail('SELF', 'You can’t change your own roles.'); if (p.roles && !p.roles.length) fail('VALIDATION', 'Choose at least one role.');
    if (p.roles && p.roles.some((ro) => !['HA', 'PM', 'FM', 'OP', 'SO', 'AU'].includes(ro))) fail('VALIDATION', 'Choose valid roles.', { field: 'roles' }); if ((p.facilities || p.devices) && u.id === x.actor.id) fail('SELF', 'You can’t change your own access.'); if (p.status && !['active', 'inactive'].includes(p.status)) fail('VALIDATION', 'Choose a status.', { field: 'status' });
    if (p.resetMfa) { if (u.id === x.actor.id) fail('SELF', 'Use your recovery codes to reset your own MFA.'); x.reauth(p); u.mfa = false; } if (p.unlock) u.locked = false; if (p.roles) u.roles = p.roles; if (p.facilities) u.facilities = p.facilities.filter((f) => x.s.facilities.some((y) => y.id === f && y.tenantId === u.tenantId)); if (p.devices) u.devices = p.devices.filter((d) => x.s.devices.some((y) => y.id === d && y.tenantId === u.tenantId)); if (p.status) u.status = p.status;
    return { grants: p.status === 'inactive' ? x.s.devices.filter((d) => d.grants[u.id] && x.now - d.grants[u.id] < DAY).map((d) => d.name) : [], corr: x.log('user.update', u.name, { before, after: `${u.roles.join(', ')} · ${u.status}`, reason: p.reason }) };
  },
  'profile.lang'(x, { lang }) { if (x.u) x.u.lang = lang; },

  /* MediGate requests that need hospital approval */
  'tech.request'(x, p) { x.need(p.act === 'revoke' ? 'revoke.request' : p.act === 'logs' ? 'logs.read' : 'tech.request', { tenantId: p.tenantId }); if (p.deviceId && by(x.s.devices, p.deviceId).tenantId !== p.tenantId) fail('NOT_FOUND', 'This device could not be found.'); x.reason(p); if (p.act !== 'register' && !p.deviceId) fail('VALIDATION', 'Choose a device.', { field: 'deviceId' }); const r = { id: x.ref('RQ-'), type: 'tech', act: p.act, tenantId: p.tenantId, deviceId: p.deviceId || null, reason: p.reason, by: x.actor.id, byName: x.who, at: x.now, state: 'pending', urgent: p.act === 'revoke' }; x.s.requests.unshift(r); x.alert(r.urgent ? 'Critical' : 'Medium', 'MediGate request', { tenantId: p.tenantId, text: r.urgent ? 'MediGate asks you to revoke a device. Review it now.' : 'MediGate asks to work on a device.', unique: true }); return { requestId: r.id, corr: x.log('tech.request', p.act, { tenantId: p.tenantId, reason: p.reason, technical: true }) }; },
  'access.request'(x, p) { x.reason(p); if (!p.tenantId) fail('VALIDATION', 'Choose a hospital.', { field: 'tenantId' }); x.need('access.request', { tenantId: p.tenantId }); if (!(p.hours > 0 && p.hours <= 8)) fail('VALIDATION', 'Access can last up to 8 hours.', { field: 'hours' }); if (!p.areas?.length) fail('VALIDATION', 'Choose what you need to see.', { field: 'areas' }); const r = { id: x.ref('RQ-'), type: 'access', tenantId: p.tenantId, areas: p.areas, hours: p.hours, reason: p.reason, by: x.actor.id, byName: x.who, at: x.now, state: 'pending' }; x.s.requests.unshift(r); return { requestId: r.id, corr: x.log('access.request', p.tenantId, { tenantId: p.tenantId, reason: p.reason }) }; },
  'request.decide'(x, p) {
    const r = inTenant(x, by(x.s.requests, p.id, 'request')); x.need('request.decide'); if (r.state !== 'pending') fail('CONFLICT', 'This request has already been decided.'); if (!p.approve) x.reason(p);
    if (p.approve && r.type === 'access') { if (p.hours != null && !(p.hours >= 1 && p.hours <= r.hours)) fail('VALIDATION', 'Choose a time of at least 1 hour, up to what was asked for.', { field: 'hours' }); if (p.areas && !r.areas.some((a) => p.areas.includes(a))) fail('VALIDATION', 'Choose at least one area to share.', { field: 'areas' }); }
    if (!p.approve) { r.state = 'rejected'; r.comment = p.reason; } else if (r.act === 'revoke') { const d = by(x.s.devices, r.deviceId); if (d.tenantId !== r.tenantId) fail('NOT_FOUND', 'This device could not be found.'); if (!['online'].includes(d.status)) fail('STATE', 'This device isn’t in service.'); d.status = 'revoked'; releaseDevice(x, d); r.state = 'done'; x.alert('Critical', 'Device revoked', { tenantId: r.tenantId, deviceId: d.id, facilityId: d.facilityId, text: `${d.name} was revoked.`, unique: true }); } else { r.state = 'approved'; const h = r.type === 'access' ? Math.min(p.hours || r.hours, r.hours) : 24; if (p.areas) r.areas = r.areas.filter((a) => p.areas.includes(a)); r.expiresAt = x.now + h * HOUR; }
    r.decidedBy = x.who; return { state: r.state, corr: x.log('request.decide', r.id, { after: r.state, reason: p.reason, technical: r.type === 'tech' }) };
  },
  'request.revoke'(x, p) { const r = inTenant(x, by(x.s.requests, p.id)); x.need('request.decide'); r.state = 'revoked'; return { corr: x.log('request.revoke', r.id) }; },

  /* Platform */
  'tenant.create'(x, p) {
    const { s, now } = x; x.need('tenant.create'); const code = norm(p.code); if (!p.nameEn?.trim() || !p.nameFr?.trim()) fail('VALIDATION', 'Enter the hospital name in English and French.', { field: 'nameEn' }); if (!/^[A-Z]{3,5}$/.test(code)) fail('VALIDATION', 'Use 3 to 5 letters.', { field: 'code' }); if (s.tenants.some((t) => t.code === code)) fail('DUPLICATE', 'This code has already been used. Codes are never reused.', { field: 'code' });
    if (!p.haName?.trim()) fail('VALIDATION', 'Enter the Hospital Admin’s name.', { field: 'haName' }); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.haEmail || '')) fail('VALIDATION', 'Enter an email address.', { field: 'haEmail' }); if ([...s.users, ...s.platformUsers].some((u) => u.email.toLowerCase() === p.haEmail.toLowerCase())) fail('EMAIL', 'This email can’t be used.', { field: 'haEmail' });
    const t = { id: code.toLowerCase(), code, subdomain: code.toLowerCase(), status: 'onboarding', name: { en: p.nameEn, fr: p.nameFr }, legal: { en: '', fr: '' }, phone: p.phone || '', contact: p.haName, tz: 'America/Toronto', lang: p.lang || 'en', taxNo: '', merchant: { status: 'missing', id: null, validatedAt: null, version: 0 }, recipients: false, attested: false, assigned: { MO: p.mo || null, TS: p.ts || null, MF: p.mf || null }, drain: {}, events: [{ at: now, text: 'Tenant created' }], keys: [{ v: 1, state: 'active', expires: now + 180 * DAY }], retention: { images: s.platform.imageDays, records: s.platform.recordDays, pending: null }, notify: { occupancy: 90, backlog: 25, longstay: true, refund: true, camera: true } };
    s.tenants.push(t); for (const id of [p.mo, p.ts, p.mf].filter(Boolean)) { const pu = s.platformUsers.find((y) => y.id === id); if (pu && pu.tenants !== 'all' && !pu.tenants.includes(t.id)) pu.tenants.push(t.id); } if (x.u.roles.includes('MO') && x.u.tenants !== 'all' && !x.u.tenants.includes(t.id)) x.u.tenants.push(t.id);
    const u = { id: x.id('u'), tenantId: t.id, name: p.haName, email: p.haEmail, roles: ['HA'], facilities: 'all', devices: [], status: 'invited', inviteExp: now + 7 * DAY, lang: t.lang, mfa: false, locked: false }; s.users.push(u); return { tenantId: t.id, userId: u.id, corr: x.log('tenant.create', code, { tenantId: t.id }) };
  },
  'tenant.attest'(x, { tenantId, note }) { x.need('tenant.edit', { tenantId }); if (!note?.trim()) fail('VALIDATION', 'Say where the approval is filed.', { field: 'note' }); const t = by(x.s.tenants, tenantId); t.attested = true; t.attestNote = note; return { corr: x.log('tenant.attest', t.code, { tenantId, after: note }) }; },
  'tenant.edit'(x, { tenantId, patch }) { x.need('tenant.edit', { tenantId }); const t = by(x.s.tenants, tenantId); if (patch.code && patch.code !== t.code && t.status !== 'onboarding') fail('STATE', 'The code can’t change after activation.', { field: 'code' }); for (const k of ['phone', 'contact', 'name', 'assigned']) if (patch[k]) t[k] = patch[k]; return { corr: x.log('tenant.edit', t.code, { tenantId, after: Object.keys(patch).join(', ') }) }; },
  'tenant.activate'(x, { tenantId }) { x.need('tenant.activate', { tenantId }); const t = by(x.s.tenants, tenantId); if (!['onboarding'].includes(t.status)) fail('STATE', 'Only an onboarding hospital can be activated.'); const r = readiness(x.s, t); if (!r.ready) fail('READINESS', 'Not ready yet: ' + r.rows.filter((y) => !y.ok && !y.warn).map((y) => y.label).join('; ') + '.'); t.status = 'active'; t.events.unshift({ at: x.now, text: 'Activated' }); return { corr: x.log('tenant.activate', t.code, { tenantId, before: 'onboarding', after: 'active' }) }; },
  'tenant.suspend'(x, p) {
    x.need('tenant.suspend', { tenantId: p.tenantId }); const t = by(x.s.tenants, p.tenantId); if (t.status !== 'active') fail('STATE', 'Only an active hospital can be suspended.'); x.reason(p); x.reauth(p); if (x.s.facilities.some((f) => f.tenantId === t.id && f.emergency) && !p.confirmEmergency) fail('EMERGENCY', 'An emergency release is active. Confirm you still want to suspend.', { field: 'confirmEmergency' });
    if (p.at && p.at > x.now) { t.scheduledSuspend = { at: p.at, reason: p.reason }; return { scheduled: true, corr: x.log('tenant.suspend.schedule', t.code, { tenantId: t.id, reason: p.reason }) }; }
    return { corr: doSuspend(x, t, p.reason) };
  },
  'tenant.reactivate'(x, p) { x.need('tenant.suspend', { tenantId: p.tenantId }); x.reason(p); const t = by(x.s.tenants, p.tenantId); if (!['suspended', 'disabled'].includes(t.status)) fail('STATE', 'This hospital is already active.'); const r = readiness(x.s, t); if (t.merchant.status !== 'valid') fail('READINESS', 'Moneris isn’t confirmed for this hospital. Fix that first.'); const warnings = r.rows.filter((y) => !y.ok && !y.warn).map((y) => y.label); const before = t.status; t.status = 'active'; t.drain = {}; t.scheduledSuspend = null; t.scheduledDisable = null; t.events.unshift({ at: x.now, text: before === 'disabled' ? 'Re-enabled' : 'Reactivated', reason: p.reason }); x.alert('Critical', 'Hospital reactivated', { tenantId: t.id, text: 'This hospital is active again.', unique: true }); return { warnings, corr: x.log('tenant.reactivate', t.code, { tenantId: t.id, before, after: 'active', reason: p.reason }) }; },
  'tenant.disable'(x, p) { x.need('tenant.disable', { tenantId: p.tenantId }); const t = by(x.s.tenants, p.tenantId); if (!['active', 'suspended'].includes(t.status)) fail('STATE', 'Only an active or suspended hospital can be disabled.'); x.reason(p); x.reauth(p); if (norm(p.typed) !== t.code) fail('VALIDATION', 'Type the hospital code exactly.', { field: 'typed' }); if (x.s.facilities.some((f) => f.tenantId === t.id && f.emergency)) fail('EMERGENCY', 'Reset the emergency release before disabling this hospital.'); if (p.at && p.at > x.now) { t.scheduledDisable = { at: p.at, reason: p.reason }; return { scheduled: true, corr: x.log('tenant.disable.schedule', t.code, { tenantId: t.id, reason: p.reason }) }; } doDisable(x, t, p.reason); return { corr: x.s.audit[0].corr }; },
  'tenant.endDrain'(x, p) { x.need('tenant.disable', { tenantId: p.tenantId }); x.reason(p); const t = by(x.s.tenants, p.tenantId), dr = t.drain[p.facilityId]; if (!dr || dr.state !== 'draining') fail('STATE', 'This facility isn’t waiting for vehicles to leave.'); if (!p.manualConfirmed) fail('VALIDATION', 'Confirm the hospital is using its manual exit procedure.', { field: 'manualConfirmed' }); Object.assign(dr, { state: 'drained', at: x.now, how: 'Hospital uses its manual exit procedure' }); return { corr: x.log('tenant.endDrain', t.code, { tenantId: t.id, facilityId: p.facilityId, reason: p.reason }) }; },
  'puser.invite'(x, p) { x.need('puser.manage'); if (!p.name?.trim()) fail('VALIDATION', 'Enter a name.', { field: 'name' }); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email || '')) fail('VALIDATION', 'Enter an email address.', { field: 'email' }); if (!p.roles?.length || p.roles.some((r) => !['SA', 'MO', 'TS', 'MF'].includes(r))) fail('VALIDATION', 'Choose at least one role.', { field: 'roles' }); if ([...x.s.users, ...x.s.platformUsers].some((u) => u.email.toLowerCase() === p.email.toLowerCase())) fail('EMAIL', 'This email can’t be used.', { field: 'email' }); const u = { id: x.id('p'), name: p.name, email: p.email, roles: p.roles, tenants: p.roles.includes('SA') ? 'all' : p.tenants || [], status: 'invited', inviteExp: x.now + 7 * DAY, lang: 'en', mfa: false }; x.s.platformUsers.push(u); return { userId: u.id, corr: x.log('puser.invite', u.name, { after: u.roles.join(', ') }) }; },
  'puser.update'(x, p) { x.need('puser.manage'); x.reason(p); const u = by(x.s.platformUsers, p.userId, 'user'); const last = u.roles.includes('SA') && u.status === 'active' && x.s.platformUsers.filter((y) => y.roles.includes('SA') && y.status === 'active').length === 1; if (last && (p.status === 'inactive' || (p.roles && !p.roles.includes('SA')))) fail('LAST_SA', 'The last active Super Admin can’t be removed.'); if (p.roles?.some((r) => !['SA', 'MO', 'TS', 'MF'].includes(r))) fail('DENIED', 'Platform users can’t have hospital roles.'); const before = u.status; if (p.status) u.status = p.status; if (p.roles) u.roles = p.roles; if (p.tenants) u.tenants = p.tenants; if (p.resetMfa) u.mfa = false; return { corr: x.log('puser.update', u.name, { before, after: u.status, reason: p.reason }) }; },
  'sync.platformRetry'(x, { deviceId }) { const d = by(x.s.devices, deviceId); x.need('sync.platformRetry', { tenantId: d.tenantId }); if (isOffline(x.s, d)) fail('OFFLINE', 'This device is offline. Try again when it reconnects.'); d.queue.forEach((q) => { if (q.state === 'Quarantined') { q.state = 'Queued'; q.fault = false; } }); syncDevice(x, d); return { left: d.queue.length, corr: x.log('sync.retry', d.name, { tenantId: d.tenantId, technical: true }) }; },
  'keys.rotate'(x, p) { x.need('keys.manage'); x.reason(p); const t = by(x.s.tenants, p.tenantId), cur = t.keys.find((k) => k.state === 'active'); cur.state = p.emergency ? 'revoked' : 'verify only'; t.keys.unshift({ v: cur.v + 1, state: 'active', expires: x.now + 180 * DAY }); const off = x.s.devices.filter((d) => d.tenantId === t.id && ['online'].includes(d.status) && isOffline(x.s, d)); x.s.devices.filter((d) => d.tenantId === t.id && !off.includes(d)).forEach((d) => { d.key = cur.v + 1; }); if (p.emergency) x.alert('Critical', 'Signing key changed', { tenantId: t.id, text: 'MediGate changed this hospital’s signing key.', unique: true }); return { pending: off.map((d) => d.name), corr: x.log('keys.rotate', t.code, { tenantId: t.id, before: cur.v, after: cur.v + 1, reason: p.reason, technical: true }) }; },
  'release.roll'(x, p) { x.need('release.manage'); const r = x.s.releases.find((y) => y.v === p.v) || fail('NOT_FOUND', 'Build not found.'); if (p.act === 'advance') { r.rollout = Math.min(100, r.rollout + 25); r.state = r.rollout === 100 ? 'complete' : 'rolling out'; } else if (p.act === 'pause') r.state = 'paused'; else { r.state = 'rolled back'; r.rollout = 0; } return { corr: x.log('release.' + p.act, r.v, { after: r.state, technical: true }) }; },
  'platform.save'(x, { patch }) { x.need('platform.settings'); Object.assign(x.s.platform, patch); if (patch.sending && !x.s.outage.email) { x.s.payments.forEach((p) => p.deliveries.forEach((d) => { if (d.status === 'Sending') d.status = 'Sent'; })); x.s.platform.queued = 0; } return { corr: x.log('platform.save', Object.keys(patch).join(', ')) }; },
  'platform.export'(x, { tenantId }) { x.need('tenant.disable', { tenantId }); const t = by(x.s.tenants, tenantId); t.exportPackage = { at: x.now, by: x.who }; return { corr: x.log('tenant.export', t.code, { tenantId }) }; },

  /* Flow Lab simulator. These stand in for hardware, networks and the passage of time. */
  'sim.advance'(x, { minutes }) { x.s.offset += minutes * MIN; x.now += minutes * MIN; },
  'sim.outage'(x, patch) {
    const { s } = x; if (patch.cloud === true && !s.outage.cloud) s.devices.forEach((d) => goOffline(x, d));
    const was = s.outage.cloud; Object.assign(s.outage, patch); if (was && patch.cloud === false) s.devices.filter((d) => d.net === 'up').forEach((d) => syncDevice(x, d));
    if (patch.email === false && s.platform.sending) { s.payments.forEach((p) => p.deliveries.forEach((d) => { if (d.status === 'Sending') d.status = 'Sent'; })); s.platform.queued = 0; }
  },
  'sim.net'(x, { deviceId, net }) { const d = by(x.s.devices, deviceId); if (net === 'down') { goOffline(x, d); d.net = 'down'; x.alert('Critical', 'Device offline', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name} stopped reporting.` }); } else { d.net = 'up'; if (!x.s.outage.cloud) syncDevice(x, d); } },
  'sim.device'(x, { deviceId, peripherals, ...patch }) {
    const d = by(x.s.devices, deviceId); if (peripherals) Object.assign(d.peripherals, peripherals); for (const k of ['storage', 'clock', 'offlineLeft', 'status']) if (k in patch) d[k] = patch[k];
    for (const [k, v] of Object.entries(peripherals || {})) if (v !== 'ok') x.alert(k === 'camera' ? 'High' : 'Critical', k[0].toUpperCase() + k.slice(1) + ' fault', { tenantId: d.tenantId, facilityId: d.facilityId, deviceId: d.id, text: `${d.name}: ${k} needs attention.` });
    if (patch.quarantine) d.queue.push({ id: x.id('q'), type: 'Peripheral report', at: x.now, state: 'Quarantined', fault: true });
  },
  'sim.terminal'({ s }, { outcome }) { s.terminalNext = outcome; },
  'sim.fill'({ s }, { facilityId, full }) { const f = by(s.facilities, facilityId); f.count = full ? f.capacity - f.reserved - f.unavailable : 100; f.countV++; },
};
/** The same checks as a request, repeated when it's approved, because things change in between. */
function recheckRefund(x, r, pay) {
  const { s } = x, ss = s.sessions.find((y) => y.id === pay.sessionId);
  if (ss?.auth.state === 'reserved') fail('CONFLICT', 'The vehicle is at an exit now. Try again when it has left.');
  if (s.disputes.some((y) => y.paymentId === pay.id && y.status !== 'Won')) fail('DISPUTE', 'This payment now has a chargeback, so it can’t be refunded.');
  const e = pay.entitlementRef && s.entitlements.find((y) => y.ref === pay.entitlementRef); if (e?.activeSessionId) fail('STATE', 'This pass is in use. Approve the refund after the vehicle leaves.');
}
function finishRefund(x, r, pay) {
  pay.reserved -= r.amount; pay.refunded += r.amount; r.state = 'Succeeded'; r.history.push({ at: x.now, text: 'Moneris confirmed the refund' }); pay.refundedAt = x.now;
  const ss = x.s.sessions.find((y) => y.id === pay.sessionId);
  if (ss) { x.line(ss, 'refund', 'Refund completed', { amount: r.amount }); if (ss.state === 'Active' && ss.auth.state === 'paid') { ss.proofInvalid = true; ss.auth = { state: 'none' }; } else if (ss.state === 'Active') ss.proofInvalid = true; }
  const e = pay.entitlementRef && x.s.entitlements.find((y) => y.ref === pay.entitlementRef); if (e && pay.refunded >= pay.amount) e.status = 'refunded';
}
function needApproval(x, act, deviceId, tenantId, perm = 'tech.run') {
  x.need(perm, { tenantId });
  const r = x.s.requests.find((y) => y.type === 'tech' && y.act === act && y.tenantId === tenantId && (act === 'register' || y.deviceId === deviceId) && (act !== 'logs' || y.by === x.actor.id) && y.state === 'approved' && y.expiresAt > x.now);
  return r || fail('APPROVAL', 'This needs approval from a Hospital Admin first.');
}
export { ROLES };
