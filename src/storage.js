/**
 * Quản lý lưu trữ cấu hình đa tài khoản: tự động dùng Neon Postgres khi có DATABASE_URL
 * hoặc lưu cục bộ tại data/config.json cạnh file thực thi .exe khi chạy offline/local.
 */
const fs = require("fs");
const path = require("path");

/**
 * Xác định đường dẫn thư mục data/ phù hợp cho cả chế độ Node thường và Node SEA (.exe).
 */
function getDataDir() {
  let isSea = false;
  try {
    const sea = require("node:sea");
    isSea = typeof sea.isSea === "function" && sea.isSea();
  } catch {
    isSea = false;
  }
  const baseDir = isSea ? path.dirname(process.execPath) : process.cwd();
  const dataDir = path.join(baseDir, "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return dataDir;
}

const DATA_DIR = getDataDir();
const CONFIG_PATH = path.join(DATA_DIR, "config.json");
const LEGACY_ZALO_CREDS_PATH = path.join(DATA_DIR, "zalo_creds.json");

let activeCloudDb = null;

/**
 * Gắn adapter Neon CloudDb để mọi thao tác lưu/đọc tự động đồng bộ lên đám mây.
 */
function attachCloudDb(cloudDb) {
  activeCloudDb = cloudDb && cloudDb.enabled ? cloudDb : null;
}

/**
 * Tạo cấu hình mặc định rỗng theo schema v2 hỗ trợ nhiều nick Telegram và Zalo.
 */
function createDefaultConfig() {
  return {
    version: 2,
    relayRunning: false,
    blockWeekendVn: false,
    tgAccounts: [
      {
        id: "tg_1",
        label: "Nick Telegram 1",
        apiId: "",
        apiHash: "",
        phone: "",
        session: "",
      },
    ],
    zaloAccounts: [
      {
        id: "zalo_1",
        label: "Nick Zalo 1",
        creds: null,
      },
    ],
    rules: [],
    users: [],
  };
}

/**
 * Chuyển đổi cấu hình v1 (1 nick TG + 1 nick Zalo) sang schema v2 đa tài khoản.
 */
function migrateV1ToV2(raw) {
  const cfg = createDefaultConfig();
  cfg.relayRunning = Boolean(raw.relayRunning);

  // Chuyển thông tin nick Telegram v1 vào tgAccounts[0]
  if (raw.telegram) {
    cfg.tgAccounts[0] = {
      id: "tg_1",
      label: "Nick Telegram 1",
      apiId: raw.telegram.apiId || "",
      apiHash: raw.telegram.apiHash || "",
      phone: raw.telegram.phone || "",
      session: raw.telegram.session || "",
    };
  }

  // Nạp tệp zalo_creds.json cũ (nếu có) vào zaloAccounts[0]
  try {
    if (fs.existsSync(LEGACY_ZALO_CREDS_PATH)) {
      cfg.zaloAccounts[0].creds = JSON.parse(
        fs.readFileSync(LEGACY_ZALO_CREDS_PATH, "utf8")
      );
    }
  } catch {}

  // Chuyển đổi các luồng cũ sang định dạng đa nguồn và đa đích
  if (Array.isArray(raw.rules)) {
    cfg.rules = raw.rules.map((r, idx) => ({
      id: r.id || `rule_${Date.now()}_${idx}`,
      name: r.name || "",
      enabled: r.enabled !== false,
      sourceTgAccountId: "tg_1",
      sourceTgIds: r.sourceTgId ? [String(r.sourceTgId)] : [],
      tgDestinations:
        r.sendToTg && r.destTgId
          ? [{ accountId: "tg_1", chatId: String(r.destTgId) }]
          : [],
      zaloDestinations:
        r.sendToZalo && r.destZaloId
          ? [{ accountId: "zalo_1", groupId: String(r.destZaloId) }]
          : [],
      includeMedia: r.includeMedia !== false,
      zaloDelayMs: Number(r.zaloDelayMs || 1200),
      replacements: r.replacements || "",
    }));
  }

  return cfg;
}

/**
 * Chuẩn hóa đối tượng cấu hình thô sang schema v2.
 */
function normalizeConfig(raw) {
  if (!raw) return createDefaultConfig();
  if (!raw.version || raw.version < 2) {
    return migrateV1ToV2(raw);
  }
  return {
    version: 2,
    relayRunning: Boolean(raw.relayRunning),
    blockWeekendVn: Boolean(raw.blockWeekendVn),
    tgAccounts: Array.isArray(raw.tgAccounts) ? raw.tgAccounts : [],
    zaloAccounts: Array.isArray(raw.zaloAccounts) ? raw.zaloAccounts : [],
    rules: Array.isArray(raw.rules) ? raw.rules : [],
    users: Array.isArray(raw.users) ? raw.users : [],
  };
}

/**
 * Đọc tệp config.json cục bộ, tự động nâng cấp từ v1 nếu cần.
 */
function loadConfig() {
  try {
    // Khởi tạo cấu hình mặc định nếu chưa tồn tại config.json
    if (!fs.existsSync(CONFIG_PATH)) {
      const def = createDefaultConfig();
      try {
        if (fs.existsSync(LEGACY_ZALO_CREDS_PATH)) {
          def.zaloAccounts[0].creds = JSON.parse(
            fs.readFileSync(LEGACY_ZALO_CREDS_PATH, "utf8")
          );
        }
      } catch {}
      return def;
    }

    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    const normalized = normalizeConfig(raw);
    if (!raw.version || raw.version < 2) {
      saveConfig(normalized);
    }
    return normalized;
  } catch {
    return createDefaultConfig();
  }
}

/**
 * Nạp cấu hình ưu tiên từ Neon Postgres nếu được cấu hình, ngược lại dùng tệp cục bộ.
 */
async function loadConfigAsync() {
  if (activeCloudDb) {
    const cloudRaw = await activeCloudDb.loadConfig();
    if (cloudRaw) {
      return normalizeConfig(cloudRaw);
    }
    const initial = createDefaultConfig();
    await activeCloudDb.saveConfig(initial);
    return initial;
  }
  return loadConfig();
}

/**
 * Lưu cấu hình xuống Neon Postgres (nếu đang bật chế độ Cloud) và/hoặc tệp config.json cục bộ.
 */
function saveConfig(cfg) {
  if (activeCloudDb) {
    activeCloudDb.saveConfig(cfg).catch((err) => {
      console.error("[Neon] Lỗi lưu cấu hình:", err.message || err);
    });
    return;
  }
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

module.exports = {
  DATA_DIR,
  CONFIG_PATH,
  attachCloudDb,
  loadConfig,
  loadConfigAsync,
  saveConfig,
};
