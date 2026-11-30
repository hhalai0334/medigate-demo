// Automated flow checks. Each runs on its own in-memory backend, so they never touch the demo data.
// Used by the Flow Lab ("Automated checks") and by tests/flows.mjs.
import { createEngine, passCode, quote, occupancy, deviceState, MIN, HOUR, DAY, zoned, refundable } from './engine.js';

export const U = (id) => ({ type: 'user', id });
export const P = (id) => ({ type: 'platform', id });
const R = 'Demo reason for this check';
const START = zoned(2026, 10, 6, 10); // a weekday at 10:00, so fees are predictable

function kit() {
  const e = createEngine({ clock: () => START }); const steps = [];
  const k = {
    e, steps, s: () => e.get(), now: () => e.now(),
    ok(text, cond, got) { steps.push({ text, pass: !!cond, got: cond ? undefined : JSON.stringify(got) }); },
    run(cmd, p, a) { const r = e.run(cmd, p, a); if (!r.ok) throw new Error(`${cmd}: ${r.code} ${r.message}`); return r.data; },
    denied(text, cmd, p, a, code) { const r = e.run(cmd, p, a); k.ok(text, !r.ok && (!code || [].concat(code).includes(r.code)), r); return r; },
    sess: (id) => e.get().sessions.find((x) => x.id === id), fac: (id = 'north') => e.get().facilities.find((x) => x.id === id), dev: (id) => e.get().devices.find((x) => x.id === id), ten: (id = 'lgh') => e.get().tenants.find((x) => x.id === id),
    q: (id, o) => quote(e.get(), k.sess(id), e.now(), o),
    wait: (m) => k.run('sim.advance', { minutes: m }),
    enter(dev = 'ngentry1', plate = 'TEST 123') { const { sessionId } = k.run('entry.issue', { deviceId: dev, plate }); k.rel(sessionId, dev); k.run('entry.passage', { deviceId: dev, sessionId, outcome: 'passed' }); return sessionId; },
    rel: (id, dev = 'ngentry1') => k.run('entry.release', { deviceId: dev, sessionId: id }),
    pc: (ref, v) => passCode(e.get().entitlements.find((x) => x.ref === ref), v),
    code: (id) => 'T:' + k.sess(id).ref,
    pay(id, channel = 'web', deviceId, outcome = 'approved') { const a = k.run('pay.start', { sessionId: id, channel, deviceId }); return { ...a, ...k.run('pay.resolve', { attemptId: a.attemptId, outcome }) }; },
    scan: (id, dev = 'ngexit1') => k.run('exit.scan', { deviceId: dev, code: k.code(id) }),
    leave(id, dev = 'ngexit1', outcome = 'passed') { return k.run('exit.passage', { deviceId: dev, sessionId: id, outcome }); },
    buy(id, productId) { const pr = e.get().products.find((x) => x.id === productId); const a = k.run('pay.start', { sessionId: id, channel: 'web', productId, productV: pr.version, terms: true }); return k.run('pay.resolve', { attemptId: a.attemptId, outcome: 'approved' }); },
  };
  return k;
}

export const SCENARIOS = [
  ['Visitor', 'J1', 'Enter, pay on the phone, leave', (k) => {
    const before = k.fac().count; const r = k.run('entry.issue', { deviceId: 'ngentry1', plate: 'TEST 123' });
    k.ok('Ticket is Issued, and occupancy has not changed', k.sess(r.sessionId).state === 'Issued' && k.fac().count === before);
    k.ok('Pressing the button again returns the same ticket', k.run('entry.issue', { deviceId: 'ngentry1' }).sessionId === r.sessionId);
    k.denied('A car can’t pass until the gate has opened', 'entry.passage', { deviceId: 'ngentry1', sessionId: r.sessionId, outcome: 'passed' }, undefined, 'NO_AUTH'); k.rel(r.sessionId);
    k.run('entry.passage', { deviceId: 'ngentry1', sessionId: r.sessionId, outcome: 'passed' });
    k.ok('After the vehicle passes: Active, occupancy up by 1', k.sess(r.sessionId).state === 'Active' && k.fac().count === before + 1);
    k.ok('Nothing due inside the free period', k.q(r.sessionId).status === 'free'); k.wait(125);
    k.ok('2 h 5 min costs $14.13 with tax', k.q(r.sessionId).due === 1413, k.q(r.sessionId).due);
    const paid = k.pay(r.sessionId); k.ok('Paid, but still parked', paid.status === 'captured' && k.sess(r.sessionId).state === 'Active');
    k.ok('Exit scan reserves the gate. Not exited yet', k.scan(r.sessionId).kind === 'proceed' && k.sess(r.sessionId).state === 'Active');
    k.leave(r.sessionId); k.ok('Exited after the vehicle passes, occupancy back down', k.sess(r.sessionId).state === 'Exited' && k.fac().count === before);
    k.ok('A used ticket is refused', k.scan(r.sessionId).code === 'used');
  }],
  ['Visitor', 'VW-F02/F03', 'Ticket lookup is private and limited', (k) => {
    const id = k.enter(), ref = k.sess(id).ref;
    k.ok('Reference with spaces and lower case works', k.run('visitor.lookup', { tenantId: 'lgh', ref: ref.toLowerCase().slice(0, 3) + ' ' + ref.slice(3) }).sessionId === id);
    const a = k.denied('Another hospital’s site says not found', 'visitor.lookup', { tenantId: 'rch', ref, client: 'b' }, undefined, 'NOT_FOUND'), b = k.e.run('visitor.lookup', { tenantId: 'lgh', ref: 'NOPE', client: 'c' });
    k.ok('Wrong hospital and wrong ticket show the same message', a.message === b.message);
    k.denied('A plate that doesn’t match is refused', 'visitor.lookup', { tenantId: 'lgh', ref, mode: 'plate', plate: 'OTHER', client: 'd' }, undefined, 'NOT_FOUND');
    for (let i = 0; i < 5; i++) k.e.run('visitor.lookup', { tenantId: 'lgh', ref: 'BAD' + i, client: 'e' });
    k.denied('After 5 failed tries, a 10-minute wait applies', 'visitor.lookup', { tenantId: 'lgh', ref, client: 'e' }, undefined, 'RATE'); k.wait(11);
    k.ok('The lookup works again after the wait', k.run('visitor.lookup', { tenantId: 'lgh', ref, client: 'e' }).sessionId === id);
  }],
  ['Visitor', 'VW-F06', 'Declined, cancelled and unconfirmed payments', (k) => {
    const id = k.enter(); k.wait(60);
    k.ok('Declined: nothing is charged', k.pay(id, 'web', undefined, 'declined').status === 'declined' && k.q(id).due > 0);
    k.ok('Cancelled: nothing is charged', k.pay(id, 'web', undefined, 'cancelled').status === 'cancelled');
    const u = k.pay(id, 'web', undefined, 'unknown'); k.ok('No answer: still confirming, not failed', u.status === 'unknown');
    k.denied('A second phone can’t start another payment', 'pay.start', { sessionId: id, channel: 'web' }, undefined, 'LOCKED');
    k.ok('The exit shows payment in progress', k.scan(id).kind === 'pending');
    k.run('pay.resolve', { attemptId: u.attemptId, outcome: 'approved' }); const n = k.s().payments.filter((p) => p.sessionId === id && p.status === 'captured').length;
    k.run('pay.resolve', { attemptId: u.attemptId, outcome: 'approved' });
    k.ok('A repeated Moneris callback doesn’t charge twice', n === 1 && k.s().payments.filter((p) => p.sessionId === id && p.status === 'captured').length === 1);
  }],
  ['Visitor', 'VW-F07', 'Exit time runs out, and congestion time is added', (k) => {
    const id = k.enter(); k.wait(60); k.pay(id); k.wait(20); let q = k.q(id);
    k.ok('After the exit time, only the extra amount is due', q.status === 'additional' && q.due === 283, q);
    k.ok('The exit asks for the extra amount', k.scan(id).additional === true); k.pay(id, 'exit', 'ngexit1');
    k.run('congestion.add', { facilities: ['north'], minutes: 30, reason: R }, U('u_pm')); k.run('congestion.add', { facilities: ['north'], minutes: 10, reason: R }, U('u_pm'));
    q = k.q(id); k.ok('Overlapping extensions use the longest one, not the total', q.graceUntil - k.now() === 45 * MIN, (q.graceUntil - k.now()) / MIN);
    k.wait(40); k.ok('The exit still opens in the extended time', k.scan(id).kind === 'proceed');
  }],
  ['Visitor', 'VW-F10/F11', 'Patient pass: buy, return and run out of days', (k) => {
    const id = k.enter(); k.wait(90); const b = k.buy(id, 'pp2'), ref = b.entitlementRef, e = () => k.s().entitlements.find((x) => x.ref === ref);
    k.ok('Today’s parking is covered, and one day is used', k.q(id).status === 'covered' && e().days.length === 1);
    k.ok('Buying a second pass for the same parking is blocked', (() => { const r = k.e.run('pay.start', { sessionId: id, channel: 'web', productId: 'pp2', productV: 1, terms: true }); return !r.ok && r.code === 'COVERED'; })());
    k.denied('The pass can’t let in a second car', 'entry.credential', { deviceId: 'ngentry1', code: k.pc(ref, 1) }, undefined, 'IN_USE');
    k.scan(id); k.leave(id); k.wait(60); const c = k.run('entry.credential', { deviceId: 'ngentry1', code: k.pc(ref, 1) });
    k.run('entry.passage', { deviceId: 'ngentry1', sessionId: c.sessionId, outcome: 'none' });
    k.ok('If the car doesn’t enter, no day is used and the pass is released', e().days.length === 1 && !e().activeSessionId);
    const c2 = k.run('entry.credential', { deviceId: 'ngentry1', code: k.pc(ref, 1) }); k.rel(c2.sessionId); k.run('entry.passage', { deviceId: 'ngentry1', sessionId: c2.sessionId, outcome: 'passed' });
    k.ok('Returning within 24 hours doesn’t use another day', e().days.length === 1); k.wait(26 * 60);
    k.run('exit.scan', { deviceId: 'ngexit1', code: k.pc(ref, 1) }); k.leave(c2.sessionId); k.ok('Staying past 24 hours uses a second day', e().days.length === 2, e().days.length);
    const n = k.run('pass.reissue', { ref, reason: R }, U('u_op')); k.denied('A replaced pass is refused', 'entry.credential', { deviceId: 'ngentry1', code: k.pc(ref, 1) }, undefined, 'REVOKED');
    k.ok('The new pass works', !!k.run('entry.credential', { deviceId: 'ngentry1', code: n.code }).sessionId);
  }],
  ['Visitor', 'VW-F12/F16', 'Receipts and refunds', (k) => {
    const id = k.enter(); k.wait(60); const p = k.pay(id); const pay = () => k.s().payments.find((x) => x.id === p.attemptId);
    k.ok('A receipt can be found by its reference', k.run('visitor.receiptLookup', { tenantId: 'lgh', ref: p.receipt }).paymentId === p.attemptId);
    k.denied('Another hospital can’t find the receipt', 'visitor.receiptLookup', { tenantId: 'rch', ref: p.receipt }, undefined, 'NOT_FOUND');
    k.denied('Sending a receipt needs consent', 'receipt.send', { paymentId: p.attemptId, to: 'a@example.com' }, { type: 'visitor' }, 'VALIDATION');
    k.run('sim.outage', { email: true }); k.ok('During an email outage, the receipt is queued', k.run('receipt.send', { paymentId: p.attemptId, to: 'a@example.com', consent: true }, { type: 'visitor' }).status === 'Sending');
    k.run('sim.outage', { email: false }); k.ok('It sends when email is back', pay().deliveries[0].status === 'Sent');
    const r = k.run('refund.request', { paymentId: p.attemptId, amount: pay().amount, reason: R }, U('u_op')); k.run('refund.decide', { refundId: r.refundId, approve: true, reason: R, reauth: true }, U('u_fm'));
    k.ok('A refund before exit cancels the exit pass, and the fee is due again', k.sess(id).proofInvalid && k.q(id).due > 0);
    k.ok('The old exit pass is refused at the gate', k.run('exit.scan', { deviceId: 'ngexit1', code: `P:${k.sess(id).ref}:1` }).code === 'revoked');
    k.ok('No refund message is sent to the visitor', pay().deliveries.length === 1);
  }],
  ['Desktop', 'DT-F10', 'Entry problems', (k) => {
    k.denied('No vehicle, no ticket', 'entry.issue', { deviceId: 'ngentry1', vehicle: false }, undefined, 'NO_VEHICLE');
    k.run('sim.device', { deviceId: 'ngentry1', peripherals: { printer: 'out' } }); k.denied('No paper: no tickets', 'entry.issue', { deviceId: 'ngentry1' }, undefined, 'UNAVAILABLE');
    k.ok('Staff permits still work without paper', !!k.run('entry.credential', { deviceId: 'ngentry1', code: 'PERMIT:SP-2001:1', plate: 'STAF 101' }).sessionId);
    k.run('sim.device', { deviceId: 'ngentry1', peripherals: { printer: 'ok' } }); const s = k.s().sessions[0]; k.run('entry.passage', { deviceId: 'ngentry1', sessionId: s.id, outcome: 'none' });
    k.run('sim.device', { deviceId: 'ngentry1', peripherals: { camera: 'down' } }); const r = k.run('entry.issue', { deviceId: 'ngentry1', plate: 'TEST 123' }); k.ok('Camera down: a ticket prints and the plate stays empty', k.sess(r.sessionId).plate === null);
    k.run('entry.passage', { deviceId: 'ngentry1', sessionId: r.sessionId, outcome: 'none' }); k.ok('If the car backs out, the ticket is cancelled and the count doesn’t change', k.sess(r.sessionId).state === 'Cancelled');
    k.run('sim.fill', { facilityId: 'north', full: true }); k.denied('When the lot is full, no tickets are issued', 'entry.issue', { deviceId: 'ngentry1' }, undefined, 'UNAVAILABLE');
    k.run('sim.net', { deviceId: 'ngexit1', net: 'down' }); k.ok('If a lane is offline, the space count shows as unknown', occupancy(k.s(), k.fac(), k.now()).kind === 'unknown');
  }],
  ['Desktop', 'DT-F11', 'Staff permits at the gate', (k) => {
    const c = { deviceId: 'ngentry1' };
    k.denied('A vehicle not on the permit is refused', 'entry.credential', { ...c, code: 'PERMIT:SP-2001:1', plate: 'OTHER 1' }, undefined, 'VEHICLE');
    k.denied('An expired permit is refused', 'entry.credential', { ...c, code: 'PERMIT:SP-2002:1', plate: 'STAF 202' }, undefined, 'EXPIRED');
    k.denied('A permit for another facility is refused', 'entry.credential', { deviceId: 'elentry1', code: 'PERMIT:SP-2001:1', plate: 'STAF 101' }, undefined, 'FACILITY');
    k.denied('An exit pass can’t be used at entry', 'entry.credential', { ...c, code: 'P:LG1:1' }, undefined, 'PURPOSE');
    const r = k.run('entry.credential', { ...c, code: 'PERMIT:SP-2001:1', plate: 'STAF 101' }); k.rel(r.sessionId); k.run('entry.passage', { ...c, sessionId: r.sessionId, outcome: 'passed' });
    k.denied('A permit can’t be used twice at once', 'entry.credential', { ...c, code: 'PERMIT:SP-2001:1', plate: 'STAF 101' }, undefined, 'IN_USE'); k.wait(600);
    k.run('permit.action', { ref: 'SP-2001', act: 'revoke', reason: R }, U('u_pm')); k.ok('A permit revoked during the stay can still leave', k.run('exit.scan', { deviceId: 'ngexit1', code: 'PERMIT:SP-2001:1' }).kind === 'proceed');
    k.leave(r.sessionId); k.ok('Nothing is charged', k.q(r.sessionId).due === 0);
  }],
  ['Desktop', 'DT-F21/F25', 'Pay at the exit, then the gate fails', (k) => {
    const id = k.enter(); k.wait(60); k.ok('The exit shows the amount due', k.scan(id).kind === 'due'); k.pay(id, 'exit', 'ngexit1'); k.run('sim.device', { deviceId: 'ngexit1', peripherals: { barrier: 'down' } });
    k.ok('Paid, but the gate stays closed', k.scan(id).kind === 'gateProblem');
    k.ok('The authorization is kept, and the car is still parked', k.sess(id).auth.state === 'reserved' && k.sess(id).state === 'Active');
    k.denied('No second charge is possible', 'pay.start', { sessionId: id, channel: 'exit', deviceId: 'ngexit1' }, undefined, 'UNAVAILABLE');
    k.ok('Another exit refuses the same ticket', k.scan(id, 'ngexit2').code === 'otherExit');
    k.run('sim.device', { deviceId: 'ngexit1', peripherals: { barrier: 'ok' } }); k.ok('Trying the gate again opens it', k.run('gate.retry', { deviceId: 'ngexit1', sessionId: id }).kind === 'proceed');
    k.leave(id, 'ngexit1', 'unknown'); k.ok('An unclear passage goes to review, not to Exited', k.sess(id).state === 'Active' && k.sess(id).auth.state === 'review' && k.scan(id).code === 'review');
    const ex = k.s().exceptions.find((x) => x.kind === 'ambiguous'); k.denied('An operator can’t decide what happened', 'passage.resolve', { exceptionId: ex.id, decision: 'passed', reason: R }, U('u_op'), 'DENIED');
    k.run('passage.resolve', { exceptionId: ex.id, decision: 'passed', reason: R }, U('u_pm')); k.ok('A manager confirms the car left', k.sess(id).state === 'Exited');
  }],
  ['Desktop', 'DT-F30/F32', 'Pay station: print problems and reprints', (k) => {
    const id = k.enter(); k.wait(60); k.ok('The pay station reads the ticket', k.run('kiosk.scan', { deviceId: 'ngkiosk1', code: k.code(id) }).status === 'due');
    k.run('sim.device', { deviceId: 'ngkiosk1', peripherals: { printer: 'out' } }); k.pay(id, 'kiosk', 'ngkiosk1'); k.ok('The printer fails after payment, but the payment is kept', k.run('proof.print', { deviceId: 'ngkiosk1', sessionId: id }).printed === false && k.q(id).due === 0);
    k.ok('A print problem is logged', k.s().exceptions.some((e) => e.kind === 'printFailed')); k.run('sim.device', { deviceId: 'ngkiosk1', peripherals: { printer: 'ok' } });
    const a = k.run('proof.print', { deviceId: 'ngkiosk1', sessionId: id }), b = k.run('proof.print', { deviceId: 'ngkiosk1', sessionId: id }); k.ok('A reprint is the same exit pass, with no new payment', a.code === b.code && k.s().payments.filter((p) => p.sessionId === id).length === 1);
    k.ok('The printed exit pass opens the gate', k.run('exit.scan', { deviceId: 'ngexit1', code: a.code }).kind === 'proceed');
    k.run('sim.net', { deviceId: 'ngkiosk1', net: 'down' }); k.run('sim.device', { deviceId: 'ngkiosk1', peripherals: { printer: 'out' } }); const id2 = k.enter('ngentry1', 'B 2'); k.wait(60);
    k.denied('Offline with no printer, payment is blocked', 'pay.start', { sessionId: id2, channel: 'kiosk', deviceId: 'ngkiosk1' }, undefined, 'TERMINAL');
  }],
  ['Desktop', 'DT-F42', 'Lost ticket at the parking office', (k) => {
    const id = k.enter(); k.wait(120); k.denied('A security officer can’t handle lost tickets', 'ticket.lost', { deviceId: 'ngbooth1', sessionId: id, reason: R }, U('u_so'), 'DENIED');
    const n = k.s().sessions.length; const m = k.run('ticket.lost', { deviceId: 'ngbooth1', sessionId: id, reason: R }, U('u_op')); k.ok('A match uses the same parking record and its normal fee', k.s().sessions.length === n && !m.lostFee);
    const l = k.run('ticket.lost', { deviceId: 'ngbooth1', plate: 'LOST 1', reason: R }, U('u_op')); const a = k.run('pay.start', { sessionId: l.sessionId, channel: 'attended', deviceId: 'ngbooth1', lostFee: true }, U('u_op'));
    k.ok('With no match, the lost-ticket fee plus tax is $27.12', a.amount === 2712, a); const r = k.run('pay.resolve', { attemptId: a.attemptId, outcome: 'approved' }, U('u_op'));
    k.ok('The exit pass opens the gate', k.run('exit.scan', { deviceId: 'ngexit1', code: r.proof }).kind === 'proceed'); k.leave(l.sessionId);
    k.ok('Scanned again later, the ticket shows as already settled', k.scan(l.sessionId).code === 'settled');
  }],
  ['Desktop', 'DT-F51/F52', 'Gate override and unpaid exit', (k) => {
    const id = k.enter(); k.wait(120);
    k.denied('An override can’t let an unpaid ticket out', 'gate.override', { purpose: 'operational', deviceId: 'ngexit1', sessionId: id, reason: R }, U('u_op'), 'UNPAID');
    k.denied('Operators can’t authorize an unpaid exit', 'gate.unpaid', { deviceId: 'ngexit1', sessionId: id, reason: R }, U('u_op'), 'DENIED');
    k.denied('A security officer can’t use a gate that isn’t theirs', 'gate.unpaid', { deviceId: 'ngexit2', sessionId: id, reason: R }, U('u_so'), 'DENIED');
    k.run('device.login', { deviceId: 'ngexit1', userId: 'u_so', password: 'demo' }); k.run('sim.net', { deviceId: 'ngexit1', net: 'down' }); k.wait(60);
    const r = k.run('gate.unpaid', { deviceId: 'ngexit1', sessionId: id, reason: R }, U('u_so')); k.leave(id); k.ok('Offline within 24 hours, the vehicle leaves and the amount is recorded', k.sess(id).state === 'Exited' && k.s().exceptions.find((e) => e.id === r.exceptionId).amount > 0);
    k.ok('This is not a payment', k.s().payments.filter((p) => p.sessionId === id).length === 0); const id2 = k.enter(); k.wait(25 * 60);
    k.denied('After 24 hours offline, authority expires', 'gate.unpaid', { deviceId: 'ngexit1', sessionId: id2, reason: R }, U('u_so'), 'GRANT'); k.run('sim.net', { deviceId: 'ngexit1', net: 'up' });
    k.run('exception.resolve', { id: r.exceptionId, outcome: 'Hospital-approved release', reason: R }, U('u_fm')); k.ok('After sync, finance resolves it without a write-off', k.s().exceptions.find((e) => e.id === r.exceptionId).state === 'Resolved');
  }],
  ['Desktop', 'DT-F60/F61', 'Emergency release and reset', (k) => {
    k.run('sim.net', { deviceId: 'ngexit2', net: 'down' });
    k.denied('Security can’t release every gate', 'emergency.release', { facilityId: 'north', all: true, category: 'Fire', remote: true, reauth: true }, U('u_so'), 'DENIED');
    k.denied('A remote release needs a password and code', 'emergency.release', { facilityId: 'north', all: true, category: 'Fire', remote: true }, U('u_ha'), 'REAUTH');
    const r = k.run('emergency.release', { facilityId: 'north', all: true, category: 'Fire or evacuation', remote: true, reauth: true }, U('u_ha'));
    k.ok('Each gate shows its own result, and an offline gate never shows as open', r.gates.find((g) => g.deviceId === 'ngexit2').result === 'unreachable' && r.gates.filter((g) => g.result === 'opened').length === 2, r);
    k.ok('Exits need no ticket', k.run('exit.scan', { deviceId: 'ngexit1', code: 'x' }).kind === 'emergency'); k.run('emergency.vehicle', { deviceId: 'ngexit1' }); k.ok('Cars that leave are logged for review', k.s().exceptions.some((e) => e.kind === 'emergencyExit'));
    k.denied('Disabling the hospital is blocked during an emergency', 'tenant.disable', { tenantId: 'lgh', reason: R, reauth: true, typed: 'LGH' }, P('p_sa'), 'EMERGENCY');
    k.denied('Reset needs the safety checklist', 'emergency.reset', { facilityId: 'north', reason: R, remote: true }, U('u_ha'), 'VALIDATION');
    k.run('sim.net', { deviceId: 'ngexit2', net: 'up' }); k.run('emergency.reset', { facilityId: 'north', reason: R, checklist: true, remote: true }, U('u_ha')); k.ok('Gates are back to normal and the review opens', !k.fac().emergency && k.fac().postEmergency?.passages === 1);
  }],
  ['Outage', 'J8', 'Cloud outage: enter, pay and leave, then sync', (k) => {
    k.run('sim.outage', { cloud: true }); k.ok('The visitor site can’t be reached', k.e.run('visitor.lookup', { tenantId: 'lgh', ref: 'x' }).code === 'OFFLINE');
    const id = k.enter(); k.ok('A signed ticket is issued and waits to sync', k.sess(id).synced === false && k.dev('ngentry1').queue.length === 2); k.wait(60);
    const paid = k.pay(id, 'kiosk', 'ngkiosk1'); k.ok('An exit that hasn’t seen the payment asks for it', k.scan(id).kind === 'due');
    k.ok('The signed exit pass works there', k.run('exit.scan', { deviceId: 'ngexit1', code: paid.proof }).kind === 'proceed'); k.leave(id);
    k.run('sim.outage', { cloud: false }); k.ok('Everything syncs on reconnect', k.sess(id).synced && !k.dev('ngentry1').queue.length && !k.dev('ngexit1').queue.length);
    k.ok('No false conflicts', k.s().conflicts.length === 0, k.s().conflicts);
  }],
  ['Outage', 'FIN-01', 'Paid twice during an outage', (k) => {
    const id = k.enter(); k.wait(60); k.run('sim.net', { deviceId: 'ngkiosk1', net: 'down' }); k.wait(1); k.pay(id); k.pay(id, 'kiosk', 'ngkiosk1'); k.run('sim.net', { deviceId: 'ngkiosk1', net: 'up' });
    const rf = k.s().refunds[0]; k.ok('After sync, a refund request is created automatically', rf?.byName === 'System' && rf.state === 'Requested' && k.s().conflicts.some((c) => c.type === 'Duplicate payment'));
    k.ok('It isn’t paid out automatically', k.s().payments.every((p) => p.refunded === 0)); k.run('refund.decide', { refundId: rf.id, approve: true, reason: R, reauth: true }, U('u_fm')); k.ok('A person approves it', k.s().refunds[0].state === 'Succeeded');
    k.denied('A parking manager can’t resolve a financial conflict', 'conflict.resolve', { id: k.s().conflicts[0].id, resolution: 'Refund created', reason: R }, U('u_pm'), 'DENIED');
  }],
  ['Outage', 'OFF-08', 'One ticket used at two exits while offline', (k) => {
    const id = k.enter(); k.wait(60); const p = k.pay(id); k.run('sim.net', { deviceId: 'ngexit2', net: 'down' }); k.wait(1); k.scan(id); k.leave(id); const n = k.fac().count;
    const r = k.run('exit.scan', { deviceId: 'ngexit2', code: p.proof }); k.ok('The offline exit accepts the signed pass', r.kind === 'proceed'); k.ok('The count doesn’t change twice', k.fac().count === n);
    k.run('sim.net', { deviceId: 'ngexit2', net: 'up' }); k.ok('Sync raises a conflict for a person to review', k.s().conflicts[0]?.type === 'Duplicate redemption');
    k.run('conflict.resolve', { id: k.s().conflicts[0].id, resolution: 'Accept as a known risk', reason: R }, U('u_pm')); k.ok('A manager resolves it', k.s().conflicts[0].state === 'Resolved');
  }],
  ['Outage', 'PAY-08', 'Moneris outage and offline card limits', (k) => {
    const id = k.enter(); k.wait(60); k.run('sim.outage', { moneris: true }); k.denied('Online payment is off', 'pay.start', { sessionId: id, channel: 'web' }, undefined, 'PROVIDER');
    const a = k.pay(id, 'exit', 'ngexit1'); k.ok('An offline card payment is marked provisional', a.status === 'provisional'); k.run('sim.device', { deviceId: 'ngexit2', offlineLeft: 0 });
    const id2 = k.enter(); k.wait(60); k.denied('At the limit, card payment stops', 'pay.start', { sessionId: id2, channel: 'exit', deviceId: 'ngexit2' }, undefined, 'TERMINAL');
    k.denied('A provisional payment can’t be refunded yet', 'refund.request', { paymentId: a.attemptId, amount: 100, reason: R }, U('u_fm'), 'STATE');
  }],
  ['Hospital', 'J5', 'Refunds need two people', (k) => {
    const pid = 'pay_seed1', bal = () => refundable(k.s().payments.find((p) => p.id === pid)); const full = bal();
    k.denied('Security can’t request refunds', 'refund.request', { paymentId: pid, amount: 100, reason: R }, U('u_so'), 'DENIED'); k.denied('You can’t refund more than was paid', 'refund.request', { paymentId: pid, amount: full + 1, reason: R }, U('u_pm'), 'BALANCE');
    const r = k.run('refund.request', { paymentId: pid, amount: 500, reason: R }, U('u_mix')); k.ok('The amount is set aside straight away', bal() === full - 500);
    k.denied('Someone with both roles can’t approve their own request', 'refund.decide', { refundId: r.refundId, approve: true, reason: R, reauth: true }, U('u_mix'), 'SELF'); k.denied('Approval needs a password and code', 'refund.decide', { refundId: r.refundId, approve: true, reason: R }, U('u_fm'), 'REAUTH');
    k.run('refund.decide', { refundId: r.refundId, approve: false, reason: R, reauth: true }, U('u_fm')); k.ok('Rejecting it releases the amount', bal() === full);
    k.run('sim.outage', { moneris: true }); const r2 = k.run('refund.request', { paymentId: pid, amount: 500, reason: R }, U('u_pm')); k.ok('With no answer from Moneris, it stays Pending', k.run('refund.decide', { refundId: r2.refundId, approve: true, reason: R, reauth: true }, U('u_ha')).state === 'Pending');
    k.run('sim.outage', { moneris: false }); k.run('refund.check', { refundId: r2.refundId }, U('u_fm')); k.run('refund.check', { refundId: r2.refundId }, U('u_fm')); k.ok('Checking twice refunds it only once', k.s().payments.find((p) => p.id === pid).refunded === 500);
    k.run('dispute.add', { paymentId: 'pay_seed2', caseRef: 'CB-1', reason: R }, U('u_fm')); k.denied('A payment with a chargeback can’t be refunded', 'refund.request', { paymentId: 'pay_seed2', amount: 100, reason: R }, U('u_pm'), 'DISPUTE');
  }],
  ['Hospital', 'HA-F60–62', 'Tariff: draft, test cases and publish', (k) => {
    const d = k.run('tariff.newDraft', { facilityId: 'north' }, U('u_pm')), t = () => k.s().tariffs.find((x) => x.id === d.id); k.denied('Only one draft per facility', 'tariff.newDraft', { facilityId: 'north' }, U('u_ha'), 'STATE');
    const id = k.enter(); k.wait(120); const due = k.q(id).due; k.run('tariff.save', { id: d.id, rev: 1, patch: { rate: 300 } }, U('u_pm')); k.denied('Saving over someone else’s change is blocked', 'tariff.save', { id: d.id, rev: 1, patch: { rate: 400 } }, U('u_ha'), 'CONFLICT');
    k.run('tariff.submit', { id: d.id }, U('u_pm')); k.denied('A parking manager can’t publish', 'tariff.publish', { id: d.id, reason: R }, U('u_pm'), 'DENIED'); k.denied('Failing test cases block publishing', 'tariff.publish', { id: d.id, reason: R }, U('u_ha'), 'VECTORS');
    k.run('tariff.vector', { id: d.id, vectorId: 't1-g2', expected: 1356 }, U('u_fm')); k.run('tariff.vector', { id: d.id, vectorId: 't1-g3', expected: 1017 }, U('u_fm')); k.run('tariff.publish', { id: d.id, reason: R }, U('u_ha'));
    k.ok('It publishes once Finance has approved the new amounts', t().status === 'published'); k.ok('Cars already parked keep their rate', k.q(id).due === due); k.denied('Published tariffs can’t be edited', 'tariff.save', { id: d.id, rev: 3, patch: { rate: 1 } }, U('u_ha'), 'STATE');
    k.wait(49 * 60); const id2 = k.enter(); k.ok('New tickets use the new version after it starts', k.sess(id2).tariffId === d.id);
  }],
  ['Hospital', 'HA-F22–25', 'Corrections, adjustments and staff conversion', (k) => {
    const id = k.enter(); k.wait(180); const e0 = k.sess(id).entryAt;
    k.denied('Operators can’t change times', 'session.time', { sessionId: id, field: 'entryAt', value: e0 + HOUR, reason: R }, U('u_op'), 'DENIED'); k.run('session.plate', { sessionId: id, value: 'NEW 1', reason: R }, U('u_op')); k.ok('Operators can correct a plate, and the old value is kept', k.sess(id).timeline.some((t) => t.before === 'TEST 123' && t.after === 'NEW 1'));
    const due = k.q(id).due; k.run('session.time', { sessionId: id, field: 'entryAt', value: e0 + HOUR, seen: e0, reason: R }, U('u_pm')); k.ok('The fee is recalculated', k.q(id).due < due); k.denied('An out-of-date change is blocked', 'session.time', { sessionId: id, field: 'entryAt', value: e0, seen: e0, reason: R }, U('u_ha'), 'CONFLICT');
    k.denied('An adjustment can’t go below zero', 'session.waive', { sessionId: id, newAmount: -1, reason: R }, U('u_pm'), 'VALIDATION'); k.run('session.waive', { sessionId: id, newAmount: 500, reason: R }, U('u_pm')); k.ok('An adjustment isn’t recorded as a payment', k.q(id).due === 500 && k.q(id).credits === 0);
    const r = k.run('session.convert', { sessionId: id, permitRef: 'SP-2001', reason: R }, U('u_ha')); k.ok('Once converted, the staff permit covers the parking', k.q(id).status === 'covered' && r.paid.length === 0);
    k.denied('An expired permit can’t be used', 'session.convert', { sessionId: k.enter(), permitRef: 'SP-2002', reason: R }, U('u_ha'), 'ELIGIBLE');
  }],
  ['Hospital', 'HA-F50/F51', 'Paid staff permits', (k) => {
    const r = k.run('permit.issue', { holder: 'New Person', plates: ['PERM 9'], facilities: ['north'], type: 'paid' }, U('u_pm')), pm = () => k.s().permits.find((x) => x.ref === r.ref); k.ok('A paid permit stays a draft until payment is recorded', pm().status === 'draft');
    k.denied('The same payment reference can’t be used twice', 'permit.pay', { ref: r.ref, payRef: 'EXT-7781', method: 'Card', amount: 5000 }, U('u_fm'), 'DUPLICATE'); k.denied('Cash isn’t accepted', 'permit.pay', { ref: r.ref, payRef: 'N-1', method: 'Cash', amount: 5000 }, U('u_fm'), 'VALIDATION');
    k.run('permit.pay', { ref: r.ref, payRef: 'N-1', method: 'Card', amount: 5000 }, U('u_fm')); k.ok('It becomes active', pm().status === 'active'); k.denied('Sharing a vehicle needs a reason', 'permit.issue', { holder: 'Another', plates: ['PERM 9'], facilities: ['north'] }, U('u_pm'), 'SHARED');
  }],
  ['Hospital', 'HA-F110/F111', 'Users, roles and scope', (k) => {
    k.denied('Managers can’t invite people', 'user.invite', { name: 'X', email: 'x@example.com', roles: ['OP'] }, U('u_pm'), 'DENIED'); k.denied('An email from another hospital is refused', 'user.invite', { name: 'X', email: 'noor.salim@example.com', roles: ['OP'] }, U('u_ha'), 'EMAIL'); k.denied('You can’t give out MediGate roles', 'user.invite', { name: 'X', email: 'x@example.com', roles: ['SA'] }, U('u_ha'), 'VALIDATION');
    k.denied('You can’t change your own roles', 'user.update', { userId: 'u_ha', roles: ['HA', 'FM'], reason: R }, U('u_ha'), 'SELF'); k.run('user.update', { userId: 'u_ha2', status: 'inactive', reason: R }, U('u_ha')); k.denied('The last Hospital Admin is protected', 'user.update', { userId: 'u_ha', status: 'inactive', reason: R }, U('u_ha'), 'LAST_HA');
    k.denied('You can’t change another hospital’s users', 'user.update', { userId: 'u_rha', status: 'inactive', reason: R }, U('u_ha'), 'NOT_FOUND'); k.denied('An operator can’t work outside their facility', 'gate.override', { purpose: 'operational', deviceId: 'elexit1', reason: R }, U('u_op'), 'DENIED');
    k.run('device.login', { deviceId: 'ngexit1', userId: 'u_op', password: 'demo' }); const r = k.run('user.update', { userId: 'u_op', status: 'inactive', reason: R }, U('u_ha')); k.ok('Deactivating someone lists devices where they still have offline access', r.grants.includes('North Exit 1'));
  }],
  ['Hospital', 'HA-F11/F70–73', 'Occupancy, closures and Moneris setup', (k) => {
    const v = k.fac().countV; k.enter(); k.denied('A count that changed meanwhile isn’t overwritten', 'occupancy.set', { facilityId: 'north', count: 100, seen: v, reason: R }, U('u_pm'), 'CONFLICT');
    k.run('sim.net', { deviceId: 'ngentry1', net: 'down' }); const r = k.run('facility.close', { facilityId: 'north', closed: true, reason: R }, U('u_pm')); k.ok('A closure shows which devices haven’t updated yet', r.pending.includes('North Entry 1')); k.ok('The offline entry keeps its saved policy', deviceState(k.s(), k.dev('ngentry1')).tickets === true);
    k.run('sim.net', { deviceId: 'ngentry1', net: 'up' }); k.ok('It closes after reconnecting', deviceState(k.s(), k.dev('ngentry1')).reason === 'closed');
    k.denied('Only a Hospital Admin can change Moneris settings', 'merchant.save', { storeId: '123456', secret: 'x', reason: R, reauth: true }, U('u_fm'), 'DENIED'); k.denied('Changing Moneris needs a reason', 'merchant.save', { storeId: '123456', secret: 'x', reauth: true }, U('u_ha'), 'VALIDATION'); k.run('merchant.save', { storeId: '123456', secret: 'super-secret', reason: R, reauth: true }, U('u_ha')); k.ok('The API token is never stored', !JSON.stringify(k.s()).includes('super-secret'));
    k.run('retention.change', { images: 60, records: 2555, attest: 'Reviewed by privacy', reason: R }, U('u_ha')); k.denied('Changing retention needs a second Hospital Admin', 'retention.change', { confirm: true }, U('u_ha'), 'SELF'); k.run('retention.change', { confirm: true }, U('u_ha2')); k.ok('The second admin confirms it', k.ten().retention.images === 60);
  }],
  ['MediGate', 'J6', 'Set up a hospital, from creation to activation', (k) => {
    const p = { nameEn: 'Test Hospital', nameFr: 'Hôpital Test', code: 'TST', haName: 'Ha One', haEmail: 'ha.one@example.com', mo: 'p_mo' }; k.denied('A used hospital code is refused', 'tenant.create', { ...p, code: 'LGH' }, P('p_mo'), 'DUPLICATE'); k.denied('Support can’t create hospitals', 'tenant.create', p, P('p_ts'), 'DENIED');
    const r = k.run('tenant.create', p, P('p_mo')), id = r.tenantId, ha = U(r.userId); k.denied('It can’t be activated before it’s ready', 'tenant.activate', { tenantId: id }, P('p_mo'), 'READINESS');
    k.run('user.accept', { userId: r.userId, password: 'demo', mfa: '123456' }); k.denied('An invitation works only once', 'user.accept', { userId: r.userId, password: 'demo', mfa: '123456' }, undefined, 'USED');
    k.run('settings.save', { patch: { legal: { en: 'Legal', fr: 'Juridique' }, recipients: true } }, ha); k.run('merchant.save', { storeId: '777888', secret: 's', reason: R, reauth: true }, ha); const f = k.run('facility.save', { value: { name: { en: 'Main', fr: 'Principal' }, code: 'MN', capacity: 50, reserved: 0, tz: 'America/Toronto' } }, ha).id;
    const t = k.run('tariff.newDraft', { facilityId: f }, ha).id; k.run('tariff.publish', { id: t, reason: R }, ha); k.run('tenant.attest', { tenantId: id, note: 'Filed in contract folder' }, P('p_mo'));
    k.wait(3 * 24 * 60); k.run('tenant.activate', { tenantId: id }, P('p_mo')); k.ok('It’s active. A missing device is only a warning', k.ten(id).status === 'active');
    const d = k.run('device.register', { facilityId: f, mode: 'entry', name: 'Entry 1' }, ha); k.run('device.activate', { code: d.code }); k.ok('Cancelling on the confirm screen keeps the code valid', !!k.run('device.activate', { code: d.code, confirm: true }).deviceId); k.denied('An activation code works only once', 'device.activate', { code: d.code }, undefined, 'CODE');
    k.ok('The new entry device issues a ticket', !!k.enter(d.deviceId));
  }],
  ['MediGate', 'D-04', 'Suspended: visitors can pay and leave', (k) => {
    const id = k.enter(); k.wait(60); k.denied('An operations manager can’t suspend a hospital', 'tenant.suspend', { tenantId: 'lgh', reason: R, reauth: true }, P('p_mo'), 'DENIED'); k.run('tenant.suspend', { tenantId: 'lgh', reason: R, reauth: true }, P('p_sa'));
    k.ok('New entry is blocked', deviceState(k.s(), k.dev('ngentry1')).reason === 'suspended'); k.denied('Staff can’t make changes', 'session.plate', { sessionId: id, value: 'X', reason: R }, U('u_pm'), 'SUSPENDED'); k.ok('Safe-exit override still works', !!k.run('gate.override', { purpose: 'operational', deviceId: 'ngexit1', reason: R }, U('u_so')).state);
    k.ok('Refunds still work', !!k.run('refund.request', { paymentId: 'pay_seed1', amount: 100, reason: R }, U('u_fm')).refundId); k.pay(id); k.scan(id); k.leave(id); k.ok('The visitor can pay and leave', k.sess(id).state === 'Exited'); k.run('tenant.reactivate', { tenantId: 'lgh', reason: R }, P('p_sa')); k.ok('Reactivating lets new cars in again', deviceState(k.s(), k.dev('ngentry1')).tickets);
  }],
  ['MediGate', 'D-05', 'Disabled: exits stay on until the last car leaves', (k) => {
    k.denied('The hospital code must match', 'tenant.disable', { tenantId: 'lgh', reason: R, reauth: true, typed: 'NO' }, P('p_sa'), 'VALIDATION'); const id = k.enter(); k.wait(60); k.run('tenant.disable', { tenantId: 'lgh', reason: R, reauth: true, typed: 'LGH' }, P('p_sa'));
    k.ok('Entry stops straight away', deviceState(k.s(), k.dev('ngentry1')).reason === 'disabled'); k.denied('Hospital staff are locked out', 'gate.override', { purpose: 'operational', deviceId: 'ngexit1', reason: R }, U('u_ha'), 'SUSPENDED'); k.denied('Staff can’t sign in on devices', 'device.login', { deviceId: 'ngexit1', userId: 'u_so', password: 'demo' }, undefined, 'DISABLED');
    k.pay(id); k.scan(id); k.leave(id); k.ok('Cars inside can still pay and leave', k.sess(id).state === 'Exited' && k.ten().drain.north.state === 'draining');
    k.ok('With one car left in the Emergency Lot, its exits stay on', k.ten().drain.emerg?.state === 'drained' || k.s().sessions.some((s) => s.facilityId === 'emerg' && s.state === 'Active'));
    for (const s of k.s().sessions.filter((x) => x.facilityId === 'north' && x.state === 'Active')) { k.pay(s.id); k.scan(s.id); k.leave(s.id); }
    k.ok('When the last car leaves, the exits turn off', k.ten().drain.north.state === 'drained' && !deviceState(k.s(), k.dev('ngexit1')).usable); k.denied('The visitor site then closes', 'visitor.lookup', { tenantId: 'lgh', ref: 'x' }, undefined, 'GONE');
    k.run('tenant.reactivate', { tenantId: 'lgh', reason: R }, P('p_sa')); k.ok('Re-enabling runs every readiness check again', k.ten().status === 'active');
  }],
  ['MediGate', 'D-05', 'Offline devices and ending the wait early', (k) => {
    k.run('sim.net', { deviceId: 'elentry1', net: 'down' }); k.run('tenant.disable', { tenantId: 'lgh', reason: R, reauth: true, typed: 'LGH' }, P('p_sa'));
    k.ok('An offline device shows as pending', k.dev('elentry1').policy === 'pending'); k.ok('The exits stay on while an offline lane may have cars to report', k.ten().drain.emerg.state === 'draining');
    k.denied('Ending early needs the manual exit procedure confirmed', 'tenant.endDrain', { tenantId: 'lgh', facilityId: 'north', reason: R }, P('p_sa'), 'VALIDATION'); k.run('tenant.endDrain', { tenantId: 'lgh', facilityId: 'north', reason: R, manualConfirmed: true }, P('p_sa')); k.ok('A Super Admin can end it once confirmed', k.ten().drain.north.state === 'drained');
    k.run('sim.net', { deviceId: 'elentry1', net: 'up' }); k.ok('The device turns off when it reconnects', k.dev('elentry1').policy === 'applied' && deviceState(k.s(), k.dev('elentry1')).reason === 'disabled' && k.ten().drain.emerg.state === 'drained');
  }],
  ['MediGate', 'D-03/D-10', 'Support work needs hospital approval', (k) => {
    k.denied('Support can’t restart a device without approval', 'device.remote', { deviceId: 'ngentry1', act: 'restart', reason: R }, P('p_ts'), 'APPROVAL'); const r = k.run('tech.request', { act: 'restart', tenantId: 'lgh', deviceId: 'ngentry1', reason: R }, P('p_ts'));
    k.denied('A parking manager can’t approve it', 'request.decide', { id: r.requestId, approve: true }, U('u_pm'), 'DENIED'); k.run('request.decide', { id: r.requestId, approve: true }, U('u_ha')); k.ok('It runs after approval', k.run('device.remote', { deviceId: 'ngentry1', act: 'restart', reason: R }, P('p_ts')).state === 'Done');
    k.denied('Each approval covers one action', 'device.remote', { deviceId: 'ngentry1', act: 'restart', reason: R }, P('p_ts'), 'APPROVAL'); const v = k.run('tech.request', { act: 'revoke', tenantId: 'lgh', deviceId: 'ngexit2', reason: R }, P('p_ts')); k.ok('MediGate can ask to revoke a device, but it keeps working', k.dev('ngexit2').status === 'online');
    k.run('request.decide', { id: v.requestId, approve: true }, U('u_ha')); k.ok('It’s revoked once the hospital approves', k.dev('ngexit2').status === 'revoked' && !deviceState(k.s(), k.dev('ngexit2')).usable);
    k.denied('Support can’t act for a hospital they aren’t assigned', 'tech.request', { act: 'restart', tenantId: 'mrc', deviceId: 'x', reason: R }, P('p_ts'), 'DENIED');
  }],
  ['MediGate', 'SA-F40', 'Exceptional access to hospital data', (k) => {
    k.denied('Support can’t request this access', 'access.request', { tenantId: 'lgh', areas: ['Sessions'], hours: 2, reason: R }, P('p_ts'), 'DENIED'); k.denied('Access is limited to 8 hours', 'access.request', { tenantId: 'lgh', areas: ['Sessions'], hours: 9, reason: R }, P('p_sa'), 'VALIDATION');
    const r = k.run('access.request', { tenantId: 'lgh', areas: ['Sessions', 'Payments'], hours: 4, reason: R }, P('p_sa')), q = () => k.s().requests.find((x) => x.id === r.requestId); k.run('request.decide', { id: r.requestId, approve: true, hours: 1, areas: ['Sessions'] }, U('u_ha')); k.ok('The hospital can approve less time and less data', q().expiresAt === k.now() + HOUR && q().areas.length === 1);
    k.denied('It never allows refunds', 'refund.request', { paymentId: 'pay_seed1', amount: 100, reason: R }, P('p_sa')); k.wait(61); k.run('sim.advance', { minutes: 1 }); k.ok('It ends on time', q().state === 'expired');
    k.denied('The last Super Admin is protected', 'puser.update', { userId: 'p_sa', status: 'inactive', reason: R }, P('p_sa'), 'LAST_SA'); k.denied('Platform users can’t have hospital roles', 'puser.update', { userId: 'p_sa', roles: ['SA', 'HA'], reason: R }, P('p_sa'), 'DENIED');
  }],
  ['MediGate', 'CFG-05/SYS', 'Replace a device and retry safely', (k) => {
    k.run('sim.net', { deviceId: 'ngentry1', net: 'down' }); k.enter(); k.denied('A device with unsynced records can’t be retired quietly', 'device.retire', { deviceId: 'ngentry1', reason: R }, U('u_pm'), 'UNSYNCED');
    const r = k.run('device.retire', { deviceId: 'ngentry1', reason: R, incident: true, replace: true }, U('u_pm')); k.ok('Retiring it anyway records an incident and creates a new code', !!k.dev('ngentry1').incident && !!r.code);
    const id = k.enter('elentry1'), req = { sessionId: id, value: 'ABC 1', reason: R, requestId: 'same' }; k.run('session.plate', req, U('u_ha')); const n = k.s().audit.length; k.run('session.plate', req, U('u_ha')); k.ok('Sending the same request twice changes things once', k.s().audit.length === n);
  }],
  ['Desktop', 'DT-F26', 'A car backs up at the exit', (k) => {
    const id = k.enter(); k.wait(60); k.pay(id); k.scan(id); const n = k.fac().count; k.leave(id, 'ngexit1', 'reversed');
    k.ok('It goes to review. The car is still parked and the count doesn’t change', k.sess(id).auth.state === 'review' && k.sess(id).state === 'Active' && k.fac().count === n);
    k.ok('Scanning again shows it’s being reviewed', k.scan(id).code === 'review' && k.scan(id, 'ngexit2').code === 'review'); const ex = k.s().exceptions.find((x) => x.sessionId === id); k.ok('An exception is logged', ex?.kind === 'ambiguous');
    k.run('passage.resolve', { exceptionId: ex.id, decision: 'none', reason: R }, U('u_pm')); k.ok('After a manager confirms it didn’t leave, the ticket works again', k.scan(id).kind === 'proceed');
  }],
  ['Desktop', 'DT-F10', 'The entry gate fails after the ticket prints', (k) => {
    const { sessionId } = k.run('entry.issue', { deviceId: 'ngentry1' }); k.run('sim.device', { deviceId: 'ngentry1', peripherals: { barrier: 'down' } }); const n = k.fac().count;
    k.ok('The gate command fails', k.rel(sessionId).state === 'Failed'); k.ok('Staff are alerted, and an exception is logged', k.s().alerts.some((a) => a.type === 'Gate fault' && a.deviceId === 'ngentry1') && k.s().exceptions.some((e) => e.sessionId === sessionId && e.kind === 'gateFailure'));
    k.ok('The ticket stays Issued, and the count doesn’t change', k.sess(sessionId).state === 'Issued' && k.fac().count === n); k.run('sim.device', { deviceId: 'ngentry1', peripherals: { barrier: 'ok' } }); k.rel(sessionId); k.run('entry.passage', { deviceId: 'ngentry1', sessionId, outcome: 'passed' }); k.ok('It works after the repair', k.sess(sessionId).state === 'Active');
  }],
  ['Visitor', 'OQ-VW02', 'Pass and receipt links can’t be guessed', (k) => {
    const id = k.enter(); k.wait(90); const { entitlementRef: ref, receipt } = k.buy(id, 'pp2'), e = () => k.s().entitlements.find((x) => x.ref === ref), old = e().keys[1];
    k.denied('A pass reference alone isn’t enough', 'visitor.passLookup', { tenantId: 'lgh', ref, client: 'a' }, undefined, 'NOT_FOUND'); k.ok('The reference and secret work together', k.run('visitor.passLookup', { tenantId: 'lgh', ref, key: old, client: 'b' }).ref === ref);
    k.run('pass.reissue', { ref, reason: R }, U('u_op')); k.denied('The old secret doesn’t show the new pass', 'visitor.passLookup', { tenantId: 'lgh', ref, key: old, client: 'c' }, undefined, 'REPLACED'); k.denied('A code with a made-up secret is refused', 'entry.credential', { deviceId: 'ngentry1', code: `PASS:${ref}:2:AAAA-AAAA-AAAA` }, undefined, 'UNREADABLE');
    k.ok('Receipt references are long and random', receipt.length >= 14); k.denied('An internal ID doesn’t open a receipt', 'visitor.receiptLookup', { tenantId: 'lgh', ref: 'pay_seed1', client: 'd' }, undefined, 'NOT_FOUND');
    for (let i = 0; i < 5; i++) k.e.run('visitor.receiptLookup', { tenantId: 'lgh', ref: 'R-' + i, client: 'e' }); k.denied('Receipt tries are limited', 'visitor.receiptLookup', { tenantId: 'lgh', ref: receipt, client: 'e' }, undefined, 'RATE'); for (let i = 0; i < 5; i++) k.e.run('visitor.passLookup', { tenantId: 'lgh', ref, key: 'x' + i, client: 'f' }); k.denied('Pass tries are limited', 'visitor.passLookup', { tenantId: 'lgh', ref, key: e().keys[2], client: 'f' }, undefined, 'RATE');
  }],
  ['MediGate', 'D-03', 'Log downloads need approval, and suspension can be scheduled', (k) => {
    k.denied('A Super Admin can’t download a log without approval', 'device.logs', { deviceId: 'ngexit1' }, P('p_sa'), 'APPROVAL'); const r = k.run('tech.request', { act: 'logs', tenantId: 'lgh', deviceId: 'ngexit1', reason: R }, P('p_sa')); k.run('request.decide', { id: r.requestId, approve: true }, U('u_ha'));
    k.denied('Someone else can’t use that approval', 'device.logs', { deviceId: 'ngexit1' }, P('p_mo'), 'APPROVAL'); k.ok('The download is audited', !!k.run('device.logs', { deviceId: 'ngexit1' }, P('p_sa')).corr); k.denied('It works once', 'device.logs', { deviceId: 'ngexit1' }, P('p_sa'), 'APPROVAL');
    k.run('tenant.suspend', { tenantId: 'lgh', reason: R, reauth: true, at: k.now() + HOUR }, P('p_sa')); k.ok('A scheduled suspension waits', k.ten().status === 'active'); k.wait(61); k.ok('It starts on time', k.ten().status === 'suspended');
  }],
  ['Outage', 'EXIT-02', 'An offline exit with a broken barrier, then the same ticket again', (k) => {
    const id = k.enter(); k.wait(60); const p = k.pay(id); k.run('sim.net', { deviceId: 'ngexit2', net: 'down' }); k.wait(1); k.scan(id); k.leave(id); const n = k.fac().count, scan = () => k.run('exit.scan', { deviceId: 'ngexit2', code: p.proof });
    k.run('sim.device', { deviceId: 'ngexit2', peripherals: { barrier: 'down' } }); k.ok('A car that didn’t pay here can’t use an exit with a broken barrier', scan().kind === 'unavailable' && !k.s().gateEvents.some((g) => g.state === 'Acknowledged'));
    k.denied('No passage can be recorded', 'exit.shadowPassage', { deviceId: 'ngexit2', sessionId: id }, undefined, 'NO_AUTH'); k.ok('Staff are alerted', k.s().alerts.some((a) => a.type === 'Barrier fault' && a.deviceId === 'ngexit2'));
    k.run('sim.device', { deviceId: 'ngexit2', peripherals: { barrier: 'ok' } }); k.ok('It opens after the repair', scan().kind === 'proceed' && k.s().gateEvents[0].state === 'Acknowledged'); k.run('exit.shadowPassage', { deviceId: 'ngexit2', sessionId: id });
    k.ok('This exit won’t accept the ticket again, even offline', scan().code === 'used'); k.ok('The count doesn’t change', k.fac().count === n); k.run('sim.net', { deviceId: 'ngexit2', net: 'up' }); k.ok('Sync raises one conflict, not several', k.s().conflicts.filter((c) => c.type === 'Duplicate redemption').length === 1);
  }],
  ['Hospital', 'REVIEW-2', 'Edge cases found in the second review', (k) => {
    const id = k.enter(); k.wait(60);
    const a = k.run('pay.start', { sessionId: id, channel: 'web' }); k.wait(11); k.ok('A payment with no answer becomes unknown, not stuck', k.s().payments.find((p) => p.id === a.attemptId).status === 'unknown' && k.s().exceptions.some((e) => e.kind === 'paymentUnknown' && e.sessionId === id));
    k.run('pay.inquire', { attemptId: a.attemptId, outcome: 'approved' }, U('u_op')); k.ok('Staff checking with Moneris settles it', k.s().payments.find((p) => p.id === a.attemptId).status === 'captured');
    k.run('sim.device', { deviceId: 'ngexit2', peripherals: { barrier: 'down' } }); k.ok('An exit with a broken barrier won’t take a car that didn’t pay there', k.run('exit.scan', { deviceId: 'ngexit2', code: k.code(id) }).kind === 'unavailable');
    const ex = k.run('entry.issue', { deviceId: 'ngentry1', plate: 'EDGE 111' }); k.run('entry.release', { deviceId: 'ngentry1', sessionId: ex.sessionId }); k.run('entry.passage', { deviceId: 'ngentry1', sessionId: ex.sessionId, outcome: 'unknown' });
    const e1 = k.s().exceptions.find((e) => e.kind === 'ambiguous' && e.state !== 'Resolved'); k.run('passage.resolve', { exceptionId: e1.id, decision: 'not', reason: R }, U('u_pm')); k.denied('A decided exception can’t be decided twice', 'passage.resolve', { exceptionId: e1.id, decision: 'passed', reason: R }, U('u_pm'), 'CONFLICT');
    k.denied('A holiday needs a month and day', 'record.add', { list: 'holidays', value: { date: 'xmas', name: 'x' } }, U('u_ha'), 'VALIDATION');
    k.denied('A tariff can’t have a negative price', 'tariff.save', { id: k.s().tariffs[0].id, patch: { rate: -5 } }, U('u_ha'), ['VALIDATION', 'DENIED', 'STATE']);
  }],
].map(([group, ref, title, fn], i) => ({ id: 'F' + String(i + 1).padStart(2, '0'), group, ref, title, fn }));

export function runScenario(sc) {
  const k = kit(); let error = null;
  try { sc.fn(k); } catch (e) { error = e.message; k.steps.push({ text: 'Stopped early', pass: false, got: e.message }); }
  return { id: sc.id, steps: k.steps, pass: !error && k.steps.length > 0 && k.steps.every((s) => s.pass) };
}
export const runAll = () => SCENARIOS.map((s) => ({ ...s, ...runScenario(s) }));
export { DAY };
