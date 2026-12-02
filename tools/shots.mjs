// Screenshot + play-test driver for Ember Ridge Rally.
//
// Pure Node 22+ stdlib: a tiny static server for game/, the cached
// Playwright chrome-headless-shell launched with --remote-debugging-port,
// and the DevTools protocol spoken over Node's built-in WebSocket.
//
// Usage:
//   node tools/shots.mjs shots  -> writes the screenshots from shots.json
//   node tools/shots.mjs test   -> starts a real race, enables the game's
//                                  debug autopilot, and polls until the race
//                                  finishes (or a timeout), printing live state

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';

const REPO = resolve('/home/hatch/workspace/makefun/repos/best-racing-game-20261202-2000');
const GAME_DIR = join(REPO, 'game');
const SHELL = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 8932;
const DEBUG_PORT = 9334;

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

function serveGame() {
  return new Promise((ready) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = resolve(join(GAME_DIR, normalize(pathname)));
      if (file !== GAME_DIR && !file.startsWith(GAME_DIR + sep)) {
        response.writeHead(403).end();
        return;
      }
      try {
        const stats = statSync(file);
        if (!stats.isFile()) throw new Error('not a file');
        response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
        response.end(readFileSync(file));
      } catch {
        response.writeHead(404).end();
      }
    });
    server.listen(PORT, '127.0.0.1', () => ready(server));
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function connectCdp() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
      const json = await res.json();
      if (json.webSocketDebuggerUrl) {
        const created = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: 'PUT' });
        const target = await created.json();
        if (target.webSocketDebuggerUrl) return openSocket(target.webSocketDebuggerUrl);
      }
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chromium debugging endpoint never came up');
}

function openSocket(url) {
  return new Promise((ready, fail) => {
    const ws = new WebSocket(url);
    const pending = new Map();
    let id = 0;
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined && pending.has(message.id)) {
        const { resolve: done, reject: bad } = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) bad(new Error(JSON.stringify(message.error)));
        else done(message.result);
      }
    });
    ws.addEventListener('open', () => {
      ready({
        send(method, params = {}) {
          id += 1;
          return new Promise((done, bad) => {
            pending.set(id, { resolve: done, reject: bad });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() { ws.close(); },
      });
    });
    ws.addEventListener('error', fail);
  });
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

async function key(cdp, type, code, keyValue) {
  await cdp.send('Input.dispatchKeyEvent', { type, code, key: keyValue });
}

async function main() {
  const mode = process.argv[2] ?? 'shots';
  const server = await serveGame();
  const browser = spawn(SHELL, [
    '--headless', '--disable-gpu', '--no-sandbox',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--window-size=1280,800', 'about:blank',
  ], { stdio: 'ignore' });
  try {
    const cdp = await connectCdp();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
    });
    const base = `http://127.0.0.1:${PORT}/index.html`;
    if (mode === 'test') {
      await cdp.send('Page.navigate', { url: base });
      await sleep(1200);
      console.log('screen at load:', await evaluate(cdp, 'window.__emberRidge.screen'));
      console.log('page errors at load:', JSON.stringify(await evaluate(cdp, 'window.__emberErrors')));
      await evaluate(cdp, 'window.__emberRidgeAuto = true');
      await key(cdp, 'keyDown', 'Enter', 'Enter');
      await key(cdp, 'keyUp', 'Enter', 'Enter');
      await sleep(3800);
      console.log('screen after countdown:', await evaluate(cdp, 'window.__emberRidge.screen'));
      const startTime = Date.now();
      let lastLap = 1;
      while (Date.now() - startTime < 300000) {
        const state = await evaluate(cdp, '({screen: window.__emberRidge.screen, lap: window.__emberRidge.lap, time: window.__emberRidge.raceTime, speed: window.__emberRidge.speed, finished: window.__emberRidge.finished, laps: window.__emberRidge.lapTimes, best: window.__emberRidge.bestLap})');
        if (state.lap !== lastLap) {
          console.log('lap completed:', JSON.stringify(state));
          lastLap = state.lap;
        }
        if (state.finished || state.screen === 'finish') {
          console.log('FINISHED:', JSON.stringify(state));
          break;
        }
        await sleep(1000);
      }
      const finalState = await evaluate(cdp, '({screen: window.__emberRidge.screen, lap: window.__emberRidge.lap, time: window.__emberRidge.raceTime, laps: window.__emberRidge.lapTimes, best: window.__emberRidge.bestLap})');
      console.log('final state:', JSON.stringify(finalState));
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
      writeFileSync('/tmp/ember-test.jpg', Buffer.from(shot.data, 'base64'));
      console.log('test frame written to /tmp/ember-test.jpg');
      console.log('page errors:', JSON.stringify(await evaluate(cdp, 'window.__emberErrors')));
    } else {
      const shots = JSON.parse(readFileSync(join(REPO, 'shots.json'), 'utf8'));
      for (const shot of shots) {
        await cdp.send('Page.navigate', { url: base + shot.query });
        await sleep(1100);
        const state = await evaluate(cdp, '({screen: window.__emberRidge.screen, lap: window.__emberRidge.lap, time: window.__emberRidge.raceTime, best: window.__emberRidge.bestLap})');
        console.log(shot.name, 'state:', JSON.stringify(state));
        let quality = 82;
        for (;;) {
          const frame = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality });
          const bytes = Buffer.from(frame.data, 'base64');
          const target = join(REPO, 'screenshots', shot.name);
          writeFileSync(target, bytes);
          console.log(shot.name, bytes.length, 'bytes at quality', quality);
          if (bytes.length <= 262144 || quality <= 40) break;
          quality -= 12;
        }
      }
    }
    cdp.close();
  } finally {
    browser.kill();
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
