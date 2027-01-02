// Portable browser regression runner. Starts its own static server unless --url is given.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2), option = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const out = path.resolve(option('--out', path.join(root, 'tests/browser/shots')));
await fs.mkdir(out, { recursive: true });
let server, browser;
const failures = [];
const screenshot = (page, name) => page.screenshot({ path: path.join(out, path.basename(name)) });
try {
  let base = option('--url');
  if (!base) {
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg' };
    server = http.createServer(async (req, res) => {
      try {
        const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
        const file = path.resolve(root, '.' + (pathname.endsWith('/') ? pathname + 'index.html' : pathname));
        if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
        const data = await fs.readFile(file);
        res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' }); res.end(data);
      } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}/`;
  }
  browser = await chromium.launch({
    executablePath: process.env.GX_CHROME_PATH || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  // runs in the page: live GPU objects and listeners on things that outlast an engine
  function countResources() {
    const live = window.GX_LIVE = {};
    for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].filter(Boolean)) {
      for (const kind of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Shader', 'Program']) {
        const make = proto['create' + kind], drop = proto['delete' + kind]; if (!make) continue;
        proto['create' + kind] = function (...a) { live[kind] = (live[kind] || 0) + 1; return make.apply(this, a); };
        proto['delete' + kind] = function (o) { if (o) live[kind]--; return drop.call(this, o); };
      }
    }
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (...a) {
      if (this === window || this === document || this instanceof HTMLCanvasElement) live.listeners = (live.listeners || 0) + 1;
      return add.apply(this, a);
    };
  }
  async function session(mobile = false) {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 780 } : { width: 1280, height: 760 },
      isMobile: mobile, hasTouch: mobile,
    });
    // Fonts must not make local/CI regression tests depend on an external service.
    await context.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.fulfill({ contentType: 'text/css', body: '' }));
    await context.addInitScript(() => { window.GX_TEST = true; });
    await context.addInitScript(countResources);
    const page = await context.newPage();
    page.on('pageerror', error => failures.push(`pageerror: ${error.message}`));
    page.on('console', msg => { if (msg.type() === 'error') failures.push(`console: ${msg.text()}`); });
    page.on('requestfailed', request => { if (request.failure()?.errorText !== 'net::ERR_ABORTED') failures.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`); });
    page.on('response', response => { if (response.status() >= 400) failures.push(`HTTP ${response.status()}: ${response.url()}`); });
    return { context, page };
  }
  async function ready(page, url) {
    if (page.url() === url) await page.reload(); else await page.goto(url);
    await page.waitForFunction(() => window.ENGINE || !document.getElementById('gx-err')?.hidden);
    assert.equal(await page.locator('#gx-err').isVisible(), false, await page.locator('#gx-err').textContent());
    assert.ok(await page.evaluate(() => !!window.ENGINE), 'engine must start');
    await page.evaluate(() => advanceTime(34));
  }
  async function resumePlay(page) {
    // Escape releases native pointer lock on Linux. The next capture may require a
    // fresh click, so exercise the game's visible retry/fallback rather than assuming
    // Escape itself can immediately recapture the pointer on every browser.
    for (let attempt = 0; attempt < 3; attempt++) {
      await page.waitForFunction(() => !ENGINE.game.input.pending);
      const state = await page.evaluate(() => ENGINE.game.state);
      if (state === 'play') return;
      assert.equal(state, 'pause', `unexpected state while resuming: ${state}; ${JSON.stringify(failures)}`);
      await page.locator('.gx-resume').click();
    }
    await page.waitForFunction(() => ENGINE.game.state === 'play' && !ENGINE.game.input.pending);
  }
  const stepsFile = args.find((arg, i) => !arg.startsWith('--') && !args[i - 1]?.startsWith('--'));
  if (stepsFile) {
    const { context, page } = await session(args.includes('--mobile'));
    await ready(page, option('--url', base + '#trillion-grains'));
    for (const [kind, value] of JSON.parse(await fs.readFile(stepsFile, 'utf8'))) {
      if (kind === 'js') { const result = await page.evaluate(value); if (result !== undefined) console.log(JSON.stringify(result)); }
      else if (kind === 'shot') await screenshot(page, value);
      else if (kind === 'wait') await page.waitForTimeout(value);
      else if (kind === 'click') await page.locator(value).click();
      else if (kind === 'key') await page.keyboard.press(value);
      else throw new Error(`Unknown step: ${kind}`);
    }
    await context.close();
  } else {
    const games = JSON.parse(await fs.readFile(path.join(root, 'games/index.json'), 'utf8'));
    for (const mobile of [false, true]) {
      const launcher = await session(mobile);
      await launcher.page.goto(base);
      await launcher.page.locator('#launcher').waitFor({ state: 'visible' });
      assert.equal(await launcher.page.locator('.game').count(), games.filter(g => !g.example).length);
      await launcher.context.close();
      for (const { id } of games.filter(g => !option('--game') || g.id === option('--game'))) {
        const { context, page } = await session(mobile), name = `${id}-${mobile ? 'mobile' : 'desktop'}`;
        const used = new Set(), note = request => { const m = new URL(request.url()).pathname.match(/\/engine\/modules\/([^/]+)\//); if (m) used.add(m[1]); };
        page.on('request', note);
        await ready(page, base.split('#')[0] + '#' + id);
        const listed = JSON.parse(await fs.readFile(path.join(root, 'games', id, 'game.json'), 'utf8')).modules;
        assert.deepEqual([...used].filter(m => m !== 'index.js').sort(), [...listed].sort(), `${name}: loads exactly its modules`);
        page.off('request', note);
        await screenshot(page, `${name}-title.png`);
        await page.locator('.gx-start').click();
        await resumePlay(page);
        await page.evaluate(() => advanceTime(250));
        assert.equal(await page.evaluate(() => ENGINE.game.state), 'play', `${name}: ${JSON.stringify(failures)}`);
        assert.ok(await page.evaluate(() => ENGINE.engine.time > 0));
        if (!mobile) {
          const before = await page.evaluate(() => [...ENGINE.engine.player.position]);
          await page.keyboard.down('w'); await page.evaluate(() => advanceTime(500)); await page.keyboard.up('w');
          assert.notDeepEqual(await page.evaluate(() => ENGINE.engine.player.position), before, 'movement');
          await page.keyboard.press('j');
          assert.equal(await page.evaluate(() => ENGINE.game.state), 'panel');
          await page.keyboard.press('Escape');
          await resumePlay(page);
          assert.equal(await page.evaluate(() => ENGINE.game.state), 'play', `${name}: ${JSON.stringify(failures)}`);
        } else assert.equal(await page.locator('.gx-touch').isVisible(), true);
        if (id === 'fathomless') {
          assert.equal(await page.evaluate(() => {
            const g = ENGINE.game, kind = g.controller.constructor;
            g.engine.recall(); advanceTime(34);
            return g.controller.constructor === kind;
          }), true, 'recall keeps the ocean controller');
        }
        if (id === 'grass-roots') {
          for (const [text, x, z] of [["Mrs. Alvarez's lawn", -55, 79], ['The corner lot', 4, 76], ['Pleasant Acres estate', 58, 36]]) {
            await page.evaluate(({ x, z }) => {
              const e = ENGINE.engine; e.player.position = [x, e.world.surfaceHeight(x, z + 25), z + 25];
              e.player.yaw = 0; e.player.pitch = 0; advanceTime(34);
            }, { x, z });
            assert.equal(await page.locator('.gx-label').filter({ hasText: text }).isVisible(), true, `${name}: ${text} labels its house`);
          }
        }
        if (id === 'grass-roots' && !mobile) {
          for (const [label, x, z, yaw] of [['depot', 8, 40, 0], ['pavilion', -94, -14, 0], ['clubhouse', 30, -76, 0]]) {
            await page.evaluate(({ x, z, yaw }) => {
              const e = ENGINE.engine; e.player.position = [x, e.world.surfaceHeight(x, z), z];
              e.player.yaw = yaw; e.player.pitch = 0; advanceTime(34);
            }, { x, z, yaw });
            await screenshot(page, `grass-roots-${label}.png`);
          }
          await page.evaluate(() => {
            const e = ENGINE.engine; e.player.position = [-56, e.world.surfaceHeight(-56, 68), 68];
            e.player.yaw = 0; e.player.pitch = -0.8; advanceTime(34);
          });
          await page.mouse.down(); await page.evaluate(() => advanceTime(1500)); await page.mouse.up();
          assert.ok(await page.evaluate(() => ENGINE.engine.inventories.carried.amount('grass-clippings') > 0), 'mouse input mows grass');
          await screenshot(page, 'grass-roots-mowing.png');
          await page.evaluate(() => {
            const e = ENGINE.engine; e.player.position = [0, e.world.surfaceHeight(0, 22), 22]; advanceTime(1000);
          });
          assert.equal(await page.evaluate(() => ENGINE.engine.inventories.carried.amount('grass-clippings')), 0, 'yard model marks the unloading point');
          await page.evaluate(() => {
            const e = ENGINE.engine; e.player.position = [16, e.world.surfaceHeight(16, 22), 22]; advanceTime(34);
          });
          await page.keyboard.press('e');
          assert.equal(await page.evaluate(() => ENGINE.game.state), 'panel', 'garden center model marks the shop');
          await page.keyboard.press('Escape');
          await resumePlay(page);
          assert.equal(await page.evaluate(() => {
            const original = ENGINE.engine, save = original.makeSave(); save.state.world.size = -1;
            try { ENGINE.load(JSON.stringify(save)); return false; } catch { return ENGINE.engine === original; }
          }), true, 'failed import leaves current game intact');
        }
        if (id === 'lowmere' && !mobile) {
          const stand = (x, z, yaw, pitch) => page.evaluate(p => { const e = ENGINE.engine; e.player.position = [p.x, e.world.surfaceHeight(p.x, p.z), p.z]; e.player.yaw = p.yaw; e.player.pitch = p.pitch; advanceTime(100); }, { x, z, yaw, pitch });
          const hold = async ms => { await page.mouse.down(); await page.evaluate(t => advanceTime(t), ms); await page.mouse.up(); await page.evaluate(() => advanceTime(100)); };
          await stand(0, 16.5, Math.PI, -0.65); await hold(400);
          assert.ok(await page.evaluate(() => ENGINE.engine.inventories.carried.amount('water') > 9), 'holding the button fills the bucket');
          await stand(13, 14, Math.PI, 0); await page.evaluate(() => advanceTime(300));
          assert.ok(await page.evaluate(() => ENGINE.engine.wallet.balance > 0.9 && ENGINE.engine.inventories.carried.amount('water') === 0), 'the pump house pays');
          await stand(-12, 17.5, 0, 0); await page.keyboard.press('e');
          assert.equal(await page.evaluate(() => ENGINE.game.state), 'panel', 'the shed opens the shop');
          await page.evaluate(() => { ENGINE.engine.wallet.earn(20, 'test'); ENGINE.game.buyTech('spade-shovel'); });
          await page.keyboard.press('Escape'); await resumePlay(page);
          assert.equal(await page.evaluate(() => ENGINE.engine.systems.hands.tool), 'spade', 'a new shovel is in hand');
          await stand(0, 29, Math.PI, -0.6); await hold(1500);
          assert.ok(await page.evaluate(() => ENGINE.engine.counters['extracted:soil'] > 0), 'the shovel digs');
          await screenshot(page, 'lowmere-digging.png');
          await page.keyboard.press('q');
          assert.equal(await page.evaluate(() => ENGINE.engine.systems.hands.tool), 'pail', 'Q swaps tools');
        }
        // starting over must give back everything the last engine made
        // (the title camera circles with the game's clock and meshes are made for what it sees, so
        // wind the clock back to compare like with like)
        const reset = () => page.evaluate(() => { ENGINE.game.time = 0; ENGINE.game.resetGame(); advanceTime(500); return { ...window.GX_LIVE }; });
        await reset(); await reset();   // settle: the first fresh engine can differ by a mesh made once
        const once = await reset(); await reset(); const thrice = await reset();
        assert.deepEqual(thrice, once, `${name}: resources after repeated resets`);
        assert.equal(once.Shader ?? 0, 0, `${name}: shaders are deleted once linked`);
        await resumePlay(page);
        await page.evaluate(() => { advanceTime(100); ENGINE.save(); });
        await screenshot(page, `${name}-play.png`);
        const time = await page.evaluate(() => ENGINE.engine.time);
        await ready(page, base.split('#')[0] + '#' + id);
        assert.equal(await page.evaluate(() => ENGINE.game.hasSave), true, 'continue saved game');
        assert.ok(await page.evaluate(() => ENGINE.engine.time) >= time, 'saved progress restored');
        assert.equal(await page.evaluate(() => ENGINE.game.recovery), null);
        await context.close();
        console.log(`PASS ${name}: boot, play, controls, save, reload`);
      }
    }
    // Exercise parse failures and adapter restore failures through the actual title screen.
    for (const corrupt of ['json', 'world']) {
      const { context, page } = await session();
      await ready(page, base.split('#')[0] + '#grass-roots');
      const raw = await page.evaluate(kind => {
        const save = ENGINE.engine.makeSave(); save.state.world.size = -1;
        const text = kind === 'json' ? '{broken-json' : JSON.stringify(save);
        localStorage.setItem('gx:grass-roots:auto', text); return text;
      }, corrupt);
      await ready(page, base.split('#')[0] + '#grass-roots');
      assert.equal(await page.locator('.gx-start').textContent(), 'Start fresh');
      assert.equal(await page.locator('.gx-recover').isVisible(), true);
      assert.equal(await page.evaluate(() => localStorage.getItem('gx:grass-roots:auto')), raw);
      const downloadEvent = page.waitForEvent('download'); await page.locator('.gx-recover').click();
      const download = await downloadEvent;
      assert.equal(await fs.readFile(await download.path(), 'utf8'), raw, 'download preserves original bytes');
      await screenshot(page, `recovery-${corrupt}.png`);
      await page.locator('.gx-start').click();
      await page.evaluate(() => ENGINE.save());
      assert.equal(await page.evaluate(() => localStorage.getItem('gx:grass-roots:recovery')), raw);
      await ready(page, base.split('#')[0] + '#grass-roots');
      assert.equal(await page.evaluate(() => ENGINE.game.recovery), null, 'fresh game is resumable');
      await context.close(); console.log(`PASS recovery-${corrupt}`);
    }
    const full = await session();
    await ready(full.page, base.split('#')[0] + '#grass-roots');
    await full.page.evaluate(() => localStorage.setItem('gx:grass-roots:auto', '{broken-json'));
    await ready(full.page, base.split('#')[0] + '#grass-roots');
    await full.page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key.endsWith(':recovery')) throw new DOMException('Full', 'QuotaExceededError');
        return set.call(this, key, value);
      };
    });
    await full.page.locator('.gx-start').click(); await full.page.evaluate(() => ENGINE.save());
    assert.equal(await full.page.evaluate(() => ENGINE.game.recoverySaveBlocked), true);
    await full.page.evaluate(() => ENGINE.game.resetGame());
    assert.equal(await full.page.evaluate(() => localStorage.getItem('gx:grass-roots:auto')), '{broken-json');
    await full.context.close(); console.log('PASS recovery-full-storage');
  }
  assert.deepEqual(failures, [], 'browser errors or failed requests');
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
