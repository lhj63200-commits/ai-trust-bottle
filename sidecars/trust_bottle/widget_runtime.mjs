import { createHash } from 'node:crypto';

function pageInstallTrustBottleRuntime(owner, hash, initialSettings) {
  const HOST_ID = 'ai-trust-bottle-host';
  const RUNTIME_KEY = '__aiTrustBottleRuntime';
  const BINDING_NAME = '__aiTrustBottleInvoke';
  const STORAGE_KEY = 'ai_trust_bottle_state_v1';

  const existing = globalThis[RUNTIME_KEY];
  if (existing) {
    if (existing.owner > owner) return 'superseded';
    if (existing.owner === owner && existing.hash === hash) {
      if (initialSettings) existing.updateSettings(initialSettings);
      return 'already';
    }
    try { existing.dispose(); } catch {}
  }

  const MODEL_HINT_RE = /\b(gemini|gemma|neon|argon|hydrogen|carbon|claude|gpt|openai|deepseek|llama|qwen|mistral|grok|kimi|sonnet|opus|haiku|o1|o3|o4)\b/i;

  const REWARD_EVENTS = [
    { id: 'pass', label: '一次跑通', delta: 5, icon: '✓' },
    { id: 'brilliant', label: '神来之笔', delta: 10, icon: '✦' },
  ];
  const PENALTY_EVENTS = [
    { id: 'drift', label: '理解跑偏', delta: -5, icon: '↳' },
    { id: 'hallucinate', label: '编造幻觉', delta: -15, icon: '☁' },
    { id: 'broke', label: '改坏代码', delta: -20, icon: '✕' },
  ];

  const SHAKE_QUOTES_HIGH = [
    '状态在线，水质清澈见底 💧',
    '这波很稳，可以放心交给它 ✦',
    '靠谱值拉满，继续保持节奏！',
    '绿意满满，今天 AI 很给力 🌿',
  ];
  const SHAKE_QUOTES_LOW = [
    '水位偏低，关键改动记得自己盯紧 ⚠',
    '最近翻车有点多，先多跑几遍测试！',
    '瓶子快见底了，谨慎采纳输出 🪫',
  ];

  const loadLocal = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  const saveLocal = patch => {
    try {
      const next = { ...loadLocal(), ...patch };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const localState = loadLocal();
  let settings = {
    visible: true,
    size: 'md', // 'sm' | 'md'
    trust: 85,
    streak: 0,
    history: [], // [{ ts, delta, reason, model, prevTrust, prevStreak, trustAfter }]
    right: 18,
    top: 54,
    ...(initialSettings && typeof initialSettings === 'object' ? initialSettings : {}),
    ...(localState && typeof localState === 'object' ? localState : {}),
  };

  if (!Array.isArray(settings.history)) settings.history = [];
  if (typeof settings.streak !== 'number' || !Number.isFinite(settings.streak)) settings.streak = 0;
  if (typeof settings.trust !== 'number' || !Number.isFinite(settings.trust)) settings.trust = 85;

  let disposed = false;
  let popoverOpen = false;
  let quoteIdx = 0;
  let toastTimer = null;
  let shakeTimer = null;
  let celebrateTimer = null;
  let lastDetectedKey = '';
  let lastTrustState = null;

  const detectDark = () => {
    try {
      const html = document.documentElement;
      const body = document.body;
      if (html.classList.contains('dark') || body?.classList.contains('dark')) return true;
      if (html.getAttribute('data-theme') === 'dark' || html.style.colorScheme === 'dark') return true;
      const bg = getComputedStyle(body || html).backgroundColor || '';
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg);
      if (m) {
        const lum = 0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3];
        if (lum > 0) return lum < 140;
      }
      return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? true;
    } catch {
      return true;
    }
  };

  const readModelFromFiber = el => {
    try {
      if (!el) return null;
      const key = Object.keys(el).find(k => k.startsWith('__reactFiber$'));
      let fiber = key && el[key];
      if (!fiber) return null;
      if (fiber.alternate) {
        let root = fiber;
        while (root.return) root = root.return;
        if (root.stateNode?.current && root !== root.stateNode.current) fiber = fiber.alternate;
      }
      for (let node = fiber; node; node = node.return) {
        const props = node.memoizedProps;
        if (!props || typeof props !== 'object') continue;
        const cand = props.value && typeof props.value === 'object' ? props.value : props;
        if (cand.selectedModel && (cand.selectedModel.label || cand.selectedModel.modelId)) {
          let label = String(cand.selectedModel.label || '').trim();
          const modelId = String(cand.selectedModel.modelId || '').trim();
          if (/^gemini-pro-(?:coordinator|orchestrator)/i.test(modelId) && Array.isArray(cand.orchestratorPlanners)) {
            const pickVal = cand.orchestratorPick?.model;
            const planner = cand.orchestratorPlanners.find(o => o && o.value === pickVal) || cand.orchestratorDefaultPlanner;
            if (planner?.label) label = String(planner.label).trim();
          }
          if (label || modelId) return label || modelId;
        }
      }
    } catch {}
    return '';
  };

  const detectCurrentModel = () => {
    try {
      const pickers = [...document.querySelectorAll('button[data-testid="model-picker-button"]')];
      for (const btn of pickers) {
        if (!btn.isConnected) continue;
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        const fromFiber = readModelFromFiber(btn);
        if (fromFiber) return fromFiber;
        const txt = String(btn.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) return txt;
      }
      const fallbackBtns = document.querySelectorAll('button[aria-haspopup], button[title*="Model"], button[aria-label*="Model"], button[aria-label*="模型"]');
      for (const btn of fallbackBtns) {
        const txt = String(btn.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt && txt.length <= 48 && MODEL_HINT_RE.test(txt)) return txt;
      }
    } catch {}
    return '';
  };

  const describeLevel = trust => {
    if (trust >= 100) return 'AI许愿王 ✨';
    if (trust >= 95) return '信任满格 · 状态极佳 💧';
    if (trust >= 70) return '高度信任 · 表现稳健 💧';
    if (trust >= 40) return '半信半疑 · 保持观察 👀';
    if (trust >= 15) return '信任告急 · 水位偏低警戒 ⚠';
    return '彻底见底 · 一滴都不信了！🪫';
  };

  const evaluateTrust = () => {
    const modelName = detectCurrentModel() || '当前对话模型';
    const trust = Math.max(0, Math.min(100, Math.round(Number(settings.trust ?? 85))));
    const tier = trust >= 70 ? 'high' : (trust >= 40 ? 'mid' : 'low');
    return {
      tier,
      trust,
      modelName,
      vendor: settings.streak >= 7 ? '🎉 JEPA开源' : (settings.streak >= 3 ? `🔥 ${settings.streak}连稳` : (trust >= 100 ? 'AI许愿王' : '实战计分')),
      badge: tier === 'high' ? `${trust}%` : (tier === 'mid' ? `◐ ${trust}%` : `⚠ ${trust}%`),
      statusTitle: describeLevel(trust),
      streak: settings.streak,
    };
  };

  document.getElementById(HOST_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.setAttribute('data-ai-trust-bottle', '1');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483640;pointer-events:none;user-select:none;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
      }
      * { box-sizing: border-box; }

      .anchor {
        position: fixed;
        top: 54px;
        right: 18px;
        pointer-events: auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        touch-action: none;
        transition: opacity 0.25s ease;
      }
      .anchor.hidden { display: none !important; }

      .pendant-btn {
        position: relative;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 4px 6px 6px;
        border-radius: 18px;
        cursor: grab;
        border: 1px solid var(--card-border);
        background: var(--card-bg);
        backdrop-filter: blur(18px) saturate(160%);
        -webkit-backdrop-filter: blur(18px) saturate(160%);
        box-shadow: var(--card-shadow);
        transform-origin: 50% 6px;
        transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.35s ease, border-color 0.35s ease, background 0.3s ease;
      }
      .pendant-btn:active { cursor: grabbing; }
      .pendant-btn:hover {
        transform: rotate(-2.5deg) translateY(-1px) scale(1.03);
        box-shadow: var(--card-shadow-hover);
      }

      .anchor.streak-hot .pendant-btn {
        border-color: rgba(52, 211, 153, 0.72);
        box-shadow: 0 0 22px rgba(16, 185, 129, 0.45), 0 0 8px rgba(251, 191, 36, 0.28), inset 0 1px 0 rgba(255,255,255,0.28);
      }
      .anchor.streak-jepa .pendant-btn {
        border-color: rgba(251, 191, 36, 0.92);
        box-shadow: 0 0 28px rgba(16, 185, 129, 0.58), 0 0 18px rgba(251, 191, 36, 0.52), inset 0 1px 0 rgba(255,255,255,0.45);
      }
      .anchor.streak-jepa .streak-pill {
        background: linear-gradient(135deg, #F59E0B, #10B981, #38BDF8);
        color: #FFFFFF;
        padding: 1px 6px;
        letter-spacing: 0.02em;
      }

      .anchor.celebrating .pendant-btn {
        animation: celebrateBounce 1.15s cubic-bezier(0.22, 1, 0.36, 1) both;
        border-color: rgba(251, 191, 36, 0.85);
        box-shadow: 0 0 30px rgba(16, 185, 129, 0.65), 0 0 16px rgba(251, 191, 36, 0.55);
      }
      .anchor.shaking .pendant-btn {
        animation: bottleSwing 0.9s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
      }
      .anchor.warn-jolt .pendant-btn {
        animation: warnJolt 0.55s ease-in-out both;
      }

      @keyframes bottleSwing {
        0% { transform: rotate(0deg); }
        15% { transform: rotate(12deg); }
        32% { transform: rotate(-10deg); }
        50% { transform: rotate(7deg); }
        68% { transform: rotate(-4.5deg); }
        84% { transform: rotate(2deg); }
        100% { transform: rotate(0deg); }
      }
      @keyframes celebrateBounce {
        0% { transform: scale(1) rotate(0deg); }
        18% { transform: scale(1.12) rotate(-7deg) translateY(-4px); }
        38% { transform: scale(1.10) rotate(7deg) translateY(-6px); }
        58% { transform: scale(1.06) rotate(-4deg) translateY(-2px); }
        78% { transform: scale(1.03) rotate(2deg); }
        100% { transform: scale(1) rotate(0deg); }
      }
      @keyframes warnJolt {
        0%, 100% { transform: translateX(0); }
        20% { transform: translateX(-4px) rotate(-3deg); }
        45% { transform: translateX(4px) rotate(3deg); }
        70% { transform: translateX(-2px) rotate(-1.5deg); }
      }

      .streak-pill {
        position: absolute;
        top: -7px;
        right: -7px;
        padding: 1px 5px;
        border-radius: 999px;
        font-size: 9.5px;
        font-weight: 800;
        color: #FEF3C7;
        background: linear-gradient(135deg, #10B981, #F59E0B);
        border: 1px solid rgba(254, 243, 199, 0.65);
        box-shadow: 0 3px 10px rgba(245, 158, 11, 0.45);
        display: none;
        align-items: center;
        gap: 1px;
        z-index: 3;
      }
      .anchor.streak-hot .streak-pill {
        display: inline-flex;
        animation: streakPop 0.4s cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes streakPop {
        0% { transform: scale(0.4); opacity: 0; }
        70% { transform: scale(1.18); opacity: 1; }
        100% { transform: scale(1); opacity: 1; }
      }

      .confetti-layer {
        position: absolute;
        inset: -12px;
        pointer-events: none;
        overflow: visible;
        z-index: 4;
      }
      .spark {
        position: absolute;
        left: 50%;
        top: 32%;
        font-size: 11px;
        opacity: 0;
        transform: translate(-50%, -50%) scale(0.4);
      }
      .anchor.celebrating .spark {
        animation: sparkFly 1.1s cubic-bezier(0.16, 1, 0.3, 1) forwards;
      }
      @keyframes sparkFly {
        0% { opacity: 0; transform: translate(-50%, -50%) scale(0.4); }
        20% { opacity: 1; }
        100% { opacity: 0; transform: translate(calc(-50% + var(--tx)), calc(-50% + var(--ty))) scale(1.15) rotate(var(--rot)); }
      }

      .bottle-wrap {
        position: relative;
        width: 48px;
        height: 76px;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: width 0.25s ease, height 0.25s ease;
      }
      .anchor.size-sm .bottle-wrap { width: 38px; height: 60px; }

      .bottle-svg {
        width: 100%;
        height: 100%;
        overflow: visible;
        filter: drop-shadow(0 4px 10px var(--glow-color));
        transition: filter 0.5s ease;
      }

      .liquid-group { transition: transform 0.85s cubic-bezier(0.22, 1, 0.36, 1); }
      .wave-back { animation: waveMoveBack 5.2s linear infinite; }
      .wave-front { animation: waveMoveFront 3.4s linear infinite; }
      .anchor.shaking .wave-front, .anchor.celebrating .wave-front { animation-duration: 0.85s; }
      .anchor.shaking .wave-back, .anchor.celebrating .wave-back { animation-duration: 1.2s; }

      @keyframes waveMoveFront {
        0% { transform: translateX(0px); }
        100% { transform: translateX(-56px); }
      }
      @keyframes waveMoveBack {
        0% { transform: translateX(-56px); }
        100% { transform: translateX(0px); }
      }

      .bubble {
        animation: bubbleRise var(--dur, 3.2s) ease-in infinite;
        animation-delay: var(--delay, 0s);
        transform-origin: center;
      }
      .anchor.shaking .bubble, .anchor.celebrating .bubble { animation-duration: 0.8s !important; }
      @keyframes bubbleRise {
        0% { transform: translateY(14px) scale(0.5); opacity: 0; }
        20% { opacity: 0.9; }
        80% { opacity: 0.75; }
        100% { transform: translateY(-28px) scale(1.1); opacity: 0; }
      }

      .sparkle-pulse {
        animation: sparkleGlow 2.6s ease-in-out infinite;
        transform-origin: 32px 58px;
      }
      @keyframes sparkleGlow {
        0%, 100% { opacity: 0.85; transform: scale(1); }
        50% { opacity: 1; transform: scale(1.12); }
      }

      .badge {
        margin-top: 2px;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.02em;
        line-height: 1.3;
        white-space: nowrap;
        color: var(--badge-fg);
        background: var(--badge-bg);
        border: 1px solid var(--badge-border);
        display: inline-flex;
        align-items: center;
        gap: 3px;
        transition: all 0.35s ease;
      }
      .anchor.size-sm .badge { font-size: 9px; padding: 1px 5px; }

      .hover-tip {
        position: absolute;
        right: calc(100% + 10px);
        top: 50%;
        transform: translateY(-50%) translateX(6px);
        opacity: 0;
        pointer-events: none;
        white-space: nowrap;
        padding: 5px 10px;
        border-radius: 10px;
        font-size: 11px;
        font-weight: 600;
        color: var(--text-primary);
        background: var(--pop-bg);
        border: 1px solid var(--pop-border);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
        backdrop-filter: blur(16px);
        transition: opacity 0.2s ease, transform 0.2s ease;
      }
      .pendant-btn:hover .hover-tip { opacity: 1; transform: translateY(-50%) translateX(0); }
      .anchor.pop-open .hover-tip { opacity: 0 !important; }

      .toast {
        position: absolute;
        right: calc(100% + 12px);
        top: 10px;
        max-width: 240px;
        padding: 7px 11px;
        border-radius: 12px;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1.4;
        color: var(--text-primary);
        background: var(--pop-bg);
        border: 1px solid var(--badge-border);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
        backdrop-filter: blur(18px);
        opacity: 0;
        transform: translateX(8px) scale(0.95);
        pointer-events: none;
        transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .toast.show { opacity: 1; transform: translateX(0) scale(1); }

      .popover {
        position: absolute;
        top: calc(100% + 10px);
        right: 0;
        width: 282px;
        padding: 13px;
        border-radius: 16px;
        background: var(--pop-bg);
        border: 1px solid var(--pop-border);
        box-shadow: 0 18px 44px rgba(0, 0, 0, 0.40);
        backdrop-filter: blur(22px) saturate(160%);
        -webkit-backdrop-filter: blur(22px) saturate(160%);
        color: var(--text-primary);
        opacity: 0;
        transform: translateY(-6px) scale(0.96);
        pointer-events: none;
        transition: opacity 0.2s ease, transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .anchor.pop-open .popover {
        opacity: 1;
        transform: translateY(0) scale(1);
        pointer-events: auto;
      }

      .pop-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 9px;
      }
      .pop-title {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 12.5px;
        font-weight: 700;
      }
      .dot-emerald {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #10B981;
        box-shadow: 0 0 8px rgba(16, 185, 129, 0.65);
        display: inline-block;
      }
      .pop-close {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--text-muted);
        cursor: pointer;
        font-size: 14px;
        padding: 2px 5px;
        border-radius: 6px;
        line-height: 1;
      }
      .pop-close:hover { background: var(--btn-bg); color: var(--text-primary); }

      .stat-box {
        padding: 9px 11px;
        border-radius: 12px;
        background: var(--panel-bg);
        border: 1px solid var(--panel-border);
        margin-bottom: 9px;
      }
      .stat-top {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }
      .stat-pct {
        font-size: 23px;
        font-weight: 800;
        letter-spacing: -0.02em;
        color: var(--accent-fg);
      }
      .stat-vendor {
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        background: var(--badge-bg);
        color: var(--badge-fg);
        border: 1px solid var(--badge-border);
      }
      .stat-model {
        margin-top: 4px;
        font-size: 11px;
        font-weight: 600;
        color: var(--text-primary);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .stat-desc { margin-top: 2px; font-size: 10.5px; color: var(--text-muted); }

      .meter-track {
        margin-top: 7px;
        height: 6px;
        border-radius: 999px;
        background: var(--track-bg);
        overflow: hidden;
      }
      .meter-fill {
        height: 100%;
        border-radius: 999px;
        background: var(--meter-grad);
        transition: width 0.75s cubic-bezier(0.22, 1, 0.36, 1);
      }

      .sec-label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 10px;
        font-weight: 700;
        letter-spacing: 0.04em;
        color: var(--text-muted);
        margin: 8px 0 5px;
      }
      .sec-mini-act {
        appearance: none;
        border: none;
        background: transparent;
        color: var(--text-muted);
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;
        padding: 1px 4px;
        border-radius: 5px;
      }
      .sec-mini-act:hover { color: var(--text-primary); background: var(--btn-bg); }

      .reason-row { display: grid; gap: 5px; margin-bottom: 5px; }
      .reason-row.good { grid-template-columns: 1fr 1fr; }
      .reason-row.bad { grid-template-columns: repeat(3, 1fr); }

      .reason-btn {
        appearance: none;
        border: 1px solid var(--panel-border);
        background: var(--btn-bg);
        color: var(--text-primary);
        padding: 6px 5px;
        border-radius: 9px;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        transition: all 0.16s ease;
      }
      .reason-btn .r-name { font-size: 10.5px; font-weight: 700; line-height: 1.2; }
      .reason-btn .r-delta { font-size: 10px; font-weight: 800; opacity: 0.9; }
      .reason-btn.good {
        background: rgba(16, 185, 129, 0.13);
        border-color: rgba(52, 211, 153, 0.35);
      }
      .reason-btn.good .r-delta { color: #34D399; }
      .reason-btn.good:hover {
        background: rgba(16, 185, 129, 0.25);
        border-color: rgba(52, 211, 153, 0.65);
        transform: translateY(-1px);
      }
      .reason-btn.bad {
        background: rgba(239, 68, 68, 0.11);
        border-color: rgba(248, 113, 113, 0.32);
      }
      .reason-btn.bad .r-delta { color: #F87171; }
      .reason-btn.bad:hover {
        background: rgba(239, 68, 68, 0.22);
        border-color: rgba(248, 113, 113, 0.6);
        transform: translateY(-1px);
      }
      .anchor.theme-light .reason-btn.good .r-delta { color: #059669; }
      .anchor.theme-light .reason-btn.bad .r-delta { color: #DC2626; }

      .adjust-row { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
      .step-btn {
        appearance: none;
        border: 1px solid var(--panel-border);
        background: var(--btn-bg);
        color: var(--text-primary);
        width: 28px;
        height: 24px;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 800;
        cursor: pointer;
        flex: none;
        transition: all 0.15s ease;
      }
      .step-btn:hover { background: var(--btn-hover); border-color: var(--badge-border); }
      .trust-slider {
        flex: 1;
        width: 100%;
        height: 5px;
        border-radius: 999px;
        accent-color: var(--accent-fg);
        cursor: pointer;
      }

      .history-list {
        display: flex;
        flex-direction: column;
        gap: 4px;
        max-height: 76px;
        overflow-y: auto;
      }
      .h-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 7px;
        border-radius: 7px;
        background: var(--panel-bg);
        font-size: 10.5px;
      }
      .h-left { display: flex; align-items: center; gap: 5px; min-width: 0; }
      .h-time { color: var(--text-muted); font-size: 9.5px; flex: none; }
      .h-reason { color: var(--text-primary); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .h-delta { font-weight: 800; flex: none; }
      .h-delta.pos { color: #34D399; }
      .h-delta.neg { color: #F87171; }
      .anchor.theme-light .h-delta.pos { color: #059669; }
      .anchor.theme-light .h-delta.neg { color: #DC2626; }
      .h-empty { font-size: 10px; color: var(--text-muted); text-align: center; padding: 5px 0; }

      .act-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; margin-top: 8px; }
      .pill-btn {
        appearance: none;
        border: 1px solid var(--panel-border);
        background: var(--btn-bg);
        color: var(--text-primary);
        font-size: 10.5px;
        font-weight: 600;
        padding: 5px 4px;
        border-radius: 8px;
        cursor: pointer;
        transition: all 0.16s ease;
        text-align: center;
      }
      .pill-btn:hover { background: var(--btn-hover); border-color: var(--badge-border); }
      .foot-hint { margin-top: 7px; font-size: 9.5px; color: var(--text-muted); text-align: center; }

      .anchor.theme-dark {
        --card-bg: rgba(15, 23, 42, 0.62);
        --card-border: rgba(148, 163, 184, 0.24);
        --card-shadow: 0 8px 24px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255,255,255,0.12);
        --card-shadow-hover: 0 12px 30px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255,255,255,0.2);
        --pop-bg: rgba(15, 23, 42, 0.92);
        --pop-border: rgba(148, 163, 184, 0.26);
        --panel-bg: rgba(30, 41, 59, 0.65);
        --panel-border: rgba(148, 163, 184, 0.18);
        --btn-bg: rgba(255, 255, 255, 0.06);
        --btn-hover: rgba(255, 255, 255, 0.13);
        --track-bg: rgba(255, 255, 255, 0.1);
        --text-primary: #F1F5F9;
        --text-muted: #94A3B8;
        --glass-stroke: rgba(167, 243, 208, 0.62);
        --glass-fill: rgba(16, 185, 129, 0.08);
        --cap-fill: #CBD5E1;
        --ring-stroke: #94A3B8;
        --tick-stroke: rgba(241, 245, 249, 0.45);
      }
      .anchor.theme-light {
        --card-bg: rgba(255, 255, 255, 0.80);
        --card-border: rgba(148, 163, 184, 0.36);
        --card-shadow: 0 8px 22px rgba(15, 23, 42, 0.12), inset 0 1px 0 rgba(255,255,255,0.9);
        --card-shadow-hover: 0 12px 28px rgba(15, 23, 42, 0.18), inset 0 1px 0 rgba(255,255,255,1);
        --pop-bg: rgba(255, 255, 255, 0.95);
        --pop-border: rgba(148, 163, 184, 0.35);
        --panel-bg: rgba(241, 245, 249, 0.88);
        --panel-border: rgba(148, 163, 184, 0.25);
        --btn-bg: rgba(15, 23, 42, 0.045);
        --btn-hover: rgba(15, 23, 42, 0.09);
        --track-bg: rgba(15, 23, 42, 0.1);
        --text-primary: #0F172A;
        --text-muted: #64748B;
        --glass-stroke: rgba(5, 150, 105, 0.52);
        --glass-fill: rgba(209, 250, 229, 0.45);
        --cap-fill: #64748B;
        --ring-stroke: #64748B;
        --tick-stroke: rgba(51, 65, 85, 0.45);
      }

      .anchor.state-high {
        --glow-color: rgba(16, 185, 129, 0.45);
        --badge-bg: rgba(16, 185, 129, 0.18);
        --badge-fg: #6EE7B7;
        --badge-border: rgba(52, 211, 153, 0.46);
        --accent-fg: #34D399;
        --meter-grad: linear-gradient(90deg, #059669, #10B981, #6EE7B7);
      }
      .anchor.theme-light.state-high {
        --badge-bg: rgba(16, 185, 129, 0.14);
        --badge-fg: #047857;
        --badge-border: rgba(16, 185, 129, 0.4);
        --accent-fg: #059669;
      }

      .anchor.state-mid {
        --glow-color: rgba(245, 158, 11, 0.40);
        --badge-bg: rgba(245, 158, 11, 0.18);
        --badge-fg: #FCD34D;
        --badge-border: rgba(251, 191, 36, 0.45);
        --accent-fg: #FBBF24;
        --meter-grad: linear-gradient(90deg, #F59E0B, #FBBF24);
      }
      .anchor.theme-light.state-mid {
        --badge-bg: rgba(245, 158, 11, 0.14);
        --badge-fg: #B45309;
        --badge-border: rgba(217, 119, 6, 0.38);
        --accent-fg: #D97706;
      }

      .anchor.state-low {
        --glow-color: rgba(239, 68, 68, 0.44);
        --badge-bg: rgba(239, 68, 68, 0.18);
        --badge-fg: #FCA5A5;
        --badge-border: rgba(248, 113, 113, 0.48);
        --accent-fg: #F87171;
        --meter-grad: linear-gradient(90deg, #F97316, #EF4444);
      }
      .anchor.theme-light.state-low {
        --badge-bg: rgba(239, 68, 68, 0.12);
        --badge-fg: #DC2626;
        --badge-border: rgba(239, 68, 68, 0.38);
        --accent-fg: #DC2626;
      }
    </style>

    <div class="anchor theme-dark state-high" id="anchor">
      <div class="toast" id="toast"></div>

      <div class="pendant-btn" id="pendant" title="单击展开奖惩 · 双击摇一摇 · 滚轮调水位 · 拖拽移动">
        <div class="streak-pill" id="streakPill">🔥3</div>

        <div class="confetti-layer" aria-hidden="true">
          <span class="spark" style="--tx:-26px;--ty:-28px;--rot:-25deg;color:#34D399;">✦</span>
          <span class="spark" style="--tx:28px;--ty:-30px;--rot:25deg;color:#FBBF24;">★</span>
          <span class="spark" style="--tx:-32px;--ty:2px;--rot:-40deg;color:#6EE7B7;">💧</span>
          <span class="spark" style="--tx:34px;--ty:4px;--rot:35deg;color:#FDE047;">✦</span>
          <span class="spark" style="--tx:-10px;--ty:-38px;--rot:15deg;color:#A7F3D0;">★</span>
          <span class="spark" style="--tx:12px;--ty:-36px;--rot:-18deg;color:#34D399;">✦</span>
        </div>

        <div class="hover-tip" id="hoverTip">信任度 · 85%</div>

        <div class="bottle-wrap">
          <svg class="bottle-svg" viewBox="0 0 64 100" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <clipPath id="atb-bottle-clip">
                <path d="M25.5 28 H38.5 V34 C46.5 37.5 51 44.5 51 54 V79 C51 87.5 44.5 93.5 36.5 93.5 H27.5 C19.5 93.5 13 87.5 13 79 V54 C13 44.5 17.5 37.5 25.5 34 Z"/>
              </clipPath>
              <linearGradient id="atb-water-high" x1="32" y1="30" x2="32" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#6EE7B7"/>
                <stop offset="38%" stop-color="#10B981"/>
                <stop offset="78%" stop-color="#059669"/>
                <stop offset="100%" stop-color="#047857"/>
              </linearGradient>
              <linearGradient id="atb-water-high-back" x1="32" y1="30" x2="32" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#A7F3D0" stop-opacity="0.62"/>
                <stop offset="50%" stop-color="#34D399" stop-opacity="0.48"/>
                <stop offset="100%" stop-color="#10B981" stop-opacity="0.62"/>
              </linearGradient>
              <linearGradient id="atb-water-mid" x1="32" y1="30" x2="32" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FDE047"/>
                <stop offset="55%" stop-color="#F59E0B"/>
                <stop offset="100%" stop-color="#B45309"/>
              </linearGradient>
              <linearGradient id="atb-water-mid-back" x1="32" y1="30" x2="32" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FBBF24" stop-opacity="0.55"/>
                <stop offset="100%" stop-color="#D97706" stop-opacity="0.55"/>
              </linearGradient>
              <linearGradient id="atb-water-low" x1="32" y1="30" x2="32" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FB923C"/>
                <stop offset="55%" stop-color="#EF4444"/>
                <stop offset="100%" stop-color="#991B1B"/>
              </linearGradient>
              <linearGradient id="atb-water-low-back" x1="32" y1="30" x2="32" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#FBBF24" stop-opacity="0.55"/>
                <stop offset="100%" stop-color="#DC2626" stop-opacity="0.55"/>
              </linearGradient>
            </defs>

            <circle cx="32" cy="9" r="5.2" stroke="var(--ring-stroke)" stroke-width="2.2"/>
            <line x1="32" y1="14" x2="32" y2="18" stroke="var(--ring-stroke)" stroke-width="2.2"/>
            <rect x="22" y="17.5" width="20" height="9" rx="3.2" fill="var(--cap-fill)"/>
            <line x1="26" y1="22" x2="38" y2="22" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.6" stroke-linecap="round"/>

            <path d="M25.5 27 H38.5 V34 C46.5 37.5 51 44.5 51 54 V79 C51 87.5 44.5 93.5 36.5 93.5 H27.5 C19.5 93.5 13 87.5 13 79 V54 C13 44.5 17.5 37.5 25.5 34 Z" fill="var(--glass-fill)"/>

            <g clip-path="url(#atb-bottle-clip)">
              <g class="liquid-group" id="liquidGroup" style="transform: translateY(42px);">
                <path class="wave-back" id="waveBack"
                  d="M0 4 Q14 0 28 4 T56 4 T84 4 T112 4 T140 4 V90 H0 Z"
                  fill="url(#atb-water-high-back)"/>
                <path class="wave-front" id="waveFront"
                  d="M0 5 Q14 9 28 5 T56 5 T84 5 T112 5 T140 5 V90 H0 Z"
                  fill="url(#atb-water-high)"/>
                <circle class="bubble" cx="22" cy="44" r="2.2" fill="#FFFFFF" fill-opacity="0.72" style="--dur:3.1s;--delay:0s"/>
                <circle class="bubble" cx="35" cy="50" r="1.7" fill="#D1FAE5" fill-opacity="0.88" style="--dur:2.7s;--delay:0.8s"/>
                <circle class="bubble" cx="42" cy="46" r="1.9" fill="#A7F3D0" fill-opacity="0.85" style="--dur:3.5s;--delay:1.4s"/>
                <circle class="bubble" cx="28" cy="54" r="1.5" fill="#FFFFFF" fill-opacity="0.8" style="--dur:2.4s;--delay:0.4s"/>
              </g>

              <g id="emblemHigh" class="sparkle-pulse">
                <path d="M32 51 C32 51 37 56.8 37 60.2 C37 63 34.8 65.2 32 65.2 C29.2 65.2 27 63 27 60.2 C27 56.8 32 51 32 51 Z" fill="#FFFFFF" fill-opacity="0.32" stroke="#FFFFFF" stroke-opacity="0.72" stroke-width="1.3"/>
              </g>
              <g id="emblemLow" style="display:none;">
                <path d="M32 50 L40 64 H24 Z" fill="rgba(239,68,68,0.22)" stroke="#FCA5A5" stroke-width="1.6" stroke-linejoin="round"/>
                <line x1="32" y1="54.5" x2="32" y2="59.2" stroke="#FEF2F2" stroke-width="1.8" stroke-linecap="round"/>
                <circle cx="32" cy="61.8" r="1" fill="#FEF2F2"/>
              </g>
            </g>

            <line x1="44" y1="42" x2="49.5" y2="42" stroke="var(--tick-stroke)" stroke-width="1.3" stroke-linecap="round"/>
            <line x1="45.5" y1="54" x2="49.5" y2="54" stroke="var(--tick-stroke)" stroke-width="1.1" stroke-linecap="round"/>
            <line x1="44" y1="66" x2="49.5" y2="66" stroke="var(--tick-stroke)" stroke-width="1.3" stroke-linecap="round"/>
            <line x1="45.5" y1="78" x2="49.5" y2="78" stroke="var(--tick-stroke)" stroke-width="1.1" stroke-linecap="round"/>

            <path d="M18.5 52 V79" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M25.5 27 H38.5 V34 C46.5 37.5 51 44.5 51 54 V79 C51 87.5 44.5 93.5 36.5 93.5 H27.5 C19.5 93.5 13 87.5 13 79 V54 C13 44.5 17.5 37.5 25.5 34 Z" stroke="var(--glass-stroke)" stroke-width="2"/>
          </svg>
        </div>

        <div class="badge" id="badge">85%</div>
      </div>

      <div class="popover" id="popover">
        <div class="pop-head">
          <div class="pop-title">
            <span class="dot-emerald"></span>
            <span>AI 信任度水瓶</span>
          </div>
          <button class="pop-close" id="btnClose" title="收起">✕</button>
        </div>

        <div class="stat-box">
          <div class="stat-top">
            <div class="stat-pct" id="statPct">85%</div>
            <div class="stat-vendor" id="statVendor">实战计分</div>
          </div>
          <div class="stat-model" id="statModel">检测中...</div>
          <div class="stat-desc" id="statDesc">高度信任 · 表现稳健 💧</div>
          <div class="meter-track">
            <div class="meter-fill" id="meterFill" style="width:85%"></div>
          </div>
        </div>

        <div class="sec-label">
          <span>一键奖惩（连赞 3 次触发彩蛋 ✨）</span>
          <button class="sec-mini-act" id="btnUndo" title="撤销最近一条记录">↩ 撤销</button>
        </div>

        <div class="reason-row good">
          ${REWARD_EVENTS.map(e => `
            <button class="reason-btn good" data-delta="${e.delta}" data-reason="${e.label}">
              <span class="r-name">${e.icon} ${e.label}</span>
              <span class="r-delta">+${e.delta}%</span>
            </button>
          `).join('')}
        </div>
        <div class="reason-row bad">
          ${PENALTY_EVENTS.map(e => `
            <button class="reason-btn bad" data-delta="${e.delta}" data-reason="${e.label}">
              <span class="r-name">${e.icon} ${e.label}</span>
              <span class="r-delta">${e.delta}%</span>
            </button>
          `).join('')}
        </div>

        <div class="sec-label">
          <span>手动微调（也可在瓶上滚轮）</span>
          <button class="sec-mini-act" id="btnFillMax">回满100%</button>
        </div>
        <div class="adjust-row">
          <button class="step-btn" id="btnMinus" title="降低 10%">−</button>
          <input class="trust-slider" id="trustSlider" type="range" min="0" max="100" step="1" value="85" />
          <button class="step-btn" id="btnPlus" title="增加 10%">+</button>
        </div>

        <div class="sec-label">
          <span>最近记录</span>
          <button class="sec-mini-act" id="btnClearHist">清空</button>
        </div>
        <div class="history-list" id="historyList"></div>

        <div class="act-row">
          <button class="pill-btn" id="btnShake">🫧 摇一摇</button>
          <button class="pill-btn" id="btnSize">标准尺寸</button>
          <button class="pill-btn" id="btnResetPos">↗ 复位</button>
        </div>

        <div class="foot-hint">双击瓶子摇晃 · 滚轮快速调水位 · 拖拽定位</div>
      </div>
    </div>
  `;

  document.documentElement.appendChild(host);

  const $ = id => shadow.getElementById(id);
  const anchorEl = $('anchor');
  const pendantEl = $('pendant');
  const streakPillEl = $('streakPill');
  const liquidGroup = $('liquidGroup');
  const waveFront = $('waveFront');
  const waveBack = $('waveBack');
  const emblemHigh = $('emblemHigh');
  const emblemLow = $('emblemLow');
  const badgeEl = $('badge');
  const hoverTipEl = $('hoverTip');
  const toastEl = $('toast');
  const statPctEl = $('statPct');
  const statVendorEl = $('statVendor');
  const statModelEl = $('statModel');
  const statDescEl = $('statDesc');
  const meterFillEl = $('meterFill');
  const trustSliderEl = $('trustSlider');
  const historyListEl = $('historyList');
  const btnSize = $('btnSize');
  const btnUndo = $('btnUndo');

  const notifyHost = payload => {
    try {
      if (typeof globalThis[BINDING_NAME] === 'function') {
        globalThis[BINDING_NAME](JSON.stringify(payload));
      }
    } catch {}
  };

  const persistPatch = patch => {
    Object.assign(settings, patch);
    saveLocal(patch);
    notifyHost({ action: 'patch', patch });
  };

  const clampPosition = (right, top) => {
    const maxRight = Math.max(8, window.innerWidth - 76);
    const maxTop = Math.max(8, window.innerHeight - 110);
    return {
      right: Math.round(Math.min(Math.max(8, right), maxRight)),
      top: Math.round(Math.min(Math.max(8, top), maxTop)),
    };
  };

  const applyPosition = () => {
    const pos = clampPosition(settings.right, settings.top);
    settings.right = pos.right;
    settings.top = pos.top;
    anchorEl.style.right = `${pos.right}px`;
    anchorEl.style.top = `${pos.top}px`;
  };

  const showToast = text => {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  };

  const triggerShake = (withQuote = true) => {
    anchorEl.classList.remove('shaking');
    void anchorEl.offsetWidth;
    anchorEl.classList.add('shaking');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => anchorEl.classList.remove('shaking'), 950);
    if (withQuote && lastTrustState) {
      const pool = lastTrustState.tier === 'low' ? SHAKE_QUOTES_LOW : SHAKE_QUOTES_HIGH;
      const msg = pool[quoteIdx % pool.length];
      quoteIdx++;
      showToast(msg);
    }
  };

  const triggerCelebrate = streak => {
    anchorEl.classList.remove('celebrating');
    void anchorEl.offsetWidth;
    anchorEl.classList.add('celebrating');
    clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(() => anchorEl.classList.remove('celebrating'), streak >= 7 ? 2000 : 1350);

    if (streak === 7) {
      showToast('🎉 7 连好评触发终极彩蛋：JEPA 开源！！');
    } else if (streak > 7) {
      showToast(`🎉 ${streak} 连好评 · JEPA开源 信仰拉满！`);
    } else if (streak === 3) {
      showToast('🔥 3 连好评达成！信任瓶触发翡翠星芒彩蛋 ✨');
    } else if (streak === 4) {
      showToast('✨ 4 连好评稳如老狗！这波表现太香了');
    } else {
      showToast(`🏆 ${streak} 连好评超神！距隐藏彩蛋还差 ${7 - streak} 次 ✨`);
    }
  };

  const triggerWarnJolt = () => {
    anchorEl.classList.remove('warn-jolt');
    void anchorEl.offsetWidth;
    anchorEl.classList.add('warn-jolt');
    setTimeout(() => anchorEl.classList.remove('warn-jolt'), 600);
  };

  const formatTime = ts => {
    try {
      const d = new Date(ts);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    } catch {
      return '';
    }
  };

  const renderHistory = () => {
    const list = Array.isArray(settings.history) ? settings.history.slice(0, 5) : [];
    btnUndo.style.opacity = list.length ? '1' : '0.4';
    if (!list.length) {
      historyListEl.innerHTML = '<div class="h-empty">暂无奖惩记录，点击上方按钮开始记分</div>';
      return;
    }
    historyListEl.innerHTML = list.map(item => {
      const pos = item.delta >= 0;
      const sign = pos ? `+${item.delta}%` : `${item.delta}%`;
      return `
        <div class="h-item">
          <div class="h-left">
            <span class="h-time">${formatTime(item.ts)}</span>
            <span class="h-reason">${String(item.reason || '')}</span>
          </div>
          <span class="h-delta ${pos ? 'pos' : 'neg'}">${sign}</span>
        </div>
      `;
    }).join('');
  };

  const applyScoreEvent = (delta, reason) => {
    const prevTrust = lastTrustState?.trust ?? settings.trust ?? 85;
    const prevStreak = settings.streak || 0;
    const nextTrust = Math.max(0, Math.min(100, Math.round(prevTrust + delta)));
    const nextStreak = delta > 0 ? prevStreak + 1 : 0;
    const entry = {
      ts: Date.now(),
      delta,
      reason,
      model: lastTrustState?.modelName || '',
      prevTrust,
      prevStreak,
      trustAfter: nextTrust,
    };
    const nextHistory = [entry, ...(Array.isArray(settings.history) ? settings.history : [])].slice(0, 20);
    persistPatch({
      trust: nextTrust,
      streak: nextStreak,
      history: nextHistory,
    });
    render();

    if (delta > 0) {
      if (nextStreak >= 3) {
        triggerCelebrate(nextStreak);
      } else {
        triggerShake(false);
        showToast(`${reason} +${delta}%（再赞 ${3 - nextStreak} 次触发连胜彩蛋）`);
      }
    } else {
      triggerWarnJolt();
      const brokeMsg = prevStreak >= 3 ? ` · ${prevStreak}连胜已清零` : '';
      showToast(`${reason} ${delta}%${brokeMsg}`);
    }
  };

  const render = () => {
    if (disposed) return;
    const dark = detectDark();
    anchorEl.classList.toggle('theme-dark', dark);
    anchorEl.classList.toggle('theme-light', !dark);
    anchorEl.classList.toggle('hidden', settings.visible === false);
    anchorEl.classList.toggle('size-sm', settings.size === 'sm');
    anchorEl.classList.toggle('pop-open', popoverOpen);

    const state = evaluateTrust();
    lastTrustState = state;

    anchorEl.classList.toggle('state-high', state.tier === 'high');
    anchorEl.classList.toggle('state-mid', state.tier === 'mid');
    anchorEl.classList.toggle('state-low', state.tier === 'low');
    anchorEl.classList.toggle('streak-hot', state.streak >= 3);
    anchorEl.classList.toggle('streak-jepa', state.streak >= 7);
    streakPillEl.textContent = state.streak >= 7 ? 'JEPA开源' : `🔥${state.streak}`;

    const translateY = Math.round(91 - (state.trust / 100) * 57);
    liquidGroup.style.transform = `translateY(${translateY}px)`;

    const frontGrad = state.tier === 'high'
      ? 'url(#atb-water-high)'
      : (state.tier === 'mid' ? 'url(#atb-water-mid)' : 'url(#atb-water-low)');
    const backGrad = state.tier === 'high'
      ? 'url(#atb-water-high-back)'
      : (state.tier === 'mid' ? 'url(#atb-water-mid-back)' : 'url(#atb-water-low-back)');
    waveFront.setAttribute('fill', frontGrad);
    waveBack.setAttribute('fill', backGrad);
    emblemHigh.style.display = state.tier === 'high' ? '' : 'none';
    emblemLow.style.display = state.tier === 'low' ? '' : 'none';

    badgeEl.textContent = state.badge;
    hoverTipEl.textContent = state.streak >= 7
      ? `${state.modelName} · ${state.trust}% · 🎉 JEPA开源`
      : (state.streak >= 3
        ? `${state.modelName} · ${state.trust}% · 🔥${state.streak}连稳`
        : (state.trust >= 100 ? `${state.modelName} · AI许愿王 ✨` : `${state.modelName} · ${state.trust}%`));

    statPctEl.textContent = `${state.trust}%`;
    statVendorEl.textContent = state.vendor;
    statModelEl.textContent = state.modelName;
    statDescEl.textContent = state.statusTitle;
    meterFillEl.style.width = `${state.trust}%`;
    if (document.activeElement !== trustSliderEl) {
      trustSliderEl.value = String(state.trust);
    }
    btnSize.textContent = settings.size === 'sm' ? '迷你尺寸' : '标准尺寸';
    renderHistory();

    const key = `${state.tier}|${state.trust}|${state.streak}|${state.modelName}`;
    if (key !== lastDetectedKey) {
      lastDetectedKey = key;
      notifyHost({
        action: 'telemetry',
        tier: state.tier,
        trust: state.trust,
        streak: state.streak,
        modelName: state.modelName,
        vendor: state.vendor,
      });
    }
  };

  let dragState = null;
  let clickCount = 0;
  let clickTimer = null;

  pendantEl.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    dragState = {
      startX: ev.clientX,
      startY: ev.clientY,
      startRight: settings.right,
      startTop: settings.top,
      moved: false,
      pointerId: ev.pointerId,
    };
    try { pendantEl.setPointerCapture(ev.pointerId); } catch {}
  });

  pendantEl.addEventListener('pointermove', ev => {
    if (!dragState) return;
    const dx = ev.clientX - dragState.startX;
    const dy = ev.clientY - dragState.startY;
    if (!dragState.moved && Math.hypot(dx, dy) > 5) {
      dragState.moved = true;
      popoverOpen = false;
      anchorEl.classList.remove('pop-open');
    }
    if (dragState.moved) {
      settings.right = dragState.startRight - dx;
      settings.top = dragState.startTop + dy;
      applyPosition();
    }
  });

  pendantEl.addEventListener('pointerup', ev => {
    if (!dragState) return;
    const wasMoved = dragState.moved;
    try { pendantEl.releasePointerCapture(dragState.pointerId); } catch {}
    dragState = null;
    if (wasMoved) {
      persistPatch({ right: settings.right, top: settings.top });
      return;
    }
    clickCount++;
    if (clickCount === 1) {
      clickTimer = setTimeout(() => {
        clickCount = 0;
        popoverOpen = !popoverOpen;
        render();
      }, 220);
    } else if (clickCount >= 2) {
      clearTimeout(clickTimer);
      clickCount = 0;
      triggerShake(true);
    }
  });
  pendantEl.addEventListener('pointercancel', () => { dragState = null; });

  pendantEl.addEventListener('wheel', ev => {
    ev.preventDefault();
    const cur = lastTrustState?.trust ?? settings.trust ?? 85;
    const next = Math.max(0, Math.min(100, Math.round(cur + (ev.deltaY < 0 ? 5 : -5))));
    persistPatch({ trust: next });
    render();
    showToast(`水位调至 ${next}%`);
  }, { passive: false });

  for (const btn of shadow.querySelectorAll('.reason-btn')) {
    btn.addEventListener('click', () => {
      const delta = Number(btn.getAttribute('data-delta') || 0);
      const reason = btn.getAttribute('data-reason') || '';
      applyScoreEvent(delta, reason);
    });
  }

  $('btnUndo').addEventListener('click', () => {
    const list = Array.isArray(settings.history) ? settings.history : [];
    if (!list.length) return;
    const [latest, ...rest] = list;
    persistPatch({
      trust: typeof latest.prevTrust === 'number' ? latest.prevTrust : settings.trust,
      streak: typeof latest.prevStreak === 'number' ? latest.prevStreak : 0,
      history: rest,
    });
    render();
    showToast(`已撤销「${latest.reason}」`);
  });

  $('btnClearHist').addEventListener('click', () => {
    persistPatch({ history: [], streak: 0 });
    render();
    showToast('已清空奖惩记录');
  });

  $('btnFillMax').addEventListener('click', () => {
    persistPatch({ trust: 100 });
    render();
    showToast('信任水位已加满 100% 💧');
  });

  $('btnMinus').addEventListener('click', () => {
    const cur = lastTrustState?.trust ?? 85;
    const next = Math.max(0, cur - 10);
    persistPatch({ trust: next });
    render();
    showToast(`水位降至 ${next}%`);
  });

  $('btnPlus').addEventListener('click', () => {
    const cur = lastTrustState?.trust ?? 85;
    const next = Math.min(100, cur + 10);
    persistPatch({ trust: next });
    render();
    showToast(`水位升至 ${next}%`);
  });

  trustSliderEl.addEventListener('input', () => {
    const val = Math.max(0, Math.min(100, Math.round(Number(trustSliderEl.value))));
    persistPatch({ trust: val });
    render();
  });

  $('btnClose').addEventListener('click', () => { popoverOpen = false; render(); });
  $('btnShake').addEventListener('click', () => triggerShake(true));
  $('btnSize').addEventListener('click', () => {
    const nextSize = settings.size === 'sm' ? 'md' : 'sm';
    persistPatch({ size: nextSize });
    render();
  });
  $('btnResetPos').addEventListener('click', () => {
    persistPatch({ right: 18, top: 54 });
    applyPosition();
    showToast('已复位右上角 ↗');
  });

  const onDocPointerDown = ev => {
    if (!popoverOpen) return;
    if (ev.composedPath?.().includes(anchorEl)) return;
    popoverOpen = false;
    render();
  };
  const onResize = () => applyPosition();

  document.addEventListener('pointerdown', onDocPointerDown, true);
  window.addEventListener('resize', onResize);

  applyPosition();
  render();

  const pollTimer = setInterval(render, 1500);

  globalThis[RUNTIME_KEY] = {
    owner,
    hash,
    updateSettings(next) {
      if (!next || typeof next !== 'object') return;
      settings = { ...settings, ...next };
      saveLocal(next);
      if (typeof next.right === 'number' || typeof next.top === 'number') applyPosition();
      render();
    },
    score(delta, reason) {
      applyScoreEvent(Number(delta) || 0, String(reason || '手动打分'));
    },
    shake() {
      triggerShake(true);
    },
    getState() {
      return { settings, trust: lastTrustState };
    },
    dispose() {
      disposed = true;
      clearInterval(pollTimer);
      clearTimeout(toastTimer);
      clearTimeout(shakeTimer);
      clearTimeout(celebrateTimer);
      clearTimeout(clickTimer);
      document.removeEventListener('pointerdown', onDocPointerDown, true);
      window.removeEventListener('resize', onResize);
      host.remove();
      if (globalThis[RUNTIME_KEY]?.owner === owner) {
        delete globalThis[RUNTIME_KEY];
      }
    },
  };

  return 'installed';
}

export function buildWidgetBundle(owner, initialSettings) {
  const fnSource = pageInstallTrustBottleRuntime.toString();
  const hash = createHash('sha256').update(fnSource).digest('hex').slice(0, 16);
  const code = `(${fnSource})(${JSON.stringify(owner)}, ${JSON.stringify(hash)}, ${JSON.stringify(initialSettings || {})})`;
  return { code, hash };
}
