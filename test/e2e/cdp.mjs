// Minimal Chrome DevTools Protocol driver for browser regression tests (no deps).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const chromeAvailable = () => existsSync(CHROME_PATH);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launchBrowser({ port = 9334 } = {}) {
  const profileDir = mkdtempSync(join(tmpdir(), 'gv-e2e-profile-'));
  const chrome = spawn(
    CHROME_PATH,
    ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, '--window-size=1000,800', 'about:blank'],
    { stdio: 'ignore' },
  );

  let target;
  for (let attempt = 0; attempt < 60 && !target; attempt++) {
    await sleep(250);
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      target = targets.find((candidate) => candidate.type === 'page');
    } catch {
      /* Chrome still starting */
    }
  }
  if (!target) throw new Error('Chrome DevTools endpoint never came up');

  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });
  let nextId = 0;
  const waiting = new Map();
  socket.addEventListener('message', (message) => {
    const data = JSON.parse(message.data);
    if (waiting.has(data.id)) {
      waiting.get(data.id)(data);
      waiting.delete(data.id);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      nextId += 1;
      waiting.set(nextId, resolve);
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });

  await send('Page.enable');
  const evaluate = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'page script threw');
    return result.result.value;
  };
  const goto = async (url) => {
    await send('Page.navigate', { url });
    await sleep(800);
  };
  const reload = async () => {
    await send('Page.reload');
    await sleep(800);
  };
  const close = async () => {
    socket.close();
    const exited = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await exited;
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { evaluate, goto, reload, close, sleep };
}
