/**
 * cfbParser.js — standalone CFB 27 Road to Glory save parser (Node module).
 * Zero deps beyond Node's zlib. Shared by the CLI and the Electron GUI.
 */
const fs = require('fs');
const zlib = require('zlib');

const HDR = 0x52;
const TABLE_MARKER_BACK = 0x94; // year 26
const SP_FIELD_INDEX = 262;

function readBits(buf, startBit, len) {
  let v = 0;
  for (let i = 0; i < len; i++) { const p = startBit + i; v = (v << 1) | ((buf[p >> 3] >> (7 - (p & 7))) & 1); }
  return v >>> 0;
}
function writeBits(buf, startBit, len, value) {
  for (let i = 0; i < len; i++) {
    const p = startBit + i; const bit = (value >> (len - 1 - i)) & 1; const m = 1 << (7 - (p & 7));
    if (bit) buf[p >> 3] |= m; else buf[p >> 3] &= ~m;
  }
}
function readCString(buf, off) { let s = ''; for (let i = off; i < buf.length && buf[i] !== 0; i++) s += String.fromCharCode(buf[i]); return s; }

function unpack(raw) {
  if (raw.slice(0, 8).toString('latin1') !== 'FBCHUNKS') throw new Error('Not an FBCHUNKS save file.');
  const compSize = raw.readUInt32LE(0x4A);
  const chunkA = zlib.inflateSync(raw.slice(HDR));
  const trailer = raw.slice(HDR + compSize);
  return { raw, chunkA, trailer };
}
function pack(raw, chunkA, trailer) {
  const comp = zlib.deflateSync(chunkA, { windowBits: 15, level: 6 });
  const header = Buffer.from(raw.slice(0, HDR));
  const total = comp.length + trailer.length;
  header.writeUInt32LE(total, 0x0E);
  header.writeUInt32LE(total + 0x40, 0x12);
  header.writeUInt32LE(comp.length, 0x4A);
  return Buffer.concat([header, comp, trailer]);
}

function parseHeader(data, tableStart) {
  const at = (o) => data.readUInt32BE(tableStart + o);
  const name = readCString(data, tableStart);
  const isArray = name.includes('[]');
  const H = 0x80;
  const tableId = at(H);
  const uniqueId = at(H + 4);
  const tableStoreLength = at(H + 36);
  const headerOffset = H + 40 + (tableStoreLength > 0 ? tableStoreLength : 0);
  const rd = (o) => data.readUInt32BE(tableStart + headerOffset + o);
  const recCount = rd(8);
  const table1Length = rd(16);
  const tableTotalLength = rd(40);
  const recordWords = rd(44);
  const recordCapacity = rd(48);
  const numMembers = rd(52);
  const nextRecordToUse = rd(60);
  const offsetStart = 0xE8 + tableStoreLength;
  const record1Size = recordWords * 4;
  let headerSize = offsetStart, table1StartIndex, table2StartIndex;
  if (!isArray) { headerSize += numMembers * 4; table1StartIndex = headerSize; table2StartIndex = headerSize + recCount * record1Size; }
  else { table1StartIndex = headerSize + recCount * 4; table2StartIndex = table1StartIndex + recCount * record1Size; }
  return { name, isArray, tableId, uniqueId, tableStoreLength, offsetStart, record1Size,
    recordCapacity, numMembers, nextRecordToUse, data1RecordCount: recCount,
    table1StartIndex, table2StartIndex, hasSecondTable: tableTotalLength > table1Length };
}

function buildOffsetTable(data, tableStart, header) {
  const N = header.numMembers, recBits = header.record1Size * 8;
  const base = tableStart + header.offsetStart;
  let table = []; const seen = new Set();
  for (let i = 0; i < N; i++) {
    const indexOffset = data.readUInt32BE(base + i * 4);
    const repeated = seen.has(indexOffset);
    table.push({ index: i, indexOffset, final: repeated, length: 0, offset: 0 });
    if (!repeated) seen.add(indexOffset);
  }
  const isSkip = (o) => o.final;
  table.sort((a, b) => a.indexOffset - b.indexOffset);
  for (let i = 0; i < table.length; i++) {
    let next = i + 1 < table.length ? table[i + 1] : null; let ci = i + 2;
    while (next && isSkip(next)) { next = table[ci]; ci++; }
    table[i].length = next ? (next.indexOffset - table[i].indexOffset) : (recBits - table[i].indexOffset);
    if (table[i].length > 32) table[i].length = 32;
  }
  let idx = 0; const chunks = [];
  for (let i = 0; i < recBits; i += 32) {
    const chunk = []; let acc = i % 32;
    do { const cur = table[idx]; if (!cur) break; if (isSkip(cur)) { idx++; continue; } acc += cur.length; chunk.push(cur); idx++; }
    while (idx < table.length && acc < 32);
    chunks.push(chunk);
  }
  for (const arr of chunks) { if (!arr.length) continue; arr[arr.length - 1].offset = arr[0].indexOffset;
    for (let i = arr.length - 2; i >= 0; i--) arr[i].offset = arr[i + 1].offset + arr[i + 1].length; }
  return table.filter((o) => !isSkip(o)).sort((a, b) => a.offset - b.offset);
}

class Table {
  constructor(chunkA, tableStart) { this.data = chunkA; this.start = tableStart; this.header = parseHeader(chunkA, tableStart); this.offsets = null; }
  ensureOffsets() { if (!this.offsets) { this.offsets = buildOffsetTable(this.data, this.start, this.header); this.byIndex = new Map(this.offsets.map((o) => [o.index, o])); } return this.offsets; }
  recAbsBit(r) { return (this.start + this.header.table1StartIndex + r * this.header.record1Size) * 8; }
  read(r, fi) { this.ensureOffsets(); const o = this.byIndex.get(fi); if (!o) throw new Error(`no field #${fi} in ${this.header.name}`); return readBits(this.data, this.recAbsBit(r) + o.offset, o.length); }
  write(r, fi, v) { this.ensureOffsets(); const o = this.byIndex.get(fi); const max = (1 << o.length) - 1; if (v < 0 || v > max) throw new Error(`field #${fi} range 0..${max}`); writeBits(this.data, this.recAbsBit(r) + o.offset, o.length, v); }
  // Read a string field: its value is a byte offset into this table's table2 (string) region.
  readString(r, fi, maxLen = 40) {
    const v = this.read(r, fi);
    const base = this.start + this.header.table2StartIndex + v;
    let s = '';
    for (let i = 0; i < maxLen; i++) { const c = this.data[base + i]; if (c === 0) break; if (c < 32 || c > 126) return null; s += String.fromCharCode(c); }
    return s;
  }
}

class Save {
  constructor(buf) {
    const u = unpack(Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
    this.raw = u.raw; this.chunkA = u.chunkA; this.trailer = u.trailer;
    this.tables = this._scan();
    this.byName = new Map();
    for (const t of this.tables) if (!this.byName.has(t.header.name)) this.byName.set(t.header.name, t);
  }
  static fromFile(path) { return new Save(fs.readFileSync(path)); }
  _scan() {
    const d = this.chunkA, tables = [];
    for (let i = 0; i <= d.length - 4; i++) {
      if ((d[i]===0x53&&d[i+1]===0x50&&d[i+2]===0x42&&d[i+3]===0x46) ||
          (d[i]===0x41&&d[i+1]===0x53&&d[i+2]===0x54&&d[i+3]===0x4F) ||
          (d[i]===0x53&&d[i+1]===0x50&&d[i+2]===0x45&&d[i+3]===0x58)) {
        const start = i - TABLE_MARKER_BACK;
        if (start >= 0) { try { tables.push(new Table(d, start)); } catch (e) {} }
      }
    }
    return tables;
  }
  table(name) { return this.byName.get(name); }
  detectPlayer() {
    const player = this.table('Player'); if (!player) throw new Error('No Player table found.');
    player.ensureOffsets();
    const pid = player.header.tableId;
    const isRef = (v) => v >= pid * 131072 && v < (pid + 1) * 131072;
    const np = this.table('NarrativePlayer');
    if (np) { np.ensureOffsets(); for (const o of np.offsets) { const v = np.read(0, o.index);
      if (isRef(v)) { const row = v & 0x1FFFF; if (row < player.header.recordCapacity) return { row, method: `NarrativePlayer.field#${o.index}` }; } } }
    for (const o of player.offsets.filter((x) => x.length === 1)) {
      const rows = []; for (let r = 0; r < player.header.recordCapacity; r++) { if (player.read(r, o.index) === 1) rows.push(r); if (rows.length > 1) break; }
      if (rows.length === 1) return { row: rows[0], method: `Player.uniqueFlag#${o.index}` };
    }
    throw new Error('Could not auto-detect the RTG player.');
  }
  // Name/identity for a Player row. FirstName=#146, LastName=#174, Hometown=#223 (CFB26 schema, ASCII-validated).
  playerInfo(row) {
    const p = this.table('Player'); p.ensureOffsets();
    const nameStr = (fi) => { try { const s = p.readString(row, fi); return (s && /^[A-Za-z][A-Za-z'.\- ]*$/.test(s)) ? s : null; } catch (e) { return null; } };
    let first = nameStr(146), last = nameStr(174), home = nameStr(223);
    if (!first || !last) { // fallback: scan len-32 string fields for name-like values
      const cands = p.offsets.filter((o) => o.length === 32).map((o) => ({ fi: o.index, s: nameStr(o.index) })).filter((x) => x.s);
      if (!first && cands[0]) first = cands[0].s;
      if (!last && cands[1]) last = cands[1].s;
    }
    return { first: first || '?', last: last || '?', hometown: home || null };
  }
  toBuffer() { return pack(this.raw, this.chunkA, this.trailer); }
}

module.exports = { Save, Table, SP_FIELD_INDEX };
