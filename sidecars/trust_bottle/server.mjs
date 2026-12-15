import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { buildWidgetBundle } from './widget_runtime.mjs';

const INSTANCE_TS = Date.now();
const BINDING_NAME = '__aiTrustBottleInvoke';
const RUNTIME_KEY = '__aiTrustBottleRuntime';
const CONFIG_DIR = join(homedir(), '.gemini', 'config', 'ai-trust-bottle');
const SETTINGS_FILE = join(CONFIG_DIR, 'settings.json');
const DEFAULT_SETTINGS = {
  visible: true,
  size: 'md',
  trust: 85,
  streak: 0,
  history: [],
  right: 18,
  top: 54,
};

function installProcessGuards() {
  const isEpipe = err => err?.code === 'EPIPE';
  for (const s of [process.stdout, process.stderr]) {
    s?.on?.('error', err => { if (!isEpipe(err)) throw err; });
  }
  process.on('uncaughtException', err => {
    if (isEpipe(err)) return;
    console.error('[ai-trust-bottle] uncaughtException:', err);
  });
  process.on('unhandledRejection', err => {
    if (isEpipe(err)) return;
    console.error('[ai-trust-bottle] unhandledRejection:', err);
  });
}

function readSettings() {
  try {
    if (!existsSync(SETTINGS_FILE)) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'));
    return { ...DEFAULT_SETTINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function updateSettings(patch) {
  const next = { ...readSettings(), ...(patch && typeof patch === 'object' ? patch : {}) };
  try {
    mkdirSync(CONFIG_DIR, { recursive: true });
    writeFileSync(SETTINGS_FILE, JSON.stringify(next, null, 2), 'utf8');
  } catch {}
  return next;
}

function loopbackFetch(input, init = {}) {
  const url = input instanceof URL ? input : new URL(input);
  return new Promise((resolvePromise, rejectPromise) => {
    const { signal } = init;
    const fail = error => rejectPromise(signal?.aborted ? signal.reason : new TypeError('fetch failed', { cause: error }));
    const req = request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || 80,
        path: `${url.pathname}${url.search}`,
        method: init.method || 'GET',
        headers: init.headers,
        agent: false,
        signal,
      },
      res => {
        const status = res.statusCode || 500;
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('error', fail);
        res.on('end', () => resolvePromise(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(chunks), { status })));
      },
    );
    req.on('error', fail);
    req.end(init.body);
  });
}

function getProductRoots(dataDir) {
  const defaults = ['antigravity', 'antigravity-ide', 'antigravity-cli'].map(p => join(homedir(), '.gemini', p));
  const out = [];
  const push = d => { if (d && !out.includes(d)) out.push(d); };
  if (dataDir) {
    const root = resolve(dataDir);
    for (let dir = root; dir !== dirname(dir); dir = dirname(dir)) {
      if (basename(dir) === 'sidecar_data') { push(dirname(dir)); break; }
    }
    push(root);
  }
  for (const d of defaults) push(d);
  return out;
}

function createComposerOriginResolver(productRoots) {
  let cachedOrigins = null;
  let lastVerifiedAt = 0;

  return async function resolveOrigins() {
    if (cachedOrigins && Date.now() - lastVerifiedAt < 30_000) return cachedOrigins;
    const address = process.env.ANTIGRAVITY_LS_ADDRESS || '';
    const match = /^(127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/.exec(address);
    if (!match) return cachedOrigins;

    const port = Number(match[2]);
    const origins = [];
    for (const root of productRoots) {
      try {
        const hub = JSON.parse(readFileSync(join(root, 'daemon', `hub_${port}.json`), 'utf8'));
        if (hub?.httpPort === port) {
          origins.push(`http://127.0.0.1:${hub.httpPort}`);
          if (Number.isInteger(hub.httpsPort) && hub.httpsPort > 0 && hub.httpsPort <= 65535) {
            origins.push(`https://127.0.0.1:${hub.httpsPort}`);
          }
          break;
        }
      } catch {}
    }
    if (!origins.length) origins.push(`http://127.0.0.1:${port}`);
    cachedOrigins = origins;
    lastVerifiedAt = Date.now();
    return origins;
  };
}

function resolveDevToolsPorts() {
  const home = homedir();
  const candidates = [];
  if (process.platform === 'darwin') {
    candidates.push(
      join(home, 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort'),
      join(home, 'Library', 'Application Support', 'Antigravity - Insiders', 'DevToolsActivePort'),
      join(home, 'Library', 'Application Support', 'Antigravity IDE', 'DevToolsActivePort'),
    );
  } else if (process.platform === 'win32') {
    const appData = process.env.APPDATA || join(home, 'AppData', 'Roaming');
    candidates.push(join(appData, 'Antigravity', 'DevToolsActivePort'));
  } else {
    candidates.push(join(home, '.config', 'Antigravity', 'DevToolsActivePort'));
  }
  candidates.push(join(home, '.gemini', 'antigravity', 'DevToolsActivePort'));

  const ports = [];
  const seen = new Set();
  const pushPort = p => {
    const s = String(p || '').trim();
    if (/^\d{1,5}$/.test(s) && +s >= 1024 && +s <= 65535 && !seen.has(s)) {
      seen.add(s);
      ports.push(s);
    }
  };
  for (const file of candidates) {
    try {
      if (!existsSync(file)) continue;
      pushPort(readFileSync(file, 'utf8').split(/\r?\n/)[0]);
    } catch {}
  }
  return ports;
}

function isSameLoopbackOrigin(targetUrl, origins) {
  try {
    const tu = new URL(targetUrl);
    const loopHosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
    if (!loopHosts.has(tu.hostname.toLowerCase())) return false;
    for (const exp of origins || []) {
      const eu = new URL(exp);
      if (tu.protocol === eu.protocol && tu.port === eu.port) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function startInjector({ onTelemetry, onPatch }) {
  const owner = INSTANCE_TS;
  const sockets = new Map();
  const resolveOrigins = createComposerOriginResolver(getProductRoots(process.env.ANTIGRAVITY_EXECUTABLE_DATA_DIR));
  let stopped = false;
  let busy = false;
  let lastWorkingPort = '';
  let cdpState = 'connecting';
  let attachedCount = 0;

  const retire = (entry, id) => {
    if (entry.closed) return;
    entry.closed = true;
    for (const cb of entry.pending.values()) cb(undefined);
    entry.pending.clear();
    try { entry.ws.close(); } catch {}
    if (sockets.get(id) === entry) sockets.delete(id);
  };

  const command = (entry, method, params, timeoutMs = 5000) => new Promise(resolveCmd => {
    if (entry.ws.readyState !== 1) return resolveCmd(undefined);
    const id = entry.nextId++;
    const timer = setTimeout(() => { entry.pending.delete(id); resolveCmd(undefined); }, timeoutMs);
    entry.pending.set(id, msg => { clearTimeout(timer); resolveCmd(msg?.result); });
    try { entry.ws.send(JSON.stringify({ id, method, params })); }
    catch { clearTimeout(timer); entry.pending.delete(id); resolveCmd(undefined); }
  });

  const evaluate = async (entry, ctx, expression) => {
    if (!ctx || ctx !== entry.context) return undefined;
    const res = await command(entry, 'Runtime.evaluate', {
      uniqueContextId: ctx,
      expression,
      returnByValue: true,
    });
    return res?.result?.value;
  };

  const connect = async target => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const entry = {
      ws,
      pending: new Map(),
      nextId: 1,
      context: null,
      frameId: null,
      lastSettingsJson: '',
      origin: new URL(target.url).origin,
      closed: false,
    };

    await new Promise((res, rej) => {
      const fail = m => { clearTimeout(t); retire(entry, target.id); rej(new Error(m)); };
      const t = setTimeout(() => fail('ws timeout'), 3000);
      ws.onopen = () => { clearTimeout(t); res(); };
      ws.onerror = () => fail('ws error');
    });

    if (stopped) { retire(entry, target.id); throw new Error('stopped'); }

    ws.onmessage = ev => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.method === 'Runtime.executionContextCreated') {
          const ctx = msg.params.context;
          if (ctx.auxData?.isDefault && ctx.auxData.frameId === entry.frameId) {
            entry.context = ctx.origin === entry.origin ? ctx.uniqueId : null;
            entry.lastSettingsJson = '';
          }
        } else if (
          msg.method === 'Runtime.executionContextsCleared'
          || (msg.method === 'Runtime.executionContextDestroyed' && msg.params.executionContextUniqueId === entry.context)
        ) {
          entry.context = null;
        } else if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === BINDING_NAME) {
          try {
            const payload = JSON.parse(msg.params.payload);
            if (payload?.action === 'telemetry') onTelemetry?.(payload);
            else if (payload?.action === 'patch' && payload.patch) onPatch?.(payload.patch);
          } catch {}
        }
        const cb = entry.pending.get(msg.id);
        if (cb) { entry.pending.delete(msg.id); cb(msg); }
      } catch {}
    };
    ws.onerror = ws.onclose = () => retire(entry, target.id);
    sockets.set(target.id, entry);

    const tree = await command(entry, 'Page.getFrameTree', {});
    entry.frameId = tree?.frameTree?.frame?.id;
    if (!entry.frameId || !(await command(entry, 'Runtime.enable', {}))) {
      retire(entry, target.id);
      throw new Error('Runtime.enable failed');
    }
    await command(entry, 'Runtime.addBinding', { name: BINDING_NAME });
    return entry;
  };

  const listTargetPages = async () => {
    const ports = resolveDevToolsPorts();
    if (lastWorkingPort && !ports.includes(lastWorkingPort)) ports.unshift(lastWorkingPort);
    if (!ports.length) {
      cdpState = 'missing_port';
      return [];
    }
    const origins = await resolveOrigins();
    for (const port of ports) {
      try {
        const res = await loopbackFetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
        if (!res.ok) continue;
        const targets = await res.json();
        if (!Array.isArray(targets)) continue;
        const matched = targets.filter(t =>
          t?.type === 'page'
          && typeof t.id === 'string'
          && t.url && t.webSocketDebuggerUrl
          && isSameLoopbackOrigin(t.url, origins),
        );
        if (matched.length > 0) {
          lastWorkingPort = port;
          cdpState = 'connected';
          const ids = new Set(matched.map(t => t.id));
          for (const [id, entry] of sockets) {
            if (!ids.has(id)) retire(entry, id);
          }
          return matched;
        }
      } catch {}
    }
    cdpState = 'no_target';
    return [];
  };

  const tick = async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      const pages = await listTargetPages();
      const settings = readSettings();
      const settingsJson = JSON.stringify(settings);
      const bundle = buildWidgetBundle(owner, settings);
      let ok = 0;

      for (const target of pages) {
        if (stopped) break;
        try {
          const entry = sockets.get(target.id) || (await connect(target));
          const ctx = entry.context;
          if (!ctx) continue;
          const status = await evaluate(entry, ctx, `globalThis.${RUNTIME_KEY} ? { owner: globalThis.${RUNTIME_KEY}.owner, hash: globalThis.${RUNTIME_KEY}.hash } : null`);
          if (status === undefined || stopped) continue;
          if (status?.owner > owner) { await stop(); return; }

          if (!status || status.owner !== owner || status.hash !== bundle.hash) {
            const installed = await evaluate(entry, ctx, bundle.code);
            if (installed === 'superseded') { await stop(); return; }
            if (installed) {
              entry.lastSettingsJson = settingsJson;
              ok++;
            }
          } else {
            if (entry.lastSettingsJson !== settingsJson) {
              await evaluate(entry, ctx, `globalThis.${RUNTIME_KEY}?.updateSettings(${settingsJson})`);
              entry.lastSettingsJson = settingsJson;
            }
            ok++;
          }
        } catch {
          const entry = sockets.get(target.id);
          if (entry) retire(entry, target.id);
        }
      }
      attachedCount = ok;
    } finally {
      busy = false;
    }
  };

  const shakeAll = async () => {
    for (const entry of sockets.values()) {
      if (entry.context && !entry.closed) {
        await evaluate(entry, entry.context, `globalThis.${RUNTIME_KEY}?.shake()`);
      }
    }
  };

  const scoreAll = async (delta, reason) => {
    for (const entry of sockets.values()) {
      if (entry.context && !entry.closed) {
        await evaluate(entry, entry.context, `globalThis.${RUNTIME_KEY}?.score(${Number(delta) || 0},${JSON.stringify(String(reason || ''))})`);
      }
    }
  };

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try {
        await evaluate(entry, entry.context, `globalThis.${RUNTIME_KEY}?.owner===${owner}&&globalThis.${RUNTIME_KEY}.dispose()`);
      } finally {
        retire(entry, id);
      }
    }));
  };

  const timer = setInterval(() => void tick(), 2000);
  void tick();

  return {
    tick,
    shakeAll,
    scoreAll,
    stop,
    status: () => ({ cdpState, attachedCount }),
  };
}

function buildSidebarHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>AI Trust Bottle</title>
<style>
  :root {
    --bg: #0b1120;
    --card: rgba(30, 41, 59, 0.72);
    --border: rgba(148, 163, 184, 0.22);
    --text: #f1f5f9;
    --muted: #94a3b8;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 16px;
    background: radial-gradient(circle at top right, rgba(16,185,129,0.16), transparent 55%), var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif;
    min-height: 100vh;
  }
  .hero {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px;
    border-radius: 16px;
    background: var(--card);
    border: 1px solid var(--border);
    backdrop-filter: blur(14px);
  }
  .title { font-size: 16px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #10b981; display: inline-block; }
  .sub { font-size: 12px; color: var(--muted); margin-top: 4px; line-height: 1.5; }
  .card {
    margin-top: 12px;
    padding: 14px;
    border-radius: 14px;
    background: var(--card);
    border: 1px solid var(--border);
  }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
  .row:last-child { margin-bottom: 0; }
  .label { font-size: 12px; color: var(--muted); }
  .val { font-size: 13px; font-weight: 700; }
  .val.ok { color: #34d399; }
  .val.warn { color: #f87171; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; }
  button {
    appearance: none;
    border: 1px solid var(--border);
    background: rgba(255,255,255,0.06);
    color: var(--text);
    padding: 8px 10px;
    border-radius: 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.16s ease;
  }
  button:hover { background: rgba(255,255,255,0.12); border-color: rgba(52,211,153,0.5); }
  button.primary { background: linear-gradient(135deg, rgba(16,185,129,0.32), rgba(52,211,153,0.22)); border-color: rgba(52,211,153,0.55); }
  .hint { margin-top: 14px; font-size: 11px; color: var(--muted); text-align: center; line-height: 1.6; }
</style>
</head>
<body>
  <div class="hero">
    <svg width="46" height="68" viewBox="0 0 64 100" fill="none">
      <circle cx="32" cy="9" r="5" stroke="#94a3b8" stroke-width="2.4"/>
      <rect x="22" y="17" width="20" height="9" rx="3" fill="#cbd5e1"/>
      <path d="M25.5 27 H38.5 V34 C46.5 37.5 51 44.5 51 54 V79 C51 87.5 44.5 93.5 36.5 93.5 H27.5 C19.5 93.5 13 87.5 13 79 V54 C13 44.5 17.5 37.5 25.5 34 Z" fill="rgba(16,185,129,0.48)" stroke="rgba(167,243,208,0.65)" stroke-width="2.2"/>
      <path d="M32 51 C32 51 37 56.8 37 60.2 C37 63 34.8 65.2 32 65.2 C29.2 65.2 27 63 27 60.2 C27 56.8 32 51 32 51 Z" fill="#fff" fill-opacity="0.4" stroke="#fff" stroke-width="1.3"/>
    </svg>
    <div>
      <div class="title"><span class="dot"></span><span>AI Trust Bottle</span></div>
      <div class="sub">根据平时工作中 AI 的可靠性实时加分减分 · 常驻右上角</div>
    </div>
  </div>

  <div class="card">
    <div class="row"><span class="label">右上角挂载状态</span><span class="val" id="cdpState">检测中...</span></div>
    <div class="row"><span class="label">当前对话模型</span><span class="val" id="modelName">检测中...</span></div>
    <div class="row"><span class="label">信任水位</span><span class="val ok" id="trustVal">85%</span></div>
  </div>

  <div class="card">
    <div class="label">一键奖惩（连续 3 次好评触发彩蛋 ✨）</div>
    <div class="grid2">
      <button class="primary" onclick="score(5,'一次跑通')">✓ 一次跑通 +5%</button>
      <button class="primary" onclick="score(10,'神来之笔')">✦ 神来之笔 +10%</button>
    </div>
    <div class="grid">
      <button onclick="score(-5,'理解跑偏')">↳ 理解跑偏 -5%</button>
      <button onclick="score(-15,'编造幻觉')">☁ 编造幻觉 -15%</button>
      <button onclick="score(-20,'改坏代码')">✕ 改坏代码 -20%</button>
    </div>
    <div class="label" style="margin-top:12px;">手动微调水位</div>
    <div style="display:flex;align-items:center;gap:8px;margin:8px 0 10px;">
      <button id="btnMinus" style="width:36px;padding:6px 0;">−</button>
      <input id="trustSlider" type="range" min="0" max="100" step="1" value="85" style="flex:1;accent-color:#10b981;" />
      <button id="btnPlus" style="width:36px;padding:6px 0;">+</button>
    </div>
    <div class="grid2">
      <button class="primary" id="btnShake">🫧 摇一摇水瓶</button>
      <button id="btnToggle">暂时隐藏挂件</button>
    </div>
    <div class="grid2">
      <button id="btnSize">尺寸：标准</button>
      <button id="btnReset">↗ 复位右上角</button>
    </div>
  </div>

  <div class="hint">
    提示：在主界面右上角单击水瓶展开奖惩卡片，滚轮直接调水位，双击摇晃，按住拖动定位。
  </div>

<script>
  const api = async (path, body) => {
    const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    return res.json();
  };
  let cur = null;
  const render = data => {
    cur = data;
    const ok = data.status?.attachedCount > 0;
    const cdp = document.getElementById('cdpState');
    cdp.textContent = ok ? ('已挂载 (' + data.status.attachedCount + ' 个窗口)') : ('等待连接 (' + (data.status?.cdpState || 'init') + ')');
    cdp.className = 'val ' + (ok ? 'ok' : 'warn');
    document.getElementById('modelName').textContent = data.telemetry?.modelName || '当前对话模型';
    const tv = document.getElementById('trustVal');
    const trust = data.telemetry?.trust ?? data.settings?.trust ?? 85;
    const streak = data.telemetry?.streak ?? data.settings?.streak ?? 0;
    tv.textContent = trust + '%' + (streak >= 3 ? (' · 🔥' + streak + '连稳') : '');
    tv.className = 'val ' + (trust >= 40 ? 'ok' : 'warn');
    document.getElementById('btnToggle').textContent = data.settings?.visible === false ? '显示右上角挂件' : '暂时隐藏挂件';
    document.getElementById('btnSize').textContent = data.settings?.size === 'sm' ? '尺寸：迷你' : '尺寸：标准';
    const sl = document.getElementById('trustSlider');
    if (sl && document.activeElement !== sl) sl.value = String(trust);
  };
  const refresh = async () => { try { render(await api('/api/state')); } catch {} };
  window.score = async (delta, reason) => { await api('/api/score', { delta, reason }); setTimeout(refresh, 300); };
  const setTrust = async val => {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(val))));
    render(await api('/api/settings', { trust: clamped }));
  };
  document.getElementById('btnMinus').onclick = () => setTrust((cur?.telemetry?.trust ?? 85) - 10);
  document.getElementById('btnPlus').onclick = () => setTrust((cur?.telemetry?.trust ?? 85) + 10);
  document.getElementById('trustSlider').oninput = e => setTrust(e.target.value);
  document.getElementById('btnShake').onclick = () => api('/api/shake', {});
  document.getElementById('btnToggle').onclick = async () => render(await api('/api/settings', { visible: cur?.settings?.visible === false }));
  document.getElementById('btnSize').onclick = async () => render(await api('/api/settings', { size: cur?.settings?.size === 'sm' ? 'md' : 'sm' }));
  document.getElementById('btnReset').onclick = async () => render(await api('/api/settings', { right: 18, top: 54, visible: true }));
  refresh();
  setInterval(refresh, 2500);
</script>
</body>
</html>`;
}

installProcessGuards();

let latestTelemetry = {
  tier: 'high',
  trust: 85,
  streak: 0,
  modelName: '当前对话模型',
  vendor: '实战计分',
};

const injector = startInjector({
  onTelemetry: data => {
    latestTelemetry = { ...latestTelemetry, ...data };
  },
  onPatch: patch => {
    updateSettings(patch);
    void injector.tick();
  },
});

if (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT && process.env.ANTIGRAVITY_SIDECAR_UI_TOKEN?.trim()) {
  const { SidecarApp } = await import('sidecar_sdk');
  const app = new SidecarApp();
  const html = buildSidebarHtml();

  app.page('/', () => html);
  app.api('/api/state', () => ({
    settings: readSettings(),
    telemetry: latestTelemetry,
    status: injector.status(),
  }), 'GET');
  app.api('/api/settings', data => {
    const settings = updateSettings(data);
    void injector.tick();
    return { settings, telemetry: latestTelemetry, status: injector.status() };
  }, 'POST');
  app.api('/api/shake', async () => {
    await injector.shakeAll();
    return { ok: true };
  }, 'POST');
  app.api('/api/score', async data => {
    await injector.scoreAll(data?.delta, data?.reason);
    return { ok: true };
  }, 'POST');

  await app.run();
}

const shutdown = async () => {
  try { await injector.stop(); } finally { process.exit(0); }
};
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => void shutdown());
