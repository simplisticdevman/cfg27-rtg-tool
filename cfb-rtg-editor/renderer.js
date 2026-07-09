/* CFB Road to Glory — Skill Points editor (renderer).
   Reads the save with cfbParser, edits ONLY Skill Points, and writes the file back
   using the bundled game-faithful compressor (cfb_deflate.exe). No Python, no external deps. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { ipcRenderer } = require('electron');
const { Save, SP_FIELD_INDEX } = require('./cfbParser');

const DEFLATE_EXE = path.join(__dirname, 'cfb_deflate.exe');

let save = null, player = null, playerRow = -1, srcPath = null, spMax = 32767, compatOk = null;

const $ = (s) => document.querySelector(s);
const status = (m) => { $('#status').textContent = m; };
const msg = (o) => ipcRenderer.invoke('message', o);
const clampInt = (v, lo, hi) => { v = parseInt(v); if (isNaN(v)) v = lo; return Math.max(lo, Math.min(hi, v)); };

function friendlyErr(e) {
  const m = String((e && e.message) || e);
  if (/FBCHUNKS/i.test(m)) return "That doesn't look like a Road to Glory save.\n\nPick your RTG-… save/autosave file (it has no file extension).";
  if (/player/i.test(m)) return "Couldn't find your player in that file. Make sure it's a Road to Glory (RTG) save.";
  return m;
}

// ---- load ----
function loadFile(p) {
  try {
    status('Reading ' + path.basename(p) + ' …');
    save = new Save(fs.readFileSync(p));
    player = save.table('Player'); player.ensureOffsets();
    const det = save.detectPlayer();
    playerRow = det.row; srcPath = p; compatOk = null;
    spMax = (1 << player.byIndex.get(SP_FIELD_INDEX).length) - 1;

    const info = save.playerInfo(playerRow);
    const sp = player.read(playerRow, SP_FIELD_INDEX);
    $('#pname').textContent = (info.first + ' ' + info.last).trim() || 'Your player';
    $('#psub').textContent = (info.hometown ? info.hometown + '  ·  ' : '') + 'auto-detected';
    $('#sp').value = sp; $('#sp').max = spMax;
    $('#spMax').textContent = 'current: ' + sp + '  ·  max: ' + spMax;

    $('#drop').style.display = 'none';
    $('#main').style.display = 'block';
    $('#saveBtn').disabled = false;
    status('Loaded — ' + $('#pname').textContent + ', Skill Points ' + sp);
  } catch (e) {
    msg({ type: 'error', title: 'Could not open file', message: friendlyErr(e) });
    status('Error: ' + ((e && e.message) || e));
  }
}

// ---- compress chunk A with the bundled game-faithful compressor -> Buffer ----
function deflateExe(chunkBuf) {
  return new Promise((resolve, reject) => {
    const tin = path.join(os.tmpdir(), 'cfb_in_' + process.pid + '_' + Date.now() + '.bin');
    const tout = tin + '.z';
    const cleanup = () => { try { fs.unlinkSync(tin); } catch (e) {} try { fs.unlinkSync(tout); } catch (e) {} };
    try { fs.writeFileSync(tin, chunkBuf); } catch (e) { return reject(e); }
    let err = '';
    let pr;
    try { pr = spawn(DEFLATE_EXE, [tin, tout], { windowsHide: true }); }
    catch (e) { cleanup(); return reject(new Error('compressor could not start: ' + e.message)); }
    pr.on('error', (e) => { cleanup(); reject(new Error('compressor could not start: ' + e.message)); });
    pr.stderr.on('data', (d) => { err += d; });
    pr.on('close', (code) => {
      try {
        if (code !== 0) { cleanup(); return reject(new Error('compressor exited ' + code + (err ? ': ' + err : ''))); }
        const out = fs.readFileSync(tout); cleanup(); resolve(out);
      } catch (e) { cleanup(); reject(e); }
    });
  });
}

// ---- save ----
async function doSave() {
  try {
    if (!save || !srcPath) return;
    const newSp = clampInt($('#sp').value, 0, spMax);
    $('#sp').value = newSp;

    const dest = await ipcRenderer.invoke('save-as', path.basename(srcPath) + '_edited');
    if (!dest) { status('Save cancelled.'); return; }
    $('#saveBtn').disabled = true;

    // Safety: confirm the bundled compressor reproduces THIS save's original bytes.
    // If a future game patch changes the compression, refuse rather than corrupt. (checked once per file)
    const origCompSize = save.raw.readUInt32LE(0x4A);
    const origComp = save.raw.slice(0x52, 0x52 + origCompSize);
    if (compatOk === null) {
      status('Checking save compatibility …');
      const pristine = zlib.inflateSync(origComp);
      const check = await deflateExe(pristine);
      compatOk = Buffer.compare(check, origComp) === 0;
    }
    if (!compatOk) {
      msg({ type: 'error', title: 'Save not supported', message: "This save was produced by a different game version than this tool understands, so it can't be edited safely. Nothing was written — your file is untouched.\n\n(The tool likely needs an update for a new game patch.)" });
      status('Save cancelled — unsupported version (your file is untouched).');
      $('#saveBtn').disabled = false;
      return;
    }

    // apply the SP edit and repack
    status('Saving …');
    player.write(playerRow, SP_FIELD_INDEX, newSp);
    const comp = await deflateExe(save.chunkA);
    if (Buffer.compare(zlib.inflateSync(comp), save.chunkA) !== 0) throw new Error('internal verify failed');

    const header = Buffer.from(save.raw.slice(0, 0x52));
    const total = comp.length + save.trailer.length;
    header.writeUInt32LE(total, 0x0E);
    header.writeUInt32LE(total + 0x40, 0x12);
    header.writeUInt32LE(comp.length, 0x4A);
    fs.writeFileSync(dest, Buffer.concat([header, comp, save.trailer]));

    msg({ type: 'info', title: 'Saved ✓', message: 'Skill Points set to ' + newSp + '.\n\nSaved as:\n' + dest + '\n\nCopy this file back into your save folder to use it — but keep a backup of the original first!' });
    status('Saved ' + path.basename(dest) + ' — Skill Points ' + newSp);
    loadFile(dest);
  } catch (e) {
    msg({ type: 'error', title: 'Save failed', message: friendlyErr(e) });
    status('Save failed: ' + ((e && e.message) || e));
    $('#saveBtn').disabled = false;
  }
}

// ---- events ----
$('#openBtn').onclick = async () => { const p = await ipcRenderer.invoke('open-save'); if (p) loadFile(p); };
$('#saveBtn').onclick = doSave;
document.querySelectorAll('[data-setsp]').forEach((b) => { b.onclick = () => { $('#sp').value = clampInt(b.dataset.setsp, 0, spMax); }; });

const drop = $('#drop');
document.body.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('hover'); });
document.body.addEventListener('dragleave', (e) => { if (e.target === drop) drop.classList.remove('hover'); });
document.body.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('hover'); const f = e.dataTransfer.files[0]; if (f) loadFile(f.path); });
