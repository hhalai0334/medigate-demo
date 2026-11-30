import React, { useEffect, useRef, useState } from 'react';
import { Form, Button, TextField, Badge, Banner, Check, Demo, Dialog, Empty, ErrorNote, Frame, Gate, Icon, KV, LangProvider, LangToggle, Logo, MoreTime, QR, Select, TicketArt, Tz, engine, useRoute, useScreenReset, useAction, useStore, useT } from '../ui/kit.jsx';
import { canCollect, deviceState, isOffline, occupancy, passCode, quote, MIN } from '../core/engine.js';
import { StaffConsole, StaffLogin } from './staff.jsx';

export function DesktopApp({ embedded, deviceId: fixed, tenantId, follow, quiet }) {
  const { s } = useStore();
  const [picked, pick] = useRoute(!!fixed || embedded, 'ngentry1');
  const id = fixed || picked; const d = s.devices.find((x) => x.id === id);
  const first = s.tenants.find((x) => x.id === (d?.tenantId || tenantId || 'lgh')).lang; const [lang, setLang] = useState(first);
  const choose = (v) => { pick(v, true); const nd = s.devices.find((x) => x.id === v); if (nd) setLang(s.tenants.find((x) => x.id === nd.tenantId).lang); };
  const tenant = s.tenants.find((x) => x.id === (d?.tenantId || tenantId || 'lgh'));
  return (
    <LangProvider lang={lang} setLang={setLang}>
      <div className={'desk-wrap' + (embedded ? ' embedded' : '')}>
        {!fixed && <Demo title="Demo: choose a device"><Picker value={id} onChange={choose} /></Demo>}
        {d && d.status !== 'pending' ? <Device key={id} d={d} tenant={tenant} resetLang={() => setLang(tenant.lang)} embedded={embedded} follow={follow} quiet={quiet} /> : <Frame className="device" lang={lang}><Setup key={id} d={d} onDone={choose} /></Frame>}
      </div>
    </LangProvider>
  );
}
function Picker({ value, onChange }) {
  const { s } = useStore(); const { t, L } = useT();
  return <Select label={t('Device')} value={value} onChange={onChange} options={[...s.devices.filter((d) => d.status !== 'retired').map((d) => [d.id, `${d.name} (${t(d.mode)}), ${L(s.tenants.find((x) => x.id === d.tenantId).name)}`]), ['new', t('New device (set up)')]]} />;
}

function Device({ d, tenant, resetLang, embedded, follow, quiet }) {
  const { s, now } = useStore(); const f = s.facilities.find((x) => x.id === d.facilityId); const { t, L, time, lang } = useT(f.tz); const [view, setView] = useState({});
  const laneOpen = s.sessions.some((x) => (x.entryDevice === d.id && x.laneOpen && x.state === 'Issued') || (x.state === 'Active' && x.auth.state === 'reserved' && x.auth.deviceId === d.id)) || s.payments.some((y) => y.deviceId === d.id && (['pending', 'unknown'].includes(y.status) || (['captured', 'provisional'].includes(y.status) && d.mode === 'exit' && now - (y.resolvedAt || 0) < 5 * 60000 && s.sessions.some((z) => z.id === y.sessionId && z.state === 'Active')))); // a car mid-passage keeps its screen
  const [staff, setStaff] = useState(null), [login, setLogin] = useState(false), [help, setHelp] = useState(false), [boot, setBoot] = useState(false);
  const ds = deviceState(s, d); const [sim, setSim] = useState(null);
  const locked = ['revoked', 'retired'].includes(d.status) || ds.tenant === 'disabled';
  useEffect(() => { if (locked) { setStaff(null); setLogin(false); } }, [locked]);
  const remote = s.gateEvents.find((g) => g.deviceId === d.id && g.kind === 'Override' && !g.sessionId && g.remote && now - g.at < 20000);
  const attended = d.mode === 'attended';
  const common = { d, ds, f, tenant, setSim, dirty: lang !== tenant.lang || !!view.large || !!view.contrast, openHelp: () => setHelp(true), resetLang: () => { resetLang(); setView({}); }, embedded, s };
  // Lane and pay station screens run their own timers. This one covers the plain notices, such as Out of service.
  const notice = !boot && !staff && !attended && (locked || ds.reason === 'emergency' || (!ds.usable && !laneOpen) || (remote && d.mode !== 'kiosk'));
  const plain = useScreenReset(!embedded && notice && common.dirty, common.resetLang, lang + !!view.large + !!view.contrast);
  let screen;
  if (boot) screen = <Boot d={d} onDone={() => setBoot(false)} />;
  else if (staff || (attended && !locked)) screen = null;
  else if (!ds.usable && !(laneOpen && ['barrier', 'sensors'].includes(ds.reason))) screen = <Out reason={ds.reason} d={d} />;
  else if (ds.reason === 'emergency') screen = <Public icon="alert" title={t('Emergency: the gate is open')} text={t('Drive forward slowly and follow staff directions.')} gate="open" />;
  else if (remote && d.mode !== 'kiosk') screen = <Public icon="users" title={t('A staff member is helping you')} text={t('Please wait in your vehicle.')} />;
  else if (d.mode === 'entry') screen = <Entry {...common} />;
  else if (d.mode === 'exit') screen = <Exit {...common} />;
  else screen = <Kiosk {...common} />;

  return (
    <Tz tz={f.tz}>
      <Frame className={'device mode-' + d.mode + (staff || attended ? ' staff-open' : ' public') + (view.large ? ' large-text' : '') + (view.contrast ? ' high-contrast' : '')} lang={lang}>
        <header className="d-head"><div className="brand"><strong>{L(tenant.name)}</strong><span>{L(f.name)}</span></div><div className="topbar-right"><LangToggle onNavy />{!staff && !attended && <button type="button" className="d-help" onClick={() => setHelp(true)}><Icon name="help" size={24} />{t('Help')}</button>}</div></header>
        {d.mode === 'kiosk' && !staff && <div className="d-tools"><button type="button" aria-pressed={!!view.large} onClick={() => setView({ ...view, large: !view.large })}>{t('Larger text')}</button><button type="button" aria-pressed={!!view.contrast} onClick={() => setView({ ...view, contrast: !view.contrast })}>{t('High contrast')}</button></div>}
        {screen}
        {!boot && !locked && staff && <StaffConsole d={d} f={f} tenant={tenant} actor={{ type: 'user', id: staff.id }} grant={staff} embedded={embedded} onExit={() => setStaff(null)} />}
        {!boot && attended && !staff && (locked ? <Out reason={ds.reason || d.status} d={d} /> : <StaffLogin d={d} onLogin={(id, g) => setStaff({ id, ...g })} />)}
        {notice && <MoreTime reset={plain} />}
        <footer className="d-foot"><span>{d.name}</span><span>{time(now)}</span>{!attended && !staff && !locked && <button type="button" className="link on-navy" onClick={() => setLogin(true)}>{t('Staff')}</button>}</footer>
        {login && <Dialog title={t('Staff sign-in')} onClose={() => setLogin(false)}><StaffLogin d={d} bare onLogin={(id, g) => { setLogin(false); setStaff({ id, ...g }); }} /></Dialog>}
        {help && <HelpCall d={d} tenant={tenant} f={f} onClose={() => setHelp(false)} />}
      </Frame>
      <Hardware d={d} sim={staff || boot ? null : ds.reason === 'emergency' && d.mode !== 'kiosk' && !attended ? [{ label: d.mode === 'exit' ? 'Car leaves' : 'Car enters', primary: true, run: () => engine.run('emergency.vehicle', { deviceId: d.id }) }] : sim} onBoot={() => setBoot(true)} follow={follow} quiet={quiet} />
    </Tz>
  );
}

/* ---------- public screens: one instruction, one picture ---------- */
function Public({ icon, title, text, gate, art, children, tone, big }) {
  const ref = useRef(null); useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [title]);
  return <main className={'d-main' + (tone ? ' tone-' + tone : '')}><div className="d-pic">{gate ? <Gate state={gate} label="" /> : art ? <TicketArt scan={art === 'scan'} /> : <span className="d-icon"><Icon name={icon} size={72} /></span>}</div><div className="d-say" role="status"><h1 tabIndex={-1} ref={ref}>{title}</h1>{big && <p className="d-amount">{big}</p>}{text && <p>{text}</p>}{children}</div></main>;
}
const OUT = {
  suspended: ['Closed to new entries', 'Please follow the signs to other parking.'], closed: ['Closed to new entries', 'Please follow the signs to other parking.'], full: ['This car park is full', 'Please follow the signs to other parking. Have a pass or permit? Scan it.'],
  updating: ['This lane is briefly unavailable', 'Please use another lane or press Help.'], barrier: ['This gate isn’t working', 'Please use another exit, or press Help.'], noTariff: ['Not available right now', 'Please use another lane or press Help.'],
};
function Out({ reason }) { const { t } = useT(); const [a, b] = OUT[reason] || ['Out of service', 'Please use another lane or pay station, or press Help.']; return <Public icon={OUT[reason] ? 'stop' : 'alert'} title={t(a)} text={t(b)} />; }
function HelpCall({ d, tenant, f, onClose }) {
  const { t, L } = useT(); const ok = d.peripherals.intercom === 'ok'; const [st, set] = useState(ok ? 'calling' : 'none');
  useEffect(() => { if (st !== 'calling') return undefined; const x = setTimeout(() => set('connected'), 2500); return () => clearTimeout(x); }, [st]);
  return <Dialog title={t('Help')} onClose={onClose}><div className="stack" role="status">
    {st === 'calling' && <Banner icon="help" title={t('Calling for help')}>{t('Please stay with your vehicle.')}</Banner>}{st === 'connected' && <Banner tone="go" icon="users" title={t('Connected')}>{t('Speak toward the machine.')}</Banner>}{st === 'none' && <Banner icon="help" title={t('The intercom isn’t available')}>{t('Call the number below, or go to the parking office.')}</Banner>}
    <KV rows={[[t('Parking office'), tenant.phone]]} /><p>{L(f.assist)}</p><Button className="btn-lg" onClick={onClose} data-autofocus>{t(st === 'none' ? 'Close' : 'End call')}</Button></div></Dialog>;
}
function Boot({ d, onDone }) {
  const { t } = useT(); const steps = ['Checking saved data', 'Checking settings and keys', 'Recovering unfinished work', 'Connecting equipment', d.net === 'up' ? 'Connecting' : 'Starting offline']; const [n, set] = useState(0);
  useEffect(() => { const x = setTimeout(() => (n >= steps.length ? onDone() : set(n + 1)), 450); return () => clearTimeout(x); }, [n]);
  return <main className="d-main d-boot"><div className="d-say"><h1>{t('Starting up')}</h1><ul className="plain boot">{steps.map((x, i) => <li key={x} className={i < n ? 'done' : ''}><Icon name={i < n ? 'ok' : 'clock'} />{t(x)}</li>)}</ul></div></main>;
}

/* ---------- entry ---------- */
const PLATES = ['CKLM 482', 'BXRT 907', 'DVNP 135', 'AHQS 664'];
function Entry({ d, ds, f, setSim, openHelp, resetLang, embedded, dirty, s }) {
  const { t, L, lang } = useT(); const act = useAction({ type: 'device', id: d.id }); const [car, setCar] = useState(null), [step, setStep] = useState('idle'), [deny, setDeny] = useState(null), [none, setNone] = useState(false);
  const lane = s.sessions.find((x) => x.entryDevice === d.id && x.laneOpen && x.state === 'Issued'); const cred = lane && (lane.passRef || lane.permitRef);
  useEffect(() => { if (step !== 'printing') return undefined; const x = setTimeout(() => setStep('take'), 900); return () => clearTimeout(x); }, [step]);
  const cmd = lane && s.gateEvents.find((g) => g.deviceId === d.id && g.sessionId === lane.id);
  const reset = () => { setCar(null); setStep('idle'); setDeny(null); setNone(false); resetLang(); };
  const release = (id) => act.run('entry.release', { deviceId: d.id, sessionId: id });
  const timer = useScreenReset(!embedded && !lane && !!(deny || none || dirty), () => { setDeny(null); setNone(false); resetLang(); }, `${!!deny}${none}${dirty}`), more = <MoreTime reset={timer} />;
  const press = () => { const r = act.run('entry.issue', { deviceId: d.id, plate: car, vehicle: !!car }); if (r.ok) setStep('printing'); else if (r.code === 'NO_VEHICLE') setNone(true); };
  const scan = (code) => { const r = act.run('entry.credential', { deviceId: d.id, code, plate: d.peripherals.camera === 'ok' ? car : null }); if (!r.ok) setDeny(r); else { setDeny(null); release(r.data.sessionId); } };
  const pass = (outcome) => { act.run('entry.passage', { deviceId: d.id, sessionId: lane.id, outcome }); reset(); };
  const phase = !lane ? (car ? 'detected' : 'idle') : cmd ? (cmd.state === 'Acknowledged' ? 'proceed' : 'failed') : step === 'printing' ? 'printing' : 'take';
  useEffect(() => {
    if (phase === 'idle') setSim([{ label: 'Car arrives', primary: true, plates: true, run: (p) => { setNone(false); setCar(p); } }]);
    else if (phase === 'detected') setSim([{ label: 'Scan', scan }, { label: 'Car backs away', run: reset }]);
    else if (phase === 'take') setSim([{ label: 'Take the ticket', primary: true, run: () => release(lane.id) }, { label: 'Leave without taking it', run: () => pass('none') }]);
    else if (phase === 'failed') setSim([{ label: 'Back out', run: () => pass('none') }]);
    else if (phase === 'proceed') setSim([{ label: 'Drive through', primary: true, run: () => pass('passed') }, { label: 'Back out', run: () => pass('none') }, { label: 'Sensors unclear', run: () => pass('unknown') }]);
    else setSim([]);
    return () => setSim(null);
  }, [phase, lane?.id, car, d]);
  const o = occupancy(s, f);

  if (phase === 'printing') return <Public icon="printer" title={t('Printing your ticket')} text={t('Please wait.')} gate="closed" />;
  if (phase === 'take') return <Public gate="closed" title={t('Take your ticket')} text={t('Keep it with you to pay and exit.')}><TicketPaper sess={lane} f={f} /></Public>;
  if (phase === 'failed') return <Public gate="closed" title={t('The gate isn’t opening')} text={t('Keep your ticket. Staff have been told.')}><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={() => release(lane.id)}><Icon name="refresh" size={28} />{t('Try the gate again')}</Button><Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div></Public>;
  if (phase === 'proceed') return <Public tone="go" gate="open" title={t(cred ? (lane.permitRef ? 'Permit accepted' : 'Pass accepted') : 'Drive through')} text={t('Please proceed slowly.')} />;
  if (deny) return <Public icon="stop" title={t(deny.message)} text={t('You can take a ticket or press Help.')}><div className="d-actions">{ds.tickets && <Button variant="primary" className="btn-xl" onClick={() => { setDeny(null); press(); }}><Icon name="ticket" size={28} />{t('Take a ticket instead')}</Button>}<Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div><MoreTime reset={timer} /></Public>;
  if (ds.reason === 'full') return <Public icon="stop" title={t('This car park is full')} text={t(OUT.full[1])}>{more}</Public>;
  if (!ds.tickets) return <Public icon="printer" title={t('The ticket machine is unavailable')} text={t('Have a pass or permit? Scan it. If not, press Help.')}><div className="d-actions"><Button className="btn-xl" onClick={openHelp}><Icon name="help" size={28} />{t('Help')}</Button></div>{more}</Public>;
  if (phase === 'idle') return <Public gate="closed" title={none ? t('Please drive up to the machine') : t('Welcome to {x}', { x: L(f.name) })} text={t('Drive forward to take a ticket.')}>{o.kind === 'live' && <p><Badge family="spaces" value="ok">{t('{n} spaces available', { n: o.available })}</Badge></p>}<div className="d-actions"><Button className="btn-xl" onClick={press}><Icon name="ticket" size={28} />{t('Take a ticket')}</Button></div>{more}</Public>;
  return <Public gate="closed" title={t('Press the button for your ticket')} text={t('Have a pass or staff permit? Scan it here.')}><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={press}><Icon name="ticket" size={28} />{t('Take a ticket')}</Button></div>{more}</Public>;
}
export function TicketPaper({ sess, f }) {
  const { L, when } = useT(); const { s } = useStore(); const tn = s.tenants.find((x) => x.id === sess.tenantId);
  return <div className="paper"><QR size={104} value={`https://${tn.subdomain}.example/#/t/${sess.ref}/${sess.token}`} /><div><strong className="paper-ref">{sess.ref}</strong><span>{L(f.name)}</span><span>{when(sess.issuedAt)}</span><span lang="en">Pay online, at a pay station or at the exit.</span><span lang="fr">Payez en ligne, à une borne ou à la sortie.</span><span>{tn.phone}</span></div></div>;
}

/* ---------- exit ---------- */
const PROB = {
  unreadable: 'We couldn’t read this ticket. Try again.', facility: 'This ticket is for {x}.', used: 'This ticket has already been used.', settled: 'This ticket has already been settled.', cancelled: 'This ticket isn’t active.', revoked: 'This exit pass is no longer valid.', superseded: 'This exit pass was replaced. Use your newest one.',
  tariff: 'We can’t calculate your fee here.', plateOnly: 'Please scan your ticket. Lost it? Press Help.', otherExit: 'This ticket is being used at another exit.', review: 'This ticket is being reviewed. Press Help.', notInside: 'This isn’t linked to a parked vehicle.',
};
function Exit({ d, ds, setSim, openHelp, resetLang, embedded, dirty, s }) {
  const { t, L, money } = useT(); const act = useAction({ type: 'device', id: d.id }); const [v, set] = useState({ k: 'idle' }), [code, setCode] = useState(null), [fails, setFails] = useState(0);
  const held = s.sessions.find((x) => x.auth.state === 'reserved' && x.auth.deviceId === d.id && x.state === 'Active'), lastGate = held && s.gateEvents.find((g) => g.deviceId === d.id && g.sessionId === held.id);
  const open = v.attemptId && s.payments.find((p) => p.id === v.attemptId);
  const wait = useRef(0); useEffect(() => () => clearTimeout(wait.current), []);
  const scan = (c) => { setCode(c); act.clear(); set({ k: 'checking' }); clearTimeout(wait.current); wait.current = setTimeout(() => check(c), 450); };
  const check = (c) => { const r = act.run('exit.scan', { deviceId: d.id, code: c }); if (!r.ok) { set({ k: 'problem', code: 'unreadable' }); return; } const x = r.data; setFails(x.kind === 'problem' && x.code === 'unreadable' ? fails + 1 : 0); set({ k: x.kind === 'proceed' || x.kind === 'gateProblem' ? (x.shadow ? (x.kind === 'proceed' ? 'shadow' : 'shadowFailed') : 'idle') : x.kind, ...x }); };
  const pay = () => { const r = act.run('pay.start', { sessionId: v.sessionId, channel: 'exit', deviceId: d.id, amount: v.amount }); if (r.ok) set({ k: 'paying', sessionId: v.sessionId, attemptId: r.data.attemptId, amount: r.data.amount }); else if (r.code === 'CHANGED') scan(code); };
  const leave = (outcome) => { act.run('exit.passage', { deviceId: d.id, sessionId: held.id, outcome }); set({ k: outcome === 'passed' || outcome === 'tailgate' ? 'bye' : 'idle' }); resetLang(); };
  const retry = () => (held ? act.run('gate.retry', { deviceId: d.id, sessionId: held.id }) : scan(code));
  useEffect(() => { if (v.k === 'bye') { const x = setTimeout(() => set({ k: 'idle' }), 2500); return () => clearTimeout(x); } return undefined; }, [v.k]);
  // When Moneris answers, scan again so the normal exit checks decide whether the gate opens.
  useEffect(() => { if (!open) return; if (['captured', 'provisional'].includes(open.status)) scan(open.deviceId === d.id && code ? code : 'T:' + s.sessions.find((x) => x.id === open.sessionId).ref); else if (['declined', 'cancelled'].includes(open.status) && v.k !== 'declined') set({ ...v, k: 'declined' }); }, [open?.status]);
  const clear = () => { set({ k: 'idle' }); setCode(null); setFails(0); act.clear(); resetLang(); };
  // A payment keeps going on its ticket after the screen clears. Scanning again shows it and never starts a second one.
  const timer = useScreenReset(!embedded && !held && (['due', 'declined', 'problem', 'pending'].includes(v.k) || (v.k === 'idle' && dirty) || (v.k === 'paying' && !!open && open.status !== 'pending')), clear, v.k + (open?.status || '') + dirty);
  // The arm opens only when this gate's latest command was acknowledged.
  const phase = held ? (lastGate?.state === 'Acknowledged' ? 'proceed' : 'gate') : v.k === 'shadowFailed' ? 'gate' : v.k;
  const answer = (o) => engine.run('pay.resolve', { attemptId: v.attemptId, outcome: o });
  useEffect(() => {
    if (phase === 'proceed') setSim([{ label: 'Drive through', primary: true, run: () => leave('passed') }, { label: 'Back up', run: () => leave('reversed') }, { label: 'Second car follows', run: () => leave('tailgate') }, { label: 'Sensors unclear', run: () => leave('unknown') }]);
    else if (phase === 'paying') setSim([{ label: 'Tap card: approved', primary: true, run: () => answer('approved') }, { label: 'Declined', run: () => answer('declined') }, { label: 'Cancelled', run: () => answer('cancelled') }, { label: 'No answer', run: () => answer('unknown') }]);
    else if (phase === 'shadow') setSim([{ label: 'Drive through', primary: true, run: () => { act.run('exit.shadowPassage', { deviceId: d.id, sessionId: v.sessionId }); set({ k: 'bye' }); resetLang(); } }]);
    else if (phase !== 'gate' && phase !== 'checking') setSim([{ label: 'Scan', scan, primary: true }, { label: 'Unreadable code', run: () => scan('???') }]); else setSim([]);
    return () => setSim(null);
  }, [phase, v, held?.id, d, code, fails]);

  const more = <MoreTime reset={timer} />;
  if (phase === 'checking') return <Public art="ticket" title={t('Checking your ticket')} text={t('Please wait.')} />;
  if (phase === 'gate') return <Public gate="closed" title={t('The gate isn’t opening')} text={t('Your payment is saved. Please don’t pay again. Help is on the way.')}><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={retry}><Icon name="refresh" size={28} />{t('Try the gate again')}</Button><Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div></Public>;
  if (phase === 'proceed' || phase === 'shadow') return <Public tone="go" gate="open" title={t('Thank you. Drive through')} text={t('Please proceed slowly.')} />;
  if (phase === 'bye') return <Public gate="closed" icon="ok" title={t('Goodbye')} text={t('Smart Parking. Better Care.')} />;
  if (phase === 'due') {
    const c = canCollect(s, d);
    return <Public gate="closed" title={t(v.additional ? 'Extra time' : 'Amount due')} big={money(v.amount)} text={c.ok ? t('Pay with a card or phone at the terminal.') : t('Pay online by scanning your ticket with your phone, or at a pay station.')}><ErrorNote error={act.error} /><div className="d-actions">{c.ok && <Button variant="primary" className="btn-xl" onClick={pay}><Icon name="card" size={28} />{t('Pay {x}', { x: money(v.amount) })}</Button>}{!c.ok && <Button variant="primary" className="btn-xl" onClick={() => scan(code)}><Icon name="refresh" size={28} />{t('I’ve paid. Check again')}</Button>}<Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div>{more}</Public>;
  }
  if (phase === 'paying' || phase === 'pending') { const unk = open && open.status !== 'pending'; return <Public icon={unk || phase === 'pending' ? 'clock' : 'card'} title={t(unk ? 'Still confirming your payment' : phase === 'pending' ? 'A payment is in progress' : 'Follow the steps on the terminal')} big={open ? money(open.amount) : null} text={t(unk || phase === 'pending' ? 'Please wait. Please don’t pay again.' : 'Tap, insert or use your phone.')}>{(unk || phase === 'pending') && <div className="d-actions"><Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div>}{more}</Public>; }
  if (phase === 'declined') return <Public icon="card" title={t('Your payment didn’t go through')} text={t('You haven’t been charged.')}><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={() => scan(code)}>{t('Try again')}</Button><Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div>{more}</Public>;
  if (phase === 'problem') return <Public icon="alert" title={t(PROB[v.code] || PROB.unreadable, { x: L(v.facility) })} text={fails >= 3 ? t('Try your paper ticket, or press Help.') : t('Scan again, or press Help.')}><div className="d-actions"><Button className="btn-xl" onClick={openHelp}><Icon name="help" size={28} />{t('Help')}</Button><Button className="btn-xl" onClick={clear}>{t('Start over')}</Button></div>{more}</Public>;
  return <Public art="scan" title={t('Scan your ticket')} text={t('You can also scan an exit pass, patient pass or staff permit.')}>{ds.reason === 'barrier' && <Banner>{t('This gate isn’t working. Use another exit if you can.')}</Banner>}<button type="button" className="link d-lost" onClick={openHelp}>{t('Lost your ticket? Press Help.')}</button>{more}</Public>;
}

/* ---------- pay station ---------- */
function Kiosk({ d, ds, tenant, setSim, openHelp, resetLang, embedded, dirty, s }) {
  const { now } = useStore(); const { t, L, money, time, when, dur } = useT(); const act = useAction({ type: 'device', id: d.id });
  const [v, set] = useState({ k: 'home' }), [terms, setTerms] = useState(false); const off = isOffline(s, d);
  const home = () => { set({ k: 'home' }); setTerms(false); act.clear(); resetLang(); };
  const sess = s.sessions.find((x) => x.id === v.sid), q = sess && quote(s, sess, now, { device: d }), open = s.payments.find((p) => p.id === v.attemptId), prod = s.products.find((p) => p.id === v.product), cc = canCollect(s, d);
  const scan = (code) => { const r = act.run('kiosk.scan', { deviceId: d.id, code }); if (!r.ok) { set({ k: 'error', error: r, intent: v.intent }); return; } if (v.intent === 'reprint') reprint(r.data.sessionId); else set({ k: v.intent === 'pass' ? 'passes' : 'fee', sid: r.data.sessionId }); };
  const reprint = (sid) => { const r = act.run('proof.print', { deviceId: d.id, sessionId: sid }); if (!r.ok) set({ k: 'error', error: r, sid }); else set({ k: r.data.printed ? 'done' : 'noprint', sid, code: r.data.code, reprint: true }); };
  const pay = () => { const r = act.run('pay.start', { sessionId: sess.id, channel: 'kiosk', deviceId: d.id, ...(prod ? { productId: prod.id, productV: prod.version, terms } : { amount: q.due }) }); if (r.ok) set({ ...v, k: 'paying', attemptId: r.data.attemptId }); };
  useEffect(() => {
    if (!open || v.k !== 'paying') return; if (['captured', 'provisional'].includes(open.status)) { if (open.entitlementRef) set({ k: d.peripherals.printer === 'ok' ? 'passdone' : 'noprint', sid: v.sid, ref: open.entitlementRef }); else { const r = act.run('proof.print', { deviceId: d.id, sessionId: v.sid }); set({ k: r.ok && r.data.printed ? 'done' : 'noprint', sid: v.sid, code: r.data?.code }); } } else if (['declined', 'cancelled'].includes(open.status)) set({ ...v, k: 'declined' });
  }, [open?.status]);
  // A payment with no answer stays on its ticket after the screen clears. Scanning again shows it and never starts a second one.
  const timer = useScreenReset(!embedded && (v.k !== 'home' || dirty) && (v.k !== 'paying' || (!!open && open.status !== 'pending')), home, v.k + (open?.status || '') + dirty);
  const answer = (o) => engine.run('pay.resolve', { attemptId: v.attemptId, outcome: o }), passOf = (ref) => s.entitlements.find((e) => e.ref === ref);
  useEffect(() => {
    if (['home', 'scan', 'error'].includes(v.k)) setSim([{ label: 'Scan', scan, primary: true }]); else if (v.k === 'paying') setSim([{ label: 'Tap card: approved', primary: true, run: () => answer('approved') }, { label: 'Declined', run: () => answer('declined') }, { label: 'Cancelled', run: () => answer('cancelled') }, { label: 'No answer', run: () => answer('unknown') }]); else setSim([]); return () => setSim(null);
  }, [v, d]);
  const nav = <div className="d-actions"><Button className="btn-xl" onClick={home}>{t('Start over')}</Button></div>; let body;

  if (v.k === 'home') body = <Public art="scan" title={t('Scan your ticket to pay')} text={t('Hold the code under the scanner.')}><div className="d-actions d-col">{!off && cc.ok && <Button className="btn-xl" onClick={() => set({ k: 'scan', intent: 'pass' })}><Icon name="pass" size={28} />{t('Buy a patient pass')}</Button>}<Button className="btn-xl" onClick={() => set({ k: 'scan', intent: 'reprint' })}><Icon name="printer" size={28} />{t('Reprint an exit pass')}</Button></div></Public>;
  else if (v.k === 'scan') body = <Public art="scan" title={t('Scan your ticket')} text={t(v.intent === 'pass' ? 'You need an active ticket to buy a pass.' : 'We’ll print your exit pass again. You won’t be charged.')}>{nav}</Public>;
  else if (v.k === 'error') body = <Public icon="alert" title={t(v.error.message)} text={t('Scan again, or press Help.')}><div className="d-actions">{v.sid && <Button variant="primary" className="btn-xl" onClick={() => set({ k: 'fee', sid: v.sid })}>{t('See what’s due')}</Button>}<Button className="btn-xl" onClick={home}>{t('Start over')}</Button></div></Public>;
  else if (v.k === 'fee') {
    body = q.due > 0 ? <Public art="ticket" title={t(q.status === 'additional' ? 'Extra time' : 'Amount due')} big={money(q.due)} text={t('Entered {a}. Parked for {b}.', { a: when(sess.entryAt), b: dur((now - sess.entryAt) / MIN) })}>{d.peripherals.printer !== 'ok' && cc.ok && <Banner>{t('We can’t print an exit pass now. You can still pay and use your ticket at the exit.')}</Banner>}{!cc.ok && <Banner>{t('Card payment isn’t available here. Pay online by scanning your ticket with your phone, or at the exit.')}</Banner>}<ErrorNote error={act.error} /><div className="d-actions">{cc.ok && <Button variant="primary" className="btn-xl" onClick={pay}><Icon name="card" size={28} />{t('Pay {x}', { x: money(q.due) })}</Button>}<Button className="btn-xl" onClick={home}>{t('Cancel')}</Button></div></Public>
      : <Public icon="ok" title={q.status === 'free' ? t('No payment needed') : q.status === 'covered' ? t('Covered by your pass or permit') : t('This ticket is already paid')} text={q.status === 'free' ? t('Leave by {x}.', { x: time(q.freeUntil) }) : q.graceUntil ? t('Exit by {x}.', { x: time(q.graceUntil) }) : t('Scan your ticket at the exit.')}><div className="d-actions">{q.status === 'paid' && <Button className="btn-xl" onClick={() => reprint(sess.id)}><Icon name="printer" size={28} />{t('Print exit pass')}</Button>}<Button variant="primary" className="btn-xl" onClick={home}>{t('Done')}</Button></div></Public>;
  } else if (v.k === 'passes') {
    const list = s.products.filter((p) => p.tenantId === tenant.id && p.status === 'published' && p.facilities.includes(sess.facilityId));
    body = <main className="d-main d-list"><h1>{t('Patient passes')}</h1>{sess.passRef || !list.length ? <Banner>{t(sess.passRef ? 'This parking is already covered by a pass.' : 'No passes are available here.')}</Banner> : <><p>{t('Your parking so far costs {x}.', { x: money(q.gross) })}</p>{list.map((p) => <button type="button" key={p.id} className="d-choice" onClick={() => set({ ...v, k: 'passq', product: p.id })}><span><strong>{L(p.name)}</strong><span>{t(p.type === 'single' ? 'This stay only' : '{n} days, use any time for a year', { n: p.days })}</span></span><strong className="price">{money(p.price)}</strong></button>)}</>}{nav}</main>;
  } else if (v.k === 'passq') body = <main className="d-main d-list"><h1>{L(prod.name)}</h1><p className="d-amount">{money(Math.max(0, prod.price - q.credits))}</p><p>{L(prod.terms)}</p><Check label={t('I’ve read and accept the pass terms.')} checked={terms} onChange={setTerms} error={act.error?.data?.field === 'terms' ? t(act.error.message) : null} />{act.error && act.error.data?.field !== 'terms' && <ErrorNote error={act.error} />}<div className="d-actions"><Button variant="primary" className="btn-xl" onClick={pay}><Icon name="card" size={28} />{t('Pay {x}', { x: money(Math.max(0, prod.price - q.credits)) })}</Button><Button className="btn-xl" onClick={() => set({ ...v, k: 'passes', product: null })}>{t('Back')}</Button></div></main>;
  else if (v.k === 'paying') body = <Public icon={open.status === 'pending' ? 'card' : 'clock'} title={t(open.status === 'pending' ? 'Follow the steps on the terminal' : 'Still confirming your payment')} big={money(open.amount)} text={t(open.status === 'pending' ? 'Tap, insert or use your phone.' : 'Please wait. Please don’t pay again.')} >{open.status !== 'pending' && <div className="d-actions"><Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button></div>}</Public>;
  else if (v.k === 'declined') body = <Public icon="card" title={t('Your payment didn’t go through')} text={t('You haven’t been charged.')}><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={() => set({ ...v, k: v.product ? 'passq' : 'fee', attemptId: null })}>{t('Try again')}</Button><Button className="btn-xl" onClick={home}>{t('Cancel')}</Button></div></Public>;
  else if (v.k === 'done') body = <Public tone="go" icon="ok" title={t(v.reprint ? 'Take your exit pass' : 'Paid. Take your exit pass and receipt')} text={q.graceUntil ? t('Scan it at the exit by {x}.', { x: time(q.graceUntil) }) : t('Scan your ticket at the exit.')}><div className="paper"><QR size={104} value={v.code} label={t('Exit pass code')} /><div><strong className="paper-ref">{t('Exit pass')}</strong><span>{sess.ref}</span></div></div><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={home}>{t('Done')}</Button></div></Public>;
  else if (v.k === 'passdone') body = <Public tone="go" icon="ok" title={t('Take your pass and receipt')} text={t('Today is covered. Next time, scan this pass at the entry.')}><div className="paper"><QR size={104} value={passCode(passOf(v.ref))} label={t('Pass code')} /><div><strong className="paper-ref">{v.ref}</strong><span>{t('Security code')}: {passOf(v.ref)?.keys[1]}</span></div></div><div className="d-actions"><Button variant="primary" className="btn-xl" onClick={home}>{t('Done')}</Button></div></Public>;
  else body = <Public icon="printer" title={t(v.reprint ? 'We couldn’t print your exit pass' : 'Your payment is saved, but we couldn’t print')} text={t('Please don’t pay again. Your ticket will still work at the exit.')}><div className="d-actions">{!v.ref && <Button variant="primary" className="btn-xl" onClick={() => reprint(v.sid)}><Icon name="printer" size={28} />{t('Try printing again')}</Button>}<Button className="btn-xl" onClick={openHelp}>{t('Help')}</Button><Button className="btn-xl" onClick={home}>{t('Done')}</Button></div></Public>;
  return <>{body}<MoreTime reset={timer} /></>;
}

/* ---------- demo hardware ---------- */
function Hardware({ d, sim, onBoot, follow, quiet }) {
  const { s } = useStore(); const { t } = useT(); const [plate, setPlate] = useState(PLATES[0]), [pick, setPick] = useState({});
  const codes = [];
  for (const x of s.sessions.filter((y) => y.tenantId === d.tenantId && y.state !== 'Cancelled').sort((a, b) => (a.state === 'Exited') - (b.state === 'Exited') || b.issuedAt - a.issuedAt).slice(0, 8)) { codes.push(['T:' + x.ref, t('Ticket') + ' ' + x.ref + (x.state === 'Exited' ? ' (' + t('used') + ')' : '')]); if (x.proofV) codes.push([`P:${x.ref}:${x.proofV}`, t('Exit pass') + ' ' + x.ref]); }
  for (const e of s.entitlements.filter((y) => y.tenantId === d.tenantId).slice(0, 4)) { codes.push([passCode(e), t('Pass') + ' ' + e.ref]); if (e.credV > 1) codes.push([passCode(e, 1), t('Old pass') + ' ' + e.ref]); }
  for (const p of s.permits.filter((y) => y.tenantId === d.tenantId).slice(0, 4)) codes.push([`PERMIT:${p.ref}:${p.credV}`, `${t('Permit')} ${p.ref}, ${p.holder}`]);
  // Scanners start on the ticket being followed. Choosing another code lasts until you follow a different ticket.
  if (follow && !codes.some((c) => c[0] === follow)) codes.unshift([follow, t('Ticket') + ' ' + follow.slice(2)]);
  const want = pick.for === (follow || null) ? pick.code : follow, cur = codes.some((c) => c[0] === want) ? want : codes[0]?.[0] || '';
  const off = follow && cur.split(':')[1] !== follow.slice(2);
  const toggle = (k) => engine.run('sim.device', { deviceId: d.id, peripherals: { [k]: d.peripherals[k] === 'ok' ? (k === 'printer' ? 'out' : 'down') : 'ok' } });
  const plates = [...new Set([...PLATES, ...s.permits.flatMap((p) => p.plates)])]; const list = sim || [];
  return (
    <Demo title="Demo: hardware">
      {list.length > 0 && <div className="sim-row">{list.map((a) => a.scan ? <React.Fragment key="scan"><Select label={t('Code to scan')} value={cur} onChange={(c) => setPick({ code: c, for: follow || null })} options={codes} error={off ? t('Not the ticket you’re following ({x})', { x: follow.slice(2) }) : null} /><Button variant={a.primary && !quiet ? 'primary' : 'secondary'} onClick={() => a.scan(cur)}><Icon name="scan" />{t('Scan')}</Button></React.Fragment>
        : a.plates ? <React.Fragment key="car"><Select label={t('Plate')} value={plate} onChange={setPlate} options={plates} /><Button variant={quiet ? 'secondary' : 'primary'} onClick={() => a.run(plate)}><Icon name="car" />{t(a.label)}</Button></React.Fragment>
          : <Button key={a.label} variant={a.primary && !quiet ? 'primary' : 'secondary'} onClick={a.run}>{t(a.label)}</Button>)}</div>}
      <details className="faults"><summary>{t('Faults and connection')}</summary><div className="wrap">
        <Button size="sm" aria-pressed={d.net === 'down'} onClick={() => engine.run('sim.net', { deviceId: d.id, net: d.net === 'up' ? 'down' : 'up' })}>{t(d.net === 'up' ? 'Go offline' : 'Reconnect')}</Button>
        {Object.entries(d.peripherals).map(([k, x]) => <Button key={k} size="sm" aria-pressed={x !== 'ok'} onClick={() => toggle(k)}>{t(x === 'ok' ? 'Break {x}' : 'Fix {x}', { x: t(k) })}</Button>)}
        <Button size="sm" aria-pressed={d.clock !== 'trusted'} onClick={() => engine.run('sim.device', { deviceId: d.id, clock: d.clock === 'trusted' ? 'untrusted' : 'trusted' })}>{t(d.clock === 'trusted' ? 'Break clock' : 'Fix clock')}</Button>
        <Button size="sm" aria-pressed={d.storage !== 'ok'} onClick={() => engine.run('sim.device', { deviceId: d.id, storage: d.storage === 'ok' ? 'critical' : 'ok' })}>{t(d.storage === 'ok' ? 'Fill storage' : 'Clear storage')}</Button>
        <Button size="sm" onClick={() => engine.run('sim.device', { deviceId: d.id, quarantine: true })}>{t('Add a stuck record')}</Button><Button size="sm" onClick={onBoot}>{t('Restart device')}</Button></div></details>
    </Demo>
  );
}

/* ---------- setup ---------- */
function Setup({ d, onDone }) {
  const { s } = useStore(); const { t, L } = useT(); const act = useAction({ type: 'system' }); const [step, setStep] = useState('welcome'), [code, setCode] = useState(''), [id, setId] = useState(null), [tests, setTests] = useState({}), [clear, setClear] = useState(false);
  const dev = s.devices.find((x) => x.id === id), f = dev && s.facilities.find((x) => x.id === dev.facilityId), tn = dev && s.tenants.find((x) => x.id === dev.tenantId);
  const pending = s.devices.filter((x) => x.status === 'pending' && x.code);
  return (
    <main className="d-setup"><Logo width={200} />
      {step === 'welcome' && <><h1>{t('Set up this device')}</h1><KV rows={[[t('App version'), '1.8.2'], [t('Windows check'), t('Supported')], [t('Connection'), t(s.outage.cloud ? 'Offline' : 'Connected')]]} /><Button variant="primary" className="btn-lg" onClick={() => setStep('code')}>{t('Get started')}</Button></>}
      {step === 'code' && <Form className="stack" onSubmit={(e) => { e.preventDefault(); const r = act.run('device.activate', { code }); if (r.ok) { setId(r.data.deviceId); setStep('confirm'); } }}><h1>{t('Enter the activation code')}</h1><TextField label={t('Activation code')} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} hint={t('From your Hospital Admin. It works once.')} /><ErrorNote error={act.error} /><Button type="submit" variant="primary" className="btn-lg">{t('Continue')}</Button>{pending.length > 0 && <Demo title="Demo: codes ready to use"><div className="wrap">{(d ? pending.filter((p) => p.id === d.id) : pending).map((p) => <Button key={p.id} size="sm" onClick={() => setCode(p.code)}>{p.name}: {p.code}</Button>)}</div></Demo>}{!pending.length && <p className="muted">{t('No codes yet. Register a device in the Hospital Admin portal.')}</p>}</Form>}
      {step === 'confirm' && dev && <><h1>{t('Is this the right device?')}</h1><KV rows={[[t('Device'), dev.name], [t('Mode'), t(dev.mode)], [t('Facility'), L(f.name)], [t('Hospital'), L(tn.name)]]} /><ErrorNote error={act.error} /><div className="actions"><Button onClick={() => { setStep('code'); setId(null); }}>{t('Not this device')}</Button><Button variant="primary" onClick={() => { if (act.run('device.activate', { code, confirm: true }).ok) setStep('tests'); }}>{t('Yes, activate it')}</Button></div><p className="muted">{t('If it’s not the right one, the code still works.')}</p></>}
      {step === 'tests' && dev && <><h1>{t('Check the equipment')}</h1><ul className="plain tests">{Object.entries(dev.peripherals).map(([k, x]) => <li key={k}><span>{t(k).replace(/^./, (c) => c.toUpperCase())}</span>{tests[k] ? <Badge family="device" value={x} /> : <Button size="sm" disabled={k === 'barrier' && !clear} onClick={() => setTests({ ...tests, [k]: true })}>{t('Test')}</Button>}</li>)}</ul>{'barrier' in dev.peripherals && <Check label={t('The lane is clear, so the barrier can be tested.')} checked={clear} onChange={setClear} />}<Button variant="primary" className="btn-lg" onClick={() => onDone(dev.id)}>{t('Finish setup')}</Button></>}
      {step !== 'welcome' && !dev && step !== 'code' && <Empty title={t('This device could not be found.')} />}
    </main>
  );
}
