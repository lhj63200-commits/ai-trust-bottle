# 🫧 AI Trust Bottle

English | [简体中文](./README.md)

A zero-dependency, floating liquid-glass water bottle widget in the top-right corner of **Antigravity**.  
Score your AI's real-world reliability with one-click reward/penalty reasons as you work — turning abstract trust into a living, sloshing, color-shifting bottle complete with streak easter eggs and an undoable ledger.

---

## ✨ Features

- **Liquid-Glass Bottle Pendant**: Dual-layer animated SVG waves, rising bubbles, measurement ticks, automatic light/dark theme detection, and full Shadow DOM isolation.
- **One-Click Reason Scoring**:
  - Rewards: `✓ One-Shot Pass (+5%)`, `✦ Brilliant Move (+10%)`
  - Penalties: `↳ Misunderstood (-5%)`, `☁ Hallucination (-15%)`, `✕ Broke Code (-20%)`
- **Dynamic Water Tiers**:
  - `100%`: **AI许愿王 ✨** (Emerald Full)
  - `70% – 99%`: Emerald Green (High Trust)
  - `40% – 69%`: Amber Yellow (Cautious)
  - `0% – 39%`: Alert Red (Low Trust — reminder to review & test carefully)
- **Streak Easter Eggs**:
  - **3 positive scores in a row**: Lights up a `🔥3` badge with emerald-gold sparkles and bounce animation.
  - **7 positive scores in a row**: Unlocks the secret **`JEPA开源`** celebration badge & burst effect.
- **Effortless Gestures & Ledger**:
  - Hover + **scroll wheel** on the bottle for ±5% quick adjustment
  - **Double-click** to shake the bottle
  - **Drag** to reposition (persisted automatically)
  - Recent scoring history with one-click **Undo**
- **Zero External Dependencies**: Built purely on Node.js 22+ built-ins — no `npm install` required.

---

## 🚀 Quick Install (Antigravity)

### macOS / Linux

```bash
git clone https://github.com/lhj63200-commits/ai-trust-bottle.git
cd ai-trust-bottle
bash scripts/install.sh
```

### Windows (PowerShell)

```powershell
git clone https://github.com/lhj63200-commits/ai-trust-bottle.git
cd ai-trust-bottle
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

Then enable **AI Trust Bottle** in Antigravity's Plugins / Customizations page (or restart Antigravity).

## 🧪 Tests

```bash
node --test test/smoke.test.mjs
```

## 📄 License

[MIT](./LICENSE)
