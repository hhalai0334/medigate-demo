import './ui/fonts.css';
import 'virtual:ds.css';
import './ui/styles.css';
import './ui/ds.js';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Base, Frame, Icon, LangProvider, Logo } from './ui/kit.jsx';
import { VisitorApp } from './apps/visitor.jsx';
import { DesktopApp } from './apps/desktop.jsx';
import { HospitalApp } from './apps/hospital.jsx';
import { PlatformApp } from './apps/platform.jsx';
import { LabApp } from './apps/lab.jsx';

// One site. The first part of the address picks the app, as in #/hospital/refunds. Each app handles the rest.
const APPS = {
  lab: [LabApp, 'Flow Lab', 'ok', 'Test every flow from one screen, or run all the automated checks'],
  visitor: [VisitorApp, 'Visitor web', 'phone', 'Find a ticket, pay, buy a pass and leave'],
  desktop: [DesktopApp, 'Desktop', 'device', 'Entry, exit, pay station, parking office and device setup'],
  hospital: [HospitalApp, 'Hospital Admin', 'building', 'Six hospital roles, each with its own menu'],
  platform: [PlatformApp, 'Super Admin', 'shield', 'Four MediGate roles'],
};
const current = () => window.location.hash.replace(/^#\/?/, '').split('/')[0];

function Start() {
  return (
    <LangProvider lang="en" setLang={() => {}}><Frame className="start-page" lang="en"><main className="start">
      <div className="start-lead"><Logo width={260} /><div><h1>MediGate apps</h1><p className="lede">All the apps share the same demo data. Open two in separate tabs, and a change in one shows up in the other.</p></div></div>
      <nav className="start-list" aria-label="Apps">{Object.entries(APPS).map(([id, [, name, icon, about]]) => <a key={id} href={'#/' + id}><Icon name={icon} size={24} /><span><strong>{name}</strong><span className="muted block">{about}</span></span><Icon name="right" size={18} /></a>)}</nav>
      <p className="muted">This is a demo. The hospitals, people, plates, prices and payments are all made up, and your changes stay in this browser. To sign in, choose a person and press “Sign in without typing”, or use the password “demo” and the code “123456”.</p>
    </main></Frame></LangProvider>
  );
}
function Root() {
  const [id, setId] = useState(current);
  useEffect(() => { const f = () => setId(current()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  const app = APPS[id], App = app?.[0];
  useEffect(() => { document.title = app ? `${app[1]} | MediGate` : 'MediGate apps'; }, [app]);
  if (!App) return <Start />;
  return (
    <div className={'suite' + (id === 'lab' ? '' : ' with-bar')}>
      {id !== 'lab' && <nav className="suite-bar" aria-label="Demo apps"><a href="#/">All apps</a>{Object.entries(APPS).map(([k, [, name]]) => <a key={k} href={'#/' + k} aria-current={k === id ? 'page' : undefined}>{name}</a>)}</nav>}
      <div className="suite-view"><Base name={id} key={id}><App /></Base></div>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<Root />);
