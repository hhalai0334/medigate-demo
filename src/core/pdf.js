// Small one-page PDF writer for bilingual receipts. Uses the built-in Helvetica font, so it needs no library.
const WIN = { '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '–': 0x96, '—': 0x97, '•': 0x95, ' ': 0x20, ' ': 0x20, 'œ': 0x9c };
const esc = (t) => [...String(t)].map((c) => {
  const n = WIN[c] ?? c.codePointAt(0);
  if (n > 255) return '?';
  return c === '(' || c === ')' || c === '\\' ? '\\' + c : n > 126 ? '\\' + n.toString(8).padStart(3, '0') : c;
}).join('');
const wrap = (t, max) => { const out = ['']; for (const w of String(t).split(' ')) { if ((out[out.length - 1] + ' ' + w).length > max) out.push(w); else out[out.length - 1] = (out[out.length - 1] + ' ' + w).trim(); } return out; };

/** lines: [text, size, bold, value] with the value printed on the right. An empty line adds space. */
export function pdf(title, lines) {
  let y = 780, body = '';
  for (const [text, size = 11, bold, value] of lines) {
    if (!text) { y -= 12; continue; }
    for (const part of wrap(text, size > 14 ? 48 : 84)) { body += `BT /${bold ? 'F2' : 'F1'} ${size} Tf 56 ${y} Td (${esc(part)}) Tj ET\n`; if (value === undefined) y -= size + 6; }
    if (value !== undefined) { body += `BT /${bold ? 'F2' : 'F1'} ${size} Tf 340 ${y} Td (${esc(value)}) Tj ET\n`; y -= size + 6; }
  }
  const font = (n) => `<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}endstream`, font('Helvetica'), font('Helvetica-Bold'), `<< /Title (${esc(title)}) >>`];
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  return out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${x}\n%%EOF`;
}
export function savePdf(name, title, lines) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([pdf(title, lines)], { type: 'application/pdf' })); a.download = name + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
