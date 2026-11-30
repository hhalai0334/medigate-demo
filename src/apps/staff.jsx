import React, { useState } from 'react';
import { Form, ActionSheet, Badge, Banner, Button, Copy, Demo, Dialog, Empty, ErrorNote, Guard, Icon, IdleDialog, KV, Check, QR, Select, States, Table, Tabs, TextField, Timeline, engine, useAction, useIdle, useStore, useT } from '../ui/kit.jsx';
import { DAY, MIN, HOUR, blockedReason, can, canCollect, deviceState, isOffline, norm, openAttempt, passCode, plateFor, quote } from '../core/engine.js';
import { ROLES } from '../core/seed.js';

const REASONS = ['Ambulance', 'Fire or evacuation', 'Power failure', 'Other'];

export function StaffLogin({ d, onLogin, bare }) {
  const { s } = useStore(); const { t } = useT(); const off = isOffline(s, d); const act = useAction();
  const people = s.users.filter((u) => u.tenantId === d.tenantId && u.status !== 'invited'); const [id, setId] = useState(people.find((u) => u.roles.includes('OP'))?.id || people[0]?.id), [pw, setPw] = useState(''), [mfa, setMfa] = useState('');
  const u = people.find((x) => x.id === id); const needMfa = !off && u?.roles.some((r) => ['HA', 'PM'].includes(r));
  const form = (
    <Form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); const r = act.run('device.login', { deviceId: d.id, userId: id, password: pw, mfa }); if (r.ok) onLogin(id, r.data); }}>
      {off && <Banner icon="off" title={t('Offline sign-in')}>{t('Only staff who signed in on this device in the last 24 h can sign in.')}</Banner>}
      <Select label={t('Person')} value={id} onChange={(x) => { setId(x); act.clear(); }} options={people.map((x) => [x.id, `${x.name}, ${x.roles.map((r) => t(ROLES[r])).join(' + ')}`])} hint={t('Demo: choose who to sign in as.')} />
      <TextField label={t(off ? 'PIN' : 'Password')} type="password" value={pw} onChange={(e) => setPw(e.target.value)} hint={t('Demo password: demo')} />
      {needMfa && <TextField label={t('6-digit code')} inputMode="numeric" value={mfa} onChange={(e) => setMfa(e.target.value)} hint={t('Demo code: 123456')} />}
      <ErrorNote error={act.error} /><Button type="submit" variant="primary" className="btn-lg">{t('Sign in')}</Button>
    </Form>
  );
  return bare ? form : <main className="d-setup"><h1>{t('Parking office')}</h1>{form}</main>;
}

export function StaffConsole({ d, f, tenant, actor, grant, onExit, embedded }) {
  const { s, now } = useStore(); const { t, dur } = useT(); const [tab, setTab] = useState('home'), [sid, setSid] = useState(null), [sheet, setSheet] = useState(null);
  const off = isOffline(s, d), u = s.users.find((x) => x.id === actor.id); const idle = useIdle(5, onExit, !embedded);
  const may = (a) => can(s, actor, a, { facilityId: f.id, deviceId: d.id }); const why = (a) => blockedReason(s, actor, a);
  const ctx = { s, now, d, f, tenant, actor, off, may, why, setSheet, setSid, sid, setTab };
  const exc = s.exceptions.filter((e) => e.deviceId === d.id || (d.mode === 'attended' && e.facilityId === f.id)); const openExc = exc.filter((e) => e.state !== 'Resolved').length;
  if (u.status !== 'active' && !off) { setTimeout(onExit, 0); return null; }
  return (
    <main className="console" id="main">
      <div className="console-top"><Strip d={d} f={f} grant={grant} actor={actor} /><div className="actions"><span className="who-inline"><strong>{u.name}</strong> {u.roles.map((r) => t(ROLES[r])).join(' + ')}</span><Button size="sm" onClick={onExit}><Icon name="logout" size={16} />{t('Sign out')}</Button></div></div>
      {tenant.status === 'suspended' && <Banner title={t('This hospital is suspended')}>{t('New entries are blocked. You can still take payment and use safe-exit controls.')}</Banner>}
      {f.emergency && <Banner tone="stop" title={t('Emergency release is active')} action={may('emergency.reset') && <Button size="sm" variant="danger" onClick={() => setSheet(<ResetSheet f={f} actor={actor} onClose={() => setSheet(null)} />)}>{t('Reset gates')}</Button>}>{t('Started by {a}. Reason: {b}.', { a: f.emergency.by, b: t(f.emergency.category) })}</Banner>}
      {off && <Banner icon="off" title={t('This device is offline')}>{t('Showing only what’s saved on this device. {n} records are waiting to sync. Your authority ends in {x}.', { n: d.queue.length, x: dur((grant.until - now) / MIN) })}</Banner>}
      <Tabs label={t('Staff')} value={tab} onChange={(x) => { setTab(x); setSid(null); }} tabs={[['home', t('Assist')], ['issues', t('Exceptions'), openExc], ['diag', t('Diagnostics')]]} />
      <div className="console-body">{tab === 'home' ? (sid ? <SessionPanel ctx={ctx} /> : <Home ctx={ctx} />) : tab === 'issues' ? <Issues ctx={ctx} list={exc} /> : <Diag ctx={ctx} grant={grant} />}</div>
      {sheet}<IdleDialog idle={idle} onLeave={onExit} />
    </main>
  );
}
function Strip({ d }) {
  const { s } = useStore(); const { t } = useT(); const off = isOffline(s, d);
  const items = [['Cloud', off ? 'down' : 'ok'], ['Payments', s.outage.moneris ? 'down' : 'ok'], ...Object.entries(d.peripherals).map(([k, v]) => [k.replace(/^./, (c) => c.toUpperCase()), v]), ['Storage', d.storage], ['Clock', d.clock]];
  const bad = items.filter((i) => !['ok', 'trusted'].includes(i[1]));
  return <ul className="strip" aria-label={t('Device status')}>{bad.length === 0 ? <li><Badge family="device" value="ok">{t('All equipment OK')}</Badge></li> : bad.map(([k, v]) => <li key={k}><Badge family="device" value={v}>{t(k)}: {t(v === 'out' ? 'Out of paper' : v === 'critical' ? 'Almost full' : v === 'untrusted' ? 'Not trusted' : 'Down')}</Badge></li>)}{d.queue.length > 0 && <li><Badge family="sync" value="Queued">{t('{n} to sync', { n: d.queue.length })}</Badge></li>}</ul>;
}

function known(s, d, x) { return !isOffline(s, d) ? x.synced !== false : x.entryDevice === d.id || (x.synced && x.issuedAt <= (d.offlineSince || Infinity)); }
function Home({ ctx }) {
  const { s, now, d, f, actor, off, may, why, setSheet, setSid } = ctx; const { t, when } = useT(); const [q, setQ] = useState(''), [res, setRes] = useState(null); const close = () => setSheet(null);
  const find = (e) => { e.preventDefault(); const k = norm(q.replace(/^(T|P):/, '').split(':')[0]); setRes(k ? s.sessions.filter((x) => x.tenantId === f.tenantId && x.facilityId === f.id && known(s, d, x) && (norm(x.ref) === k || norm(x.plate).includes(k))).slice(0, 10) : []); };
  const att = d.mode === 'attended', gateHere = ['entry', 'exit'].includes(d.mode);
  const gates = s.devices.filter((x) => x.facilityId === f.id && ['entry', 'exit'].includes(x.mode) && !['retired', 'revoked', 'pending'].includes(x.status) && can(s, actor, 'gate.override', { facilityId: f.id, deviceId: x.id }));
  const products = s.products.filter((p) => p.tenantId === f.tenantId && p.status === 'published' && p.preEntry && p.type === 'multi');
  const gateField = { name: 'deviceId', label: 'Gate', type: 'select', options: gates.map((g) => [g.id, g.name]) };
  const acts = [
    att && ['ticket.issue', 'ticket', 'Issue a ticket', () => <ActionSheet title="Issue a ticket" fields={[{ name: 'plate', label: 'Licence plate (optional)' }, ...(may('session.time') ? [{ name: 'minutesAgo', label: 'Entered how many minutes ago? (optional)', inputMode: 'numeric' }] : [])]} run={(v) => engine.run('ticket.manual', { ...v, minutesAgo: Number(v.minutesAgo) || 0, deviceId: d.id }, actor)} success="Ticket printed" result={(x) => <p>{s0(x.sessionId)?.ref}</p>} onClose={close} />],
    att && ['ticket.lost', 'search', 'Lost ticket', () => <LostSheet ctx={ctx} onClose={close} />],
    ['session.read', 'pass', 'Check a pass or permit', () => <CheckCred ctx={ctx} onClose={close} />],
    att && products.length > 0 && ['pass.issue', 'plus', 'Sell a multi-day pass', () => <SellPass ctx={ctx} products={products} onClose={close} />],
    ['pass.reissue', 'refresh', 'Replace a lost pass', () => <ActionSheet title="Replace a lost pass" note="Check the receipt or purchase details first. The old pass stops working online right away." fields={[{ name: 'ref', label: 'Pass reference', type: 'select', placeholder: t('Choose a pass'), options: s.entitlements.filter((e) => e.tenantId === f.tenantId && e.status === 'active').map((e) => [e.ref, `${e.ref}, ${e.name.en}`]) }]} run={(v) => engine.run('pass.reissue', { ...v, deviceId: d.id }, actor)} success="New pass printed" result={(x) => <QR value={x.code} size={120} />} onClose={close} />],
    (gateHere || att) && ['gate.override', 'gate', 'Open a gate', () => <ActionSheet title="Open a gate" note="An override can’t waive a balance or bypass the safety sensors." block={(v) => unpaidBlock(v.sessionId, d, t, [att && may('pay.assist') && !why('pay.assist') && canCollect(s, d).ok && ['Take payment', (id) => { close(); setSid(id); }], (d.mode === 'exit' || att) && may('gate.unpaid') && !why('gate.unpaid') && ['Unpaid exit', (id) => setSheet(<UnpaidSheet key={id} ctx={ctx} gates={gates.filter((g) => g.mode === 'exit')} sessionId={id} onClose={close} />)]].filter(Boolean))} fields={[gateField, PURPOSE(t), { name: 'sessionId', label: 'Linked ticket', type: 'select', placeholder: t('No ticket'), options: s.sessions.filter((x) => x.facilityId === f.id && (x.state === 'Active' || (x.laneOpen && x.state === 'Issued')) && known(s, d, x)).slice(0, 20).map((x) => [x.id, x.ref]) }]} initial={{ deviceId: gateHere && gates.some((g) => g.id === d.id) ? d.id : gates[0]?.id }} run={(v) => engine.run('gate.override', { ...v, sessionId: v.sessionId || undefined, remote: v.deviceId !== d.id }, actor)} success={(x) => (x.state === 'Failed' ? 'The gate didn’t open' : 'Gate command acknowledged. Passage isn’t confirmed yet')} onClose={close} />],
    (d.mode === 'exit' || att) && ['gate.unpaid', 'coins', 'Unpaid exit', () => <UnpaidSheet ctx={ctx} gates={gates.filter((g) => g.mode === 'exit')} onClose={close} />],
    (gateHere || att) && ['emergency.release', 'alert', 'Emergency release', () => <EmergencySheet f={f} actor={actor} at={d} onClose={close} />, true],
  ].filter((a) => a && may(a[0]));
  const alerts = s.alerts.filter((a) => a.facilityId === f.id && a.state === 'new').slice(0, 4);
  return (
    <div className="console-grid">
      <section className="stack"><h2>{t('Find a ticket')}</h2><Form className="find-row" onSubmit={find}><TextField label={t('Ticket, exit pass or plate')} value={q} onChange={(e) => setQ(e.target.value)} hint={off ? t('Searching only what’s saved on this device') : t('A plate alone never opens a gate.')} /><Button type="submit" variant="primary">{t('Search')}</Button></Form>
        {res && <Table label={t('Results')} rows={res} onRow={(x) => setSid(x.id)} cols={[['Ticket', (x) => x.ref], ['Plate', (x) => plateFor(s, actor, x.plate)], ['Entered', (x) => when(x.entryAt ?? x.issuedAt)], ['Parking', (x) => <Badge family="session" value={x.state} />]]} empty={<Empty title={t('No tickets match')}>{t('Check the reference or try part of the plate.')}</Empty>} />}
        {!res && <><h3>{t('Latest at this facility')}</h3><Table label={t('Latest')} pageSize={6} rows={s.sessions.filter((x) => x.facilityId === f.id && x.state === 'Active' && known(s, d, x)).slice(0, 6)} onRow={(x) => setSid(x.id)} cols={[['Ticket', (x) => x.ref], ['Plate', (x) => plateFor(s, actor, x.plate)], ['Entered', (x) => when(x.entryAt ?? x.issuedAt)]]} empty={<Empty icon="car" title={t('No vehicles inside')} />} /></>}</section>
      <section className="stack"><h2>{t('Actions')}</h2><div className="act-grid">{acts.map(([a, icon, label, mk, danger]) => <Guard key={label} why={why(a)}><Button variant={danger ? 'danger' : 'secondary'} className="act-btn" onClick={() => setSheet(mk())}><Icon name={icon} />{t(label)}</Button></Guard>)}</div>
        {may('refund.request') && <p className="muted">{t('Refunds: request them in the Hospital Admin portal.')}</p>}
        <h2>{t('Alerts')}</h2>{alerts.length ? <ul className="plain">{alerts.map((a) => <li key={a.id} className="alert-row"><Badge family="alert" value={a.sev}>{t(a.sev)}</Badge><span>{a.text}</span><span className="caption">{when(a.at)}</span></li>)}</ul> : <p className="muted">{t('No new alerts.')}</p>}</section>
    </div>
  );
}
export const PURPOSE = (t) => ({ name: 'purpose', label: 'Why are you opening it?', type: 'select', placeholder: t('Choose'), options: [['authorized', 'The vehicle is authorized, but the gate didn’t open'], ['operational', 'Operational reason']] });
/** Names only the ways to pay that work right now, and always says who to ask. */
function payHint(s, device) {
  const here = device?.mode === 'exit' && canCollect(s, device).ok, web = !s.outage.cloud && !s.outage.moneris && device?.net !== 'down';
  const kiosk = s.devices.some((d) => d.facilityId === device?.facilityId && d.mode === 'kiosk' && d.status === 'online' && deviceState(s, d).usable && canCollect(s, d).ok);
  const ways = [here && 'at this exit', web && 'on their phone', kiosk && 'at a pay station'].filter(Boolean);
  return ways.length ? `The visitor can pay ${ways.length > 1 ? ways.slice(0, -1).join(', ') + ' or ' + ways.at(-1) : ways[0]}. If they can’t, ask security or a manager for help.` : 'No way to pay is working right now. Ask security or a manager for help.';
}
/** An unpaid ticket can't use an override. Say so before the form is sent, and point to what can be done. */
export function unpaidBlock(id, device, t, actions) {
  const s = engine.get(), x = s.sessions.find((y) => y.id === id); if (!x || x.state !== 'Active' || quote(s, x, engine.now(), { device }).due <= 0) return null;
  return { title: 'This ticket has a balance', text: !actions ? 'Payment, or an unpaid exit, must be done at the gate or the parking office.' : actions.length ? 'An override can’t be used. Do this instead:' : payHint(s, device), action: actions?.length > 0 && <span className="wrap">{actions.map(([label, fn]) => <Button key={label} size="sm" onClick={() => fn(id)}>{t(label)}</Button>)}</span> };
}
const s0 = (id) => engine.get().sessions.find((x) => x.id === id);

function SessionPanel({ ctx }) {
  const { s, now, d, f, actor, off, may, why, setSheet, setSid, sid } = ctx; const { t, money, when, dur } = useT(); const act = useAction(actor); const [attempt, setAttempt] = useState(null);
  const x = s.sessions.find((y) => y.id === sid), q = quote(s, x, now, { device: d }), open = openAttempt(s, sid), close = () => setSheet(null); const cc = canCollect(s, d); const att = d.mode === 'attended'; const pay = s.payments.find((p) => p.id === attempt);
  const lost = x.lostNoMatch && !x.settledLost; const start = () => { const r = act.run('pay.start', { sessionId: sid, channel: 'attended', deviceId: d.id, lostFee: lost || undefined, amount: lost ? undefined : q.due }); if (r.ok) setAttempt(r.data.attemptId); };
  const wait = open || (pay && ['pending', 'unknown'].includes(pay.status) ? pay : null); const payAct = lost ? 'ticket.lost' : 'pay.assist'; const due = lost || q.due > 0;
  const proofOk = q.status === 'paid' && x.state === 'Active';
  return (
    <div className="console-grid">
      <section className="stack"><button type="button" className="back" onClick={() => setSid(null)}><Icon name="left" size={18} />{t('Back to search')}</button><h2>{x.ref}</h2>
        <States rows={[[t('Parking'), <Badge family="session" value={x.state} />], [t('Payment'), <Badge family="payment" value={open ? open.status : q.status} />], [t('Exit'), <Badge family="auth" value={x.auth.state} />], x.flags.length > 0 && [t('Flags'), <span className="wrap">{x.flags.map((fl) => <Badge key={fl} value={fl} />)}</span>]]} />
        <KV rows={[[t('Plate'), plateFor(s, actor, x.plate)], [t('Entered'), when(x.entryAt)], [t('Time parked'), x.entryAt ? dur(((x.exitAt || now) - x.entryAt) / MIN) : '–'], [t('Amount due'), lost ? t('Lost-ticket fee') : money(q.due)], q.credits > 0 && [t('Paid'), money(q.credits)], x.permitRef && [t('Permit'), x.permitRef], x.passRef && [t('Pass'), x.passRef]]} />
        {wait ? <Banner live title={t(wait.status === 'pending' ? 'Waiting for the terminal' : 'Still confirming. Don’t take payment again')}>{money(wait.amount)}</Banner> : null}
        {pay && pay.status === 'declined' && <Banner tone="stop" live>{t('The payment was declined. Nothing was charged.')}</Banner>}
        {pay && ['captured', 'provisional'].includes(pay.status) && <Banner tone="go" live title={t('Payment confirmed')}>{t('The exit pass and receipt are printing. The vehicle hasn’t left yet.')} <Copy text={pay.receipt} /></Banner>}
        {pay?.proof && <div className="paper"><QR size={96} value={pay.proof} /><div><strong className="paper-ref">{t('Exit pass')}</strong><span>{x.ref}</span></div></div>}
        <ErrorNote error={act.error} />{wait && <Demo title="Demo: card terminal"><div className="wrap">{[['approved', 'Approved'], ['declined', 'Declined'], ['unknown', 'No answer']].map(([o, l]) => <Button key={o} size="sm" onClick={() => { setAttempt(wait.id); engine.run('pay.resolve', { attemptId: wait.id, outcome: o }); }}>{t(l)}</Button>)}</div></Demo>}
        <div className="act-grid">
          {att && x.state === 'Active' && due && !wait && may(payAct) && <Guard why={cc.ok ? null : 'Card payment isn’t available on this device.'}><Button variant="primary" className="act-btn" onClick={start}><Icon name="card" />{t('Take payment')}</Button></Guard>}
          {proofOk && d.peripherals.printer && <Button className="act-btn" onClick={() => { const r = act.run('proof.print', { deviceId: d.id, sessionId: sid }); if (r.ok) setSheet(<Dialog title={t('Exit pass')} onClose={close}><div className="stack">{r.data.printed ? <><Banner tone="go">{t('Exit pass printed')}</Banner><QR value={r.data.code} size={140} /></> : <Banner tone="stop">{t('The printer isn’t ready. The payment isn’t affected.')}</Banner>}</div></Dialog>); }}><Icon name="printer" />{t('Reprint exit pass')}</Button>}
          {may('session.plate') && <Guard why={why('session.plate') || (off ? 'Corrections need a connection.' : null)}><Button className="act-btn" onClick={() => setSheet(<ActionSheet title="Correct the plate" changes={(v) => [['Plate', plateFor(s, actor, x.plate), (v.value || '–').toUpperCase()]]} fields={[{ name: 'value', label: 'New plate' }]} run={(v) => engine.run('session.plate', { sessionId: sid, ...v }, actor)} success="Plate corrected" onClose={close} />)}><Icon name="car" />{t('Correct plate')}</Button></Guard>}
          {may('session.time') && <Guard why={why('session.time') || (off ? 'Corrections need a connection.' : null)}><Button className="act-btn" onClick={() => setSheet(<TimeSheet x={x} actor={actor} onClose={close} />)}><Icon name="clock" />{t('Correct a time')}</Button></Guard>}
        </div></section>
      <section className="stack"><h2>{t('History')}</h2><Timeline items={[...x.timeline].reverse()} /></section>
    </div>
  );
}
/** Entry or exit time correction with a before/after and a fee preview. */
export function TimeSheet({ x: x0, actor, onClose }) {
  const { s, now } = useStore(); const x = s.sessions.find((y) => y.id === x0.id), { t, when, money } = useT(s.facilities.find((f) => f.id === x.facilityId)?.tz);
  // The sheet keeps the times it opened with, so a change made meanwhile is caught and shown.
  const seen = () => { const y = engine.get().sessions.find((z) => z.id === x0.id); return { seenEntry: y.entryAt, seenExit: y.exitAt }; };
  const val = (v) => (v.mins === '' || v.mins == null ? null : (v.field === 'exitAt' ? now : v.seenEntry) + Number(v.mins) * MIN * (v.field === 'exitAt' ? -1 : 1));
  const opts = x.state === 'Active' ? [['entryAt', 'Entry time'], ['exitAt', 'Exit time (missing exit)']] : [['entryAt', 'Entry time']];
  return <ActionSheet title="Correct a time" initial={{ field: 'entryAt', mins: '', ...seen() }} refresh={seen} fields={(v) => [{ name: 'field', label: 'Which time?', type: 'select', options: opts }, { name: 'mins', label: v.field === 'exitAt' ? 'How many minutes ago did it leave?' : 'Move entry by how many minutes?', inputMode: 'text', hint: v.field === 'exitAt' ? null : 'Use a minus sign for earlier, such as -30.' }]}
    changes={(v) => { const n = val(v); if (n == null || !Number.isFinite(n)) return []; const q0 = quote(s, x, now), q1 = quote(s, { ...x, [v.field]: n }, now); return [[v.field === 'exitAt' ? 'Exit time' : 'Entry time', when(v.field === 'exitAt' ? v.seenExit : v.seenEntry), when(n)], ['Amount due', money(q0.due), money(q1.due)]]; }}
    note="Existing payments don’t change. If too much was paid, request a refund separately." run={(v) => engine.run('session.time', { sessionId: x.id, field: v.field, value: val(v), seen: v.field === 'exitAt' ? v.seenExit : v.seenEntry, reason: v.reason }, actor)} success="Time corrected" onClose={onClose} />;
}
function LostSheet({ ctx, onClose }) {
  const { s, f, d, actor, setSid } = ctx; const { t, when } = useT(); const [plate, setPlate] = useState(''), [go, setGo] = useState(null); const k = norm(plate);
  const hits = k.length >= 2 ? s.sessions.filter((x) => x.facilityId === f.id && x.state === 'Active' && known(s, d, x) && norm(x.plate).includes(k)) : [];
  if (go) return <ActionSheet title={go.id ? 'Confirm the match' : 'No match found'} note={go.id ? 'The normal fee for this ticket applies. No second ticket is created.' : 'The lost-ticket fee applies, and an exception is logged.'} changes={[['Plate', plate || '–'], ...(go.id ? [['Ticket', go.ref]] : [])]} run={(v) => engine.run('ticket.lost', { ...v, deviceId: d.id, sessionId: go.id, plate }, actor)} success="Ready to take payment" onClose={() => { const l = engine.get().sessions.find((x) => (go.id ? x.id === go.id : x.lostNoMatch)); const ok = l && l.flags.includes('Lost ticket'); onClose(); if (ok) setSid(l.id); }} />;
  return <Dialog title={t('Lost ticket')} onClose={onClose}><div className="stack"><TextField label={t('Licence plate')} value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} hint={t('Type at least 2 characters. Check the vehicle before you confirm.')} data-autofocus />
    {hits.map((x) => <button type="button" key={x.id} className="d-choice" onClick={() => setGo(x)}><span><strong>{x.ref}</strong><span>{x.plate}, {t('entered')} {when(x.entryAt)}</span></span><Icon name="right" /></button>)}
    {k.length >= 2 && !hits.length && <p>{t('No vehicle inside matches this plate.')}</p>}<Button disabled={k.length < 2} onClick={() => setGo({})}>{t('No match: charge the lost-ticket fee')}</Button></div></Dialog>;
}
function CheckCred({ ctx, onClose }) {
  const { s, f, actor } = ctx; const { t, L, date } = useT(); const [ref, setRef] = useState('');
  const list = [...s.entitlements, ...s.permits].filter((x) => x.tenantId === f.tenantId), x = list.find((y) => y.ref === ref);
  return <Dialog title={t('Check a pass or permit')} onClose={onClose}><div className="stack"><Select label={t('Pass or permit')} value={ref} onChange={setRef} placeholder={t('Scan or choose')} options={list.map((y) => [y.ref, `${y.ref}, ${y.holder || L(y.name)}`])} />
    {x && <><Badge family="pass" value={x.status} /><KV rows={x.holder ? [[t('Holder'), x.holder], [t('Vehicles'), x.plates.map((p) => plateFor(s, actor, p)).join(', ')], [t('Valid until'), date(x.end)], [t('Version'), x.credV], [t('In use'), t(x.activeSessionId ? 'Yes' : 'No')]] : [[t('Days left'), x.total - x.days.length], [t('Valid until'), date(x.expiresAt)], [t('Version'), x.credV], [t('In use'), t(x.activeSessionId ? 'Yes' : 'No')]]} /><p className="caption">{t('Permits can only be changed in the Hospital Admin portal.')}</p></>}</div></Dialog>;
}
function SellPass({ ctx, products, onClose }) {
  const { s, d, actor } = ctx; const { t, L, money } = useT(); const act = useAction(actor); const [id, setId] = useState(products[0].id), [terms, setTerms] = useState(false), [at, setAt] = useState(null); const pr = products.find((p) => p.id === id), p = s.payments.find((y) => y.id === at), cc = canCollect(s, d);
  return <Dialog title={t('Sell a multi-day pass')} onClose={onClose}><div className="stack">
    {!p || p.status === 'declined' ? <><Select label={t('Pass')} value={id} onChange={setId} options={products.map((y) => [y.id, `${L(y.name)}, ${money(y.price)}`])} /><p>{L(pr.terms)}</p><Check label={t('The visitor has read and accepted the pass terms.')} checked={terms} onChange={setTerms} />{p && <Banner tone="stop">{t('The payment was declined. Nothing was charged.')}</Banner>}<ErrorNote error={act.error} /><Guard why={cc.ok ? null : 'Card payment isn’t available on this device.'}><Button variant="primary" className="btn-lg" onClick={() => { const r = act.run('pay.start', { channel: 'attended', deviceId: d.id, productId: pr.id, productV: pr.version, terms }); if (r.ok) setAt(r.data.attemptId); }}>{t('Take payment')}</Button></Guard></>
      : p.status === 'captured' || p.status === 'provisional' ? <><Banner tone="go" title={t('Pass issued')} /><QR value={passCode(s.entitlements.find((e) => e.ref === p.entitlementRef))} size={140} /><strong>{p.entitlementRef}</strong><p>{t('Security code')}: {s.entitlements.find((e) => e.ref === p.entitlementRef).keys[1]}</p><Button variant="primary" onClick={onClose}>{t('Done')}</Button></>
        : <><Banner title={t('Waiting for the terminal')}>{money(p.amount)}</Banner><Demo title="Demo: card terminal"><div className="wrap"><Button size="sm" onClick={() => engine.run('pay.resolve', { attemptId: at, outcome: 'approved' })}>{t('Approved')}</Button><Button size="sm" onClick={() => engine.run('pay.resolve', { attemptId: at, outcome: 'declined' })}>{t('Declined')}</Button></div></Demo></>}</div></Dialog>;
}
function UnpaidSheet({ ctx, gates, sessionId, onClose }) {
  const { s, now, d, f, actor } = ctx; const { t, money } = useT(); const list = s.sessions.filter((x) => x.facilityId === f.id && x.state === 'Active' && known(s, d, x));
  return <ActionSheet title="Unpaid exit" danger submitLabel="Open without payment" note="This will open the gate without payment. It’s logged as an unpaid exit to resolve later, not as a payment." initial={{ gateId: gates.find((g) => g.id === d.id)?.id || gates[0]?.id, sessionId: sessionId || list[0]?.id || '' }}
    fields={(v) => [{ name: 'gateId', label: 'Gate', type: 'select', options: (d.mode === 'exit' ? gates.filter((g) => g.id === d.id) : gates).map((g) => [g.id, g.name]) }, { name: 'sessionId', label: 'Ticket', type: 'select', placeholder: t('No ticket'), options: list.map((x) => [x.id, `${x.ref}, ${x.plate || t('no plate')}`]) }, ...(v.sessionId ? [] : [{ name: 'plate', label: 'Licence plate' }])]}
    changes={(v) => { const x = list.find((y) => y.id === v.sessionId); return x ? [['Amount not paid', money(quote(s, x, now, { device: d }).due)]] : [['Amount not paid', t('Unknown')]]; }} run={(v) => engine.run('gate.unpaid', { ...v, deviceId: d.id, sessionId: v.sessionId || undefined }, actor)} success={(x) => (x.state === 'Failed' ? 'Logged, but the gate didn’t open' : 'Gate command acknowledged. Passage isn’t confirmed yet')} result={(x) => <p>{t('Exception')} <Copy text={x.exceptionId} /></p>} onClose={onClose} />;
}
/** Emergency release. The reason is one choice; notes are optional, so it stays fast. */
export function EmergencySheet({ f, actor, at, remote, onClose }) {
  const { s } = useStore(); const { t, L } = useT(); const u = s.users.find((x) => x.id === actor.id), ha = u.roles.includes('HA');
  const gates = s.devices.filter((x) => x.facilityId === f.id && ['entry', 'exit'].includes(x.mode) && !['retired', 'revoked', 'pending'].includes(x.status) && can(s, actor, 'emergency.release', { facilityId: f.id, deviceId: x.id }));
  const named = (v) => [['Facility', L(f.name)], ['Gates', (v.scope === 'all' ? gates : gates.filter((g) => g.id === v.scope)).map((g) => g.name).join(', ') || '–']];
  return <ActionSheet title={t('Emergency release: {x}', { x: L(f.name) })} changes={named} danger submitLabel="Open the gates" reason={false} reauth={remote} note="Gates open and stay open until they’re reset. No ticket or payment is needed." initial={{ scope: ha ? 'all' : at && gates.some((g) => g.id === at.id) ? at.id : gates[0]?.id, category: '' }}
    fields={[{ name: 'scope', label: 'Gates', type: 'select', options: [...(ha ? [['all', t('Every gate at {x}', { x: L(f.name) })]] : []), ...gates.map((g) => [g.id, g.name])] }, { name: 'category', label: 'Reason', type: 'select', placeholder: t('Choose a reason'), options: REASONS }, { name: 'note', label: 'Notes (optional)' }]}
    run={(v) => engine.run('emergency.release', { facilityId: f.id, all: v.scope === 'all', deviceIds: v.scope === 'all' ? [] : [v.scope], category: v.category, note: v.note, remote, reauth: v.reauth, atDevice: remote ? undefined : at.id, requestId: v.requestId }, actor)}
    success="Commands sent. Check each gate below" result={(x) => <GateResults list={x.gates} />} onClose={onClose} />;
}
export function ResetSheet({ f, actor, remote, onClose }) {
  const { s } = useStore(); const { t, L } = useT(); const gates = (f.emergency?.gates || []).filter((g) => can(s, actor, 'emergency.reset', { facilityId: f.id, deviceId: g.deviceId }));
  return <ActionSheet title={t('Reset gates: {x}', { x: L(f.name) })} changes={[['Facility', L(f.name)], ['Gates', gates.map((g) => s.devices.find((d) => d.id === g.deviceId)?.name).join(', ')]]} submitLabel="Reset gates" note="Gates return to normal. Vehicles that left during the release stay open for review." fields={[{ name: 'checklist', label: 'The lanes are clear, and physical controls are back to normal.', type: 'check' }]} run={(v) => engine.run('emergency.reset', { ...v, facilityId: f.id, remote }, actor)} success="Reset sent. Check each gate below" result={(x) => <GateResults list={x.results} />} onClose={onClose} />;
}
export function GateResults({ list }) {
  const { s } = useStore(); const { t } = useT(); const bad = list.some((g) => ['unreachable', 'failed'].includes(g.result));
  return <><ul className="plain gate-results">{list.map((g) => <li key={g.deviceId}><span>{s.devices.find((d) => d.id === g.deviceId)?.name}</span><Badge family="gate" value={g.result}>{t({ opened: 'Acknowledged open', unreachable: 'Not reached', failed: 'Failed', reset: 'Reset' }[g.result])}</Badge></li>)}</ul>{bad && <Banner tone="stop">{t('Use the physical procedure for gates that weren’t reached or failed.')}</Banner>}</>;
}
const KIND = { ambiguous: 'Unclear passage', tailgate: 'Second vehicle followed', gateFailure: 'Gate didn’t open', printFailed: 'Print problem after payment', unpaid: 'Unpaid exit', emergencyExit: 'Left during emergency', lostTicket: 'Lost ticket, no match', latePayment: 'Payment after exit', duplicate: 'Collected twice' };
export const kindLabel = (k) => KIND[k] || k;
function Issues({ ctx: { actor, setSheet }, list }) {
  const { t, when } = useT();
  return <Table label={t('Exceptions')} rows={list} cols={[['What happened', (e) => t(kindLabel(e.kind))], ['When', (e) => when(e.at)], ['Status', (e) => <Badge family="exception" value={e.state} />], ['Note', (e) => e.note || '–'], ['', (e) => e.state !== 'Resolved' && <Button size="sm" onClick={() => setSheet(<ActionSheet title="Add a note" reason={false} fields={[{ name: 'note', label: 'Note', type: 'area' }]} run={(v) => engine.run('exception.note', { id: e.id, note: v.note }, actor)} success="Note added and sent for review" onClose={() => setSheet(null)} />)}>{t('Add note')}</Button>]]} empty={<Empty icon="ok" title={t('No exceptions')}>{t('Gate, print and passage problems on this device show here.')}</Empty>} />;
}
function Diag({ ctx: { s, now, d, f, actor, off, may } }) {
  const { t, when, date, dur, money } = useT(); const act = useAction(actor); const [tested, setTested] = useState({}), [clear, setClear] = useState(false); const tf = s.tariffs.filter((x) => x.facilityId === f.id && x.status === 'published').sort((a, b) => b.version - a.version)[0];
  const tn = s.tenants.find((x) => x.id === d.tenantId); const oldest = d.queue[0];
  return (
    <div className="console-grid"><section className="stack"><h2>{t('Equipment')}</h2><ul className="plain tests">{Object.entries(d.peripherals).map(([k, v]) => <li key={k}><span>{t(k).replace(/^./, (c) => c.toUpperCase())}</span><span className="wrap"><Badge family="device" value={v} />{tested[k] ? <span className="caption">{t(v === 'ok' ? 'Test passed' : 'Test failed')}</span> : <Button size="sm" disabled={k === 'barrier' && !clear} onClick={() => setTested({ ...tested, [k]: true })}>{t('Test')}</Button>}</span></li>)}</ul>{'barrier' in d.peripherals && <Check label={t('The lane is clear, so the barrier can be tested.')} checked={clear} onChange={setClear} />}
      <h2>{t('Versions and limits')}</h2><KV rows={[[t('App version'), d.version], [t('Settings'), d.config], [t('Rate version'), 'v' + (tf?.version ?? '–')], [t('Signing key'), t('v{n}, until {x}', { n: d.key, x: date(tn.keys.find((k) => k.v === d.key)?.expires) })], d.terminal && [t('Offline card limit left'), money(d.offlineLeft)], [t('Terminal'), d.terminal]]} /></section>
    <section className="stack"><h2>{t('Sync')}</h2><KV rows={[[t('Connection'), t(off ? 'Offline' : 'Connected')], off && [t('Offline for'), dur((now - d.offlineSince) / MIN)], [t('Waiting to sync'), d.queue.length], oldest && [t('Oldest record'), when(oldest.at)]]} />
      {d.queue.length > 0 && <Table label={t('Records waiting')} pageSize={5} rows={d.queue} cols={[['Record', (q) => t(q.type)], ['When', (q) => when(q.at)], ['Status', (q) => <Badge family="sync" value={q.state} />]]} />}
      {may('sync.retry') && <Guard why={off ? 'This device will sync when it reconnects.' : null}><Button onClick={() => act.run('device.sync', { deviceId: d.id })}><Icon name="sync" />{t('Sync now')}</Button></Guard>}<ErrorNote error={act.error} />
      {off && <><h2>{t('Staff who can authorize exits')}</h2>{Object.entries(d.grants).filter(([, at]) => now - at < DAY).length ? <ul className="plain">{Object.entries(d.grants).filter(([, at]) => now - at < DAY).map(([id, at]) => <li key={id}>{s.users.find((u) => u.id === id)?.name}, {t('until {x}', { x: when(at + 24 * HOUR) })}</li>)}</ul> : <Banner tone="stop">{t('No staff can authorize unpaid exits on this device. Use the hospital’s physical procedure.')}</Banner>}</>}
      <h2>{t('Device log')}</h2><Table label={t('Device log')} pageSize={6} rows={s.gateEvents.filter((g) => g.deviceId === d.id)} cols={[['Event', (g) => t(g.kind)], ['When', (g) => when(g.at)], ['Result', (g) => <Badge family="gate" value={g.state} />]]} empty={<p className="muted">{t('No events yet.')}</p>} /><p className="caption">{t('Plates, card details and secrets are never written to this log.')}</p></section></div>
  );
}
