// End-to-end DOM smoke test for repeat → full workout → completed set → summary.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import 'fake-indexeddb/auto';
import { storage } from '../src/infrastructure/storage/storage.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = path.join(root, 'dist', 'assets');
const code = fs.readFileSync(path.join(assets,
  fs.readdirSync(assets).find(file => /^index-.*\.js$/.test(file))), 'utf8');
const makeSession = (id, date, name, routineId, sets) => ({ id, date, name, routineId,
  duration: 1800, entries: [{ exerciseId: 'press_banca', restSeconds: 0, sets }] });
await storage.set('sessions', [
  makeSession('s-other', '2026-01-10', 'Sesión R2', 'r2', [
    { weight: 85, reps: 8, rir: 2, done: true },
  ]),
  makeSession('s-r1', '2026-01-01', 'Sesión R1', 'r1', [
    { weight: 80, reps: 12, rir: 2, repsMin: 8, repsMax: 12, done: true },
    { weight: 80, reps: 10, rir: 2, repsMin: 8, repsMax: 12, done: true },
  ]),
]);

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true,
});
const { window } = dom;
window.indexedDB = globalThis.indexedDB;
window.IDBKeyRange = globalThis.IDBKeyRange;
window.navigator.serviceWorker = { register: () => Promise.resolve({ scope: '/' }),
  ready: Promise.resolve({ scope: '/' }), addEventListener() {} };
Object.defineProperty(window.navigator, 'storage', { value: {
  persist: () => Promise.resolve(true), persisted: () => Promise.resolve(true),
  estimate: () => Promise.resolve({ usage: 1024, quota: 1024 * 1024 }),
} });
window.eval(code);
const flush = () => new Promise(resolve => setTimeout(resolve, 250));
const button = text => [...window.document.querySelectorAll('button')]
  .find(el => el.textContent.includes(text));
const check = (name, passed) => {
  if (!passed) throw new Error(name);
  console.log('  ✓', name);
};

await flush();
button('Sesión R1').click();
await flush();
check('past session offers repeat action', !!button('REPETIR ENTRENAMIENTO'));
button('REPETIR ENTRENAMIENTO').click();
await flush();
check('repeat opens the full workout', !!button('Añadir serie') && !button('MODO SERIE'));
check('all sets are editable together', window.document.querySelectorAll('button[aria-label="Marcar completada"]').length === 2);
check('ghost prefers same routine and shows as the grey hint',
  window.document.querySelector('input[type="number"]').placeholder === '82.5' &&
  window.document.querySelectorAll('input[type="number"]')[1].placeholder === '8');
check('previous session stays visible as comparison', window.document.body.textContent.includes('Última vez en esta rutina'));
window.document.querySelector('button[aria-label="Marcar completada"]').click();
await flush();
check('completed and pending sets remain on the same screen',
  window.document.querySelectorAll('button[aria-label="Desmarcar"]').length === 1 &&
  window.document.querySelectorAll('button[aria-label="Marcar completada"]').length === 1);
button('FIN').click();
await flush();
check('finish opens actionable summary', window.document.body.textContent.includes('HOY Y LA PRÓXIMA VEZ'));
check('summary shows next ghost', window.document.body.textContent.includes('Próximo ghost'));
check('repeat preserved original session', (await storage.get('sessions')).length === 3);

console.log('8 workout flow runtime checks passed');
