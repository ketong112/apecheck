// Capture ApeCheck submission screenshots from the live Vercel site.
// Headless Chromium via CDP; proxy auth is supplied through the Fetch
// domain (credentials read from the environment at runtime, never on disk).
import { execFile } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const SITE = 'https://apecheck-three.vercel.app';
const OUT = '/home/hatch/workspace/long-tail/apecheck/shots';
mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proxyUrl = new URL(process.env.https_proxy || process.env.HTTPS_PROXY);
const PROXY_USER = decodeURIComponent(proxyUrl.username);
const PROXY_PASS = decodeURIComponent(proxyUrl.password);

const chrome = execFile(CHROME, [
  '--headless=new',
  '--remote-debugging-port=9224',
  '--window-size=1280,900',
  '--no-sandbox',
  '--disable-gpu',
  '--hide-scrollbars',
  `--proxy-server=http://${proxyUrl.hostname}:${proxyUrl.port || 3128}`,
  'about:blank',
], () => {});

const waitPort = async () => {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:9224/json/version');
      if (r.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error('chrome devtools port never came up');
};

let msgId = 0;
const pending = new Map();
let ws;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++msgId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

async function main() {
  await waitPort();
  const tab = await (await fetch('http://127.0.0.1:9224/json/new?about:blank', { method: 'PUT' })).json();
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res) => { ws.onopen = res; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(m.error.message)) : resolve(m.result);
    } else if (m.method === 'Fetch.authRequired') {
      const { requestId } = m.params;
      ws.send(JSON.stringify({ id: ++msgId, method: 'Fetch.continueWithAuth', params: {
        requestId,
        authChallengeResponse: { response: 'ProvideCredentials', username: PROXY_USER, password: PROXY_PASS },
      } }));
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { handleAuthRequests: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${OUT}/${name}`, Buffer.from(data, 'base64'));
    console.log('saved', name);
  };
  const evalJs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    return r?.result?.value;
  };

  await send('Page.navigate', { url: SITE + '/' });
  await sleep(7000);
  await shot('01-home.png');

  await send('Page.navigate', { url: SITE + '/v/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' });
  await sleep(7000);
  await shot('02-verdict-bonk.png');

  await send('Page.navigate', { url: SITE + '/v/BB843oCDKgqZyQXiGfF5RAHF1ZYsEBQx8oxGq5dPZqHq' });
  await sleep(7000);
  await shot('03-verdict-bb84.png');

  console.log('done. title:', await evalJs(`document.title`), '| body text head:', await evalJs(`document.body.innerText.slice(0,120)`));
  chrome.kill();
  process.exit(0);
}

main().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
