/**
 * Máy chủ HTTP + WebSocket phục vụ giao diện Web UI đa tài khoản:
 * hỗ trợ chế độ Local (.exe/Termux/APK) và chế độ Cloud 24/7 (Neon Postgres + đăng nhập bắt buộc
 * tài khoản superadmin/thành viên bằng scrypt, cookie HMAC HttpOnly và rate-limit theo Tail-IP).
 */
const http = require("http");
const { exec } = require("child_process");
const express = require("express");
const { WebSocketServer } = require("ws");
const { CloudDb } = require("./cloudDb");
const { AuthManager, hashPassword, extractClientIp } = require("./auth");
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

// Fail-Fast theo SEN-STD-SEC-001: chế độ Cloud bắt buộc phải có UI_PASSWORD và APP_SECRET
if (DATABASE_URL && (!UI_PASSWORD || !APP_SECRET)) {
  console.error(
    "[FATAL] Chế độ Cloud (DATABASE_URL) bắt buộc phải cấu hình đủ UI_PASSWORD và APP_SECRET."
  );
  process.exit(1);
}

const cloudDb = new CloudDb(DATABASE_URL, APP_SECRET);
attachCloudDb(cloudDb);

let appConfig = loadConfig();
const logHistory = [];
const MAX_LOGS = 300;

const authManager = new AuthManager({
  uiPassword: UI_PASSWORD,
  appSecret: APP_SECRET,
  getUsers: () => appConfig.users || [],
});

const LOGIN_HTML = `<!DOCTYPE html>
<html lang="vi"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>Đăng nhập - TG Zalo Relay</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0d1117;color:#e6edf3;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}
  .box{width:360px;background:#161b22;border:1px solid #30363d;border-radius:12px;padding:26px;box-shadow:0 8px 28px rgba(0,0,0,0.45);}
  h2{margin:0 0 6px;font-size:18px;}
  .sub{margin:0 0 18px;font-size:12.5px;color:#8b949e;}
  label{display:block;font-size:12px;color:#8b949e;margin-bottom:5px;}
  input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:7px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;margin-bottom:13px;font-size:13.5px;}
  input:focus{outline:none;border-color:#2f81f7;}
  button{width:100%;padding:10px;border-radius:7px;border:none;background:#2f81f7;color:#fff;font-weight:600;font-size:14px;cursor:pointer;}
  button:hover{background:#388bfd;}
  .err{color:#f85149;font-size:13px;margin-top:10px;min-height:18px;}
</style></head>
<body><div class="box">
  <h2>TG → TG &amp; Zalo Relay</h2>
  <p class="sub">Đăng nhập tài khoản thành viên để tiếp tục</p>
  <label for="un">Tên đăng nhập</label>
  <input id="un" type="text" autocomplete="username" placeholder="Nhập tên đăng nhập" />
  <label for="pw">Mật khẩu</label>
  <input id="pw" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu" onkeydown="if(event.key==='Enter')login()"/>
  <button onclick="login()">Đăng nhập</button>
  <div id="err" class="err"></div>
</div>
<script>
/** Gửi thông tin đăng nhập tới /api/auth/login và tải lại trang khi thành công. */
async function login(){
  const errEl = document.getElementById('err');
  errEl.textContent = '';
  const username = document.getElementById('un').value.trim();
  const password = document.getElementById('pw').value;
  const r = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  const data = await r.json().catch(() => ({}));
  if (r.ok && data.ok) { location.reload(); }
  else { errEl.textContent = data.error || 'Sai tên đăng nhập hoặc mật khẩu'; }
}
</script></body></html>`;

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "4mb" }));

// Thiết lập các security headers cơ bản cho toàn bộ HTTP response
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const session = authManager.getSessionFromRequest(req);
  if (!session) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.authUser = session;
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
 * Tạo snapshot trạng thái an toàn (ẩn session/cookie/passwordHash) gửi cho giao diện Web UI.
 */
function buildStatusPayload(user = null) {
  return {
    telegram: tgManager.getStates(),
    zalo: { accounts: zaloManager.getStates() },
    dedupeCount: dedupeStore.size(),
    storageMode: cloudDb.enabled ? "Neon Postgres (Cloud)" : "Local Disk",
    authEnabled: authManager.enabled,
    currentUser: user || undefined,
    config: {
      relayRunning: appConfig.relayRunning,
      blockWeekendVn: Boolean(appConfig.blockWeekendVn),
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
        ...buildStatusPayload(ws.authUser || null),
        logs: logHistory,
      },
    })
  );
});

// Public healthcheck & login/logout endpoints
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    port: PORT,
    storageMode: cloudDb.enabled ? "neon" : "local",
    authEnabled: authManager.enabled,
  });
});

app.post("/api/auth/login", (req, res) => {
  if (!authManager.enabled) {
    return res.json({ ok: true, user: { username: "local", role: "superadmin" } });
  }
  const ip = extractClientIp(req);
  const limit = authManager.checkRateLimit(ip);
  if (limit.blocked) {
    return res.status(429).json({
      ok: false,
      error: `Đăng nhập sai quá nhiều lần. Thử lại sau ${limit.retryAfterSec} giây.`,
    });
  }

  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const user = authManager.authenticate(username, password);
  if (!user) {
    authManager.recordFailure(ip);
    return res.status(401).json({ ok: false, error: "Sai tên đăng nhập hoặc mật khẩu" });
  }

  authManager.clearFailures(ip);
  const token = authManager.signSession(user);
  res.setHeader("Set-Cookie", authManager.buildSetCookieHeader(token, req));
  return res.json({ ok: true, user });
});

app.post("/api/auth/logout", (_req, res) => {
  res.setHeader("Set-Cookie", authManager.buildClearCookieHeader());
  res.json({ ok: true });
});

app.get("/", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const session = authManager.getSessionFromRequest(req);
  if (!session) {
    return res.send(LOGIN_HTML);
  }
  return res.send(UI_HTML);
});

// Middleware bắt buộc đăng nhập cho toàn bộ API quản trị
app.use("/api", (req, res, next) => {
  const session = authManager.getSessionFromRequest(req);
  if (!session) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }
  req.authUser = session;
  return next();
});

/**
 * Middleware chỉ cho phép tài khoản superadmin thực hiện thao tác quản lý thành viên.
 */
function requireSuperadmin(req, res, next) {
  if (!req.authUser || req.authUser.role !== "superadmin") {
    return res.status(403).json({ ok: false, error: "Chỉ superadmin mới có quyền này" });
  }
  return next();
}

app.get("/api/auth/me", (req, res) => {
  res.json({ ok: true, user: req.authUser, authEnabled: authManager.enabled });
});

// --- Member Management APIs (Superadmin only) ---
app.get("/api/users", requireSuperadmin, (_req, res) => {
  const list = (appConfig.users || []).map((u) => ({
    username: u.username,
    displayName: u.displayName || u.username,
    disabled: Boolean(u.disabled),
    createdAt: u.createdAt || "",
  }));
  res.json({ ok: true, users: list });
});

app.post("/api/users", requireSuperadmin, (req, res) => {
  try {
    const username = String(req.body?.username || "").trim().toLowerCase();
    const displayName = String(req.body?.displayName || "").trim() || username;
    const password = String(req.body?.password || "");
    if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
      throw new Error("Tên đăng nhập chỉ gồm chữ thường, số, _, ., - (3-32 ký tự)");
    }
    if (username === "superadmin") {
      throw new Error("Không thể tạo trùng tài khoản superadmin");
    }
    if (!Array.isArray(appConfig.users)) appConfig.users = [];
    if (appConfig.users.some((u) => u.username === username)) {
      throw new Error(`Tài khoản "${username}" đã tồn tại`);
    }
    const passwordHash = hashPassword(password);
    appConfig.users.push({
      username,
      displayName,
      passwordHash,
      disabled: false,
      createdAt: new Date().toISOString(),
    });
    saveConfig(appConfig);
    emitLog("info", `[Auth] Superadmin đã tạo thành viên: ${username}`);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.patch("/api/users/:username", requireSuperadmin, (req, res) => {
  try {
    const target = String(req.params.username || "").trim().toLowerCase();
    const user = (appConfig.users || []).find((u) => u.username === target);
    if (!user) {
      return res.status(404).json({ ok: false, error: "Không tìm thấy thành viên" });
    }
    if (typeof req.body?.disabled === "boolean") {
      user.disabled = req.body.disabled;
    }
    if (req.body?.displayName !== undefined) {
      user.displayName = String(req.body.displayName).trim() || user.username;
    }
    if (req.body?.password) {
      user.passwordHash = hashPassword(req.body.password);
    }
    saveConfig(appConfig);
    emitLog("info", `[Auth] Superadmin đã cập nhật thành viên: ${target}`);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || String(err) });
  }
});

app.delete("/api/users/:username", requireSuperadmin, (req, res) => {
  const target = String(req.params.username || "").trim().toLowerCase();
  appConfig.users = (appConfig.users || []).filter((u) => u.username !== target);
  saveConfig(appConfig);
  emitLog("info", `[Auth] Superadmin đã xóa thành viên: ${target}`);
  res.json({ ok: true });
});

app.get("/api/state", (req, res) => {
  res.json(buildStatusPayload(req.authUser));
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

app.post("/api/settings/weekend", (req, res) => {
  appConfig.blockWeekendVn = Boolean(req.body?.blockWeekendVn);
  saveConfig(appConfig);
  emitLog(
    "info",
    appConfig.blockWeekendVn
      ? "[Schedule] ĐÃ BẬT cấm chuyển tiếp vào Thứ 7 & Chủ Nhật (giờ VN)"
      : "[Schedule] ĐÃ TẮT cấm cuối tuần (chuyển tiếp cả Thứ 7 & Chủ Nhật)"
  );
  emitStatus();
  res.json({ ok: true, blockWeekendVn: appConfig.blockWeekendVn });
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
    console.log(`  Auth:    ${authManager.enabled ? "LOGIN REQUIRED (superadmin + members)" : "OFF (local)"}`);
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
