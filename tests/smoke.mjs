// Opens every screen as every role and fails on any script error, sideways overflow or unnamed button.
import { chromium } from 'playwright-core';
const url = (f) => new URL('../dist/index.html', import.meta.url).href + f.replace(/^(\w+)\.html(?:#\/)?/, (_, app) => (app === 'index' ? '#/' : `#/${app}/`));
const b = await chromium.launch({ channel: 'chrome' }); let bad = 0, n = 0;
const ROLES = { hospital: ['u_ha', 'u_pm', 'u_fm', 'u_op', 'u_so', 'u_au'], platform: ['p_sa', 'p_mo', 'p_ts', 'p_mf'] };
const ROUTES = {
  hospital: 'home live facility/north alerts sessions session/s_seed4 session/s_seed1 gates longstay congestion payments payment/pay_seed1 refunds disputes recon exceptions conflicts setup products passes permits facilities tariffs tariff/t1 devices device/ngentry1 users requests merchant settings privacy api reports audit profile'.split(' '),
  platform: 'home tenants new tenant/lgh tenant/mrc alerts fleet device/ngexit1 tech retry releases keys reports access audit health people settings profile'.split(' '),
};
async function check(p, label, errs) {
  n++; const r = await p.evaluate(() => ({ over: [...document.querySelectorAll('.app-scroll')].some((e) => e.scrollWidth > e.clientWidth + 1), unnamed: [...document.querySelectorAll('button,a[href]')].filter((e) => e.offsetParent && !e.textContent.trim() && !e.getAttribute('aria-label')).length, empty: document.body.innerText.trim().length < 20 }));
  if (errs.length || r.over || r.unnamed || r.empty) { bad++; console.log('FAIL', label, JSON.stringify(r), errs.splice(0).join(' | ').slice(0, 400)); }
}
for (const width of [1440, 390]) {
  for (const app of ['hospital', 'platform']) for (const u of ROLES[app]) {
    const ctx = await b.newContext({ viewport: { width, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text()) && errs.push(m.text()));
    await p.addInitScript(([a, id]) => sessionStorage.setItem(a === 'hospital' ? 'h-user' : 'p-user', a === 'hospital' ? JSON.stringify({ id, at: Date.now() + 1e6 }) : id), [app, u]);
    await p.goto(url(app + '.html'));
    for (const r of ROUTES[app]) { await p.evaluate((x) => { location.hash = '#/' + x; }, app + '/' + r); await p.waitForTimeout(40); await p.waitForFunction(() => !document.querySelector('[aria-busy=true]')); await p.waitForTimeout(20); await check(p, `${width} ${app} ${u} ${r}`, errs); }
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width, height: 900 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  for (const f of ['index.html', 'visitor.html', 'visitor.html#/find', 'visitor.html#/help', 'visitor.html#/privacy', 'visitor.html#/receipts', 'visitor.html#/passfind', 'desktop.html#/ngentry1', 'desktop.html#/ngexit1', 'desktop.html#/ngkiosk1', 'desktop.html#/ngbooth1', 'desktop.html#/new', 'lab.html#/journey', 'lab.html#/staff', 'lab.html#/approvals', 'lab.html#/hospital', 'lab.html#/checks']) { await p.goto('about:blank'); await p.goto(url(f)); await p.waitForTimeout(150); await check(p, `${width} ${f}`, errs); }
  await ctx.close();
}
await b.close(); console.log(`${n - bad}/${n} screens OK`); process.exit(bad ? 1 : 0);
