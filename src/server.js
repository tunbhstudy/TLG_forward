/**
 * Máy chủ HTTP + WebSocket phục vụ giao diện Web UI đa tài khoản:
 * hỗ trợ chế độ Local (.exe/Termux/APK) và chế độ Cloud 24/7 (Neon Postgres + khóa mật khẩu UI_PASSWORD).
 */
const http = require("http");
const crypto = require("crypto");
const { exec } = require("child_process");
const express = require("express");
const { WebSocketServer } = require("ws");
const { CloudDb } = require("./cloudDb");
const {
  attachCloudDb,
  loadConfig,
  loadConfigAsync,
  saveConfig,
  DATA_DIR,
} = require("./storage");
const { DedupeStore, DEDUPE_PATH } = require("./dedupe");
const { ZaloManager } = require("./zaloManager");
const { TelegramManager } = require("./telegramManager");
const { UI_HTML } = require("./uiHtml");

const PORT = Number(process.env.PORT || 3456);
const DATABASE_URL = process.env.DATABASE_URL || "";
const APP_SECRET = process.env.APP_SECRET || "";
const UI_PASSWORD = process.env.UI_PASSWORD || "";
const HOST = process.env.HOST || (DATABASE_URL || UI_PASSWORD ? "0.0.0.0" : "127.0.0.1");

const cloudDb = new CloudDb(DATABASE_URL, APP_SECRET);
attachCloudDb(cloudDb);

let appConfig = loadConfig();
const logHistory = [];
const MAX_LOGS = 300;
const AUTH_COOKIE = "tg_relay_auth";
const authSignKey = crypto
  .createHash("sha256")
  .update(APP_SECRET || UI_PASSWORD || "local-fallback-key")
  .digest();

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="vi"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Đăng nhập - TG Zalo Relay</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0d1117;color:#e6edf3;font-family:system-ui,sans-serif;}
.box{width:340px;background:#161b22;border:1px solid #30363d;border-radius:10px;padding:24px;}
h2{margin:0 0 12px;font-size:18px;}input{width:100%;box-sizing:border-box;padding:10px;border-radius:7px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;margin-bottom:12px;}
button{width:100%;padding:10px;border-radius:7px;border:none;background:#2f81f7;color:#fff;font-weight:600;cursor:pointer;}
.err{color:#f85149;font-size:13px;margin-top:8px;min-height:18px;}</style></head>
<body><div class="box"><h2>TG → TG &amp; Zalo Relay</h2>
<input id="pw" type="password" placeholder="Nhập mật khẩu quản trị (UI_PASSWORD)" onkeydown="if(event.key==='Enter')login()"/>
<button onclick="login()">Đăng nhập</button><div id="err" class="err"></div></div>
<script>async function login(){const r=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.getElementById('pw').value})});
if(r.ok){location.reload();}else{document.getElementById('err').textContent='Sai mật khẩu';}}</script></body></html>`;

/**
 * Tạo token cookie đăng nhập đã ký HMAC-SHA256 từ UI_PASSWORD.
 */
function buildAuthToken() {
  return crypto.createHmac("sha256", authSignKey).update(`ok:${UI_PASSWORD}`).digest("hex");
}

/**
 * So sánh chuỗi an toàn theo thời gian hằng để chống timing attack.
 */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Kiểm tra request HTTP/WebSocket đã có cookie xác thực hợp lệ hay chưa (luôn pass nếu không đặt UI_PASSWORD).
 */
function isAuthenticated(req) {
  if (!UI_PASSWORD) return true;
  const cookieHeader = String(req.headers.cookie || "");
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  if (!match) return false;
  const token = match.slice(AUTH_COOKIE.length + 1);
  return safeEqual(token, buildAuthToken());
}

const app = express();
app.use(express.json({ limit: "4mb" }));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  if (!isAuthenticated(req)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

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
const dedupeStore = new DedupeStore(DEDUPE_PATH, cloudDb);

/**
 * Tạo snapshot trạng thái an toàn (ẩn session/cookie thô) gửi cho giao diện Web UI.
 */
function buildStatusPayload() {
  return {
    telegram: tgManager.getStates(),
    zalo: { accounts: zaloManager.getStates() },
    dedupeCount: dedupeStore.size(),
    storageMode: cloudDb.enabled ? "Neon Postgres (Cloud)" : "Local Disk",
    config: {
      relayRunning: appConfig.relayRunning,
      rules: appConfig.rules || [],
      dataDir: cloudDb.enabled ? "Neon Postgres (Cloud)" : DATA_DIR,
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

// Public healthcheck & login endpoint
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    port: PORT,
    storageMode: cloudDb.enabled ? "neon" : "local",
    authEnabled: Boolean(UI_PASSWORD),
  });
});

app.post("/api/auth/login", (req, res) => {
  if (!UI_PASSWORD) return res.json({ ok: true });
  const inputPw = String(req.body?.password || "");
  if (!safeEqual(inputPw, UI_PASSWORD)) {
    return res.status(401).json({ ok: false, error: "Sai mật khẩu" });
  }
  const token = buildAuthToken();
  res.setHeader(
    "Set-Cookie",
    `${AUTH_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`
  );
  return res.json({ ok: true });
});

app.get("/", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (!isAuthenticated(req)) {
    return res.send(LOGIN_HTML);
  }
  return res.send(UI_HTML);
});

// Middleware bảo vệ toàn bộ API quản trị khi có UI_PASSWORD
app.use("/api", (req, res, next) => {
  if (!isAuthenticated(req)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  return next();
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

app.get("/api/tg/accounts/:id/topics", async (req, res) => {
  try {
    const chatId = String(req.query.chatId || "").trim();
    const topics = chatId ? await tgManager.listTopics(req.params.id, chatId) : [];
    res.json({ ok: true, topics });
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
 * Tự động mở giao diện Web UI trên trình duyệt mặc định của Windows khi chạy cục bộ.
 */
function openBrowser(url) {
  if (process.env.NO_OPEN === "1" || DATABASE_URL) return;
  if (process.platform === "win32") {
    exec(`start "" "${url}"`);
  }
}

/**
 * Khởi tạo Neon Postgres (nếu có DATABASE_URL), nạp cấu hình + dedupe rồi mở HTTP server.
 */
async function bootstrap() {
  if (cloudDb.enabled) {
    console.log("[Neon] Đang kết nối và khởi tạo bảng trên Neon Postgres...");
    await cloudDb.init();
    appConfig = await loadConfigAsync();
    await dedupeStore.initCloud();
    console.log(`[Neon] Đã nạp cấu hình (${appConfig.rules.length} luồng) & ${dedupeStore.size()} khóa chống lặp`);
  }

  server.listen(PORT, HOST, async () => {
    const url = `http://${HOST}:${PORT}`;
    console.log("========================================");
    console.log("  TG → TG & ZALO RELAY (MULTI-ACCOUNT)");
    console.log(`  UI:      ${url}`);
    console.log(`  Storage: ${cloudDb.enabled ? "Neon Postgres (Cloud)" : DATA_DIR}`);
    console.log(`  Auth:    ${UI_PASSWORD ? "UI_PASSWORD ON" : "OFF (local)"}`);
    console.log("========================================");
    openBrowser(url);
    await Promise.allSettled([tgManager.autoConnectAll(), zaloManager.autoLoginAll()]);
  });
}

bootstrap().catch((err) => {
  console.error("[FATAL] Không thể khởi động máy chủ:", err);
  process.exit(1);
});

let shuttingDown = false;

/**
 * Dừng ứng dụng gọn gàng khi nhận Ctrl+C (SIGINT) hoặc SIGTERM:
 * đóng hết WebSocket + HTTP keep-alive, ngắt Telegram trong tối đa 1.5s và thoát tiến trình.
 */
async function gracefulShutdown() {
  if (shuttingDown) {
    process.exit(0);
    return;
  }
  shuttingDown = true;
  console.log("\nĐang dừng ứng dụng...");

  // Đảm bảo luôn thoát sạch ngay cả khi GramJS _updateLoop treo socket
  const forceExit = setTimeout(() => process.exit(0), 1800);
  forceExit.unref();

  try {
    dedupeStore.flush();
    for (const client of wss.clients) {
      try {
        client.terminate();
      } catch {}
    }
    try {
      wss.close();
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      server.close();
    } catch {}
    await Promise.race([
      tgManager.disconnectAll().catch(() => {}),
      new Promise((r) => setTimeout(r, 1200)),
    ]);
  } finally {
    process.exit(0);
  }
}

process.on("unhandledRejection", (reason) => {
  if (shuttingDown && String(reason?.message || reason).includes("TIMEOUT")) {
    return;
  }
  console.error("[UnhandledRejection]", reason);
});

process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);
