# 🫧 AI Trust Bottle（AI 信任度水瓶挂件）

[English](./README_EN.md) | 简体中文

一个零依赖、常驻 **Antigravity** 右上角的液态玻璃水瓶插件。  
通过平时工作中 AI 的真实可靠性随手加分、减分，把抽象的「AI 靠谱程度」变成一只会晃动、会变色、会吐泡、有隐藏彩蛋的桌面水瓶挂件。

---

## ✨ 核心特性

- **翠绿液态玻璃挂件**：双层 SVG 正弦波浪 + 上升气泡 + 玻璃刻度线，支持自动深/浅色主题，使用 Shadow DOM 彻底隔离，不污染宿主 UI。
- **带理由的一键奖惩打分**：
  - 好评注水：`✓ 一次跑通 +5%`、`✦ 神来之笔 +10%`
  - 扣分放水：`↳ 理解跑偏 -5%`、`☁ 编造幻觉 -15%`、`✕ 改坏代码 -20%`
- **多档水位状态与变色**：
  - `100%`：**AI许愿王 ✨**（翡翠满格）
  - `70% ~ 99%`：翡翠绿（高度信任）
  - `40% ~ 69%`：琥珀黄（半信半疑）
  - `0% ~ 39%`：警戒红（水位告急，提醒多做 Review 与测试）
- **连胜彩蛋机制**：
  - **连续 3 次好评**：点亮 `🔥3` 徽章，触发翡翠星芒粒子爆发与极光边框动画。
  - **连续 7 次好评**：触发隐藏终极彩蛋 **`JEPA开源`**（专属渐变徽章 + 超级庆祝动画）！
- **极简手势与信任账本**：
  - 瓶上 **鼠标滚轮 / 触控板双指滑**：快速 ±5% 调水位
  - **双击水瓶**：摇一摇气泡与俏皮语录
  - **按住拖拽**：自由调整位置并自动记忆
  - **最近记录 + 一键撤销**：自动保存历史奖惩记录，手滑点错随时 `↩ 撤销`
- **零外部依赖**：纯 Node.js 22+ 原生模块实现，无需 `npm install`。

---

## 🚀 快速安装（Antigravity）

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

安装完成后，在 Antigravity 的 **Plugins / Customizations** 中启用 **AI Trust Bottle**（或重启 Antigravity），右上角即可出现水瓶挂件；同时支持从侧边栏打开控制面板。

> **提示**：右上角实时注入需要 Antigravity 启用本地 Chrome DevTools Protocol（`DevToolsActivePort`）。若你已使用 `agy-beautify` 等插件或开启了 `--remote-debugging-port`，即可开箱即用。

---

## 🛠️ 项目结构

```text
ai-trust-bottle/
├── plugin.json                     # Antigravity 插件清单
├── assets/logo.svg                 # 翡翠绿水瓶图标
├── skills/ai-trust-bottle/SKILL.md # 插件技能说明
├── sidecars/trust_bottle/
│   ├── sidecar.json                # Sidecar 配置（含侧边栏控制台）
│   ├── server.mjs                  # 零依赖 CDP 注入器与侧边栏服务
│   └── widget_runtime.mjs          # 右上角 Shadow DOM 液态水瓶运行时
├── scripts/
│   ├── install.sh                  # macOS / Linux 安装脚本
│   └── install.ps1                 # Windows 安装脚本
└── test/smoke.test.mjs             # Node 原生冒烟测试
```

## 🧪 运行测试

```bash
node --test test/smoke.test.mjs
```

## 📄 License

[MIT](./LICENSE)
