/**
 * Mô-đun xác thực và phân quyền (RBAC) cho giao diện Web UI:
 * - Tài khoản superadmin dùng mật khẩu từ biến môi trường UI_PASSWORD (timingSafeEqual).
 * - Tài khoản thành viên lưu mật khẩu băm scrypt (salt ngẫu nhiên 16 byte).
 * - Phiên đăng nhập bằng cookie HMAC-SHA256 (HttpOnly, SameSite=Lax, Secure khi HTTPS).
 * - Chống brute-force đăng nhập bằng rate-limit theo Tail-IP của X-Forwarded-For.
 */
const crypto = require("crypto");

const AUTH_COOKIE = "tg_relay_auth";
const SESSION_TTL_SEC = 30 * 24 * 3600;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_FAILS = 10;

/**
 * So sánh chuỗi theo thời gian hằng để chống timing attack.
 */
function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/**
 * Băm mật khẩu thành viên bằng scrypt với salt ngẫu nhiên 16 byte.
 */
function hashPassword(password) {
  const pw = String(password || "");
  if (pw.length < 6) {
    throw new Error("Mật khẩu phải dài tối thiểu 6 ký tự");
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pw, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

/**
 * Kiểm tra mật khẩu nhập vào có khớp chuỗi băm scrypt đã lưu hay không.
 */
function verifyPassword(password, storedHash) {
  if (!storedHash || !String(storedHash).startsWith("scrypt:")) return false;
  const parts = String(storedHash).split(":");
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(String(password || ""), salt, 64).toString("hex");
  return safeEqual(derived, hashHex);
}

/**
 * Lấy IP thực của client theo chuẩn Tail-IP từ X-Forwarded-For (chống giả mạo đầu chuỗi proxy).
 */
function extractClientIp(req) {
  const xff = req?.headers?.["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return String(req?.socket?.remoteAddress || "unknown");
}

/**
 * Bộ quản lý xác thực, phiên cookie ký HMAC và giới hạn số lần đăng nhập sai theo Tail-IP.
 */
class AuthManager {
  constructor({ uiPassword, appSecret, getUsers }) {
    this.uiPassword = String(uiPassword || "");
    this.enabled = Boolean(this.uiPassword);
    this.getUsers = getUsers;
    this.signKey = crypto
      .createHash("sha256")
      .update(String(appSecret || this.uiPassword || "local-only-key"))
      .digest();
    this.failAttempts = new Map();
  }

  // Kiểm tra IP có đang bị khóa tạm thời do đăng nhập sai quá nhiều lần hay không
  checkRateLimit(ip) {
    const now = Date.now();
    const rec = this.failAttempts.get(ip);
    if (!rec) return { blocked: false };
    if (now - rec.firstTs > RATE_WINDOW_MS) {
      this.failAttempts.delete(ip);
      return { blocked: false };
    }
    if (rec.count >= RATE_MAX_FAILS) {
      return { blocked: true, retryAfterSec: Math.ceil((RATE_WINDOW_MS - (now - rec.firstTs)) / 1000) };
    }
    return { blocked: false };
  }

  // Ghi nhận một lần đăng nhập thất bại theo Tail-IP
  recordFailure(ip) {
    const now = Date.now();
    const rec = this.failAttempts.get(ip);
    if (!rec || now - rec.firstTs > RATE_WINDOW_MS) {
      this.failAttempts.set(ip, { count: 1, firstTs: now });
      return;
    }
    rec.count += 1;
  }

  // Xóa bộ đếm sai khi đăng nhập thành công
  clearFailures(ip) {
    this.failAttempts.delete(ip);
  }

  // Xác thực username + password cho superadmin (UI_PASSWORD) hoặc thành viên đã tạo (scrypt)
  authenticate(username, password) {
    if (!this.enabled) {
      return { username: "local", role: "superadmin", displayName: "Local" };
    }
    const u = String(username || "").trim().toLowerCase();
    const p = String(password || "");
    if (!u || !p) return null;

    // Kiểm tra tài khoản superadmin bằng biến môi trường UI_PASSWORD
    if (u === "superadmin") {
      if (safeEqual(p, this.uiPassword)) {
        return { username: "superadmin", role: "superadmin", displayName: "Super Admin" };
      }
      return null;
    }

    // Kiểm tra danh sách thành viên thường được superadmin tạo
    const users = this.getUsers() || [];
    const found = users.find((x) => x && String(x.username || "").toLowerCase() === u);
    if (!found || found.disabled) return null;
    if (!verifyPassword(p, found.passwordHash)) return null;
    return {
      username: found.username,
      role: "member",
      displayName: found.displayName || found.username,
    };
  }

  // Tạo chuỗi token cookie đã ký HMAC-SHA256 chứa username, role và thời điểm hết hạn
  signSession(user) {
    const payload = Buffer.from(
      JSON.stringify({
        u: user.username,
        r: user.role,
        d: user.displayName || user.username,
        exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
      })
    ).toString("base64url");
    const sig = crypto.createHmac("sha256", this.signKey).update(payload).digest("base64url");
    return `${payload}.${sig}`;
  }

  // Giải mã và xác minh chữ ký cookie phiên đăng nhập từ HTTP/WebSocket request
  getSessionFromRequest(req) {
    if (!this.enabled) {
      return { username: "local", role: "superadmin", displayName: "Local" };
    }
    const cookieHeader = String(req?.headers?.cookie || "");
    const match = cookieHeader
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${AUTH_COOKIE}=`));
    if (!match) return null;

    const rawToken = match.slice(AUTH_COOKIE.length + 1);
    const dot = rawToken.indexOf(".");
    if (dot === -1) return null;

    const payload = rawToken.slice(0, dot);
    const sig = rawToken.slice(dot + 1);
    const expectedSig = crypto.createHmac("sha256", this.signKey).update(payload).digest("base64url");
    if (!safeEqual(sig, expectedSig)) return null;

    try {
      const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      if (!data.u || !data.r || Number(data.exp) < Math.floor(Date.now() / 1000)) {
        return null;
      }
      // Đảm bảo tài khoản member chưa bị superadmin xóa hoặc khóa
      if (data.r !== "superadmin") {
        const users = this.getUsers() || [];
        const stillValid = users.find(
          (x) => x && x.username === data.u && !x.disabled
        );
        if (!stillValid) return null;
      }
      return { username: data.u, role: data.r, displayName: data.d || data.u };
    } catch {
      return null;
    }
  }

  // Tạo chuỗi Set-Cookie an toàn (HttpOnly, SameSite=Lax, tự thêm Secure khi HTTPS)
  buildSetCookieHeader(token, req) {
    const isHttps =
      req?.socket?.encrypted ||
      String(req?.headers?.["x-forwarded-proto"] || "").toLowerCase().includes("https");
    return `${AUTH_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SEC}${isHttps ? "; Secure" : ""}`;
  }

  // Tạo chuỗi Set-Cookie xóa phiên khi đăng xuất
  buildClearCookieHeader() {
    return `${AUTH_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
  }
}

module.exports = {
  AUTH_COOKIE,
  AuthManager,
  hashPassword,
  verifyPassword,
  extractClientIp,
};
