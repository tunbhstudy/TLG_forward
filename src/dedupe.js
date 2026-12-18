/**
 * Bộ chống gửi lặp 2 tầng (in-flight RAM + lưu đĩa data/dedupe.json hoặc Neon Postgres)
 * đảm bảo mỗi tin nhắn/album chỉ được chuyển tiếp đúng 1 lần tới mỗi đích kể cả khi nhiều nick cùng đọc.
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DATA_DIR } = require("./storage");

const DEDUPE_PATH = path.join(DATA_DIR, "dedupe.json");
const MAX_KEYS = 10000;

/**
 * Tạo khóa chống lặp duy nhất theo (loại đích, ID đích, ID nhóm nguồn chuẩn hóa, ID tin/album).
 */
function buildMsgKey(destType, destId, normSourceChatId, msgOrGroupId) {
  return `${destType}:${String(destId).trim()}:${normSourceChatId}:${String(msgOrGroupId)}`;
}

/**
 * Tạo khóa chống trùng nội dung chéo nhóm bằng SHA-256 của văn bản và tổng dung lượng media.
 */
function buildContentKey(destType, destId, text, totalMediaBytes) {
  const hash = crypto
    .createHash("sha256")
    .update(`${String(text || "").trim()}|${Number(totalMediaBytes || 0)}`)
    .digest("hex")
    .slice(0, 20);
  return `content:${destType}:${String(destId).trim()}:${hash}`;
}

/**
 * Lưu trữ khóa chống lặp trong RAM (khóa in-flight tránh race condition) và đồng bộ xuống đĩa hoặc Neon.
 */
class DedupeStore {
  constructor(filePath = DEDUPE_PATH, cloudDb = null) {
    this.filePath = filePath;
    this.cloudDb = cloudDb && cloudDb.enabled ? cloudDb : null;
    this.inFlight = new Set();
    this.sentMap = new Map();
    this._saveTimer = null;
    if (!this.cloudDb) {
      this._load();
    }
  }

  // Nạp các khóa chống lặp từ Neon Postgres khi khởi động ở chế độ Cloud
  async initCloud() {
    if (!this.cloudDb) return;
    const entries = await this.cloudDb.loadDedupeEntries(MAX_KEYS);
    this.sentMap.clear();
    for (const [k, ts] of entries) {
      this.sentMap.set(k, ts);
    }
  }

  // Nạp các khóa đã gửi từ tệp dedupe.json khi khởi động ở chế độ Local
  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (Array.isArray(raw)) {
        for (const entry of raw) {
          if (Array.isArray(entry) && entry.length === 2) {
            this.sentMap.set(String(entry[0]), Number(entry[1]) || Date.now());
          }
        }
      }
    } catch {
      this.sentMap.clear();
    }
  }

  // Ghi danh sách khóa xuống đĩa theo cơ chế debounce để tránh I/O quá dày
  _scheduleSave() {
    if (this.cloudDb || this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flush();
    }, 800);
  }

  // Ghi ngay lập tức toàn bộ khóa hiện tại xuống tệp dedupe.json (chỉ chế độ local)
  flush() {
    if (this.cloudDb) return;
    try {
      const entries = Array.from(this.sentMap.entries());
      fs.writeFileSync(this.filePath, JSON.stringify(entries), "utf8");
    } catch {}
  }

  // Thử chiếm khóa chống lặp trước khi gửi; trả về false nếu tin đã gửi hoặc đang được gửi song song
  tryAcquire(key, ttlMs = 0) {
    if (!key) return true;
    if (this.inFlight.has(key)) return false;

    const prevTs = this.sentMap.get(key);
    if (prevTs !== undefined) {
      if (ttlMs <= 0 || Date.now() - prevTs < ttlMs) {
        return false;
      }
      this.sentMap.delete(key);
    }

    this.inFlight.add(key);
    return true;
  }

  // Xác nhận gửi thành công: chuyển khóa từ in-flight sang sentMap và đồng bộ xuống đĩa hoặc Neon
  commit(key) {
    if (!key) return;
    const now = Date.now();
    this.inFlight.delete(key);
    this.sentMap.set(key, now);
    while (this.sentMap.size > MAX_KEYS) {
      const oldestKey = this.sentMap.keys().next().value;
      this.sentMap.delete(oldestKey);
    }
    if (this.cloudDb) {
      this.cloudDb.saveDedupeKey(key, now).catch(() => {});
    } else {
      this._scheduleSave();
    }
  }

  // Giải phóng khóa in-flight khi gửi thất bại để cho phép thử lại nếu cần
  release(key) {
    if (!key) return;
    this.inFlight.delete(key);
  }

  // Xóa sạch bộ nhớ chống lặp cả trên RAM lẫn trên đĩa hoặc Neon
  clear() {
    this.inFlight.clear();
    this.sentMap.clear();
    if (this.cloudDb) {
      this.cloudDb.clearDedupe().catch(() => {});
    } else {
      this.flush();
    }
  }

  // Trả về tổng số khóa chống lặp đang lưu
  size() {
    return this.sentMap.size;
  }
}

module.exports = {
  DedupeStore,
  buildMsgKey,
  buildContentKey,
  DEDUPE_PATH,
};
