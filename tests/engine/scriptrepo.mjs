// The repository displays/copies the supplied PowerShell verbatim, without running it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadTool, toolHtml, fakeTimers } from './tool.mjs';
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log('  ok   ' + name); }
function boot({ clipboard = 'ok', fallback = false, hash = '' } = {}) {
  const fields = {}, copies = [], removed = [], focused = [], timers = fakeTimers();
  for (const id of ['scriptBody', 'codeWrap', 'toast', 'btnCopy', 'btnToggle', 'scriptBodyRhel', 'codeWrapRhel', 'btnCopyRhel', 'btnToggleRhel']) fields[id] = {
    hidden: id.startsWith('codeWrap'), textContent: '', attrs: {}, handlers: {}, classes: new Set(),
    setAttribute(k, v) { this.attrs[k] = v; }, focus() { focused.push(id); },
    addEventListener(k, fn) { this.handlers[k] = fn; },
    classList: { add(k) { fields[id].classes.add(k); }, remove(k) { fields[id].classes.delete(k); } },
  };
  let ta;
  const document = {
    getElementById: (id) => fields[id],
    createElement() { return ta = { value: '', style: {}, setAttribute() {}, select() {} }; },
    body: { appendChild() {}, removeChild(el) { removed.push(el); } },
    execCommand(cmd) { assert.equal(cmd, 'copy'); if (fallback) copies.push(ta.value); return fallback; },
  };
  const navigator = clipboard === 'missing' ? {} : { clipboard: { writeText(text) {
    if (clipboard === 'reject') return Promise.reject(new Error('Clipboard denied'));
    copies.push(text); return Promise.resolve();
  } } };
  loadTool('script-repo', [], { document, navigator, location: { hash }, ...timers });
  return { fields, copies, removed, focused, timers, click: async (id) => { fields[id].handlers.click(); await Promise.resolve(); await Promise.resolve(); } };
}
// Since 2.2.0 the library holds IP Discovery for Windows (Find-IPDevice, PowerShell) and for RHEL (a bash wrapper around Python 3).
// A change to either script changes its hash here on purpose: update the hash only after reading the script change.
const expectedHash = '441c4deb7c2986184f609aa93e7398d538c92cd65c81f258560e1a25f5012278';
const expectedRhelHash = '0c04802bf2b8c60c626040882dceb3c87f5e986530c4b1dfe13731c3ed655828';
await test('displayed scripts match the supplied Windows and RHEL payloads exactly', () => {
  const { fields } = boot();
  assert.equal(createHash('sha256').update(fields.scriptBody.textContent).digest('hex'), expectedHash);
  assert.match(fields.scriptBody.textContent, /function Find-IPDevice/);
  assert.equal(createHash('sha256').update(fields.scriptBodyRhel.textContent).digest('hex'), expectedRhelHash);
  assert.match(fields.scriptBodyRhel.textContent, /python3 - <<'LAB_SCAN_PYTHON'/);
});
await test('opening the repository never copies or executes a script', () => {
  const b = boot(); assert.deepEqual(b.copies, []); assert.equal(b.fields.codeWrap.hidden, true);
});
await test('show and hide controls expose the correct accessible state', async () => {
  const b = boot(); await b.click('btnToggle'); assert.equal(b.fields.codeWrap.hidden, false);
  assert.equal(b.fields.btnToggle.attrs['aria-expanded'], 'true'); assert.equal(b.fields.btnToggle.textContent, 'Hide code');
  await b.click('btnToggle'); assert.equal(b.fields.codeWrap.hidden, true); assert.equal(b.fields.btnToggle.attrs['aria-expanded'], 'false');
});
await test('successful clipboard copy uses the complete displayed script', async () => {
  const b = boot(); await b.click('btnCopy'); assert.deepEqual(b.copies, [b.fields.scriptBody.textContent]);
  assert.equal(b.fields.btnCopy.textContent, 'Copied'); b.timers.tick(); assert.equal(b.fields.btnCopy.textContent, 'Copy script');
});
await test('denied modern clipboard falls back to legacy copying', async () => {
  const b = boot({ clipboard: 'reject', fallback: true }); await b.click('btnCopy');
  assert.deepEqual(b.copies, [b.fields.scriptBody.textContent]); assert.equal(b.removed.length, 1);
});
await test('file-browser clipboard fallback copies the complete script', async () => {
  const b = boot({ clipboard: 'missing', fallback: true }); await b.click('btnCopy');
  assert.deepEqual(b.copies, [b.fields.scriptBody.textContent]);
});
await test('failed copy reveals and focuses code for manual Windows copying', async () => {
  const b = boot({ clipboard: 'reject' }); await b.click('btnCopy'); assert.deepEqual(b.copies, []);
  assert.equal(b.fields.codeWrap.hidden, false); assert.equal(b.fields.btnToggle.attrs['aria-expanded'], 'true');
  assert.deepEqual(b.focused, ['scriptBody']); assert.match(b.fields.toast.textContent, /Ctrl\+C/);
});
await test('standalone show hash uses the same expanded state', () => {
  const b = boot({ hash: '#show' }); assert.equal(b.fields.codeWrap.hidden, false); assert.equal(b.fields.btnToggle.attrs['aria-expanded'], 'true');
});
await test('embedded page retains the outbound-blocking CSP and contains no external dependencies', () => {
  const html = toolHtml('script-repo'); assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/i); assert.match(html, /id="btnToggle" aria-controls="codeWrap" aria-expanded="false"/);
});
console.log('\n' + passed + ' passed, 0 failed');
