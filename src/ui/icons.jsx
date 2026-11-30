import React from 'react';
// One icon set: 24px grid, 2px rounded stroke, as the design system asks.
const P = {
  ticket: 'M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zM10 15V9h2.5a2 2 0 0 1 0 4H10',
  car: 'M5 11l1.6-3.6A2.5 2.5 0 0 1 8.9 6h6.2a2.5 2.5 0 0 1 2.3 1.4L19 11M5 11h14a2 2 0 0 1 2 2v4H3v-4a2 2 0 0 1 2-2zM5 17v2M19 17v2M7 14h.1M17 14h.1',
  card: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M7 15h3',
  phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  help: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5M12 16.6v.1',
  check: 'M5 12.5l4.5 4.5L19 7.5', ok: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM8 12.3l2.7 2.7L16 9.5',
  alert: 'M12 4L2.8 19.5h18.4zM12 10v4M12 17v.1', info: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 11v5M12 8v.1',
  stop: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM6 6l12 12', clock: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 7v5l3 2',
  gate: 'M5 21V9h4v12M3 21h8M9 12h12M13 12v3M17 12v3', off: 'M3 3l18 18M6.5 12.5a8 8 0 0 1 4-2M15 11.5l2 1M3 9a13 13 0 0 1 4-2.6M11 5.1A13 13 0 0 1 21 9M9.8 16a3.5 3.5 0 0 1 4.4 0',
  printer: 'M7 9V4h10v5M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v6H7z',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  users: 'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 14.5a6.5 6.5 0 0 1 3 5.5',
  chart: 'M4 4v16h16M8 16v-4M12 16V8M16 16v-6', receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  refresh: 'M20 11a8 8 0 0 0-14.5-4L3 9.5M3 4v5.5h5.5M4 13a8 8 0 0 0 14.5 4l2.5-2.5M21 20v-5.5h-5.5',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  building: 'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M3 21h18M12 7v5M9.5 9.5h5M10 21v-4h4v4',
  shield: 'M12 3l7.5 3v5.5c0 4.5-3 7.8-7.5 9.5c-4.5-1.7-7.5-5-7.5-9.5V6z', search: 'M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM16 16l4.5 4.5',
  x: 'M6 6l12 12M18 6L6 18', right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10 21h4',
  globe: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM3 12h18M12 3c3.5 3 3.5 15 0 18M12 3c-3.5 3-3.5 15 0 18',
  pass: 'M4 5h16v14H4zM8 10h3M8 14h8M15 9.5v1', scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16',
  logout: 'M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h11M17 8l4 4-4 4', doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  device: 'M4 5h16v11H4zM9 20h6M12 16v4', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', sync: 'M7 7h11l-3-3M17 17H6l3 3',
  plus: 'M12 5v14M5 12h14', pin: 'M12 21s7-6.5 7-11.5a7 7 0 0 0-14 0C5 14.5 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5z',
  coins: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM14.5 9.8c-.4-.9-1.3-1.4-2.5-1.4c-1.5 0-2.5.7-2.5 1.8c0 2.7 5 1.1 5 3.7c0 1.1-1 1.8-2.5 1.8c-1.2 0-2.2-.5-2.6-1.4M12 7v1.4M12 15.6V17',
  key: 'M8 19a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM11 12l9-9M16 7l3 3',
  menu: 'M4 7h16M4 12h16M4 17h16',
};
export function Icon({ name, size = 20, className = '' }) {
  return <svg className={'icon ' + className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name] || P.info} /></svg>;
}
