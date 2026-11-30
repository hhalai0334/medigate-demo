// Synthetic demo data. Every policy value here (rates, grace periods, fees) is a placeholder
// the hospital must supply (DEP-07).
const MIN = 60000, H = 60 * MIN, D = 24 * H;
export const ROLES = {
  HA: 'Hospital Admin', PM: 'Parking Manager', FM: 'Finance Manager', OP: 'Parking Operator', SO: 'Security Officer', AU: 'Auditor',
  SA: 'Super Admin', MO: 'Operations Manager', TS: 'Technical Support', MF: 'MediGate Finance',
};

const okPeripherals = (mode) => {
  const p = { scanner: 'ok', intercom: 'ok' };
  if (mode !== 'exit') p.printer = 'ok';
  if (mode === 'exit') { p.printer = 'ok'; p.terminal = 'ok'; }
  if (mode === 'kiosk' || mode === 'attended') p.terminal = 'ok';
  if (mode === 'entry' || mode === 'exit') { p.camera = 'ok'; p.barrier = 'ok'; p.sensors = 'ok'; }
  return p;
};
export function makeDevice(id, tenantId, facilityId, mode, name, extra = {}) {
  return {
    id, tenantId, facilityId, mode, name, status: 'online', net: 'up', offlineSince: null, lastSeen: 0, serial: 'SN-' + id.toUpperCase(),
    version: '1.8.2', config: 'cfg-41', key: 5, storage: 'ok', clock: 'trusted', peripherals: okPeripherals(mode), queue: [], grants: {}, cache: null,
    terminal: ['exit', 'kiosk', 'attended'].includes(mode) ? 'TERM-' + id.slice(-3).toUpperCase() : null, offlineLeft: 20000, policy: 'applied', update: null, incident: null, ...extra,
  };
}

export function makeTariff(id, facilityId, version, status, at, extra = {}) {
  return {
    id, facilityId, version, status, effectiveAt: at, entryGrace: 15, exitGrace: 15, inc: 30, rate: 250,
    bands: [{ days: 'weekday', from: 18, to: 24, rate: 150 }, { days: 'weekend', from: 0, to: 24, rate: 200 }],
    cap: 2400, taxBp: 1300, lostFee: 2400, dayBasis: 'rolling', label: { en: 'Standard visitor rate', fr: 'Tarif visiteur standard' },
    vectors: [
      { id: id + '-g1', name: 'Inside free entry period', startHour: 9, minutes: 12, expected: 0, approved: true },
      { id: id + '-g2', name: 'Weekday, 2 hours', startHour: 9, minutes: 120, expected: 1130, approved: true },
      { id: id + '-g3', name: 'Crosses 18:00', startHour: 17, minutes: 120, expected: 904, approved: true },
      { id: id + '-g4', name: 'Daily maximum', startHour: 8, minutes: 600, expected: 2712, approved: true },
    ], ...extra,
  };
}

export function seed(now) {
  const s = {
    v: 5, seededAt: now, offset: 0, seq: 100, idem: {}, outage: { cloud: false, moneris: false, email: false, live: false },
    terminalNext: 'approved', lookup: {},
    tenants: [
      {
        id: 'lgh', code: 'LGH', subdomain: 'lakeshore', status: 'active', name: { en: 'Lakeshore General Hospital', fr: 'Hôpital général Lakeshore' },
        legal: { en: 'Receipts are issued by Lakeshore General Hospital.', fr: "Les reçus sont émis par l'Hôpital général Lakeshore." },
        phone: '555-0140', contact: 'Amira Haddad', tz: 'America/Toronto', lang: 'en', taxNo: '00000 0000 RT0001 (demo)',
        merchant: { status: 'valid', id: '•••• 4417', validatedAt: now - 20 * D, version: 2 }, translations: true, recipients: true, attested: true,
        assigned: { MO: 'p_mo', TS: 'p_ts', MF: 'p_mf' }, drain: {}, events: [{ at: now - 90 * D, text: 'Tenant activated' }], keys: [{ v: 5, state: 'active', expires: now + 120 * D }, { v: 4, state: 'verify only', expires: now + 20 * D }],
        retention: { images: 90, records: 2555, pending: null }, notify: { occupancy: 90, backlog: 25, longstay: true, refund: true, camera: true },
      },
      {
        id: 'rch', code: 'RCH', subdomain: 'riverbend', status: 'active', name: { en: 'Riverbend Children’s Hospital', fr: 'Hôpital pour enfants Riverbend' },
        legal: { en: 'Receipts are issued by Riverbend Children’s Hospital.', fr: 'Les reçus sont émis par l’Hôpital pour enfants Riverbend.' },
        phone: '555-0155', contact: 'Noor Salim', tz: 'America/Toronto', lang: 'en', taxNo: '00000 0001 RT0001 (demo)',
        merchant: { status: 'valid', id: '•••• 9082', validatedAt: now - 40 * D, version: 1 }, translations: true, recipients: true, attested: true,
        assigned: { MO: null, TS: 'p_ts', MF: 'p_mf' }, drain: {}, events: [], keys: [{ v: 3, state: 'active', expires: now + 60 * D }],
        retention: { images: 90, records: 2555, pending: null }, notify: { occupancy: 90, backlog: 25, longstay: true, refund: true, camera: true },
      },
      {
        id: 'mrc', code: 'MRC', subdomain: 'mapleridge', status: 'onboarding', name: { en: 'Maple Ridge Care Centre', fr: 'Centre de soins Maple Ridge' },
        legal: { en: '', fr: '' }, phone: '555-0177', contact: 'Grace Lin', tz: 'America/Toronto', lang: 'en', taxNo: '',
        merchant: { status: 'missing', id: null, validatedAt: null, version: 0 }, translations: false, recipients: false, attested: false,
        assigned: { MO: 'p_mo', TS: 'p_ts', MF: 'p_mf' }, drain: {}, events: [{ at: now - 2 * D, text: 'Tenant created' }], keys: [{ v: 1, state: 'active', expires: now + 180 * D }],
        retention: { images: 90, records: 2555, pending: null }, notify: { occupancy: 90, backlog: 25, longstay: true, refund: true, camera: true },
      },
    ],
    facilities: [
      fac('north', 'lgh', 'NG', 'North Garage', 'Stationnement Nord', 420, 24, 117, now),
      fac('emerg', 'lgh', 'EL', 'Emergency Lot', 'Stationnement Urgence', 60, 6, 22, now),
      fac('river', 'rch', 'RG', 'Riverbend Garage', 'Stationnement Riverbend', 180, 10, 64, now),
    ],
    tariffs: [makeTariff('t1', 'north', 6, 'published', now - 60 * D), makeTariff('t2', 'emerg', 3, 'published', now - 60 * D, { rate: 300, cap: 3000, vectors: [] }), makeTariff('t3', 'river', 1, 'published', now - 60 * D, { vectors: [] })],
    devices: [
      makeDevice('ngentry1', 'lgh', 'north', 'entry', 'North Entry 1'), makeDevice('ngexit1', 'lgh', 'north', 'exit', 'North Exit 1'),
      makeDevice('ngexit2', 'lgh', 'north', 'exit', 'North Exit 2'), makeDevice('ngkiosk1', 'lgh', 'north', 'kiosk', 'Lobby pay station'),
      makeDevice('ngbooth1', 'lgh', 'north', 'attended', 'Parking office'), makeDevice('elentry1', 'lgh', 'emerg', 'entry', 'Emergency Entry'),
      makeDevice('elexit1', 'lgh', 'emerg', 'exit', 'Emergency Exit'), makeDevice('rgentry1', 'rch', 'river', 'entry', 'Riverbend Entry'),
      makeDevice('rgexit1', 'rch', 'river', 'exit', 'Riverbend Exit'),
    ],
    users: [
      user('u_ha', 'lgh', 'Amira Haddad', ['HA'], 'all'), user('u_ha2', 'lgh', 'Daniel Roy', ['HA'], 'all'),
      user('u_pm', 'lgh', 'Priya Nair', ['PM'], ['north', 'emerg']), user('u_fm', 'lgh', 'Felix Tremblay', ['FM'], 'all'),
      user('u_op', 'lgh', 'Owen Park', ['OP'], ['north'], ['ngentry1', 'ngexit1', 'ngexit2', 'ngkiosk1', 'ngbooth1']),
      user('u_so', 'lgh', 'Sofia Costa', ['SO'], ['north'], ['ngentry1', 'ngexit1']), user('u_au', 'lgh', 'Aisha Khan', ['AU'], 'all'),
      user('u_mix', 'lgh', 'Marco Bell', ['PM', 'FM'], ['north']), user('u_rha', 'rch', 'Noor Salim', ['HA'], 'all'),
    ],
    platformUsers: [puser('p_sa', 'Sam Whitlock', ['SA'], 'all'), puser('p_mo', 'Maya Olsen', ['MO'], ['lgh', 'mrc']), puser('p_ts', 'Theo Singh', ['TS'], ['lgh', 'rch']), puser('p_mf', 'Mina Fischer', ['MF'], ['lgh', 'rch'])],
    products: [
      { id: 'pp1', tenantId: 'lgh', version: 2, status: 'published', type: 'single', name: { en: 'Long-stay day pass', fr: 'Laissez-passer longue durée' }, price: 2000, days: 1, validDays: 1, facilities: ['north', 'emerg'], activation: 'entry', terms: { en: 'Covers this stay for 24 hours from entry. No refund if you leave early.', fr: "Couvre ce séjour pendant 24 heures à partir de l'entrée. Aucun remboursement en cas de départ anticipé." }, preEntry: false },
      { id: 'pp2', tenantId: 'lgh', version: 1, status: 'published', type: 'multi', name: { en: '5-day patient pass', fr: 'Laissez-passer patient 5 jours' }, price: 7500, days: 5, validDays: 365, facilities: ['north', 'emerg'], activation: 'entry', terms: { en: 'Each day lasts 24 hours from first use. Can be shared, one vehicle at a time. Valid for one year.', fr: 'Chaque jour dure 24 heures à partir de la première utilisation. Peut être partagé, un véhicule à la fois. Valide un an.' }, preEntry: true },
      { id: 'pp3', tenantId: 'lgh', version: 1, status: 'published', type: 'multi', name: { en: '10-day patient pass', fr: 'Laissez-passer patient 10 jours' }, price: 13000, days: 10, validDays: 365, facilities: ['north'], activation: 'entry', terms: { en: 'Each day lasts 24 hours from first use. Can be shared, one vehicle at a time. Valid for one year.', fr: 'Chaque jour dure 24 heures à partir de la première utilisation. Peut être partagé, un véhicule à la fois. Valide un an.' }, preEntry: true },
    ],
    entitlements: [], sessions: [], payments: [], refunds: [], disputes: [], exceptions: [], conflicts: [], gateEvents: [], alerts: [], audit: [], requests: [], extensions: [], receipts: [],
    permits: [
      { ref: 'SP-2001', tenantId: 'lgh', holder: 'Jordan Blake', staffId: 'E-1182', dept: 'Radiology', email: 'jordan.blake@example.com', plates: ['STAF 101'], facilities: ['north'], start: now - 100 * D, end: now + 200 * D, type: 'free', status: 'active', credV: 1, payRef: null, activeSessionId: null, history: [] },
      { ref: 'SP-2002', tenantId: 'lgh', holder: 'Wei Chen', staffId: 'E-1340', dept: 'Pharmacy', email: 'wei.chen@example.com', plates: ['STAF 202'], facilities: ['north'], start: now - 300 * D, end: now - 5 * D, type: 'paid', status: 'expired', credV: 1, payRef: 'EXT-7781', activeSessionId: null, history: [] },
    ],
    settlements: [{ id: 'SB-1', tenantId: 'lgh', at: now - D, source: 'Automatic', status: 'Imported', hash: 'auto-1', total: 184500 }],
    apiClients: [], holds: [], privacy: [], exports: [], schedules: [], holidays: [{ id: 'hol1', tenantId: 'lgh', name: 'Canada Day', date: '07-01' }], investigations: {},
    releases: [{ v: '1.8.2', channel: 'stable', rollout: 100, state: 'complete' }, { v: '1.9.0', channel: 'pilot', rollout: 0, state: 'ready' }],
    platform: { sessionTimeout: 15, imageDays: 90, recordDays: 2555, sending: true, queued: 0, failed: 0, templates: [{ id: 'receipt', en: 'Your parking receipt', fr: 'Votre reçu de stationnement' }, { id: 'invite', en: 'You have been invited to MediGate', fr: 'Vous avez été invité à MediGate' }, { id: 'alert', en: 'MediGate alert', fr: 'Alerte MediGate' }] },
  };
  // A little history so lists are not empty
  const mk = (n, fid, agoH, stayH, paid, plate) => {
    const id = 's_seed' + n, at = now - agoH * H, exited = stayH != null;
    s.sessions.push({
      id, ref: 'LG' + (4100 + n) + 'K', token: 'tok' + n, tenantId: 'lgh', facilityId: fid, plate, tariffId: fid === 'north' ? 't1' : 't2', issuedAt: at, entryAt: at + MIN, exitAt: exited ? at + stayH * H : null,
      state: exited ? 'Exited' : 'Active', auth: { state: exited ? 'consumed' : 'none' }, flags: [], synced: true, entryDevice: fid === 'north' ? 'ngentry1' : 'elentry1', exitDevice: exited ? (fid === 'north' ? 'ngexit1' : 'elexit1') : null,
      adjustments: [], passRef: null, permitRef: null, proofV: paid ? 1 : 0, timeline: [{ at, type: 'issued', text: 'Ticket issued' }, { at: at + MIN, type: 'passage', text: 'Entry passage confirmed' }],
    });
    if (paid) {
      const pid = 'pay_seed' + n, pat = exited ? at + stayH * H - 5 * MIN : now - 60 * MIN;
      s.payments.push({ id: pid, tenantId: 'lgh', facilityId: fid, sessionId: id, channel: n % 2 ? 'web' : 'exit', method: 'Visa', amount: paid, status: 'captured', at: pat, resolvedAt: pat, receipt: 'R-' + (70010 + n) + '-' + ['', 'K7QM', 'W3TX', 'H9PD'][n] + '-' + ['', 'Z4VN', 'B8RC', 'J2FY'][n], deviceId: n % 2 ? null : 'ngexit1', merchantV: 2, synced: true, refunded: 0, reserved: 0, taxBp: 1300, tax: Math.round((paid * 1300) / 11300), kind: 'parking', settled: n < 3, deliveries: [] });
      s.sessions[s.sessions.length - 1].timeline.push({ at: pat, type: 'payment', text: 'Payment captured' });
      if (exited) s.sessions[s.sessions.length - 1].timeline.push({ at: at + stayH * H, type: 'exit', text: 'Exit passage confirmed' });
    }
  };
  mk(1, 'north', 26, 3, 1695, 'CKRT 418'); mk(2, 'north', 22, 1, 565, 'BLVN 902'); mk(3, 'emerg', 7, 2, 1356, 'DXPA 377');
  mk(4, 'north', 50, null, 0, 'GHRM 650'); mk(5, 'north', 2, null, 0, 'AVTB 231');
  s.sessions[3].flags.push('Long stay');
  s.alerts.push({ id: 'al_seed1', at: now - 2 * H, sev: 'Medium', type: 'Long stay', tenantId: 'lgh', facilityId: 'north', text: 'A vehicle in North Garage is past the 48 h long-stay limit.', state: 'new', count: 1 });
  return s;
}
function fac(id, tenantId, code, en, fr, capacity, reserved, count, now) {
  return { id, tenantId, code, name: { en, fr }, capacity, reserved, unavailable: 0, count, countV: 1, countAt: now, confidence: 'ok', tz: 'America/Toronto', closed: false, closeReason: '', longStayH: 48, ticketTimeout: 10, fullPolicy: 'deny', assist: { en: 'Press Help at any gate, or call the parking office.', fr: 'Appuyez sur Aide à une barrière ou appelez le bureau du stationnement.' }, emergency: null, history: [], retired: false, postEmergency: null };
}
function user(id, tenantId, name, roles, facilities, devices = []) {
  return { id, tenantId, name, email: name.toLowerCase().replace(/[^a-z]+/g, '.') + '@example.com', roles, facilities, devices, status: 'active', lang: 'en', mfa: true, locked: false };
}
function puser(id, name, roles, tenants) {
  return { id, name, email: name.toLowerCase().replace(/[^a-z]+/g, '.') + '@medigate.example', roles, tenants, status: 'active', lang: 'en', mfa: true };
}
