/**
 * Bộ chống gửi lặp 2 tầng (in-flight RAM + lưu đĩa data/dedupe.json tối đa 10.000 khóa)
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
 * Lưu trữ khóa chống lặp trong RAM (khóa in-flight tránh race condition) và đồng bộ xuống đĩa.
 */
class DedupeStore {
  constructor(filePath = DEDUPE_PATH) {
    this.filePath = filePath;
    this.inFlight = new Set();
    this.sentMap = new Map();
    this._saveTimer = null;
    this._load();
  }

  // Nạp các khóa đã gửi từ tệp dedupe.json khi khởi động ứng dụng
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
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.flush();
    }, 800);
  }

  // Ghi ngay lập tức toàn bộ khóa hiện tại xuống tệp dedupe.json
  flush() {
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

  // Xác nhận gửi thành công: chuyển khóa từ in-flight sang sentMap và cắt bớt nếu vượt MAX_KEYS
  commit(key) {
    if (!key) return;
    this.inFlight.delete(key);
    this.sentMap.set(key, Date.now());
    while (this.sentMap.size > MAX_KEYS) {
      const oldestKey = this.sentMap.keys().next().value;
      this.sentMap.delete(oldestKey);
    }
    this._scheduleSave();
  }

  // Giải phóng khóa in-flight khi gửi thất bại để cho phép thử lại nếu cần
  release(key) {
    if (!key) return;
    this.inFlight.delete(key);
  }

  // Xóa sạch bộ nhớ chống lặp cả trên RAM lẫn trên đĩa
  clear() {
    this.inFlight.clear();
    this.sentMap.clear();
    this.flush();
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
