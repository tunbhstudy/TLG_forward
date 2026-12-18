/**
 * Máy chủ HTTP + WebSocket cục bộ (127.0.0.1:3456) phục vụ giao diện Web UI đa tài khoản,
 * cung cấp API quản lý nhiều nick Telegram/Zalo, lưu luồng đa đích và phát log thời gian thực.
 */
const http = require("http");
const { exec } = require("child_process");
const express = require("express");
const { WebSocketServer } = require("ws");
const { loadConfig, saveConfig, DATA_DIR } = require("./storage");
const { DedupeStore } = require("./dedupe");
const { ZaloManager } = require("./zaloManager");
const { TelegramManager } = require("./telegramManager");
const { UI_HTML } = require("./uiHtml");

const PORT = Number(process.env.PORT || 3456);
const HOST = "127.0.0.1";

let appConfig = loadConfig();
const logHistory = [];
const MAX_LOGS = 300;

const app = express();
app.use(express.json({ limit: "4mb" }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

/**
 * Gửi gói tin JSON tới toàn bộ trình duyệt Web UI đang kết nối WebSocket.
 */
function broadcast(payload) {
  const msg = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(msg);
    }
  }
}

/**
 * Ghi log ra console, lưu lịch sử gần nhất và đẩy thời gian thực lên giao diện.
 */
function emitLog(level, text) {
  const entry = {
    ts: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
    level,
    text: String(text),
  };
  logHistory.push(entry);
  if (logHistory.length > MAX_LOGS) logHistory.shift();
  console.log(`[${entry.ts}] [${level.toUpperCase()}] ${entry.text}`);
  broadcast({ type: "log", data: entry });
}

let zaloManager;
let tgManager;
const dedupeStore = new DedupeStore();

/**
 * Tạo snapshot trạng thái an toàn (ẩn session/cookie thô) gửi cho giao diện Web UI.
 */
function buildStatusPayload() {
  return {
    telegram: tgManager.getStates(),
    zalo: { accounts: zaloManager.getStates() },
    dedupeCount: dedupeStore.size(),
    config: {
      relayRunning: appConfig.relayRunning,
      rules: appConfig.rules || [],
      dataDir: DATA_DIR,
    },
  };
}

/**
 * Phát trạng thái mới nhất của tất cả tài khoản và luồng tới mọi client WebSocket.
 */
function emitStatus() {
  if (!zaloManager || !tgManager) return;
  broadcast({ type: "status", data: buildStatusPayload() });
}

zaloManager = new ZaloManager(
  () => appConfig,
  (nextCfg) => {
    appConfig = nextCfg;
    saveConfig(appConfig);
  },
  emitLog,
  emitStatus
);

tgManager = new TelegramManager(
  () => appConfig,
  (nextCfg) => {
    appConfig = nextCfg;
    saveConfig(appConfig);
  },
  zaloManager,
  dedupeStore,
  emitLog,
  emitStatus
);

wss.on("connection", (ws) => {
  ws.send(
    JSON.stringify({
      type: "init",
      data: {
        ...buildStatusPayload(),
        logs: logHistory,
      },
    })
  );
});

app.get("/", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(UI_HTML);
});

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, port: PORT, dataDir: DATA_DIR });
});

app.get("/api/state", (_req, res) => {
  res.json(buildStatusPayload());
});

// --- Telegram Multi-Account APIs ---
app.post("/api/tg/accounts", (req, res) => {
  const acc = tgManager.addAccount(req.body?.label);
  res.json({ ok: true, account: { id: acc.id, label: acc.label } });
});

app.delete("/api/tg/accounts/:id", async (req, res) => {
  await tgManager.removeAccount(req.params.id);
  res.json({ ok: true });
});

app.post("/api/tg/accounts/:id/login", async (req, res) => {
  try {
    const { apiId, apiHash, phone, label } = req.body || {};
    await tgManager.startLogin(req.params.id, apiId, apiHash, phone, label);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post("/api/tg/accounts/:id/code", (req, res) => {
  try {
    tgManager.submitCode(req.params.id, req.body?.code || "");
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post("/api/tg/accounts/:id/password", (req, res) => {
  try {
    tgManager.submitPassword(req.params.id, req.body?.password || "");
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post("/api/tg/accounts/:id/logout", async (req, res) => {
  await tgManager.disconnectAccount(req.params.id, true);
  res.json({ ok: true });
});

app.get("/api/tg/accounts/:id/chats", async (req, res) => {
  try {
    const chats = await tgManager.listChats(req.params.id);
    res.json({ ok: true, chats });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// --- Zalo Multi-Account APIs ---
app.post("/api/zalo/accounts", (req, res) => {
  const acc = zaloManager.addAccount(req.body?.label);
  res.json({ ok: true, account: { id: acc.id, label: acc.label } });
});

app.delete("/api/zalo/accounts/:id", (req, res) => {
  zaloManager.removeAccount(req.params.id);
  res.json({ ok: true });
});

app.post("/api/zalo/accounts/:id/qr", (req, res) => {
  try {
    zaloManager.startQRLogin(req.params.id, (ev) => {
      broadcast({ type: "zalo_qr", data: ev });
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post("/api/zalo/accounts/:id/creds", async (req, res) => {
  try {
    const raw = req.body?.creds;
    const creds = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!creds || !creds.cookie || !creds.imei || !creds.userAgent) {
      throw new Error("JSON phải có đủ cookie, imei và userAgent");
    }
    await zaloManager.loginWithCreds(req.params.id, creds, true);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.post("/api/zalo/accounts/:id/logout", (req, res) => {
  zaloManager.logout(req.params.id, true);
  res.json({ ok: true });
});

app.get("/api/zalo/accounts/:id/groups", async (req, res) => {
  try {
    const groups = await zaloManager.listGroups(req.params.id);
    res.json({ ok: true, groups });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

// --- Rules & Relay ---
app.post("/api/rules", (req, res) => {
  const rules = Array.isArray(req.body?.rules) ? req.body.rules : [];
  appConfig.rules = rules;
  saveConfig(appConfig);
  emitLog("info", `[Config] Đã lưu ${rules.length} luồng chuyển tiếp`);
  emitStatus();
  res.json({ ok: true, count: rules.length });
});

app.post("/api/relay/toggle", (req, res) => {
  const active = Boolean(req.body?.active);
  tgManager.setRelayActive(active);
  res.json({ ok: true, relayActive: tgManager.relayActive });
});

app.post("/api/logs/clear", (_req, res) => {
  logHistory.length = 0;
  res.json({ ok: true });
});

app.post("/api/dedupe/clear", (_req, res) => {
  dedupeStore.clear();
  emitLog("info", "[Dedupe] Đã xóa sạch bộ nhớ chống lặp");
  emitStatus();
  res.json({ ok: true });
});

/**
 * Tự động mở giao diện Web UI trên trình duyệt mặc định của Windows khi khởi chạy.
 */
function openBrowser(url) {
  if (process.env.NO_OPEN === "1") return;
  if (process.platform === "win32") {
    exec(`start "" "${url}"`);
  }
}

server.listen(PORT, HOST, async () => {
  const url = `http://${HOST}:${PORT}`;
  console.log("========================================");
  console.log("  TG → TG & ZALO RELAY (MULTI-ACCOUNT)");
  console.log(`  UI:   ${url}`);
  console.log(`  Data: ${DATA_DIR}`);
  console.log("========================================");
  openBrowser(url);
  await Promise.allSettled([tgManager.autoConnectAll(), zaloManager.autoLoginAll()]);
});

process.on("SIGINT", async () => {
  console.log("\nĐang dừng ứng dụng...");
  dedupeStore.flush();
  await tgManager.disconnectAll();
  server.close(() => process.exit(0));
});
