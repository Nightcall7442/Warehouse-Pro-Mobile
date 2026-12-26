/** Разбор и сборка TrueType ровно настолько, чтобы дописать в шрифт несколько букв (uzbek-letters.mjs). */
import fs from "node:fs";

export function read(file) {
  const b = fs.readFileSync(file), n = b.readUInt16BE(4), tables = new Map();
  for (let i = 0; i < n; i++) { const o = 12 + i * 16; tables.set(b.toString("latin1", o, o + 4), b.subarray(b.readUInt32BE(o + 8), b.readUInt32BE(o + 8) + b.readUInt32BE(o + 12))); }
  const head = tables.get("head"), maxp = tables.get("maxp"), hhea = tables.get("hhea"), hmtx = tables.get("hmtx"), loca = tables.get("loca");
  const count = maxp.readUInt16BE(4), long = head.readInt16BE(50) === 1, metrics = hhea.readUInt16BE(34);
  const at = i => (long ? loca.readUInt32BE(i * 4) : loca.readUInt16BE(i * 2) * 2);
  const font = { file, sfnt: b.readUInt32BE(0), tables, upm: head.readUInt16BE(18), count, metrics };
  font.raw = i => tables.get("glyf").subarray(at(i), at(i + 1));
  font.advance = i => hmtx.readUInt16BE(Math.min(i, metrics - 1) * 4);
  font.bearing = i => (i < metrics ? hmtx.readInt16BE(i * 4 + 2) : hmtx.readInt16BE(metrics * 4 + (i - metrics) * 2));
  font.map = cmap(tables.get("cmap"));
  font.outline = i => outline(font, i);
  return font;
}

function cmap(t) {
  const map = new Map(), n = t.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const o = t.readUInt32BE(4 + i * 8 + 4), fmt = t.readUInt16BE(o);
    if (fmt === 4) {
      const sc = t.readUInt16BE(o + 6) / 2;
      for (let s = 0; s < sc; s++) {
        const end = t.readUInt16BE(o + 14 + s * 2), start = t.readUInt16BE(o + 16 + sc * 2 + s * 2), delta = t.readInt16BE(o + 16 + sc * 4 + s * 2), ro = t.readUInt16BE(o + 16 + sc * 6 + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g = ro ? t.readUInt16BE(o + 16 + sc * 6 + s * 2 + ro + (c - start) * 2) : (c + delta) & 0xffff;
          if (ro && g) g = (g + delta) & 0xffff;
          if (g) map.set(c, g);
        }
      }
    }
    if (fmt === 12) { const ng = t.readUInt32BE(o + 12); for (let g = 0; g < ng; g++) { const s = t.readUInt32BE(o + 16 + g * 12), e = t.readUInt32BE(o + 20 + g * 12), f = t.readUInt32BE(o + 24 + g * 12); for (let c = s; c <= e; c++) map.set(c, f + c - s); } }
  }
  return map;
}

/** Контуры буквы: [[{x, y, on}]]; составная раскладывается на части. */
function outline(font, i) {
  const g = font.raw(i); if (!g.length) return [];
  const nc = g.readInt16BE(0);
  if (nc < 0) {
    const out = []; let p = 10, flags;
    do {
      flags = g.readUInt16BE(p); const part = g.readUInt16BE(p + 2); p += 4; let dx, dy;
      if (flags & 1) { dx = g.readInt16BE(p); dy = g.readInt16BE(p + 2); p += 4; } else { dx = g.readInt8(p); dy = g.readInt8(p + 1); p += 2; }
      if (!(flags & 2)) throw new Error("часть привязана к точке");
      let a = 1, bb = 0, c = 0, d = 1; const f = () => { const v = g.readInt16BE(p) / 16384; p += 2; return v; };
      if (flags & 8) a = d = f(); else if (flags & 0x40) { a = f(); d = f(); } else if (flags & 0x80) { a = f(); bb = f(); c = f(); d = f(); }
      out.push(...outline(font, part).map(k => k.map(q => ({ x: Math.round(a * q.x + c * q.y + dx), y: Math.round(bb * q.x + d * q.y + dy), on: q.on }))));
    } while (flags & 0x20);
    return out;
  }
  const ends = Array.from({ length: nc }, (_, k) => g.readUInt16BE(10 + k * 2)), total = nc ? ends[nc - 1] + 1 : 0;
  let p = 10 + nc * 2; p += 2 + g.readUInt16BE(p);
  const flags = []; while (flags.length < total) { const f = g[p++]; flags.push(f); if (f & 8) for (let r = g[p++]; r > 0; r--) flags.push(f); }
  const axis = (short, same) => { let v = 0; return flags.map(f => { if (f & short) { const d = g[p++]; v += f & same ? d : -d; } else if (!(f & same)) { v += g.readInt16BE(p); p += 2; } return v; }); };
  const xs = axis(2, 16), ys = axis(4, 32), pts = flags.map((f, k) => ({ x: xs[k], y: ys[k], on: (f & 1) === 1 }));
  return ends.map((e, k) => pts.slice(k ? ends[k - 1] + 1 : 0, e + 1));
}

/** Простая буква из контуров. Первый признак 0x40 — «контуры внахлёст»: без него на стыке видна светлая нить. */
export function encode(contours) {
  const pts = contours.flat(), xs = pts.map(q => q.x), ys = pts.map(q => q.y);
  const b = Buffer.alloc(10 + contours.length * 2 + 2 + pts.length * 5); let p = 0;
  for (const v of [contours.length, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]) { b.writeInt16BE(v, p); p += 2; }
  let end = -1; for (const c of contours) { end += c.length; b.writeUInt16BE(end, p); p += 2; }
  b.writeUInt16BE(0, p); p += 2;
  pts.forEach((q, i) => { b[p++] = (q.on ? 1 : 0) | (i === 0 ? 0x40 : 0); });
  for (const key of ["x", "y"]) { let was = 0; for (const q of pts) { b.writeInt16BE(q[key] - was, p); p += 2; was = q[key]; } }
  return b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b;
}

const sum = b => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };

/**
 * Сохранить шрифт с новыми буквами.
 *
 * letters — нарисованные: [{ code, contours, advance }]; same — знаки, которым
 * довольно готового рисунка: [код, код того, на кого похож].
 */
export function write(font, { letters, same = [] }, file) {
  const t = new Map(font.tables); t.delete("DSIG");
  const total = font.count + letters.length, glyphs = Array.from({ length: font.count }, (_, i) => font.raw(i)), added = letters.map(l => encode(l.contours));
  const loca = Buffer.alloc((total + 1) * 4), parts = []; let at = 0;
  [...glyphs, ...added].forEach((g, i) => { loca.writeUInt32BE(at, i * 4); const pad = (4 - (g.length % 4)) % 4; parts.push(g, Buffer.alloc(pad)); at += g.length + pad; });
  loca.writeUInt32BE(at, total * 4); t.set("glyf", Buffer.concat(parts)); t.set("loca", loca);
  const hmtx = Buffer.alloc(total * 4);
  for (let i = 0; i < font.count; i++) { hmtx.writeUInt16BE(font.advance(i), i * 4); hmtx.writeInt16BE(font.bearing(i), i * 4 + 2); }
  letters.forEach((l, k) => { hmtx.writeUInt16BE(l.advance, (font.count + k) * 4); hmtx.writeInt16BE(Math.min(...l.contours.flat().map(q => q.x)), (font.count + k) * 4 + 2); });
  t.set("hmtx", hmtx);
  const copy = name => { const c = Buffer.from(t.get(name)); t.set(name, c); return c; };
  const head = copy("head"); head.writeInt16BE(1, 50); head.writeUInt32BE(0, 8);
  const hhea = copy("hhea"); hhea.writeUInt16BE(total, 34);
  const maxp = copy("maxp"); maxp.writeUInt16BE(total, 4);
  maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(6), ...letters.map(l => l.contours.flat().length)), 6); maxp.writeUInt16BE(Math.max(maxp.readUInt16BE(8), ...letters.map(l => l.contours.length)), 8);
  const post = Buffer.from(t.get("post").subarray(0, 32)); post.writeUInt32BE(0x00030000, 0); t.set("post", post);
  const map = new Map(font.map); letters.forEach((l, k) => map.set(l.code, font.count + k)); for (const [code, like] of same) map.set(code, font.map.get(like)); t.set("cmap", cmapOf(map));
  const names = [...t.keys()].sort(), dir = Buffer.alloc(12 + names.length * 16), log = Math.floor(Math.log2(names.length));
  dir.writeUInt32BE(font.sfnt, 0); dir.writeUInt16BE(names.length, 4); dir.writeUInt16BE(16 << log, 6); dir.writeUInt16BE(log, 8); dir.writeUInt16BE((names.length - (1 << log)) * 16, 10);
  const body = []; let off = dir.length, headAt = 0;
  names.forEach((name, i) => { const d = t.get(name), o = 12 + i * 16; if (name === "head") headAt = off; dir.write(name, o, "latin1"); dir.writeUInt32BE(sum(d), o + 4); dir.writeUInt32BE(off, o + 8); dir.writeUInt32BE(d.length, o + 12); const pad = (4 - (d.length % 4)) % 4; body.push(d, Buffer.alloc(pad)); off += d.length + pad; });
  const out = Buffer.concat([dir, ...body]); out.writeUInt32BE((0xb1b0afba - sum(out)) >>> 0, headAt + 8);
  fs.writeFileSync(file, out); return out.length;
}

function cmapOf(map) {
  const codes = [...map.keys()].filter(c => c < 0xffff).sort((a, b) => a - b), segs = [];
  for (const c of codes) { const l = segs.at(-1), d = (map.get(c) - c) & 0xffff; if (l && l.end === c - 1 && l.delta === d) l.end = c; else segs.push({ start: c, end: c, delta: d }); }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const n = segs.length, log = Math.floor(Math.log2(n)), f4 = Buffer.alloc(16 + n * 8);
  f4.writeUInt16BE(4, 0); f4.writeUInt16BE(f4.length, 2); f4.writeUInt16BE(n * 2, 6); f4.writeUInt16BE(2 << log, 8); f4.writeUInt16BE(log, 10); f4.writeUInt16BE(n * 2 - (2 << log), 12);
  segs.forEach((s, i) => { f4.writeUInt16BE(s.end, 14 + i * 2); f4.writeUInt16BE(s.start, 16 + n * 2 + i * 2); f4.writeUInt16BE(s.delta, 16 + n * 4 + i * 2); });
  const all = [...map.keys()].sort((a, b) => a - b), groups = [];
  for (const c of all) { const l = groups.at(-1); if (l && l.end === c - 1 && l.glyph + (c - l.start) === map.get(c)) l.end = c; else groups.push({ start: c, end: c, glyph: map.get(c) }); }
  const f12 = Buffer.alloc(16 + groups.length * 12); f12.writeUInt16BE(12, 0); f12.writeUInt32BE(f12.length, 4); f12.writeUInt32BE(groups.length, 12);
  groups.forEach((g, i) => { f12.writeUInt32BE(g.start, 16 + i * 12); f12.writeUInt32BE(g.end, 20 + i * 12); f12.writeUInt32BE(g.glyph, 24 + i * 12); });
  const recs = [[0, 3, 0], [0, 4, 1], [3, 1, 0], [3, 10, 1]], h = Buffer.alloc(4 + recs.length * 8); h.writeUInt16BE(recs.length, 2);
  recs.forEach(([p, e, w], i) => { h.writeUInt16BE(p, 4 + i * 8); h.writeUInt16BE(e, 6 + i * 8); h.writeUInt32BE(h.length + (w ? f4.length : 0), 8 + i * 8); });
  return Buffer.concat([h, f4, f12]);
}
