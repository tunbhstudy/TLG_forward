/**
 * Quản lý lưu trữ cấu hình đa tài khoản (config.json) trong thư mục data/
 * đặt ngay cạnh file thực thi .exe, kèm cơ chế tự nâng cấp từ schema v1 lên v2.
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

/**
 * Tạo cấu hình mặc định rỗng theo schema v2 hỗ trợ nhiều nick Telegram và Zalo.
 */
function createDefaultConfig() {
  return {
    version: 2,
    relayRunning: false,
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
 * Đọc tệp config.json, tự động nâng cấp từ v1 nếu cần và chuẩn hóa mảng tài khoản/luồng.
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
    if (!raw.version || raw.version < 2) {
      const migrated = migrateV1ToV2(raw);
      saveConfig(migrated);
      return migrated;
    }

    return {
      version: 2,
      relayRunning: Boolean(raw.relayRunning),
      tgAccounts: Array.isArray(raw.tgAccounts) ? raw.tgAccounts : [],
      zaloAccounts: Array.isArray(raw.zaloAccounts) ? raw.zaloAccounts : [],
      rules: Array.isArray(raw.rules) ? raw.rules : [],
    };
  } catch {
    return createDefaultConfig();
  }
}

/**
 * Ghi đè cấu hình hiện tại xuống tệp config.json.
 */
function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf8");
}

module.exports = {
  DATA_DIR,
  CONFIG_PATH,
  loadConfig,
  saveConfig,
};
