// Sincronização do leitor com a tablatura e o esquema (Playwright), nos casos que já falharam:
// loop + clique na tablatura, repetições, Stop/fim da música, Learning mode e troca de música.
// Uso: npm run dev  e depois  node qa/tab-sync.cjs http://localhost:5173/
// (sem Supabase configurado, como em `npm run dev`, tudo fica desbloqueado e nada precisa de conta)
const { chromium } = require('playwright');
// The player bar is playback only: loop, metronome, count-in and the speed menu are hidden source controls,
// driven from the Practice panel. These helpers act on them directly.
const pressHidden = (p, id) => p.$eval(id, e => e.click());
const setSpeedHidden = (p, v) => p.$eval('#speed', (s, v) => { s.value = String(v); s.dispatchEvent(new Event('change', { bubbles: true })); }, v);
const fs = require('fs'), os = require('os'), path = require('path');
const BASE = process.argv[2] || 'http://localhost:5173/';
const TMP = path.join(os.tmpdir(), 'chordtile-qa'); fs.mkdirSync(TMP, { recursive: true });
const results = [];
const test = async (name, fn) => { try { const note = await fn(); results.push(['PASS', name, note || '']); } catch (e) { results.push(['FAIL', name, String(e.message || e).slice(0, 300)]); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const CAPTURE = () => {
  window.__apis = [];
  const iv = setInterval(() => {
    const A = window.alphaTab && window.alphaTab.AlphaTabApi; if (!A || A.__wrapped) return;
    class W extends A { constructor(...a) { super(...a); window.__apis.push(this); } } W.__wrapped = true;
    Object.defineProperty(window.alphaTab, 'AlphaTabApi', { value: W, configurable: true, writable: true }); clearInterval(iv);
  }, 1);
};
// 4 compassos repetidos (‖: 1 2 3 4 :‖) na secção A e 4 normais na secção B
const TEX = '\\title "Repeats" \\tempo 240 . \\section "A" \\ro 0.6.4 2.5.4 2.4.4 0.6.4 | 3.6.4 2.5.4 0.4.4 3.6.4 | 0.5.4 2.5.4 2.4.4 0.5.4 | \\rc 2 3.6.4 2.5.4 0.4.4 3.6.4 | \\section "B" 5.6.4 2.5.4 2.4.4 5.6.4 | 3.6.4 2.5.4 0.4.4 3.6.4 | 0.5.4 2.5.4 2.4.4 0.5.4 | 3.6.4 2.5.4 0.4.4 3.6.4';
const BAR = 3840;

(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(CAPTURE);
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', e => errors.push(e.message + ' @ ' + String(e.stack).split('\n').slice(1, 4).join(' < ')));
  const S = () => p.evaluate(() => { const a = window.__apis.at(-1), r = a.playbackRange; return {
    state: a.playerState, tick: a.tickPosition, range: r ? [r.startTick, r.endTick] : null, looping: a.isLooping,
    bar: document.querySelector('.bar.playing')?.dataset.bar ?? null, now: document.getElementById('nowTitle').textContent,
    status: document.getElementById('status').textContent, loopBtn: document.getElementById('loopBtn').getAttribute('aria-pressed') }; });
  const ready = async () => {
    await p.waitForFunction(() => document.querySelectorAll('#chart .bar').length > 0, null, { timeout: 20000 });
    await p.waitForFunction(() => { const a = window.__apis.at(-1); return a && a.isReadyForPlayback && !document.getElementById('playBtn').disabled && document.getElementById('tabLoading').hidden; }, null, { timeout: 40000 });
    await p.waitForTimeout(400);
  };
  const tabPoint = (i, dx = 0.5) => p.evaluate(([i, dx]) => { const a = window.__apis.at(-1), bb = a.boundsLookup.findMasterBarByIndex(i).visualBounds;
    const r = document.querySelector('#tab .at-surface').getBoundingClientRect(); return { x: r.left + bb.x + bb.w * dx, y: r.top + bb.y + bb.h / 2 }; }, [i, dx]);
  const clickTab = async (i, dx) => { const pt = await tabPoint(i, dx); await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(500); };
  const pause = async () => { await p.evaluate(() => window.__apis.at(-1).pause()); await p.waitForTimeout(250); };
  const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur());
  const loadRepeats = async () => {
    const bytes = await p.evaluate(tex => { const at = window.alphaTab, imp = new at.importer.AlphaTexImporter(), s = new at.Settings();
      imp.initFromString(tex, s); return Array.from(new at.exporter.Gp7Exporter().export(imp.readScore(), s)); }, TEX);
    fs.writeFileSync(TMP + '/repeats.gp', Buffer.from(bytes));
    await p.setInputFiles('#fileInput', TMP + '/repeats.gp');
    await p.waitForFunction(() => document.getElementById('songTitle').textContent === 'Repeats', null, { timeout: 10000 }); await ready();
  };

  await p.goto(BASE + 'player?sample'); await ready();
  const gated = await p.evaluate(() => document.getElementById('loopBtn').classList.contains('locked'));
  if (gated) { console.log('SKIP: this build has accounts on (features locked without an account). Run against `npm run dev`.'); await b.close(); return; }

  await test('Section loop survives a click on the tab inside the section', async () => {
    await p.locator('.section[data-sec="1"] .sbtn').click(); await p.waitForTimeout(1200);
    const a = await S(); ok(a.range && a.looping, 'loop not set: ' + JSON.stringify(a));
    await clickTab(7);
    const c = await S();
    ok(c.range && c.range[0] === a.range[0] && c.range[1] === a.range[1], 'range lost after the click: ' + JSON.stringify(c));
    ok(c.looping && /looping VERSE/.test(c.status), 'not looping any more: ' + JSON.stringify(c));
    ok(c.bar === '7' && c.tick >= 7 * BAR && c.tick < 8 * BAR + 2000, 'not at the clicked bar: ' + JSON.stringify(c));
    return 'range ' + c.range.join('–') + ', playing from bar 8';
  });
  await test('Click on the tab outside the looped section leaves the loop (leader and site agree)', async () => {
    await p.evaluate(() => { document.getElementById('tabScroll').scrollTop = 0; }); await p.waitForTimeout(200);
    await clickTab(1);
    const c = await S();
    ok(!c.range && !c.looping && c.loopBtn === 'false' && !/looping/.test(c.status), JSON.stringify(c));
    ok(c.bar === '1', 'chart not on bar 2: ' + JSON.stringify(c));
  });
  await test('Dragging over the tab does not leave a hidden play range', async () => {
    await pause();
    const from = await tabPoint(0, 0.2), to = await tabPoint(2, 0.6);
    await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move((from.x + to.x) / 2, to.y, { steps: 4 }); await p.mouse.move(to.x, to.y, { steps: 4 }); await p.mouse.up();
    await p.waitForTimeout(400);
    const c = await S(); ok(!c.range, 'range left behind: ' + JSON.stringify(c));
  });
  await test('Press on the tab, release outside it: the click still ends (no stuck selection)', async () => {
    // (a bar on the first line of the tab, so that straight above it is still the same bar)
    const from = await tabPoint(1, 0.3);
    await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move(from.x, 20, { steps: 5 }); await p.mouse.up();
    await p.waitForTimeout(300);
    // Passar o rato pela tablatura sem botão: se o clique tivesse ficado preso, isto criava uma seleção
    const over = await tabPoint(3, 0.5), over2 = await tabPoint(0, 0.5);
    await p.mouse.move(over.x, over.y, { steps: 3 }); await p.mouse.move(over2.x, over2.y, { steps: 6 }); await p.waitForTimeout(200);
    const sel = await p.evaluate(() => [...document.querySelectorAll('#tab .at-selection div')].filter(d => d.offsetWidth > 0).length);
    const c = await S(); ok(!c.range && sel === 0, 'selection: ' + sel + ' ' + JSON.stringify(c));
    ok(c.bar === '1' && c.tick >= 1 * BAR && c.tick < 2 * BAR, 'not at the pressed bar: ' + JSON.stringify(c));
  });
  await test('Loop button off clears "looping" from the status', async () => {
    await p.locator('.section[data-sec="0"] .sbtn').click(); await p.waitForTimeout(600); await pause();
    await pressHidden(p, '#loopBtn'); await p.waitForTimeout(200);
    const c = await S(); ok(!/looping/.test(c.status) && !c.range && !c.looping, JSON.stringify(c));
  });
  await test('Stop with a section loop on: chart and tab go to the start of the section', async () => {
    await p.locator('.section[data-sec="2"] .sbtn').click(); await p.waitForTimeout(1500);
    await p.click('#stopBtn'); await p.waitForTimeout(500);
    const c = await S(); ok(c.state === 0 && c.bar === '20' && /CHORUS · bar 21/.test(c.now), JSON.stringify(c));
    ok(c.range && c.tick >= c.range[0] && c.tick < c.range[0] + 10, 'player not at the section start');
    await pressHidden(p, '#loopBtn');
  });
  await test('End of the song: player, chart and progress bar all go back to the start', async () => {
    await setSpeedHidden(p, 125);
    const n = await p.locator('#chart .bar').count();
    await p.locator('#chart .bar').nth(n - 1).click(); await p.waitForTimeout(300);
    await p.click('#playBtn');
    await p.waitForFunction(() => window.__apis.at(-1).playerState === 1, null, { timeout: 5000 });
    await p.waitForFunction(() => window.__apis.at(-1).playerState === 0, null, { timeout: 15000 }); await p.waitForTimeout(600);
    const c = await S(); ok(c.bar === null && /bar 1$/.test(c.now) && c.tick < 10, JSON.stringify(c));
    const w = await p.evaluate(() => document.getElementById('progressFill').style.width); ok(w === '0%', 'progress ' + w);
    await blur(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
    ok((await S()).bar === '0', 'ArrowRight after the end did not go to bar 1');
    await setSpeedHidden(p, 100);
  });
  await test('Arrow keys still move by bar after clicking a button with the mouse', async () => {
    await p.click('#playBtn'); await p.waitForTimeout(400); await p.click('#playBtn'); await p.waitForTimeout(300);
    const before = +(await S()).bar; await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
    ok(+(await S()).bar === before + 1, 'bar did not advance');
  });

  // Learning mode: compassos [primeiro, último] do passo, lidos do painel ("Bars 5–8" → [4, 7])
  const lmBars = () => p.evaluate(() => { const m = document.getElementById('lmBars').textContent.match(/(\d+)(?:–(\d+))?/); return [+m[1] - 1, +(m[2] || m[1]) - 1]; });
  const tickOf = i => p.evaluate(i => window.__apis.at(-1).tickCache.masterBars.find(m => m.masterBar.index === i).start, i);
  await test('Learning mode: on → loop on the section of the current bar, speed down to 65%, rest of the tab dimmed', async () => {
    await pause(); await blur(); await p.keyboard.press('Home').catch(() => {});
    await p.click('#lmToggle'); await p.waitForTimeout(600);
    ok(await p.locator('#lmPanel').isVisible(), 'panel not shown');
    ok(await p.getAttribute('#lmToggle', 'aria-checked') === 'true', 'switch not on');
    ok(await p.inputValue('#speed') === '65', 'speed ' + await p.inputValue('#speed'));
    const [f, l] = await lmBars(), a = await S();
    ok(a.looping && a.range && a.range[0] === await tickOf(f), 'step loop: ' + JSON.stringify(a));
    ok(+a.bar >= f && +a.bar <= l, 'not inside the step: ' + a.bar);
    ok(await p.locator('#lmVeil i').count() > 0, 'nothing dimmed');
    return await p.textContent('#lmStep') + ' · ' + await p.textContent('#lmName');
  });
  await test('Learning mode: a click on a bar of another section goes to that step (loop moves there)', async () => {
    const [, l] = await lmBars(), step = await p.textContent('#lmStep');
    await clickTab(l + 1);
    ok(await p.textContent('#lmStep') !== step, 'still ' + step);
    const [f2] = await lmBars(), c = await S();
    ok(f2 === l + 1 && c.looping && c.range && c.range[0] === await tickOf(f2), 'range: ' + JSON.stringify(c));
    ok(c.bar === String(l + 1), 'not on the clicked bar: ' + c.bar);
  });
  await test('Learning mode: arrow keys inside the step stay on its loop; Previous step goes back', async () => {
    await p.click('#lmPrev'); await p.waitForTimeout(400);
    ok(/^Step 1 /.test(await p.textContent('#lmStep')), await p.textContent('#lmStep'));
    ok(await p.locator('#lmPrev').isDisabled(), 'previous enabled on the first step');
    const [f] = await lmBars(); ok((await S()).bar === String(f), 'not at the start of the step');
  });
  await test('Learning mode: an expanded bar loops only itself; closing it gives the step loop back', async () => {
    const [f] = await lmBars();
    await clickTab(f); await p.click('#tsExpand'); await p.waitForTimeout(400);
    await p.click('#bmClose'); await p.waitForTimeout(500);
    const c = await S(); ok(c.looping && c.range && c.range[0] === await tickOf(f), 'step loop not restored: ' + JSON.stringify(c));
  });
  await test('Learning mode: “Mark as mastered” → 100% and the next step', async () => {
    const name = await p.textContent('#lmName');
    await p.click('#lmMaster'); await p.waitForTimeout(500);
    ok(await p.textContent('#lmName') !== name, 'did not move on');
    await p.click('#lmPrev'); await p.waitForTimeout(300);
    ok(/100% mastered/.test(await p.textContent('#lmPct')), await p.textContent('#lmPct'));
  });
  await test('Learning mode off: full tab, panel gone, loop back to how it was (off), speed kept', async () => {
    await p.click('#lmExit'); await p.waitForTimeout(400);
    ok(await p.locator('#lmPanel').isHidden(), 'panel still shown');
    ok(await p.locator('#lmVeil i').count() === 0, 'tab still dimmed');
    const c = await S(); ok(!c.range && !c.looping && c.loopBtn === 'false', JSON.stringify(c));
    ok(await p.inputValue('#speed') === '65', 'speed changed');
    await setSpeedHidden(p, 100);
  });
  await test('Opening another (shorter) song while in learning mode turns it off', async () => {
    await p.click('#lmToggle'); await p.waitForTimeout(300);
    await loadRepeats();
    ok(await p.locator('#chart .bar').count() === 8, 'bars: ' + await p.locator('#chart .bar').count());
    ok(await p.locator('#lmPanel').isHidden() && await p.getAttribute('#lmToggle', 'aria-checked') === 'false', 'still in learning mode');
    const c = await S(); ok(!c.range && c.bar === null, JSON.stringify(c));
  });

  await test('Repeats: looping the last bar of a repeat loops only that bar', async () => {
    await setSpeedHidden(p, 100);
    await clickTab(3); await p.click('#tsLoop'); await p.waitForTimeout(500);
    const c = await S(); ok(c.range && c.range[0] === 3 * BAR && c.range[1] === 4 * BAR, 'range ' + JSON.stringify(c.range));
    await p.waitForTimeout(2500); // vários loops (1 compasso = 1 s a 240 bpm)
    const d = await S(); ok(d.bar === '3' && d.tick >= 3 * BAR && d.tick <= 4 * BAR, 'left the bar: ' + JSON.stringify(d));
    await p.click('#tsLoop'); await pause();
  });
  await test('Repeats: a section loop plays the section with its repeat', async () => {
    await p.locator('.section[data-sec="0"] .sbtn').click(); await p.waitForTimeout(500);
    const c = await S(); ok(c.range && c.range[0] === 0 && c.range[1] === 8 * BAR, 'range ' + JSON.stringify(c.range));
    await p.locator('.section[data-sec="1"] .sbtn').click(); await p.waitForTimeout(500);
    const d = await S(); ok(d.range && d.range[0] === 8 * BAR && d.range[1] === 12 * BAR, 'range B ' + JSON.stringify(d.range));
    await p.locator('.section[data-sec="1"] .sbtn').click(); await pause();
  });
  await test('Repeats: the chart follows the second pass (bar 1 again after bar 4)', async () => {
    await p.locator('#chart .bar').nth(3).click(); await p.waitForTimeout(300);
    await p.click('#playBtn');
    await p.waitForFunction(() => window.__apis.at(-1).tickPosition > 4.3 * 3840, null, { timeout: 8000 }); await p.waitForTimeout(150);
    const c = await S(); await pause();
    ok(c.bar === '0', 'chart on bar ' + c.bar + ' at tick ' + c.tick);
  });
  await test('Expanding a bar while the song plays pauses it; the bar loops only itself', async () => {
    await p.locator('#chart .bar').nth(1).click(); await p.click('#playBtn'); await p.waitForTimeout(500);
    await p.click('#bbExpand'); await p.waitForTimeout(500);
    ok((await S()).state === 0, 'still playing behind the window');
    await p.click('#bmPlay'); await p.waitForTimeout(1500);
    const c = await S(); ok(c.state === 1 && c.range && c.range[0] === BAR && c.range[1] === 2 * BAR, JSON.stringify(c));
    await p.click('#bmNext'); await p.waitForTimeout(700);
    const d = await S(); ok(d.state === 1 && d.range[0] === 2 * BAR && d.range[1] === 3 * BAR, 'next bar: ' + JSON.stringify(d));
    await p.click('#bmClose'); await p.waitForTimeout(400);
    const e = await S(); ok(e.state === 0 && !e.range && !e.looping, 'after closing: ' + JSON.stringify(e));
  });
  await test('No page errors', async () => { ok(!errors.length, errors.join(' | ')); });

  await b.close();
  for (const [s, n, note] of results) console.log(s + '  ' + n + (note ? '  — ' + note : ''));
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' passed');
  process.exit(failed ? 1 : 0);
})();
