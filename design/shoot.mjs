// node design/shoot.mjs <base> <outdir> <token> <invite>
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [BASE, OUT, TOKEN, CODE] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=9334', '--user-data-dir=/tmp/ap-chrome2', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pending = new Map(); const logs = [];
async function connect() { for (let i = 0; i < 60; i++) { try { const t = (await (await fetch('http://127.0.0.1:9334/json/list')).json()).find(x => x.type === 'page'); if (t) return t.webSocketDebuggerUrl; } catch {} await sleep(200); } throw new Error('no chrome'); }
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'eval'); return r.result.value; };
const vp = (w, h = 900) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
async function go(path) { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: BASE + path }); await sleep(900); }
async function shot(name) { await ev('scrollTo(0,0)'); await sleep(500); const { cssContentSize } = await send('Page.getLayoutMetrics'); const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: cssContentSize.width, height: Math.ceil(cssContentSize.height), scale: 1 } }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.data, 'base64')); const ov = await ev('document.documentElement.scrollWidth>innerWidth'); console.log('shot', name, ov ? 'OVERFLOW' : ''); }
const set = (sel, v) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
const click = sel => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
const clickText = t => ev(`[...document.querySelectorAll('button,a')].find(b=>b.textContent.trim()===${JSON.stringify(t)}).click()`);
(async () => {
  ws = new WebSocket(await connect()); await new Promise(r => ws.onopen = r);
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } if (d.method === 'Runtime.exceptionThrown') logs.push('EXC ' + d.params.exceptionDetails.exception?.description); if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') logs.push('ERR ' + d.params.args.map(a => a.value).join(' ')); if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') logs.push('LOG ' + d.params.entry.text); };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const [w, tag] of [[1440, 'desktop'], [390, 'mobile']]) {
    await vp(w);
    await go('/'); await shot(`home-${tag}`);
    await go('/join'); await shot(`join-nocode-${tag}`);
    await go('/me'); await ev('sessionStorage.clear()'); await go('/me'); await shot(`me-login-${tag}`);
    await set('#tok', 'wrong'); await click('#login-btn'); await sleep(800); await shot(`me-login-error-${tag}`);
    await set('#tok', TOKEN); await click('#login-btn'); await sleep(1200); await shot(`me-${tag}`);
    await click('#add'); await sleep(300); await click('#form-slot button[type=submit]'); await sleep(300); await shot(`me-form-errors-${tag}`);
    await clickText('Cancel'); await ev(`document.querySelector('tr[data-h="sam/helper"] .test').click()`); await sleep(2500); await shot(`me-test-${tag}`);
  }
  // join flow once at desktop + mobile final
  for (const [w, tag] of [[1440, 'desktop'], [390, 'mobile']]) {
    await vp(w); await ev('sessionStorage.clear()');
    if (tag === 'desktop') {
      await go('/join#code=' + CODE); await shot('join-1-desktop');
      await set('#nm', 'Alex'); await click('#s1 button[type=submit]'); await sleep(1200); await shot('join-2-desktop');
      await click('#saved'); await clickText('Next: connect OpenBot'); await sleep(500); await shot('join-3-desktop');
      await clickText('Done, it’s connected'); await sleep(500); await shot('join-4-desktop');
      await clickText('I have the URL and the secret'); await sleep(500); await shot('join-5-desktop');
      await set('#s5 input.typed', 'helper'); await sleep(100);
      await ev(`(()=>{const f=document.querySelectorAll('#s5 .input');const v=['helper','Helper','Alex’s helper agent.','https://signal.openbot.run/v1/webhooks/55555555-0000-0000-0000-000000000000','sec'];f.forEach((e,i)=>{e.value=v[i];e.dispatchEvent(new Event('input',{bubbles:true}))})})()`);
      await click('#s5 button[type=submit]'); await sleep(3000); await shot('join-5-tested-desktop');
    } else {
      await ev('sessionStorage.clear()'); await go('/join#code=used-or-bad'); await set('#nm', 'Alex'); await click('#s1 button[type=submit]'); await sleep(1000); await shot('join-badcode-mobile');
    }
  }
  console.log(logs.length ? logs.join('\n') : 'no console errors');
  chrome.kill(); process.exit(0);
})().catch(e => { console.error(e); chrome.kill(); process.exit(1); });
