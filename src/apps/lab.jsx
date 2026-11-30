import React, { createContext, useContext, useMemo, useState } from 'react';
import { Badge, Banner, Button, Frame, Icon, KV, LangProvider, Select, StatusChip, Tabs, engine, useRoute, useStore, useT } from '../ui/kit.jsx';
import { MIN, isOffline, occupancy, openAttempt, quote } from '../core/engine.js';
import { SCENARIOS, runScenario } from '../core/scenarios.js';
import { VisitorApp } from './visitor.jsx';
import { DesktopApp } from './desktop.jsx';
import { HospitalApp } from './hospital.jsx';
import { PlatformApp } from './platform.jsx';

// Each bench puts the apps a flow crosses on one screen. They share one backend, so an action in one shows in the others.
// A step is done when the shared data says so. `pane` is where the next step happens; 'bar' means the controls at the top.
const audited = (s, a) => s.audit.some((x) => x.action === a), fresh = (s) => s.sessions.filter((x) => x.issuedAt > s.seededAt);
const BENCHES = {
  journey: {
    title: 'Vehicle journey', icon: 'car', hint: 'Follow one car from entry to exit.', steps: [
      { pane: 'Entry', text: 'Entry: press Car arrives, Take a ticket, Take the ticket, then Drive through.', done: (s, x) => !!x?.entryAt },
      { pane: 'bar', text: 'Top bar: press “+2 h” so there’s something to pay.', done: (s, x, q) => !!x?.entryAt && (q.due > 0 || q.credits > 0 || x.state === 'Exited') },
      { pane: 'Phone', text: 'Phone: press “Scan on phone”, then pay. Or scan and pay at the pay station.', done: (s, x, q) => !!x?.entryAt && (q.credits > 0 || !!x.passRef || x.state === 'Exited') },
      { pane: 'Exit', text: 'Exit: press Scan, then Drive through.', done: (s, x) => x?.state === 'Exited' },
    ],
  },
  staff: {
    title: 'Staff and emergency', icon: 'users', hint: 'Help visitors, open gates and review what happened.', steps: [
      { pane: 'Parking office', text: 'Parking office: sign in as Owen Park (password: demo).', done: (s) => Object.keys(s.devices.find((d) => d.id === 'ngbooth1').grants).length > 0 },
      { pane: 'Exit', text: 'Exit: open “Faults and connection” and break the barrier. Scan a ticket and pay. The gate fails, but the payment is saved.', done: (s) => s.exceptions.some((e) => e.kind === 'gateFailure') },
      { pane: 'Hospital Admin portal', text: 'Hospital Admin portal: start an emergency release, then reset it.', done: (s) => audited(s, 'emergency.reset') },
      { pane: 'Hospital Admin portal', text: 'Hospital Admin portal: open Exceptions and resolve one.', done: (s) => s.exceptions.some((e) => e.state === 'Resolved') },
    ],
  },
  approvals: {
    title: 'Approvals', icon: 'shield', hint: 'One person asks, and another decides.', steps: [
      { pane: 'First person', text: 'First person: open a payment and request a refund. They won’t be able to approve it.', done: (s) => s.refunds.length > 0 },
      { pane: 'Second person', text: 'Second person: approve or reject the refund.', done: (s) => s.refunds.some((r) => ['Succeeded', 'Rejected', 'Pending'].includes(r.state)) },
      { pane: 'MediGate portal', text: 'MediGate portal: open a device and ask to restart or revoke it.', done: (s) => s.requests.length > 0 },
      { pane: 'Second person', text: 'Second person: open MediGate requests, then approve or reject it.', done: (s) => s.requests.some((r) => r.state !== 'pending') },
    ],
  },
  hospital: {
    title: 'Hospital status', icon: 'building', hint: 'Suspend or disable a hospital and see every app respond.', steps: [
      { pane: 'MediGate portal', text: 'MediGate portal: suspend Lakeshore General Hospital. Entry closes, but Exit and Phone keep working.', done: (s) => audited(s, 'tenant.suspend') },
      { pane: 'MediGate portal', text: 'MediGate portal: reactivate it, then disable it (code: LGH). Staff are signed out.', done: (s) => audited(s, 'tenant.disable') },
      { pane: 'Exit', text: 'Exit: scan, pay and drive out each car. After the last one, the exits turn off.', done: (s) => audited(s, 'tenant.disable') && Object.values(s.tenants[0].drain).every((d) => d.state === 'drained') },
    ],
  },
  checks: { title: 'Automated checks', icon: 'ok', hint: 'Runs every flow on a separate copy, so your demo data doesn’t change.' },
};
const NextPane = createContext(null);

export function LabApp() {
  const [lang, setLang] = useState('en');
  return <LangProvider lang={lang} setLang={setLang}><Frame className="lab" lang={lang}><Lab /></Frame></LangProvider>;
}
function Lab() {
  const { s, now } = useStore(); const { t } = useT(); const [route, go] = useRoute(false, 'journey'); const bench = BENCHES[route] ? route : 'journey'; const B = BENCHES[bench];
  const [scan, setScan] = useState({ n: 0 }), [gen, setGen] = useState(0); const [sid, setSid] = useState(''); const [showGuide, setShowGuide] = useState(true); const pick = (id) => setSid(id);
  const live = s.sessions.filter((x) => x.tenantId === 'lgh' && x.state !== 'Cancelled').slice(0, 12); const sess = live.find((x) => x.id === sid) || fresh(s)[0] || live.find((x) => x.state === 'Active') || live[0];
  const q = sess && sess.entryAt ? quote(s, sess, now) : { due: 0, credits: 0 }, flowing = bench !== 'journey' || sess?.issuedAt > s.seededAt;
  const step = B.steps ? B.steps.findIndex((x) => !(flowing && x.done(s, sess, q))) : -1, next = step >= 0 ? B.steps[step].pane : null;
  const follow = sess && 'T:' + sess.ref, dev = (id, pane) => <DesktopApp embedded deviceId={id} follow={follow} quiet={next !== pane} />;
  const scanned = !!sess && scan.ref === sess.ref;
  const toPhone = () => setScan({ n: scan.n + 1, ref: sess.ref, token: sess.token });
  return (
    <>
      <header className="lab-head"><a className="brand" href="#/" aria-label={t('All MediGate apps')}><strong>MediGate</strong><span>{t('Flow Lab')}</span></a><nav className="lab-nav" aria-label={t('Test benches')}>{Object.entries(BENCHES).map(([k, b]) => <button type="button" key={k} aria-current={k === bench ? 'page' : undefined} onClick={() => go(k)}><Icon name={b.icon} size={18} />{t(b.title)}</button>)}</nav></header>
      {bench === 'checks' ? <Checks /> : <>
        <Controls next={next === 'bar'} onReset={() => { engine.reset(); setGen(gen + 1); setScan({ n: 0 }); setSid(''); }} />
        <div className="lab-body"><aside className="lab-side">
          <section><h1>{t(B.title)}</h1><p className="muted">{t(B.hint)}</p><button type="button" className="link" aria-expanded={showGuide} onClick={() => setShowGuide(!showGuide)}>{t(showGuide ? 'Hide steps' : 'Show steps')}</button>{showGuide && <ol className="lab-steps">{B.steps.map((x, i) => { const done = flowing && x.done(s, sess, q); return <li key={x.text} className={done ? 'done' : i === step ? 'now' : ''} aria-current={i === step ? 'step' : undefined}><Icon name={done ? 'ok' : i === step ? 'right' : 'clock'} size={18} /><span>{t(x.text)}{done && <span className="sr"> {t('Done')}</span>}</span></li>; })}</ol>}{step < 0 && <Banner tone="go" live>{t('All steps are done.')}</Banner>}</section>
          {sess && <section><Select label={t('Follow a ticket')} value={sess.id} onChange={pick} options={live.map((x) => [x.id, `${x.ref}, ${t(x.state)}`])} /><Inspector x={sess} />{(bench === 'journey' || bench === 'hospital') && <Button variant={next === 'Phone' && !scanned ? 'primary' : 'secondary'} className="btn-block" onClick={toPhone}><Icon name="phone" />{t('Scan on phone')}</Button>}</section>}
          <section><h2>{t('What just happened')}</h2><Feed /></section></aside>
          <div className={'lab-stage stage-' + bench} key={bench + gen}>
            <NextPane.Provider value={next}>
              {bench === 'journey' && <><Pane title="Entry">{dev('ngentry1', 'Entry')}</Pane><Pane title="Phone" wait={!scanned}><VisitorApp embedded tenantId="lgh" scan={scan} /></Pane><Pane title="Pay station">{dev('ngkiosk1', 'Pay station')}</Pane><Pane title="Exit">{dev('ngexit1', 'Exit')}</Pane></>}
              {bench === 'staff' && <><Pane title="Parking office">{dev('ngbooth1', 'Parking office')}</Pane><Pane title="Exit">{dev('ngexit1', 'Exit')}</Pane><Pane title="Hospital Admin portal" wide><As ids={['u_ha', 'u_pm', 'u_so', 'u_op']} initial="gates" /></Pane></>}
              {bench === 'approvals' && <><Pane title="First person"><As ids={['u_mix', 'u_pm', 'u_op', 'u_fm']} initial="payments" /></Pane><Pane title="Second person"><As ids={['u_ha', 'u_fm', 'u_ha2']} initial="refunds" /></Pane><Pane title="MediGate portal" wide><AsP ids={['p_ts', 'p_sa', 'p_mo', 'p_mf']} initial="fleet" /></Pane></>}
              {bench === 'hospital' && <><Pane title="MediGate portal" wide><AsP ids={['p_sa', 'p_mo']} initial="tenant/lgh" /></Pane><Pane title="Entry">{dev('ngentry1', 'Entry')}</Pane><Pane title="Exit">{dev('ngexit1', 'Exit')}</Pane><Pane title="Phone" wait={!scanned}><VisitorApp embedded tenantId="lgh" scan={scan} /></Pane><Pane title="Hospital Admin portal"><HospitalApp embedded as="u_ha" tenantId="lgh" /></Pane></>}
            </NextPane.Provider>
          </div></div></>}
    </>
  );
}
function Pane({ title, children, wide, wait }) { const { t } = useT(); const next = useContext(NextPane) === title; return <section className={'pane' + (wide ? ' pane-wide' : '') + (next ? ' pane-next' : '') + (!next || wait ? ' pane-hush' : '')} aria-label={t(title)}><h2 className="pane-title">{t(title)}{next && <span>{t('Next step here')}</span>}</h2><div className="pane-body">{children}</div></section>; }
function As({ ids, initial }) { const { s } = useStore(); const { t } = useT(); const [id, set] = useState(ids[0]); return <><div className="pane-as"><Select label={t('Signed in as')} value={id} onChange={set} options={ids.map((x) => { const u = s.users.find((y) => y.id === x); return [x, `${u.name} (${u.roles.join(' + ')})`]; })} /></div><HospitalApp key={id} embedded as={id} initial={initial} tenantId="lgh" /></>; }
function AsP({ ids, initial }) { const { s } = useStore(); const { t } = useT(); const [id, set] = useState(ids[0]); return <><div className="pane-as"><Select label={t('Signed in as')} value={id} onChange={set} options={ids.map((x) => { const u = s.platformUsers.find((y) => y.id === x); return [x, `${u.name} (${u.roles.join(' + ')})`]; })} /></div><PlatformApp key={id} embedded as={id} initial={initial} /></>; }

function Controls({ onReset, next }) {
  const { s, now } = useStore(); const { t, when } = useT(); const [ask, setAsk] = useState(false); const adv = (m) => engine.run('sim.advance', { minutes: m });
  const T = (k, on, off) => <Button size="sm" className={s.outage[k] ? 'is-on' : ''} aria-pressed={!!s.outage[k]} onClick={() => engine.run('sim.outage', { [k]: !s.outage[k] })}>{s.outage[k] && <Icon name="off" size={16} />}{t(s.outage[k] ? off : on)}</Button>;
  const north = s.facilities.find((f) => f.id === 'north'), full = occupancy(s, north, now).available <= 0;
  return (
    <div className="lab-controls" role="toolbar" aria-label={t('Test controls')}>
      <div><span className="ctl-label">{t('Time')}</span><strong className="clock">{when(now)}</strong>{[[10, '+10 min'], [20, '+20 min'], [120, '+2 h'], [1500, '+25 h']].map(([m, l]) => <Button key={m} size="sm" variant={next && m === 120 ? 'primary' : 'secondary'} onClick={() => adv(m)}>{l}</Button>)}</div>
      <div><span className="ctl-label">{t('Outages')}</span>{T('cloud', 'Stop cloud', 'Restore cloud')}{T('moneris', 'Stop Moneris', 'Restore Moneris')}{T('email', 'Stop email', 'Restore email')}</div>
      <div><span className="ctl-label">{t('Garage')}</span><Button size="sm" aria-pressed={full} className={full ? 'is-on' : ''} onClick={() => engine.run('sim.fill', { facilityId: 'north', full: !full })}>{t(full ? 'Make space' : 'Fill it up')}</Button></div>
      <div className="ctl-end">{ask ? <><span>{t('Erase all test changes?')}</span><Button size="sm" variant="danger" onClick={() => { setAsk(false); onReset(); }}>{t('Reset')}</Button><Button size="sm" onClick={() => setAsk(false)}>{t('Cancel')}</Button></> : <Button size="sm" onClick={() => setAsk(true)}><Icon name="refresh" size={16} />{t('Reset demo data')}</Button>}</div>
    </div>
  );
}
function Inspector({ x }) {
  const { s, now } = useStore(); const { t, money, dur } = useT(); const q = quote(s, x, now), open = openAttempt(s, x.id), g = s.gateEvents.find((e) => e.sessionId === x.id), ent = s.entitlements.find((e) => e.ref === x.passRef);
  return <KV rows={[[t('Parking'), <Badge family="session" value={x.state} />], [t('Payment'), <Badge family="payment" value={open ? open.status : q.status} />], [t('Exit'), <Badge family="auth" value={x.auth.state} />], [t('Gate'), g ? <Badge family="gate" value={g.state} /> : '–'], [t('Sync'), <Badge family="sync" value={x.synced ? 'Done' : 'Queued'}>{t(x.synced ? 'Synced' : 'Waiting to sync')}</Badge>], ent && [t('Pass'), <Badge family="pass" value={ent.status} />], x.entryAt && [t('Time parked'), dur(((x.exitAt || now) - x.entryAt) / MIN)], [t('Due'), money(x.state === 'Active' ? q.due : 0)]]} />;
}
function Feed() {
  const { s } = useStore(); const { t, time } = useT();
  const items = useMemo(() => [...s.sessions.flatMap((x) => x.timeline.map((e) => ({ at: e.at, text: t(e.text), sub: x.ref }))), ...s.audit.slice(0, 20).map((a) => ({ at: a.at, text: a.action, sub: a.actor })), ...s.alerts.slice(0, 20).map((a) => ({ at: a.at, text: a.text, sub: t('Alert') }))].filter((e) => e.at > s.seededAt).sort((a, b) => b.at - a.at).slice(0, 8), [s, t]);
  return items.length ? <ol className="feed" aria-live="polite">{items.map((e, i) => <li key={i}><time>{time(e.at)}</time><span>{e.text}<span className="caption block">{e.sub}</span></span></li>)}</ol> : <p className="muted">{t('Nothing yet. Try the first step.')}</p>;
}

function Checks() {
  const { t } = useT(); const [res, setRes] = useState({}), [group, setGroup] = useState('all'), [open, setOpen] = useState(null), [busy, setBusy] = useState(false);
  const groups = ['all', ...new Set(SCENARIOS.map((x) => x.group))]; const list = SCENARIOS.filter((x) => group === 'all' || x.group === group);
  const run = async (items) => { setBusy(true); for (const x of items) { const r = runScenario(x); setRes((p) => ({ ...p, [x.id]: r })); await new Promise((f) => setTimeout(f, 0)); } setBusy(false); };
  const done = Object.values(res), steps = done.flatMap((r) => r.steps), bad = done.filter((r) => !r.pass);
  return (
    <main className="lab-checks"><header className="page-head"><div><h1>{t('Automated checks')}</h1><p className="muted">{t(BENCHES.checks.hint)}</p></div><Button variant="primary" className="btn-lg" disabled={busy} onClick={() => run(list)}>{t(busy ? 'Running' : 'Run {n} flows', { n: list.length })}</Button></header>
      {done.length > 0 && !busy && <Banner live tone={bad.length ? 'stop' : 'go'} title={bad.length ? t('{n} flows failed', { n: bad.length }) : t('All {n} flows passed', { n: done.length })}>{t('{a} of {b} checks passed', { a: steps.filter((x) => x.pass).length, b: steps.length })}</Banner>}
      <Tabs label={t('Area')} value={group} onChange={setGroup} tabs={groups.map((g) => [g, t(g === 'all' ? 'All' : g)])} />
      <ul className="checks">{list.map((x) => { const r = res[x.id], isOpen = open === x.id; return <li key={x.id}><div className="check-row"><button type="button" className="check-open" aria-expanded={isOpen} onClick={() => { setOpen(isOpen ? null : x.id); if (!r) run([x]); }}><Icon name="right" size={18} className={isOpen ? 'turn' : ''} /><span><strong>{t(x.title)}</strong><span className="caption block">{x.ref}</span></span></button>{r ? <StatusChip status={r.pass ? 'available' : 'full'}>{r.pass ? t('{n} passed', { n: r.steps.length }) : t('Failed')}</StatusChip> : <StatusChip status="neutral">{t('Not run')}</StatusChip>}<Button size="sm" disabled={busy} onClick={() => run([x])}>{t('Run')}</Button></div>
        {isOpen && r && <ol className="check-steps">{r.steps.map((y, i) => <li key={i} className={y.pass ? '' : 'bad'}><Icon name={y.pass ? 'ok' : 'alert'} size={18} /><span>{y.text}{y.got && <span className="caption block">{y.got}</span>}</span></li>)}</ol>}</li>; })}</ul></main>
  );
}
export { isOffline };
