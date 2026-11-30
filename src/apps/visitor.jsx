import React, { useEffect, useRef, useState } from 'react';
import { savePdf } from '../core/pdf.js';
import { fr } from '../core/fr.js';
import { Form, Button, TextField, Badge, Banner, Card, Check, Copy, Demo, Empty, ErrorNote, Frame, Icon, KV, LangProvider, LangToggle, QR, Skeleton, Tabs, Tz, engine, newRequestId, useAction, useFocusOn, useRoute, useStore, useT } from '../ui/kit.jsx';
import { quote, openAttempt, passCode, taxPart, tariffOf, MIN, HOUR, DAY } from '../core/engine.js';

const VISITOR = { type: 'visitor' };
const mem = { get: (k) => { try { return window.sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { if (v) window.sessionStorage.setItem(k, v); else window.sessionStorage.removeItem(k); } catch { /* sandboxed */ } } };

export function VisitorApp({ embedded, tenantId: tid, scan }) {
  const [lang, setLang] = useState(() => (!embedded && (mem.get('v-lang') || (navigator.language.startsWith('fr') ? 'fr' : 'en'))) || 'en');
  const change = (l) => { setLang(l); if (!embedded) mem.set('v-lang', l); };
  return <LangProvider lang={lang} setLang={change}><Frame className="visitor" lang={lang}><Visitor embedded={embedded} tenantId={tid || new URLSearchParams(window.location.search).get('h') || 'lgh'} scan={scan} /></Frame></LangProvider>;
}

function Visitor({ embedded, tenantId, scan }) {
  const { s, now } = useStore(); const { t, L } = useT(); const [route, go] = useRoute(embedded);
  const [sid, setSidRaw] = useState(() => (embedded ? null : mem.get('v-sid'))); const [notice, setNotice] = useState(null); const seen = useRef(Date.now());
  const setSid = (id) => { setSidRaw(id); seen.current = Date.now(); if (!embedded) mem.set('v-sid', id); };
  const act = useAction(VISITOR); const tenant = s.tenants.find((x) => x.id === tenantId) || s.tenants[0];
  const [page, arg] = route.split('/'); const sess = s.sessions.find((x) => x.id === sid && x.tenantId === tenant.id); const ref = useFocusOn(page);
  const open = (id) => { setSid(id); setNotice(null); go('parking', true); };
  const client = embedded ? 'lab' : 'web', busy = useRef(0);
  const lookup = (p) => { const r = act.run('visitor.lookup', { tenantId: tenant.id, client, ...p }); if (r.ok) open(r.data.sessionId); return r; };
  // Scanned tickets show the loading screen while we check them.
  const scanned = (p) => { clearTimeout(busy.current); go('finding', true); busy.current = setTimeout(() => { if (!lookup(p).ok) go('find', true); }, 600); };
  useEffect(() => () => clearTimeout(busy.current), []);

  // Ticket QR link: read it once, then remove the token from the address bar.
  useEffect(() => { if (page === 't' && arg) { scanned({ ref: arg, token: route.split('/')[2] || 'missing' }); } else if (page === 'finding' && !busy.current) go(sess ? 'parking' : 'find', true); }, [route]);
  useEffect(() => { if (scan?.n) scanned({ ref: scan.ref, token: scan.token }); }, [scan?.n]);
  // Verified access ends after 30 idle minutes, or 24 h after the vehicle leaves.
  useEffect(() => {
    const touch = () => { seen.current = Date.now(); }; window.addEventListener('pointerdown', touch);
    const i = setInterval(() => { const ss = engine.get().sessions.find((x) => x.id === sid); if (sid && (Date.now() - seen.current > 30 * MIN || (ss?.exitAt && engine.now() - ss.exitAt > DAY))) { setSid(null); setNotice('For your security, please scan your ticket again or enter your reference.'); go('find', true); } }, 5000);
    return () => { clearInterval(i); window.removeEventListener('pointerdown', touch); };
  }, [sid]);

  const drained = tenant.status === 'disabled' && Object.values(tenant.drain).every((d) => d.state === 'drained');
  const ctx = { s, now, sess, tenant, go, act, setSid, lookup, scanned, client };
  const tz = s.facilities.find((f) => f.id === sess?.facilityId)?.tz || tenant.tz;
  let body;
  if (drained || tenant.status === 'onboarding') body = <Empty icon="building" title={t(drained ? 'Online parking services for this hospital are no longer available.' : 'Online parking services for this hospital aren’t available yet.')}>{t('Parking office')}: {tenant.phone}</Empty>;
  else if (s.outage.cloud && !sess) body = <Empty icon="off" title={t('We can’t reach parking services right now')} action={<Button variant="primary" onClick={() => go(route || '')}>{t('Try again')}</Button>}>{t('Pay at a pay station or at the exit. For help, call {x}.', { x: tenant.phone })}</Empty>;
  else if (page === 'find') body = <Find ctx={ctx} notice={notice} />;
  else if (page === 'finding') body = <Finding />;
  else if (page === 'help') body = <Help ctx={ctx} />;
  else if (page === 'receipts') body = <ReceiptFind ctx={ctx} />;
  else if (page === 'receipt') body = <Receipt key={arg} ctx={ctx} code={arg} />;
  else if (page === 'passfind') body = <PassFind ctx={ctx} />;
  else if (page === 'pass') body = <PassStatus key={arg} ctx={ctx} code={route.slice(5)} />;
  else if (page === 'privacy') body = <Privacy ctx={ctx} />;
  else if (!sess) body = page && page !== 't' ? <Find ctx={ctx} notice={notice || (page === 'parking' ? null : 'For your security, please scan your ticket again or enter your reference.')} /> : <Landing ctx={ctx} />;
  else if (page === 'breakdown') body = <Breakdown ctx={ctx} />;
  else if (page === 'passes') body = <Passes ctx={ctx} />;
  else if (page === 'review') body = <Review ctx={ctx} productId={arg} />;
  else if (page === 'checkout') body = <Checkout ctx={ctx} id={arg} />;
  else if (page === 'processing') body = <Processing ctx={ctx} id={arg} />;
  else if (page === 'proof') body = <Proof ctx={ctx} />;
  else body = <Parking ctx={ctx} last={page === 'result' ? arg : null} />;

  return (
    <>
      <header className="v-head"><button type="button" className="v-brand" onClick={() => go('')}><strong>{L(tenant.name)}</strong><span>{t('Parking')}</span></button><LangToggle /></header>
      {s.outage.cloud && sess && <Banner tone="info" icon="off" live>{t('You’re offline. This information may be out of date.')}</Banner>}
      <main className="v-main" ref={ref} tabIndex={-1}><Tz tz={tz}>{body}</Tz></main>
      <footer className="v-foot"><button type="button" className="link" onClick={() => go('help')}>{t('Help')}</button><button type="button" className="link" onClick={() => go('privacy')}>{t('Privacy and accessibility')}</button><span className="caption">{t('Parking by MediGate')}</span></footer>
    </>
  );
}

const Finding = () => { const { t } = useT(); return <div className="stack"><p>{t('Finding your parking')}</p><Skeleton /></div>; };
const passPath = (e) => 'pass/' + passCode(e).slice(5);
function Back({ go, to = 'parking' }) { const { t } = useT(); return <button type="button" className="back" onClick={() => go(to)}><Icon name="left" size={18} />{t('Back')}</button>; }

function Landing({ ctx: { go, tenant } }) {
  const { t } = useT();
  return (
    <div className="stack-lg"><div><h1 className="v-title">{t('Pay for parking')}</h1><p className="lede">{t('Scan the code on your ticket with your phone camera, or enter its reference.')}</p></div>
      <Button variant="primary" className="btn-lg" onClick={() => go('find')}><Icon name="ticket" />{t('Find my parking')}</Button>
      <div className="v-list"><button type="button" onClick={() => go('passfind')}><Icon name="pass" /><span>{t('Check a patient pass')}</span><Icon name="right" size={18} /></button>
        <button type="button" onClick={() => go('receipts')}><Icon name="receipt" /><span>{t('Find a receipt')}</span><Icon name="right" size={18} /></button>
        <button type="button" onClick={() => go('help')}><Icon name="help" /><span>{t('Get help')}</span><Icon name="right" size={18} /></button></div>
      {tenant.status === 'disabled' && <Banner>{t('You can still pay for a vehicle that’s already inside.')}</Banner>}
    </div>
  );
}

function Find({ ctx: { s, tenant, go, act, lookup, scanned }, notice }) {
  const { t } = useT(); const [tab, setTab] = useState('ref'), [ref, setRef] = useState(''), [plate, setPlate] = useState(''), [local, setLocal] = useState({});
  const submit = (e) => {
    e.preventDefault(); act.clear(); const er = {};
    if (!ref.trim()) er.ref = 'Enter the reference printed on your ticket.'; if (tab === 'plate' && !plate.trim()) er.plate = 'Enter your licence plate.';
    setLocal(er); if (!Object.keys(er).length) lookup({ ref, plate, mode: tab });
  };
  const demo = s.sessions.filter((x) => x.tenantId === tenant.id && ['Active', 'Issued'].includes(x.state)).slice(0, 4);
  return (
    <div className="stack-lg"><Back go={go} to="" /><h1 className="v-title">{t('Find my parking')}</h1>
      {notice && <Banner live>{t(notice)}</Banner>}
      <Tabs label={t('How to find it')} value={tab} onChange={(v) => { setTab(v); setLocal({}); act.clear(); }} tabs={[['ref', t('Ticket reference')], ['plate', t('Plate and reference')]]} />
      <Form className="stack" onSubmit={submit} noValidate>
        {tab === 'plate' && <><p className="muted">{t('For your security, we need both.')}</p><TextField label={t('Licence plate')} value={plate} autoCapitalize="characters" autoComplete="off" onChange={(e) => setPlate(e.target.value)} error={local.plate && t(local.plate)} /></>}
        <TextField label={t('Ticket reference')} placeholder="LG4104K" value={ref} autoCapitalize="characters" autoComplete="off" onChange={(e) => setRef(e.target.value.toUpperCase())} hint={t('Printed under the code on your ticket')} error={local.ref && t(local.ref)} />
        {act.error && (act.error.code === 'RATE' ? <Banner tone="stop" live>{t('Too many attempts. Try again in {n} minutes.', { n: act.error.data.minutes })}</Banner> : <Banner tone="stop" live title={t(act.error.message)}>{t(tab === 'plate' ? 'You can also try the ticket reference alone.' : 'Still stuck? Press Help at any gate or call {x}.', { x: tenant.phone })}</Banner>)}
        <Button type="submit" variant="primary" className="btn-lg">{t('Show my parking')}</Button>
      </Form>
      {demo.length > 0 && <Demo title="Demo: scan a ticket"><div className="wrap">{demo.map((x) => <Button key={x.id} size="sm" onClick={() => scanned({ ref: x.ref, token: x.token })}>{x.ref}</Button>)}</div></Demo>}
    </div>
  );
}

function Parking({ ctx, last }) {
  const { s, now, sess, go, act, setSid, tenant } = ctx; const { t, L, money, time, when, dur } = useT();
  const f = s.facilities.find((x) => x.id === sess.facilityId), q = quote(s, sess, now), open = openAttempt(s, sess.id); const prev = useRef(q.due), [changed, setChanged] = useState(null);
  useEffect(() => { if (prev.current && q.due > prev.current && q.status === 'due') setChanged([prev.current, q.due]); prev.current = q.due; }, [q.due]);
  const lastPay = s.payments.find((p) => p.sessionId === sess.id && p.receipt && ['captured', 'provisional'].includes(p.status)), failed = last && s.payments.find((p) => p.id === last);
  const products = s.products.filter((p) => p.tenantId === tenant.id && p.status === 'published' && p.facilities.includes(f.id));
  const offline = s.outage.cloud, noPay = s.outage.moneris || tenant.merchant.status !== 'valid';

  if (sess.permitRef || sess.flags.includes('Converted')) return <Ended icon="shield" title={t('This parking is managed by the hospital')} text={t('You don’t need to pay here. Questions? Call {x}.', { x: tenant.phone })} onNew={() => { setSid(null); go('find'); }} />;
  if (sess.state === 'Cancelled') return <Ended icon="ticket" title={t('This ticket was not used')} text={t('No payment is needed.')} onNew={() => { setSid(null); go('find'); }} />;
  if (sess.state === 'Issued') return <Ended icon="clock" title={t('Your entry hasn’t been confirmed yet')} text={t('Drive through the entry gate, then check again.')} action={<Button variant="primary" onClick={() => go('parking')}>{t('Check again')}</Button>} />;
  if (sess.state === 'Exited') {
    const late = s.exceptions.some((e) => e.kind === 'latePayment' && e.sessionId === sess.id);
    return <Ended icon="ok" title={t('Your parking has ended')} text={late ? t('If you were charged after leaving, the hospital will review it and refund any duplicate.') : t('Left {x}. Thank you for your visit.', { x: when(sess.exitAt) })} action={lastPay && <Button variant="primary" onClick={() => go('receipt/' + lastPay.receipt)}>{t('View receipt')}</Button>} onNew={() => { setSid(null); go('find'); }} />;
  }
  if (open) return <Processing ctx={ctx} id={open.id} />;
  const provisional = sess.flags.includes('Provisional');
  let head, sub, cta, badge = q.status;
  if (provisional) { head = t('Entry not confirmed yet'); sub = t('We recognise your ticket, but your entry hasn’t reached our system yet. Pay at a pay station or at the exit.'); cta = <Button variant="primary" className="btn-lg" onClick={() => go('parking')}>{t('Check again')}</Button>; badge = 'Provisional'; } else if (q.status === 'free') { head = t('No charge yet'); sub = t('Leave by {x} and you pay nothing. Scan your ticket at the exit.', { x: time(q.freeUntil) }); } else if (q.status === 'covered') { head = t('Covered by your pass'); sub = t('Scan your ticket or pass at the exit.'); cta = <Button variant="primary" className="btn-lg" onClick={() => go(passPath(s.entitlements.find((e) => e.ref === sess.passRef)))}>{t('Show my pass')}</Button>; } else if (q.status === 'paid') { head = t('Paid. Leave by {x}', { x: time(q.graceUntil) }); sub = q.zeroTopUp ? t('No extra charge. Your exit is still valid.') : t('You still need to scan your ticket or exit pass at the gate.'); cta = <Button variant="primary" className="btn-lg" onClick={() => go('proof')}><Icon name="ticket" />{t('Show exit pass')}</Button>; } else if (q.status === 'unknownTariff') { head = t('We can’t calculate your fee online'); sub = t('Pay at a pay station or the exit, or call for help.'); } else { head = q.status === 'additional' ? t('More time has passed') : t('Amount due'); sub = q.status === 'additional' ? t('You’ve paid {x}. Only the extra time is due.', { x: money(q.credits) }) : null; cta = <Button variant="primary" className="btn-lg" disabled={offline || noPay} onClick={() => go('review')}>{t('Pay {x}', { x: money(q.due) })}</Button>; }
  return (
    <div className="stack-lg">
      {failed && ['declined', 'cancelled'].includes(failed.status) && <Banner tone="stop" live title={failed.status === 'declined' ? t('Your payment was declined') : t('Payment cancelled')}>{t('You haven’t been charged. Try again, or pay at a pay station or the exit.')}</Banner>}
      {changed && <Banner live action={<Button size="sm" onClick={() => setChanged(null)}>{t('OK')}</Button>}>{t('The amount changed from {a} to {b} because more time has passed.', { a: money(changed[0]), b: money(changed[1]) })}</Banner>}
      {q.passInactive && <Banner title={t('Your pass is no longer active')}>{t('Your parking has been recalculated. Contact the parking office with questions.')}</Banner>}
      {sess.proofInvalid && <Banner title={t('Your earlier exit pass is no longer valid')}>{t('A payment for this parking was refunded, so the amount has been recalculated.')}</Banner>}
      <section className="v-hero" aria-live="polite">{['paid', 'covered', 'Provisional'].includes(badge) && <Badge family={provisional ? 'sync' : 'payment'} value={badge} />}
        <h1 className="v-title">{head}</h1>{q.due > 0 && !provisional && <p className="v-amount">{money(q.due)}</p>}{provisional && q.due > 0 && <p>{t('Estimate')}: {money(q.due)}</p>}
        {sub && <p className="lede">{sub}</p>}{q.status === 'paid' && q.graceUntil && <Countdown until={q.graceUntil} />}{q.extended > 0 && q.status === 'paid' && <p className="muted">{t('Your exit time was extended because of congestion.')}</p>}</section>
      {noPay && q.due > 0 && <Banner title={t('Online payment is temporarily unavailable')}>{t('Pay at a pay station or the exit, or ask for help.')}</Banner>}
      {cta}
      <KV rows={[[t('Facility'), L(f.name)], [t('Entered'), when(sess.entryAt)], [t('Time parked'), dur((now - sess.entryAt) / MIN)], [t('Ticket'), sess.ref]]} />
      <div className="v-list">
        {!provisional && q.status !== 'unknownTariff' && <button type="button" onClick={() => go('breakdown')}><Icon name="doc" /><span>{t('How this is calculated')}</span><Icon name="right" size={18} /></button>}
        {!provisional && products.length > 0 && !sess.passRef && !noPay && <button type="button" onClick={() => go('passes')}><Icon name="pass" /><span>{t('Staying longer? See patient passes')}</span><Icon name="right" size={18} /></button>}
        {lastPay && <button type="button" onClick={() => go('receipt/' + lastPay.receipt)}><Icon name="receipt" /><span>{t('View receipt')}</span><Icon name="right" size={18} /></button>}
        <button type="button" onClick={() => go('help')}><Icon name="help" /><span>{t('Get help')}</span><Icon name="right" size={18} /></button></div>
    </div>
  );
}
function Ended({ icon, title, text, action, onNew }) { const { t } = useT(); return <Empty icon={icon} title={title} action={<div className="actions center">{action}{onNew && <Button onClick={onNew}>{t('Find another ticket')}</Button>}</div>}>{text}</Empty>; }
function Countdown({ until }) {
  const { now } = useStore(); const { t } = useT(); const m = Math.max(0, Math.ceil((until - now) / MIN)); const step = m <= 1 ? 1 : m <= 5 ? 5 : m <= 10 ? 10 : null;
  // Screen readers hear 10, 5 and 1 minute, not every change.
  return <p className="v-count"><Icon name="clock" /><span aria-hidden="true">{t('{n} min left', { n: m })}</span><span className="sr" role="status">{step ? t('{n} min left', { n: step }) : ''}</span></p>;
}

function Breakdown({ ctx: { s, now, sess, go } }) {
  const { t, money, when } = useT(); const q = quote(s, sess, now); const base = q.lines.filter((l) => !l.cap);
  return (
    <div className="stack-lg"><Back go={go} /><h1 className="v-title">{t('How this is calculated')}</h1>
      {q.free ? <p>{t('You’re in the free period, so there’s no charge yet.')}</p> : <div className="bill">
        {base.map((l, i) => <div key={i}><span>{q.days > 1 && <strong>{t('Day {n}', { n: l.day })} </strong>}{t('{n} × {r} from {x}', { n: l.count, r: money(l.rate), x: when(l.from) })}</span><span>{money(l.amount)}</span></div>)}
        {q.lines.filter((l) => l.cap).map((l, i) => <div key={'c' + i}><span>{t('Daily maximum reached')}</span><span>{money(l.amount)}</span></div>)}
        <div className="bill-sum"><span>{t('Subtotal')}</span><span>{money(q.subtotal)}</span></div><div><span>{t('Tax')}</span><span>{money(q.tax)}</span></div><div className="bill-sum"><span>{t('Total')}</span><span>{money(q.total)}</span></div>
        {q.coverage === 'pass' && <div><span>{t('Covered by your pass')}</span><span>{money(q.gross - q.total)}</span></div>}
        {q.adjust !== 0 && <div><span>{t('Adjusted by the hospital')}</span><span>{money(q.adjust)}</span></div>}{q.credits > 0 && <div><span>{t('Already paid')}</span><span>{money(-q.credits)}</span></div>}
        <div className="bill-total"><span>{t('Amount due')}</span><span>{money(q.due)}</span></div></div>}
      <p className="caption">{t('Rate version {n}, set when you entered.', { n: q.tariffVersion })}</p></div>
  );
}

function Passes({ ctx: { s, now, sess, tenant, go } }) {
  const { t, L, money } = useT(); const list = s.products.filter((p) => p.tenantId === tenant.id && p.status === 'published' && p.facilities.includes(sess.facilityId));
  if (sess.passRef) return <><Back go={go} /><Empty icon="pass" title={t('This parking is already covered by a pass.')} /></>;
  return (
    <div className="stack-lg"><Back go={go} /><h1 className="v-title">{t('Patient passes')}</h1><p className="lede">{t('Your parking so far costs {x}.', { x: money(quote(s, sess, now).gross) })}</p>
      {list.map((p) => <Card key={p.id} title={L(p.name)} meta={p.type === 'single' ? t('This stay only') : t('{n} days, use any time for a year', { n: p.days })} action={<strong className="price">{money(p.price)}</strong>}><p>{L(p.terms)}</p><p className="muted">{t('Works at')}: {p.facilities.map((id) => L(s.facilities.find((f) => f.id === id).name)).join(', ')}</p><Button className="btn-block" onClick={() => go('review/' + p.id)}>{t('Choose this pass')}</Button></Card>)}</div>
  );
}

function Review({ ctx: { s, now, sess, tenant, go, act }, productId }) {
  const { t, L, money, time } = useT(); const p = productId && s.products.find((x) => x.id === productId), q = quote(s, sess, now);
  const amount = p ? Math.max(0, p.price - q.credits) : q.due; const [seen, setSeen] = useState(() => ({ amount, v: p?.version, until: now + 5 * MIN })), [to, setTo] = useState(''), [consent, setConsent] = useState(false), [terms, setTerms] = useState(false), [err, setErr] = useState({}); const rq = useRef(newRequestId());
  const bp = tariffOf(s, sess)?.taxBp ?? 0, full = p ? p.price : q.gross, tax = taxPart(full, bp);
  const changed = seen.amount !== amount || seen.v !== p?.version, f = s.facilities.find((x) => x.id === sess.facilityId);
  useEffect(() => { if (!changed && now > seen.until) setSeen({ ...seen, until: now + 5 * MIN }); }, [now]);
  const submit = (e) => {
    e.preventDefault(); const er = {}; const ok = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to) || /^\+?1?\d{10}$/.test(to.replace(/[\s().-]/g, ''));
    if (to && !ok) er.to = 'Enter an email address or a 10-digit mobile number.'; if (to && !consent) er.consent = 'Confirm we can send the receipt.'; if (p && !terms) er.terms = 'Read and accept the pass terms.';
    setErr(er); if (Object.keys(er).length) return;
    const r = act.run('pay.start', { sessionId: sess.id, channel: 'web', productId: p?.id, productV: seen.v, terms, amount: p ? undefined : seen.amount, contact: to || null, requestId: rq.current }); if (r.ok) go('checkout/' + r.data.attemptId); else { rq.current = newRequestId(); if (r.code === 'LOCKED') go('processing/' + r.data.attemptId); }
  };
  if (amount <= 0) return <><Back go={go} /><Empty icon="ok" title={t('No payment is needed.')} /></>;
  return (
    <div className="stack-lg"><Back go={go} to={p ? 'passes' : 'parking'} /><h1 className="v-title">{p ? t('Review your pass') : t('Review your payment')}</h1>
      <div className="bill"><div><span>{p ? L(p.name) : t('Parking at {x}', { x: L(f.name) })}</span><span>{money(full - tax)}</span></div><div><span>{t('Tax')}</span><span>{money(tax)}</span></div><div className="bill-sum"><span>{t('Total')}</span><span>{money(full)}</span></div>{!p && q.adjust !== 0 && <div><span>{t('Adjusted by the hospital')}</span><span>{money(q.adjust)}</span></div>}{q.credits > 0 && <div><span>{t('Already paid')}</span><span>{money(-q.credits)}</span></div>}<div className="bill-total"><span>{t('To pay now')}</span><span>{money(seen.amount)}</span></div></div>
      {!p && <p className="muted">{t('Price held until {x}. After paying, you have {n} minutes to leave.', { x: time(seen.until), n: q.exitGrace })}</p>}
      {p && <p className="muted">{t('Parking so far without a pass')}: {money(q.gross)}</p>}
      {p && <Banner title={t(p.activation === 'entry' ? 'Your pass starts from when you entered' : 'Your pass starts when you buy it')}>{L(p.terms)}</Banner>}
      {changed ? <Banner live title={t('Your parking details were updated')} action={<Button size="sm" onClick={() => setSeen({ amount, v: p?.version, until: now + 5 * MIN })}>{t('Accept {x}', { x: money(amount) })}</Button>}>{t('The amount changed from {a} to {b}.', { a: money(seen.amount), b: money(amount) })}</Banner> : null}
      <Form className="stack" onSubmit={submit} noValidate>
        <TextField label={t('Email or mobile for your receipt (optional)')} value={to} onChange={(e) => setTo(e.target.value)} autoComplete="off" error={err.to && t(err.to)} />
        {to && <Check label={t('Send my receipt here. It’s used only for this receipt.')} checked={consent} onChange={setConsent} error={err.consent && t(err.consent)} />}
        {p && <Check label={t('I’ve read and accept the pass terms.')} checked={terms} onChange={setTerms} error={err.terms && t(err.terms)} />}
        <ErrorNote error={act.error} /><Button type="submit" variant="primary" className="btn-lg" disabled={changed || s.outage.moneris || s.outage.cloud}>{t('Pay {x} securely', { x: money(seen.amount) })}</Button>
        <p className="caption center-text">{t('You’ll pay on the Moneris page. We never see your card details.')}</p></Form>
    </div>
  );
}

function Checkout({ ctx: { s, go }, id }) {
  // Stands in for the Moneris hosted page. It never asks for card details.
  const { t, money } = useT(); const p = s.payments.find((x) => x.id === id); if (!p) return null;
  const end = (outcome) => { go('processing/' + id, true); if (outcome !== 'leave') setTimeout(() => engine.run('pay.resolve', { attemptId: id, outcome }), outcome === 'unknown' ? 0 : 900); };
  return (
    <div className="stack-lg"><h1 className="v-title">{t('Secure payment')}</h1><p className="v-amount">{money(p.amount)}</p><p className="lede">{t('This page stands in for Moneris checkout. Choose what happens next.')}</p>
      <Demo title="Demo: Moneris checkout"><div className="stack"><Button variant="primary" className="btn-lg" onClick={() => end('approved')}>{t('Approve the payment')}</Button><Button onClick={() => end('declined')}>{t('Decline it')}</Button><Button onClick={() => end('cancelled')}>{t('Cancel and go back')}</Button><Button onClick={() => end('unknown')}>{t('Give no answer')}</Button><Button onClick={() => end('leave')}>{t('Leave without finishing')}</Button></div></Demo></div>
  );
}
function Processing({ ctx: { s, now, go, sess }, id }) {
  const { t, time, money } = useT(); const p = s.payments.find((x) => x.id === id);
  useEffect(() => { if (!p || ['pending', 'unknown', 'authorized'].includes(p.status)) return; if (p.kind === 'pass' && p.status === 'captured') go(passPath(s.entitlements.find((e) => e.ref === p.entitlementRef)), true); else go(['declined', 'cancelled'].includes(p.status) ? 'result/' + p.id : 'parking', true); }, [p?.status]);
  if (!p) return null; const slow = p.status !== 'pending', web = p.channel === 'web';
  return (
    <div className="stack-lg"><section className="v-hero" role="status"><Badge family="payment" value={p.status} /><h1 className="v-title">{t('Confirming your payment')}</h1><p className="lede">{slow ? t('This is taking longer than usual. Please don’t pay again. It’s safe to leave this page, and we’ll update it.') : web ? t('Please wait. This usually takes a few seconds. Don’t pay again.') : t('A payment for this parking is already in progress. Please wait.')}</p></section>
      <KV rows={[[t('Amount'), money(p.amount)], [t('Started'), time(p.at)]]} /><Button onClick={() => go('parking')}>{t('Check again')}</Button>
      {web && p.status === 'pending' && <div className="actions"><Button onClick={() => go('checkout/' + p.id)}>{t('Return to payment')}</Button><Button variant="quiet" onClick={() => engine.run('pay.resolve', { attemptId: p.id, outcome: 'cancelled' })}>{t('Cancel this payment')}</Button></div>}
      <Demo title="Demo: Moneris answers"><div className="wrap"><Button size="sm" onClick={() => engine.run('pay.resolve', { attemptId: id, outcome: 'approved' })}>{t('Approved')}</Button><Button size="sm" onClick={() => engine.run('pay.resolve', { attemptId: id, outcome: 'declined' })}>{t('Declined')}</Button></div></Demo></div>
  );
}

function Proof({ ctx: { s, now, sess, go } }) {
  const { t, L, money, time } = useT(); const q = quote(s, sess, now), f = s.facilities.find((x) => x.id === sess.facilityId); const valid = q.status === 'paid' && sess.state === 'Active' && !sess.proofInvalid;
  return (
    <div className="stack-lg"><Back go={go} /><h1 className="v-title">{t('Exit pass')}</h1>
      {valid ? <><div className="proof"><QR value={sess.proofV ? `P:${sess.ref}:${sess.proofV}` : `T:${sess.ref}`} size={240} label={t('Exit pass code')} /><strong>{t('Valid until {x}', { x: time(q.graceUntil) })}</strong><Countdown until={q.graceUntil} /></div>
        <KV rows={[[t('Facility'), L(f.name)], [t('Paid'), money(q.credits)], [t('Ticket'), sess.ref]]} /><Banner>{t('Hold this up to the exit scanner. Turn up your screen brightness. It also works without a signal once it’s loaded, so take a screenshot now.')}</Banner></>
        : <Banner title={t(sess.state === 'Exited' ? 'This exit pass has been used' : sess.proofInvalid ? 'This exit pass is no longer valid' : 'This exit pass has expired')} action={q.due > 0 && sess.state === 'Active' ? <Button size="sm" variant="primary" onClick={() => go('review')}>{t('Pay {x}', { x: money(q.due) })}</Button> : null}>{q.due > 0 && sess.state === 'Active' ? t('Pay the extra amount to get a new one.') : null}</Banner>}</div>
  );
}

function LookupError({ error }) { const { t } = useT(); return !error ? null : error.code === 'RATE' ? <Banner tone="stop" live>{t('Too many attempts. Try again in {n} minutes.', { n: error.data.minutes })}</Banner> : <ErrorNote error={error} />; }
function ReceiptFind({ ctx: { go, tenant, client } }) {
  const { t } = useT(); const act = useAction(VISITOR); const [ref, setRef] = useState('');
  return <Form className="stack-lg" onSubmit={(e) => { e.preventDefault(); if (act.run('visitor.receiptLookup', { tenantId: tenant.id, ref, client: client + '-r' }).ok) go('receipt/' + ref.trim()); }}><Back go={go} to="" /><h1 className="v-title">{t('Find a receipt')}</h1><TextField label={t('Receipt reference')} placeholder="R-ABCD-2345-WXYZ" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} hint={t('It’s in the email or text message we sent you.')} /><LookupError error={act.error} /><Button type="submit" variant="primary" className="btn-lg">{t('Show receipt')}</Button></Form>;
}
function Receipt({ ctx: { s, now, tenant, go, sess, client }, code }) {
  // Every link is checked by the backend, with the same try limit as the form. Internal IDs never work.
  const look = useAction(VISITOR), [pid, setPid] = useState(null);
  useEffect(() => { const i = setTimeout(() => { const r = look.run('visitor.receiptLookup', { tenantId: tenant.id, ref: code, client: client + '-r' }); if (r.ok) setPid(r.data.paymentId); }, 250); return () => clearTimeout(i); }, [code]);
  const p = s.payments.find((x) => x.id === pid), pf = s.facilities.find((x) => x.id === p?.facilityId); void now;
  const { t, L, money, when, date } = useT(pf?.tz); const act = useAction(VISITOR); const [to, setTo] = useState(''), [consent, setConsent] = useState(false);
  if (look.error) return <div className="stack-lg"><LookupError error={look.error} /><Button onClick={() => go('receipts')}>{t('Find a receipt')}</Button></div>;
  if (!p) return <Skeleton />;
  const f = s.facilities.find((x) => x.id === p.facilityId), ss = s.sessions.find((x) => x.id === p.sessionId);
  const tax = p.tax ?? 0; const fe = act.error?.data?.field;
  const download = () => {
    const F = (x) => fr[x] ?? x, cad = (c) => '$' + (c / 100).toFixed(2), st = { captured: 'Paid', provisional: 'Provisional' }[p.status] || p.status;
    const row = (k, v) => [`${k} / ${F(k)}`, 11, false, v];
    savePdf(p.receipt, p.receipt, [[tenant.name.en, 18, true], [tenant.name.fr, 14, true], [], ['Parking receipt / Reçu de stationnement', 14, true], [],
      row('Receipt reference', p.receipt), row('Date', when(p.resolvedAt)), row('Facility', `${f.name.en} / ${f.name.fr}`), row('Method', p.method === F(p.method) ? p.method : `${p.method} / ${F(p.method)}`), row('Status', `${st} / ${F(st)}`), ...(ss ? [row('Ticket', ss.ref)] : []), [],
      row('Subtotal', cad(p.amount - tax)), row('Tax', cad(tax)), [`Total / ${F('Total')} (CAD)`, 13, true, cad(p.amount)], ...(p.refunded ? [row('Refunded', `${cad(p.refunded)}, ${date(p.refundedAt)}`)] : []), [], [tenant.legal.en, 10], [tenant.legal.fr, 10], [tenant.taxNo, 10]]);
  };
  return (
    <div className="stack-lg"><Back go={go} to={sess ? 'parking' : ''} /><h1 className="v-title">{t('Receipt')}</h1><div className="wrap"><Badge family="payment" value={p.status} />{p.refunded > 0 && <Badge family="refund" value="Succeeded">{t('Refunded {x} on {d}', { x: money(p.refunded), d: date(p.refundedAt) })}</Badge>}</div>
      <div className="bill"><div><span>{t('Subtotal')}</span><span>{money(p.amount - tax)}</span></div><div><span>{t('Tax')}</span><span>{money(tax)}</span></div><div className="bill-total"><span>{t('Total')}</span><span>{money(p.amount)}</span></div></div>
      <KV rows={[[t('Hospital'), L(tenant.name)], [t('Facility'), L(f.name)], [t('Date'), when(p.resolvedAt)], [t('Method'), t(p.method)], [t('Receipt reference'), <Copy text={p.receipt} />], ss && [t('Ticket'), ss.ref]]} />
      {p.status === 'provisional' && <Banner>{t('This card payment was accepted offline. It’s provisional until the bank confirms it.')}</Banner>}
      <div className="actions"><Button onClick={download}><Icon name="doc" />{t('Download PDF')}</Button><Button variant="quiet" onClick={() => window.print()}>{t('Print')}</Button></div>
      <Form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); if (act.run('receipt.send', { paymentId: p.id, to, consent }).ok) setTo(''); }}><TextField label={t('Email or mobile number')} value={to} onChange={(e) => setTo(e.target.value)} error={fe === 'to' ? t(act.error.message) : null} /><Check label={t('Send my receipt here. It’s used only for this receipt.')} checked={consent} onChange={setConsent} error={fe === 'consent' ? t(act.error.message) : null} /><Button type="submit">{t('Send receipt')}</Button></Form>
      {p.deliveries.length > 0 && <ul className="plain" aria-live="polite">{p.deliveries.map((d, i) => <li key={i}>{t(d.channel)}, {d.to} <Badge family="sync" value={d.status} /></li>)}</ul>}
      <p className="caption">{L(tenant.legal)} {tenant.taxNo}</p></div>
  );
}

function PassFind({ ctx: { go, tenant, s, client } }) {
  const { t } = useT(); const act = useAction(VISITOR); const [ref, setRef] = useState(''), [key, setKey] = useState(''); const look = () => { const x = act.run('visitor.passLookup', { tenantId: tenant.id, ref, key, client: client + '-p' }); if (x.ok) go(`pass/${x.data.ref}:${x.data.version}:${key.trim().toUpperCase()}`); };
  return <Form className="stack-lg" onSubmit={(e) => { e.preventDefault(); look(); }}><Back go={go} to="" /><h1 className="v-title">{t('Check a patient pass')}</h1><TextField label={t('Pass reference')} value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} hint={t('Printed on your pass')} /><TextField label={t('Security code')} placeholder="ABCD-2345-WXYZ" value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} hint={t('Printed under the code on your pass. For your security, we need both.')} /><LookupError error={act.error} /><Button type="submit" variant="primary" className="btn-lg">{t('Show my pass')}</Button>
    {s.entitlements.some((e) => e.tenantId === tenant.id) && <Demo title="Demo: scan a pass"><div className="wrap">{s.entitlements.filter((e) => e.tenantId === tenant.id).slice(0, 3).map((e) => <Button key={e.ref} size="sm" onClick={() => go(passPath(e))}>{e.ref}</Button>)}</div></Demo>}</Form>;
}
function PassStatus({ ctx: { s, tenant, go, sess, client }, code }) {
  const { t, L, date, when } = useT(); const [ref, v, key] = code.split(':'); const look = useAction(VISITOR), [ok1, setOk] = useState(false);
  useEffect(() => { const i = setTimeout(() => setOk(look.run('visitor.passLookup', { tenantId: tenant.id, ref, key, client: client + '-p' }).ok), 250); return () => clearTimeout(i); }, [code]);
  const e = s.entitlements.find((x) => x.ref === ref && x.tenantId === tenant.id), replaced = look.error?.code === 'REPLACED' || (ok1 && +v !== e?.credV);
  if (look.error && !replaced) return <div className="stack-lg"><LookupError error={look.error} /><Button onClick={() => go('passfind')}>{t('Check a patient pass')}</Button></div>;
  if (!ok1 && !replaced) return <Skeleton />;
  if (replaced) return <Empty icon="pass" title={t('This pass has been replaced.')}>{t('Use your new pass, or call {x}.', { x: tenant.phone })}</Empty>;
  const inUse = s.sessions.find((x) => x.id === e.activeSessionId), f = inUse && s.facilities.find((x) => x.id === inUse.facilityId); const ok = e.status === 'active';
  return (
    <div className="stack-lg"><Back go={go} to={sess ? 'parking' : ''} /><h1 className="v-title">{L(e.name)}</h1><div className="wrap"><Badge family="pass" value={e.status} /></div>
      {ok ? <div className="proof"><QR value={`PASS:${code}`} size={220} label={t('Pass code')} /><strong>{e.ref}</strong></div> : <Banner title={t(e.status === 'conflict' ? 'Your pass needs a review by the hospital' : 'This pass can’t be used')}>{t('Call the parking office on {x}.', { x: tenant.phone })}</Banner>}
      <KV rows={[[t('Days left'), t('{a} of {b}', { a: e.total - e.days.length, b: e.total })], [t('Valid until'), date(e.expiresAt)], [t('Where it works'), e.facilities.map((id) => L(s.facilities.find((y) => y.id === id)?.name)).join(', ')], [t('Status now'), inUse ? t('In use at {x} since {y}', { x: L(f.name), y: when(inUse.entryAt ?? inUse.issuedAt) }) : t('Not in use')]]} />
      {e.type === 'multi' && ok && <Banner>{t('Next time, scan this pass at the entry instead of taking a ticket. Today’s ticket is already covered.')}</Banner>}
      {e.days.length > 0 && <div><h2 className="v-h2">{t('Days used')}</h2><ul className="plain">{e.days.map((d, i) => <li key={i}>{when(d.start)} – {when(d.end)}</li>)}</ul></div>}
      {e.paymentId && <Button onClick={() => go('receipt/' + s.payments.find((y) => y.id === e.paymentId)?.receipt)}>{t('View receipt')}</Button>}<p className="caption">{L(e.terms)} {t('Lost your pass? Only the parking office can replace it.')}</p></div>
  );
}
function Help({ ctx: { tenant, go, sess, s } }) {
  const { t, L } = useT(); const f = sess && s.facilities.find((x) => x.id === sess.facilityId);
  const items = [['Lost your ticket?', 'Press Help at the gate or go to the parking office. Lost tickets can’t be fixed online.'], ['No phone or card?', 'Press Help at the gate. Staff will explain your options. We don’t take cash.'], ['Payment still confirming?', 'Please don’t pay again. Check this page in a few minutes, or press Help at the exit.'], ['The gate didn’t open after you paid?', 'Your payment is saved. Don’t pay again. Press Help at the gate.'], ['Need accessibility help?', 'Press Help at any gate or pay station, or call the parking office.'], ['Question about a charge?', 'Call the parking office and have your receipt reference ready.']];
  return (
    <div className="stack-lg"><Back go={go} to={sess ? 'parking' : ''} /><h1 className="v-title">{t('Help')}</h1>
      <Card title={t('Parking office')} meta={f ? L(f.name) : L(tenant.name)}><p className="v-amount v-phone">{tenant.phone}</p><p>{t('Car parks are open 24 hours a day. You can also press Help at any gate or pay station.')}</p></Card>
      <div className="faq">{items.map(([a, b]) => <details key={a}><summary>{t(a)}</summary><p>{t(b)}</p></details>)}</div></div>
  );
}
function Privacy({ ctx: { go, sess } }) {
  const { t } = useT();
  return <div className="stack-lg"><Back go={go} to={sess ? 'parking' : ''} /><h1 className="v-title">{t('Privacy and accessibility')}</h1><p>{t('Cameras may read your licence plate to match your vehicle to your ticket. The hospital sets how long plates and records are kept.')}</p><p>{t('This site uses only the cookies it needs: your ticket and your language. It has no tracking cookies.')}</p><p>{t('This site is designed to meet WCAG 2.1 AA. If something doesn’t work for you, call the parking office.')}</p></div>;
}
export { HOUR };
