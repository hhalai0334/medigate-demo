import './ds.js';
import '../../ds/bundle.js';
import React, { createContext, useContext, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import qrcode from 'qrcode-generator';
import { createEngine } from '../core/engine.js';
import { en, fr } from '../core/fr.js';
import { Icon } from './icons.jsx';
import logoUrl from '../../ds/medigate-logo-full.png';
export { Icon };
export const { Button, TextField, StatusChip, Card } = window.MediGate;

/* ---------- store ---------- */
let storage = null;
try { window.localStorage.setItem('mg-probe', '1'); storage = window.localStorage; } catch { /* sandboxed page: memory only */ }
export const engine = createEngine({ storage });
window.addEventListener('storage', (e) => { if (e.key?.startsWith('medigate-demo')) engine.externalChange(); });
window.__mg = engine; // used by tests/ui.mjs
let tick = 0; const tickSubs = new Set();
setInterval(() => {
  const due = (j) => j && j.at <= engine.now(); if (engine.get().tenants.some((x) => due(x.scheduledSuspend) || due(x.scheduledDisable))) engine.run('sim.advance', { minutes: 0 });
  tick++; tickSubs.forEach((f) => f());
}, 5000);
const onTick = (f) => { tickSubs.add(f); return () => tickSubs.delete(f); };
export function useStore() {
  const s = useSyncExternalStore(engine.subscribe, engine.get);
  useSyncExternalStore(onTick, () => tick);
  return { s, now: engine.now() };
}
let rid = 0;
export const newRequestId = () => 'rq-' + Date.now().toString(36) + '-' + (++rid);
export function useAction(actor) {
  const [error, set] = useState(null);
  const run = (cmd, p = {}) => { const r = engine.run(cmd, p, actor); set(r.ok ? null : r); return r; };
  return { error, run, clear: () => set(null) };
}

/* ---------- language and formats ---------- */
const LangCtx = createContext({ lang: 'en', setLang() {} });
const TzCtx = createContext({ tz: 'America/Toronto', label: false });
/** Facility time zone for everything inside. `label` adds the zone name, for staff who may be somewhere else. */
export function Tz({ tz, label = false, children }) { return <TzCtx.Provider value={useMemo(() => ({ tz, label }), [tz, label])}>{children}</TzCtx.Provider>; }
export function LangProvider({ lang, setLang, children }) {
  return <LangCtx.Provider value={useMemo(() => ({ lang, setLang }), [lang, setLang])}>{children}</LangCtx.Provider>;
}
export function useT(zone, label) {
  const { lang, setLang } = useContext(LangCtx), tzc = useContext(TzCtx), ctx = { ...tzc, label: label ?? tzc.label };
  const t = (str, v) => { let o = (lang === 'fr' ? fr[str] : null) ?? en[str] ?? str; if (v) for (const k in v) o = String(o).split('{' + k + '}').join(v[k]); return o; };
  const loc = lang === 'fr' ? 'fr-CA' : 'en-CA', dl = lang === 'fr' ? 'fr-CA' : 'en-GB', tz = zone || ctx.tz, lab = (at, z) => (ctx.label ? ' ' + (new Intl.DateTimeFormat(loc, { timeZone: z || tz, timeZoneName: 'short' }).formatToParts(at).find((x) => x.type === 'timeZoneName')?.value || '') : '');
  return {
    t, lang, setLang, L: (o) => (o && typeof o === 'object' ? o[lang] || o.en : o),
    money: (c) => new Intl.NumberFormat(loc, { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol' }).format((c || 0) / 100),
    time: (at, z) => (at == null ? '–' : new Intl.DateTimeFormat(loc, { timeZone: z || tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at) + lab(at, z)),
    date: (at) => (at == null ? '–' : new Intl.DateTimeFormat(dl, { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric' }).format(at)),
    when: (at, z) => (at == null ? '–' : new Intl.DateTimeFormat(dl, { timeZone: z || tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at) + lab(at, z)),
    dur: (m) => {
      m = Math.max(0, Math.floor(m)); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), r = m % 60;
      return [d && `${d} ${lang === 'fr' ? 'j' : 'd'}`, h && `${h} h`, (r || (!d && !h)) && `${r} min`].filter(Boolean).join(' ');
    },
  };
}
export function LangToggle({ onNavy }) {
  const { lang, setLang } = useT(); const next = lang === 'en' ? 'fr' : 'en';
  return <button type="button" className={'lang-toggle' + (onNavy ? ' on-navy' : '')} lang={next} onClick={() => setLang(next)}><Icon name="globe" size={18} />{next === 'fr' ? 'Français' : 'English'}</button>;
}

/**
 * A form that never uses the browser's own submit. Some file previews block it without showing an error,
 * which left people stuck on the sign-in page. Submit buttons and Enter call onSubmit directly.
 */
export function Form({ onSubmit, children, ...rest }) {
  const go = (e) => { e.preventDefault(); onSubmit({ preventDefault() {}, stopPropagation() {} }); };
  const click = (e) => { const b = e.target.closest?.('button[type="submit"]'); if (b && !b.disabled && e.currentTarget.contains(b)) go(e); };
  const key = (e) => {
    if (e.key !== 'Enter' || !e.currentTarget.contains(e.target) || e.isComposing || e.nativeEvent?.isComposing || e.target.tagName !== 'INPUT' || ['checkbox', 'radio'].includes(e.target.type)) return;
    const b = e.currentTarget.querySelector('button[type="submit"]'); if (b?.disabled) { e.preventDefault(); return; } go(e);
  };
  return <form {...rest} noValidate onSubmit={(e) => e.preventDefault()} onClick={click} onKeyDown={key}>{children}</form>;
}

/* ---------- app frame and routing ---------- */
const FrameCtx = createContext(null);
export function Frame({ className = '', children, lang }) {
  const [root, setRoot] = useState(null);
  return <FrameCtx.Provider value={root}><div className={'app ' + className} lang={lang} ref={setRoot}><div className="app-scroll">{children}</div></div></FrameCtx.Provider>;
}
const NavCtx = createContext(null), BaseCtx = createContext('');
/** The app's part of the address. `#/hospital/refunds` is the route `refunds` in the app `hospital`. */
export function Base({ name, children }) { return <BaseCtx.Provider value={name}>{children}</BaseCtx.Provider>; }
/** The route lives in the address bar when an app runs alone, and in memory inside the Flow Lab. */
export function useRoute(embedded, initial = '') {
  const base = useContext(BaseCtx), own = () => { const h = decodeURI(window.location.hash.replace(/^#\/?/, '')); return h === base || h.startsWith(base + '/') ? h.slice(base.length + 1) : null; };
  const read = () => (embedded ? initial : own() || initial);
  const [route, set] = useState(read);
  useEffect(() => {
    if (embedded) return undefined;
    const f = () => { if (own() !== null) set(read()); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f);
  }, []);
  const go = (r, replace) => {
    set(r); if (embedded) return;
    try { if (replace) window.history.replaceState(null, '', `#/${base}/${r}`); else window.location.hash = `#/${base}/${r}`; } catch { /* sandboxed page */ }
  };
  return [route, go];
}
/** Moves focus to the new heading when the screen changes, but not on first load. */
export function useFocusOn(key) {
  const ref = useRef(null), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } ref.current?.focus?.({ preventScroll: true }); }, [key]);
  return ref;
}

/* ---------- display pieces ---------- */
// Each state model has its own icon, so "Paid" never looks like "Exited".
const FAMILY = { session: 'car', payment: 'card', auth: 'ticket', gate: 'gate', sync: 'sync', device: 'device', refund: 'coins', pass: 'pass', tenant: 'building', flag: 'info', user: 'user', alert: 'bell', check: 'check', fail: 'x', spaces: 'car', entries: 'gate', request: 'shield', job: 'sync', exception: 'alert', dispute: 'shield', tariff: 'coins', api: 'globe', release: 'refresh', key: 'key', action: 'doc' };
const GOOD = new Set(['Active', 'captured', 'paid', 'covered', 'Passage confirmed', 'online', 'active', 'Succeeded', 'Resolved', 'ACKed', 'consumed', 'published', 'approved', 'Sent', 'Done', 'done', 'applied', 'complete', 'Imported', 'valid', 'Ready', 'free', 'resolved', 'ok', 'trusted', 'reset', 'opened', 'Pass']);
const BAD = new Set(['declined', 'Failed', 'failed', 'revoked', 'Rejected', 'rejected', 'Critical', 'disabled', 'offline', 'Quarantined', 'expired', 'down', 'out', 'conflict', 'Expired', 'inactive', 'rolled back', 'missing', 'critical', 'unreachable', 'untrusted', 'Fail']);
const INFO = new Set(['pending', 'unknown', 'reserved', 'Requested', 'Pending', 'provisional', 'Issued', 'review', 'In review', 'Open', 'submitted', 'due', 'additional', 'suspended', 'onboarding', 'High', 'new', 'Acknowledged', 'Unknown', 'draining', 'invited', 'authorized', 'Queued', 'Sending', 'degraded', 'updating', 'draft', 'Exception', 'Provisional', 'Waiting for a safe moment', 'rolling out', 'paused']);
export const LABEL = { captured: 'Paid', provisional: 'Provisional', unknown: 'Confirming', pending: 'In progress', declined: 'Declined', cancelled: 'Cancelled', none: 'Not authorized', paid: 'Paid', reserved: 'At the gate', consumed: 'Used', review: 'Under review', due: 'Amount due', additional: 'Extra due', free: 'Free period', covered: 'Covered', ok: 'OK', out: 'Out of paper', draining: 'Exit only', drained: 'Closed' };
export function Badge({ family, value, children }) {
  const { t } = useT();
  const tone = GOOD.has(value) ? 'available' : BAD.has(value) ? 'full' : INFO.has(value) ? 'reserved' : 'neutral';
  const label = family !== 'payment' && value === 'pending' ? 'Pending' : LABEL[value] || String(value ?? '–').replace(/^./, (c) => c.toUpperCase());
  return <StatusChip status={tone} className={family ? 'badge' : ''}>{family && <Icon name={FAMILY[family]} size={14} />}{children ?? t(label)}</StatusChip>;
}
/** Parking, payment and exit are separate, so each is named as well as shown. */
export function States({ rows }) { return <dl className="states">{rows.filter(Boolean).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>; }
export function Skeleton({ label }) { const { t } = useT(); return <div className="stack skeleton" role="status"><span className="sr">{label || t('Loading')}</span><div className="skel skel-sm" /><div className="skel skel-lg" /><div className="skel" /></div>; }
/** False for a moment after `key` changes, while the page loads. */
export function useLoaded(key, ms = 180) { const [k, set] = useState(null); useEffect(() => { const i = setTimeout(() => set(key), ms); return () => clearTimeout(i); }, [key, ms]); return k === key; }
export function Banner({ tone = 'info', title, children, action, icon, live }) {
  return (
    <div className={'banner banner-' + tone} role={live ? (tone === 'stop' ? 'alert' : 'status') : undefined}>
      <Icon name={icon || { info: 'info', go: 'ok', stop: 'alert' }[tone]} />
      <div className="banner-body">{title && <strong>{title}</strong>}{children && <div>{children}</div>}</div>{action}
    </div>
  );
}
export function ErrorNote({ error }) { const { t } = useT(); return error ? <Banner tone="stop" live>{t(error.message)}</Banner> : null; }
export function Empty({ icon = 'search', title, children, action }) {
  return <div className="empty"><Icon name={icon} size={28} /><strong>{title}</strong>{children && <p>{children}</p>}{action}</div>;
}
export function KV({ rows }) {
  return <dl className="kv">{rows.filter(Boolean).map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v ?? '–'}</dd></div>)}</dl>;
}
/** Clears a shared public screen after 30 s without a touch, with 20 s to ask for more time. */
export function useScreenReset(on, onReset, key) {
  const last = useRef(0), end = useRef(onReset), [left, setLeft] = useState(0); end.current = onReset;
  useEffect(() => {
    last.current = Date.now(); setLeft(0); if (!on) return undefined;
    const touch = () => { last.current = Date.now(); setLeft(0); };
    window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    const i = setInterval(() => { const x = (Date.now() - last.current) / 1000; if (x > 50) { setLeft(0); end.current(); } else if (x > 30) setLeft(Math.ceil(50 - x)); }, 1000);
    return () => { clearInterval(i); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, [on, key]);
  return { left: on ? left : 0, more: () => { last.current = Date.now(); setLeft(0); } };
}
export function MoreTime({ reset }) {
  const { t } = useT();
  return reset.left > 0 ? <Dialog title={t('Do you need more time?')}><div className="stack"><p>{t('This screen will clear soon.')} <span aria-hidden="true">{reset.left}</span></p><Button variant="primary" className="btn-xl" data-autofocus onClick={reset.more}>{t('I need more time')}</Button></div></Dialog> : null;
}

/** Test-only controls. Always labelled, so they are never mistaken for product UI. */
export function Demo({ title = 'Demo controls', children }) { const { t } = useT(); return <div className="demo"><span className="demo-tag">{t(title)}</span><div className="demo-body">{children}</div></div>; }
export function Copy({ text }) {
  const { t } = useT(); const [done, set] = useState(false);
  return <button type="button" className="copy" aria-label={t('Copy {x}', { x: text })} onClick={() => { navigator.clipboard?.writeText(text).catch(() => {}); set(true); setTimeout(() => set(false), 1500); }}><span>{text}</span><Icon name={done ? 'check' : 'copy'} size={14} /></button>;
}
export function QR({ value, size = 200, label }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, 'M'); q.addData(value); q.make(); const c = q.getModuleCount(); let path = '';
    for (let r = 0; r < c; r++) for (let k = 0; k < c; k++) if (q.isDark(r, k)) path += `M${k} ${r}h1v1h-1z`;
    return { d: path, n: c };
  }, [value]);
  return <svg className="qr" role="img" aria-label={label || 'QR code'} width={size} height={size} viewBox={`-3 -3 ${n + 6} ${n + 6}`} shapeRendering="crispEdges"><rect x="-3" y="-3" width={n + 6} height={n + 6} className="qr-bg" /><path d={d} className="qr-fg" /></svg>;
}
/** The barrier from the MediGate mark. It moves only after a gate command is acknowledged. */
export function Gate({ state = 'closed', label }) {
  return (
    <svg className={'gate gate-' + state} viewBox="0 0 320 200" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <rect className="gate-ground" x="0" y="190" width="320" height="4" rx="2" />
      <rect className="gate-post" x="24" y="104" width="36" height="88" rx="8" /><circle className="gate-light" cx="42" cy="168" r="7" />
      <g className="gate-arm"><rect className="arm-bg" x="34" y="112" width="262" height="16" rx="8" />{[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} className="arm-stripe" x={76 + i * 30} y="113" width="15" height="14" />)}</g>
      <circle className="gate-hub" cx="42" cy="120" r="9" />
    </svg>
  );
}
/** The parking ticket from the MediGate mark, with a scan line when it's waiting for a scan. */
export function TicketArt({ scan }) {
  return (
    <svg className={'ticket-art' + (scan ? ' scan' : '')} viewBox="0 0 220 200" aria-hidden="true">
      <g transform="rotate(-8 110 100)"><path className="tk-body" d="M50 24h120a12 12 0 0 1 12 12v42a22 22 0 0 0 0 44v42a12 12 0 0 1-12 12H50a12 12 0 0 1-12-12v-42a22 22 0 0 0 0-44V36a12 12 0 0 1 12-12z" />
        <rect className="tk-panel" x="76" y="44" width="68" height="68" rx="10" /><path className="tk-p" d="M100 98V58h14a12.5 12.5 0 0 1 0 25h-14" /><path className="tk-line" d="M76 132h68M76 150h44" /></g>
      {scan && <path className="tk-scan" d="M8 100h204" />}
    </svg>
  );
}
export function Logo({ width = 220 }) { return <img className="logo" src={logoUrl} width={width} alt="MediGate Technologies Inc. Smart Parking. Better Care." />; }

/* ---------- forms ---------- */
function Wrap({ label, hint, error, children }) {
  const id = useId(), hid = id + 'h';
  return (
    <div className={'mg-field' + (error ? ' mg-field-error' : '')}><label className="mg-label" htmlFor={id}>{label}</label>
      {React.cloneElement(children, { id, 'aria-invalid': error ? true : undefined, 'aria-describedby': hint || error ? hid : undefined })}
      {(hint || error) && <div id={hid} className="mg-hint" role={error ? 'alert' : undefined}>{error || hint}</div>}</div>
  );
}
export function Select({ label, hint, error, value, onChange, options, placeholder }) {
  return <Wrap label={label} hint={hint} error={error}><select className="mg-input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>{placeholder !== undefined && <option value="">{placeholder}</option>}{options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{l}</option>; })}</select></Wrap>;
}
export function TextArea({ label, hint, error, value, onChange, rows = 3 }) {
  return <Wrap label={label} hint={hint} error={error}><textarea className="mg-input mg-textarea" rows={rows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></Wrap>;
}
export function Check({ label, checked, onChange, error }) {
  return <label className={'check' + (error ? ' check-error' : '')}><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}{error && <em role="alert">{error}</em>}</span></label>;
}
export function CheckList({ legend, options, value = [], onChange, error }) {
  return <fieldset className="checklist"><legend className="mg-label">{legend}</legend>{options.map(([v, l]) => <Check key={v} label={l} checked={value.includes(v)} onChange={(c) => onChange(c ? [...value, v] : value.filter((y) => y !== v))} />)}{error && <div className="mg-hint error-text" role="alert">{error}</div>}</fieldset>;
}
export function Tabs({ tabs, value, onChange, label }) {
  const ref = useRef(null);
  const key = (e) => {
    const i = tabs.findIndex((x) => x[0] === value), n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
    if (n === null) return; e.preventDefault(); const k = (n + tabs.length) % tabs.length; onChange(tabs[k][0]); ref.current.children[k].focus();
  };
  return <div className="tabs" role="tablist" aria-label={label} ref={ref} onKeyDown={key}>{tabs.map(([v, l, n]) => <button type="button" key={v} role="tab" aria-selected={v === value} tabIndex={v === value ? 0 : -1} className="tab" onClick={() => onChange(v)}>{l}{n ? <span className="count">{n}</span> : null}</button>)}</div>;
}
export function Field({ def: d, value, onChange, error }) {
  const { t } = useT(); const label = t(d.label), hint = d.hint && t(d.hint);
  const opts = d.options?.map((o) => (Array.isArray(o) ? [o[0], t(o[1])] : [o, t(o)]));
  if (d.type === 'select') return <Select label={label} options={opts} value={value} onChange={onChange} placeholder={d.placeholder} hint={hint} error={error} />;
  if (d.type === 'area') return <TextArea label={label} value={value} onChange={onChange} hint={hint} error={error} />;
  if (d.type === 'check') return <Check label={label} checked={value} onChange={onChange} error={error} />;
  if (d.type === 'multi') return <CheckList legend={label} options={opts} value={value} onChange={onChange} error={error} />;
  return <TextField label={label} value={value ?? ''} type={d.type || 'text'} placeholder={d.placeholder} hint={hint} error={error} autoComplete="off" inputMode={d.inputMode} onChange={(e) => onChange(e.target.value)} />;
}

/* ---------- dialog: stays inside its own app, so Flow Lab panes don't block each other ---------- */
export function Dialog({ title, onClose, children, wide }) {
  const root = useContext(FrameCtx), ref = useRef(null), id = useId(), { t } = useT();
  useEffect(() => {
    const prev = document.activeElement, el = ref.current; (el?.querySelector('[data-autofocus]') || el)?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, [root]);
  const key = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); }
    if (e.key !== 'Tab') return;
    const f = [...ref.current.querySelectorAll('button:not(:disabled),input:not(:disabled),select,textarea,a[href]')]; if (!f.length) return;
    const a = document.activeElement;
    if (e.shiftKey && (a === f[0] || a === ref.current)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  if (!root) return null;
  return createPortal(
    <div className="scrim" onKeyDown={key}><div ref={ref} className={'dialog' + (wide ? ' dialog-wide' : '')} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1}>
      <header className="dialog-head"><h2 id={id}>{title}</h2>{onClose && <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Close')}><Icon name="x" /></button>}</header>{children}
    </div></div>, root);
}
/**
 * Every sensitive action uses this sheet: what changes, its effect, a required reason,
 * reauthentication when needed, then the exact result and its audit reference.
 * The request ID stays the same on a retry, so a retry can't act twice.
 */
export const CATEGORIES = ['Visitor request', 'Equipment problem', 'Incorrect record', 'Safety or security', 'Hospital policy', 'Other'];
export function ActionSheet({ title, changes = [], note, fields = [], initial = {}, reason = true, categories = CATEGORIES, block, refresh, reauth, danger, submitLabel = 'Confirm', run, onClose, success = 'Done', result }) {
  const { t } = useT(); const [v, set] = useState({ reason: '', ...initial }), [err, setErr] = useState(null), [done, setDone] = useState(null), [rqid, setRqid] = useState(newRequestId), [reloaded, setReloaded] = useState(false);
  const ch = typeof changes === 'function' ? changes(v) : changes, defs = typeof fields === 'function' ? fields(v) : fields, stop = block?.(v);
  const submit = (e) => {
    e.preventDefault(); e.stopPropagation(); if (stop) return;
    if (reason && !v.reasonType) { setErr({ message: 'Choose a reason type.', data: { field: 'reasonType' } }); return; }
    if (reason && v.reason.trim().length < 10) { setErr({ message: 'Enter a reason of at least 10 characters.', data: { field: 'reason' } }); return; }
    if (reauth && (v.password !== 'demo' || v.code !== '123456')) { setErr({ message: 'Your password or code isn’t right.' }); return; }
    const { password, code, reasonType, ...rest } = v; if (reason) rest.reason = `${reasonType}: ${v.reason.trim()}`; const r = run({ ...rest, reauth: reauth ? true : undefined, requestId: rqid });
    if (r.ok) { setErr(null); setDone(r); } else setErr(r);
  };
  if (done) {
    return <Dialog key="done" title={t(title)} onClose={onClose}><div className="stack"><Banner tone="go" live title={t(typeof success === 'function' ? success(done.data) : success)} />{result?.(done.data)}
      {done.data?.corr && <p className="muted">{t('Recorded in the audit log.')} <Copy text={done.data.corr} /></p>}
      <div className="actions"><Button variant="primary" data-autofocus onClick={onClose}>{t('Done')}</Button></div></div></Dialog>;
  }
  // Someone else changed the record: show the new values, keep what was typed, and ask for a fresh confirmation.
  const reload = () => { set({ ...v, ...refresh() }); setErr(null); setRqid(newRequestId()); setReloaded(true); };
  const fe = err?.data?.field, known = ['reason', 'reasonType'].includes(fe) ? reason : defs.some((d) => d.name === fe);
  return (
    <Dialog title={t(title)} onClose={onClose}><Form className="stack" onSubmit={submit} noValidate>
      {ch.length > 0 && <div className="changes">{ch.map(([l, a, b], i) => <div key={i} className="change"><span>{t(l)}</span>{b !== undefined ? <span className="change-vals"><del>{a ?? '–'}</del><Icon name="right" size={14} /><ins>{b}</ins></span> : <strong>{a}</strong>}</div>)}</div>}
      {reloaded && !err && <Banner live title={t('This record was updated')}>{t('Check the new values above, then confirm again.')}</Banner>}
      {stop && <Banner tone="stop" live title={t(stop.title)} action={stop.action}>{t(stop.text)}</Banner>}
      {note && !stop && <Banner tone="info">{t(note)}</Banner>}
      {defs.map((d) => <Field key={d.name} def={d} value={v[d.name]} onChange={(x) => set({ ...v, [d.name]: x })} error={fe === d.name ? t(err.message) : null} />)}
      {reason && !stop && <Select label={t('Reason type')} placeholder={t('Choose')} options={categories.map((c) => [c, t(c)])} value={v.reasonType} onChange={(x) => set({ ...v, reasonType: x })} error={fe === 'reasonType' ? t(err.message) : null} />}
      {reason && !stop && <TextArea label={t('Reason')} hint={t('At least 10 characters. Saved in the audit log.')} value={v.reason} onChange={(x) => set({ ...v, reason: x })} error={fe === 'reason' ? t(err.message) : null} />}
      {reauth && <fieldset className="reauth"><legend className="mg-label">{t('Confirm it’s you')}</legend><div className="grid-2"><TextField label={t('Password')} type="password" value={v.password || ''} onChange={(e) => set({ ...v, password: e.target.value })} hint={t('Demo password: demo')} /><TextField label={t('6-digit code')} inputMode="numeric" value={v.code || ''} onChange={(e) => set({ ...v, code: e.target.value })} hint={t('Demo code: 123456')} /></div></fieldset>}
      {err && !known && (err.code === 'CONFLICT' ? <Banner tone="stop" live action={<Button size="sm" onClick={refresh ? reload : onClose}>{t('Reload and review')}</Button>}>{t(err.message)}</Banner> : <ErrorNote error={err} />)}
      <div className="actions"><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" disabled={!!stop} variant={danger ? 'danger' : 'primary'}>{t(submitLabel)}</Button></div>
    </Form></Dialog>
  );
}

/* ---------- portal pieces ---------- */
export function Page({ title, sub, actions, children }) {
  const ref = useRef(null), nav = useContext(NavCtx);
  useEffect(() => { if (nav?.current.want) { nav.current.want = false; ref.current?.focus({ preventScroll: true }); } }, []);
  return <div className="page"><header className="page-head"><div><h1 ref={ref} tabIndex={-1}>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>{actions && <div className="actions">{actions}</div>}</header>{children}</div>;
}
export function Section({ title, action, children }) {
  return <section className="section">{(title || action) && <div className="section-head"><h2>{title}</h2>{action}</div>}{children}</section>;
}
export function Table({ cols, rows, onRow, empty, label, pageSize = 20 }) {
  const { t } = useT(); const [pg, setPg] = useState(0); const pages = Math.max(1, Math.ceil(rows.length / pageSize)), p = Math.min(pg, pages - 1);
  if (!rows.length) return empty || <Empty title={t('Nothing here yet')} />;
  return (
    <><div className="table-wrap"><table className="table" aria-label={label}>
      <thead><tr>{cols.map((c) => <th key={c[0]} scope="col" className={c[2] || ''}>{t(c[0])}</th>)}</tr></thead>
      <tbody>{rows.slice(p * pageSize, (p + 1) * pageSize).map((r, i) => <tr key={r.id || r.ref || i}>{cols.map((c, j) => <td key={j} data-label={t(c[0])} className={c[2] || ''}>{j === 0 && onRow ? <button type="button" className="row-link" onClick={() => onRow(r)}>{c[1](r)}</button> : c[1](r)}</td>)}</tr>)}</tbody>
    </table></div>
    {pages > 1 && <nav className="pager" aria-label={t('Pages')}><Button size="sm" disabled={p === 0} onClick={() => setPg(p - 1)}>{t('Previous')}</Button><span>{t('Page {a} of {b}', { a: p + 1, b: pages })}</span><Button size="sm" disabled={p >= pages - 1} onClick={() => setPg(p + 1)}>{t('Next')}</Button></nav>}</>
  );
}
export function Timeline({ items }) {
  const { when, t, money } = useT();
  const val = (e, x) => (e.money ? money(x) : typeof x === 'number' && x > 1e11 ? when(x) : String(x ?? t('Empty')));
  return <ol className="timeline">{items.map((e, i) => <li key={i}><time>{when(e.at)}</time><div><strong>{t(e.text)}</strong>{e.before !== undefined && <div className="muted">{t('From {a} to {b}', { a: val(e, e.before), b: val(e, e.after) })}</div>}{e.amount != null && <div>{money(e.amount)}</div>}{e.reason && <div className="muted">{e.reason}</div>}<div className="caption">{[e.by && t(e.by), e.device, e.offline && t('Recorded offline')].filter(Boolean).join(', ')}</div></div></li>)}</ol>;
}
/** A permitted action that is blocked right now: disabled, with the reason shown. */
export function Guard({ why, children }) {
  const { t } = useT(); const id = useId();
  return why ? <span className="blocked">{React.cloneElement(children, { disabled: true, 'aria-describedby': id })}<span id={id} className="caption">{t(why)}</span></span> : children;
}
/** Demo sign-in shared by both portals: person and password, then the code when the role needs MFA. */
export function Login({ title, people, roles, lockedOut, onLogin, initialId }) {
  const { t } = useT(); const [sel, setSel] = useState(initialId || people[0].id), [pw, setPw] = useState(''), [step, setStep] = useState('login'), [code, setCode] = useState(''), [err, setErr] = useState(null), [fails, setFails] = useState(0);
  const u = people.find((p) => p.id === sel) || people[0];
  // Demo only: skips the password and code, but still refuses anyone who can't sign in.
  const skip = () => { const out = lockedOut?.(u); if (out) setErr(out); else if (u.status !== 'active' || u.locked) setErr('This person can’t sign in.'); else onLogin(u.id); };
  const submit = (e) => {
    e.preventDefault();
    if (step === 'mfa') { if (code === '123456') onLogin(u.id); else setErr('That code isn’t right. Try the newest one.'); return; }
    if (fails >= 5) { setErr('Too many attempts. Try again in 10 minutes, or reset your password.'); return; }
    const out = lockedOut?.(u); if (out) { setErr(out); return; }
    if (pw !== 'demo' || u.status !== 'active' || u.locked) { setFails(fails + 1); setErr('Email or password incorrect.'); return; }
    setErr(null); if (u.roles.every((r) => ['OP', 'SO'].includes(r))) onLogin(u.id); else setStep('mfa');
  };
  return (
    <div className="login"><div className="login-top"><LangToggle /></div><main className="login-card"><Logo />
      <h1>{t(step === 'mfa' ? 'Enter your code' : step === 'reset' ? 'Reset your password' : title)}</h1>
      {step === 'reset' ? <div className="stack"><Banner tone="info" live>{t('If an account exists, we sent a reset link. It works once and signs you out everywhere else.')}</Banner><Button onClick={() => setStep('login')}>{t('Back to sign in')}</Button></div>
        : <Form className="stack" onSubmit={submit} noValidate>
          {step === 'login' ? <>
            <Select label={t('Person')} value={u.id} onChange={(x) => { setSel(x); setErr(null); setFails(0); }} options={people.map((p) => [p.id, `${p.name}, ${p.roles.map((r) => t(roles[r])).join(' + ')}${p.status !== 'active' ? ` (${t(p.status)})` : ''}`])} hint={t('Demo: choose who to sign in as.')} />
            <TextField label={t('Password')} type="password" value={pw} onChange={(e) => setPw(e.target.value)} hint={t('Demo password: demo')} />
          </> : <><p className="muted">{t('Open your authenticator app and enter the 6-digit code.')}</p><TextField label={t('6-digit code')} inputMode="numeric" autoFocus value={code} onChange={(e) => setCode(e.target.value)} hint={t('Demo code: 123456')} /></>}
          {err && <Banner tone="stop" live>{t(err)}</Banner>}
          <Button type="submit" variant="primary" className="btn-lg">{t(step === 'mfa' ? 'Continue' : 'Sign in')}</Button>
          {step === 'login' ? <Button variant="quiet" onClick={() => { setErr(null); setStep('reset'); }}>{t('Forgot your password?')}</Button> : <Button variant="quiet" onClick={() => { setStep('login'); setErr(null); }}>{t('Back to sign in')}</Button>}
          {step === 'login' && <Demo title="Demo"><Button className="btn-block" onClick={skip}>{t('Sign in without typing')}</Button></Demo>}
        </Form>}
    </main></div>
  );
}
/** Warns a minute before idle sign-out, with a way to stay. Uses real time, not the demo clock. */
export function useIdle(minutes, onEnd, on) {
  const last = useRef(Date.now()), end = useRef(onEnd), warnRef = useRef(false), [warn, setWarn] = useState(false);
  end.current = onEnd; warnRef.current = warn;
  useEffect(() => {
    if (!on) return undefined;
    last.current = Date.now(); setWarn(false);
    const touch = () => { if (!warnRef.current) last.current = Date.now(); };
    window.addEventListener('pointerdown', touch); window.addEventListener('keydown', touch);
    const i = setInterval(() => { const idle = Date.now() - last.current; if (idle > minutes * 60000) { setWarn(false); end.current(); } else if (idle > (minutes - 1) * 60000) setWarn(true); }, 1000);
    return () => { clearInterval(i); window.removeEventListener('pointerdown', touch); window.removeEventListener('keydown', touch); };
  }, [on, minutes]);
  return { warn: on && warn, stay: () => { last.current = Date.now(); setWarn(false); } };
}
export function IdleDialog({ idle, onLeave }) {
  const { t } = useT();
  return idle.warn ? <Dialog title={t('Are you still there?')}><div className="stack"><p>{t('You’ll be signed out in less than a minute.')}</p><div className="actions"><Button onClick={onLeave}>{t('Sign out')}</Button><Button variant="primary" data-autofocus onClick={idle.stay}>{t('Stay signed in')}</Button></div></div></Dialog> : null;
}
/** Shared portal shell: navy header, side navigation, main region. */
export function Shell({ product, scopeName, nav, route, pageKey, overlay, go, user, roles, onSignOut, banners, extra, children }) {
  const { t } = useT(); const [open, setOpen] = useState(false); const cur = route.split('/')[0], loaded = useLoaded(pageKey);
  // After this portal changes page, its new heading takes focus. The first page it opens on never does.
  const navRef = useRef({ key: pageKey, want: false }); if (navRef.current.key !== pageKey) navRef.current = { key: pageKey, want: true };
  return (
    <div className="shell">
      <header className="topbar"><button type="button" className="icon-btn on-navy nav-toggle" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={t('Menu')}><Icon name="menu" /></button>
        <div className="brand"><strong>MediGate</strong><span>{scopeName || product}</span></div><div className="topbar-right">{extra}<LangToggle onNavy />
          <span className="who"><strong>{user.name}</strong><span>{user.roles.map((r) => t(roles[r])).join(' + ')}</span></span>
          <button type="button" className="icon-btn on-navy" onClick={onSignOut} aria-label={t('Sign out')}><Icon name="logout" /></button></div></header>
      <nav className={'sidenav' + (open ? ' open' : '')} aria-label={t('Main')}>{nav.map((g, i) => <div key={i} className="nav-group">{g.title && <span className="nav-title">{t(g.title)}</span>}{g.items.map(([id, label, icon, n]) => <button type="button" key={id} className="nav-item" aria-current={cur === id ? 'page' : undefined} onClick={() => { go(id); setOpen(false); }}><Icon name={icon} size={18} /><span>{t(label)}</span>{n ? <span className="count">{n}</span> : null}</button>)}</div>)}</nav>
      <main className="main" aria-busy={!loaded}>{banners}{loaded ? <NavCtx.Provider value={navRef}>{children}</NavCtx.Provider> : <Skeleton />}</main>{overlay}
    </div>
  );
}
