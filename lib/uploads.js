'use strict';
// User uploads: files, images and whole folders. Stored on disk under DATA_DIR/uploads/<userId>/<fileId> (the stored name
// never contains anything the user typed). Text is extracted so SamAI can answer questions about it.
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const MAX_FILE = 5 * 1024 * 1024, MAX_TOTAL = 100 * 1024 * 1024, MAX_COUNT = 500, MAX_TEXT = 400000;
const TEXT_EXT = new Set('txt md markdown csv tsv json jsonl xml html htm css js mjs ts tsx jsx py java c cc cpp h hpp cs go rs rb php sh bat ps1 sql yaml yml toml ini cfg conf log tex rtf srt vtt env'.split(' '));

const cleanName = n => String(n || 'file').replace(/[\u0000-\u001f\u007f<>:"|?*\\/]/g, '_').replace(/^\.+/, '').trim().slice(0, 120) || 'file';
const cleanPath = p => String(p || '').split('/').filter(s => s && !/^\.+$/.test(s.trim())).map(s => cleanName(s)).slice(0, 12).join('/').slice(0, 240);

function sniffImage(b) {
  if (b.length > 12 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 6 && /^GIF8[79]a/.test(b.toString('latin1', 0, 6))) return 'image/gif';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
const xmlText = x => x.replace(/<\/(?:w:p|a:p|row|si)>/g, '\n').replace(/<\/(?:w:tab|w:br)\s*>|<w:tab\/>|<w:br\/>/g, ' ').replace(/<[^>]+>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** Minimal ZIP reader (central directory + raw deflate) for docx/pptx/xlsx. */
function zipEntries(buf) {
  let e = buf.length - 22; while (e >= Math.max(0, buf.length - 65557) && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return null;
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    out[buf.toString('utf8', p + 46, p + 46 + nl)] = { method, csize, lo }; p += 46 + nl + xl + cl;
  }
  return out;
}
function zipRead(buf, ent) {
  const nl = buf.readUInt16LE(ent.lo + 26), xl = buf.readUInt16LE(ent.lo + 28), s = ent.lo + 30 + nl + xl;
  const raw = buf.subarray(s, s + ent.csize);
  const out = ent.method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 30e6 }) : raw;
  return out.toString('utf8');
}
function officeText(buf, ext) {
  const z = zipEntries(buf); if (!z) return '';
  const names = Object.keys(z);
  if (ext === 'docx') return z['word/document.xml'] ? xmlText(zipRead(buf, z['word/document.xml'])) : '';
  if (ext === 'pptx') return names.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/))).map((n, i) => `Slide ${i + 1}: ` + xmlText(zipRead(buf, z[n]))).join('\n\n');
  if (ext === 'xlsx') return z['xl/sharedStrings.xml'] ? xmlText(zipRead(buf, z['xl/sharedStrings.xml'])) : '';
  return '';
}
/** Best-effort PDF text (text-based PDFs only; scanned or font-encoded PDFs give nothing). */
function pdfText(buf) {
  const s = buf.toString('latin1'); const out = []; let from = 0;
  while (out.length < 4000) {
    const a = s.indexOf('stream', from); if (a < 0) break; const b = s.indexOf('endstream', a); if (b < 0) break; from = b + 9;
    let data = Buffer.from(s.slice(a + 6 + (s[a + 6] === '\r' ? 2 : 1), b), 'latin1'), txt;
    try { txt = zlib.inflateSync(data, { maxOutputLength: 8e6 }).toString('latin1'); } catch { txt = data.toString('latin1'); }
    if (!/\b(?:Tj|TJ)\b/.test(txt)) continue;
    const un = t => t.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '', t: ' ', b: '', f: '' }[c] ?? c)).replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
    for (const m of txt.matchAll(/\[((?:\\.|[^\]])*)\]\s*TJ|\(((?:\\.|[^)\\])*)\)\s*Tj|\bT\*|\bET\b/g)) {
      if (m[1] !== undefined) out.push([...m[1].matchAll(/\(((?:\\.|[^)\\])*)\)|(-?\d+(?:\.\d+)?)/g)].map(x => x[1] !== undefined ? un(x[1]) : (+x[2] < -200 ? ' ' : '')).join(''));
      else if (m[2] !== undefined) out.push(un(m[2])); else out.push('\n');
    }
  }
  return out.join('').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function extract(name, buf) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  try {
    if (['docx', 'pptx', 'xlsx'].includes(ext)) return officeText(buf, ext);
    if (ext === 'pdf' || buf.toString('latin1', 0, 5) === '%PDF-') return pdfText(buf);
    if (TEXT_EXT.has(ext) || !buf.subarray(0, 8000).includes(0)) {
      const t = buf.toString('utf8'); if (t.includes('�') && !TEXT_EXT.has(ext)) return '';
      return ext === 'html' || ext === 'htm' ? xmlText(t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')) : t;
    }
  } catch { /* unreadable file: stored, no text */ }
  return '';
}
const dirOf = (root, uid) => path.join(root, 'uploads', String(uid).replace(/[^\w-]/g, ''));

function save(root, uid, list, { name, path: rel, buf }) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw Object.assign(new Error('That file is empty'), { code: 400 });
  if (buf.length > MAX_FILE) throw Object.assign(new Error(`${cleanName(name)} is larger than ${MAX_FILE / 1048576} MB`), { code: 413 });
  if (list.length >= MAX_COUNT) throw Object.assign(new Error(`You can keep up to ${MAX_COUNT} files. Delete some first.`), { code: 413 });
  if (list.reduce((a, f) => a + f.size, 0) + buf.length > MAX_TOTAL) throw Object.assign(new Error('Your upload space (100 MB) is full. Delete some files first.'), { code: 413 });
  const nm = cleanName(name), mime = sniffImage(buf);
  const meta = { id: require('crypto').randomBytes(9).toString('hex'), name: nm, path: cleanPath(rel) || nm, size: buf.length, created: Date.now(), kind: mime ? 'image' : 'file', mime: mime || undefined };
  if (!mime) { const t = extract(nm, buf).slice(0, MAX_TEXT); if (t.trim().length > 20) { meta.kind = 'doc'; meta.text = t; meta.chars = t.length; } }
  const d = dirOf(root, uid); fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, meta.id), buf, { mode: 0o600 });
  return meta;
}
const read = (root, uid, id) => fs.readFileSync(path.join(dirOf(root, uid), String(id).replace(/[^\w]/g, '')));
const remove = (root, uid, id) => { try { fs.unlinkSync(path.join(dirOf(root, uid), String(id).replace(/[^\w]/g, ''))); } catch { /* already gone */ } };
const removeAll = (root, uid) => { try { fs.rmSync(dirOf(root, uid), { recursive: true, force: true }); } catch { /* none */ } };
module.exports = { save, read, remove, removeAll, extract, sniffImage, cleanPath, cleanName, MAX_FILE, MAX_TOTAL, MAX_COUNT };
