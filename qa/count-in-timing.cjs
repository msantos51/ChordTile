// Mede, no áudio que sai de facto do leitor, se a música entra no tempo certo depois da contagem.
// Grava o que o processador de áudio do alphaTab envia para os altifalantes e procura os cliques e a primeira nota.
// Uso: node qa/count-in-timing.cjs <url do site em dev> <learn|player> [velocidade %]
//   ex.: npm run dev  →  node qa/count-in-timing.cjs http://localhost:5173/ learn 75
// Pensado para a música de exemplo (100 bpm, 4/4, a primeira nota no tempo 1).
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5173/';
const MODE = process.argv[3] || 'learn'; // learn | player
const SPEED = Number(process.argv[4] || 100);
const init = () => {
  window.__rec = { win: [], clicks: [] };
  // um desvio fixo por contexto (medido uma vez): dentro de um contexto, os tempos ficam exatos
  const off = new Map();
  const toPerf = (ctx, t) => { if (!off.has(ctx)) { const ts = ctx.getOutputTimestamp(); off.set(ctx, ts.performanceTime - ts.contextTime * 1000); } return off.get(ctx) + t * 1000; };
  const d = Object.getOwnPropertyDescriptor(ScriptProcessorNode.prototype, 'onaudioprocess');
  Object.defineProperty(ScriptProcessorNode.prototype, 'onaudioprocess', { configurable: true, get() { return d.get.call(this); }, set(h) {
    const id = (window.__nid = (window.__nid || 0) + 1);
    let frames = 0, base = null;
    d.set.call(this, e => { h(e); const ctx = this.context; const L = e.outputBuffer.getChannelData(0); const r = ctx.sampleRate;
      if (base === null) base = toPerf(ctx, e.playbackTime);
      const t0 = base + frames / r * 1000; frames += L.length;
      for (let i = 0; i < L.length; i += 64) { let m = 0, h = 0; for (let j = i; j < i + 64; j++) { const v = Math.abs(L[j]); if (v > m) m = v; const dd = j ? Math.abs(L[j] - L[j - 1]) : 0; if (dd > h) h = dd; } window.__rec.win.push([t0 + i / r * 1000, m, h, id]); } });
  } });
  window.__rec.nums = [];
  document.addEventListener('DOMContentLoaded', () => { const n = document.getElementById('loNum'); if (n) new MutationObserver(() => { if (n.textContent) window.__rec.nums.push([performance.now(), n.textContent]); }).observe(n, { childList: true, characterData: true, subtree: true }); });
  const st = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...a) { if (this.buffer && this.buffer.duration < 1 && !this.loop) window.__rec.clicks.push(toPerf(this.context, Math.max(when, this.context.currentTime))); return st.call(this, when, ...a); };
};
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.addInitScript(init);
  await p.goto(BASE + (MODE === 'learn' ? '?learn' : '')); await p.waitForTimeout(6000);
  if (SPEED !== 100) await p.evaluate(v => { const s = document.getElementById('speed'); s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); }, SPEED);
  if (MODE === 'learn') {
    if (await p.locator('#learnIntroStart').isVisible().catch(() => false)) await p.click('#learnIntroStart', { timeout: 2000 });
    await p.waitForTimeout(1500); await p.click('#learnPlay');
  } else {
    await p.click('#countBtn'); await p.waitForTimeout(1500); await p.click('#playBtn');
  }
  await p.waitForTimeout(4500 * 100 / SPEED);
  const rec = await p.evaluate(() => window.__rec);
  const ids = [...new Set(rec.win.map(w => w[3]))];
  // o fluxo do leitor: o nó com mais som
  const best = ids.map(id => [id, rec.win.filter(w => w[3] === id && w[1] > 0.05).length]).sort((a, b) => b[1] - a[1])[0][0];
  rec.win = rec.win.filter(w => w[3] === best).sort((a, b) => a[0] - b[0]);
  const bpm = 100, beat = 60000 / bpm / (SPEED / 100);
  // inícios de som: janela acima de 0.05 depois de ~10 ms abaixo de 0.01
  const hOn = []; let q = 0;
  for (const [t, m, h] of rec.win) { if (h < 0.01) q++; else { if (h > 0.03 && q >= 20) hOn.push(t); q = 0; } }
  // um início é a música se o som se mantém (o clique já se apagou 200 ms depois)
  const loudAt = (a, z) => { const ws = rec.win.filter(([t]) => t >= a && t < z); return ws.length && ws.reduce((x, w) => x + w[1], 0) / ws.length; };
  const mOn = hOn.find(t => loudAt(t + 200, t + 300) > 0.05 && (!rec.clicks.length || t > rec.clicks[rec.clicks.length - 1] + 300));
  const music = mOn ?? NaN;
  const sep = rec.clicks.length >= 4;
  const clicks = sep ? rec.clicks.slice(-4) : hOn.filter(t => t < music);
  const ref = clicks[clicks.length - 1];
  console.log(MODE, SPEED + '%', sep ? 'separate clicks' : 'clicks in stream (' + clicks.length + ' seen)', '· gaps:', clicks.slice(1).map((c, k) => Math.round(c - clicks[k])).join(' '), '· music after last click:', Math.round(music - ref), 'ms (should be', Math.round(beat), ') · error', (music - ref - beat).toFixed(1), 'ms');
  // os cliques vistos são os últimos da contagem (o 1.º pode não se ver: não tem silêncio antes)
  const clickOf = v => clicks[Number(v) - 1 - (4 - clicks.length)];
  if (MODE === 'learn') console.log('number on screen vs its click (ms):', rec.nums.map(([t, v]) => v + ':' + (clickOf(v) == null ? '?' : Math.round(t - clickOf(v)))).join(' '));
  await b.close();
})();
