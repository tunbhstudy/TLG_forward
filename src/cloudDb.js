/**
 * Bộ lưu trữ đám mây Neon Postgres (@neondatabase/serverless) cho cấu hình và khóa chống lặp,
 * hỗ trợ mã hóa AES-256-GCM bằng biến môi trường APP_SECRET trước khi ghi lên cơ sở dữ liệu.
 */
const crypto = require("crypto");
const { neon } = require("@neondatabase/serverless");

/**
 * Tạo khóa AES-256 (32 byte) từ chuỗi bí mật APP_SECRET.
 */
function deriveKey(secret) {
  return crypto.createHash("sha256").update(String(secret)).digest();
}

/**
 * Mã hóa chuỗi JSON bằng AES-256-GCM khi APP_SECRET được cấu hình.
 */
function encryptPayload(plainText, secret) {
  if (!secret) return plainText;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey(secret), iv);
  const enc = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

/**
 * Giải mã chuỗi AES-256-GCM (hoặc trả nguyên văn nếu payload chưa mã hóa).
 */
function decryptPayload(rawPayload, secret) {
  if (!rawPayload || !String(rawPayload).startsWith("enc:v1:")) {
    return rawPayload;
  }
  if (!secret) {
    throw new Error("Dữ liệu trên Neon đã mã hóa nhưng thiếu biến môi trường APP_SECRET");
  }
  const parts = String(rawPayload).split(":");
  if (parts.length !== 5) {
    throw new Error("Định dạng bản mã trên Neon không hợp lệ");
  }
  const iv = Buffer.from(parts[2], "base64");
  const tag = Buffer.from(parts[3], "base64");
  const data = Buffer.from(parts[4], "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", deriveKey(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/**
 * Adapter đọc/ghi cấu hình và khóa chống lặp lên Neon Postgres qua HTTP serverless.
 */
class CloudDb {
  constructor(databaseUrl, appSecret) {
    this.databaseUrl = databaseUrl || "";
    this.appSecret = appSecret || "";
    this.enabled = Boolean(this.databaseUrl);
    this.sql = this.enabled ? neon(this.databaseUrl) : null;
    this._pruneCounter = 0;
  }

  // Khởi tạo 2 bảng relay_config và relay_dedupe nếu chưa tồn tại trên Neon
  async init() {
    if (!this.enabled) return;
    await this.sql`
      CREATE TABLE IF NOT EXISTS relay_config (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      )
    `;
    await this.sql`
      CREATE TABLE IF NOT EXISTS relay_dedupe (
        dedupe_key TEXT PRIMARY KEY,
        created_at BIGINT NOT NULL
      )
    `;
  }

  // Đọc cấu hình JSON mới nhất từ bảng relay_config (tự giải mã nếu có APP_SECRET)
  async loadConfig() {
    if (!this.enabled) return null;
    const rows = await this.sql`SELECT payload FROM relay_config WHERE id = 'main' LIMIT 1`;
    if (!rows || rows.length === 0) return null;
    const jsonText = decryptPayload(rows[0].payload, this.appSecret);
    return JSON.parse(jsonText);
  }

  // Lưu cấu hình JSON lên bảng relay_config (mã hóa AES-256-GCM nếu có APP_SECRET)
  async saveConfig(cfg) {
    if (!this.enabled) return;
    const payload = encryptPayload(JSON.stringify(cfg), this.appSecret);
    await this.sql`
      INSERT INTO relay_config (id, payload, updated_at)
      VALUES ('main', ${payload}, NOW())
      ON CONFLICT (id)
      DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
    `;
  }

  // Nạp tối đa 10.000 khóa chống lặp gần nhất từ Neon khi khởi động
  async loadDedupeEntries(limit = 10000) {
    if (!this.enabled) return [];
    const rows = await this.sql`
      SELECT dedupe_key, created_at
      FROM relay_dedupe
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;
    return (rows || []).reverse().map((r) => [String(r.dedupe_key), Number(r.created_at)]);
  }

  // Ghi một khóa chống lặp mới lên Neon và định kỳ dọn khóa cũ vượt ngưỡng 10.000
  async saveDedupeKey(key, ts) {
    if (!this.enabled) return;
    await this.sql`
      INSERT INTO relay_dedupe (dedupe_key, created_at)
      VALUES (${key}, ${ts})
      ON CONFLICT (dedupe_key) DO NOTHING
    `;
    this._pruneCounter++;
    if (this._pruneCounter >= 200) {
      this._pruneCounter = 0;
      await this.sql`
        DELETE FROM relay_dedupe
        WHERE dedupe_key IN (
          SELECT dedupe_key FROM relay_dedupe
          ORDER BY created_at DESC
          OFFSET 10000
        )
      `;
    }
  }

  // Xóa sạch toàn bộ khóa chống lặp trên Neon
  async clearDedupe() {
    if (!this.enabled) return;
    await this.sql`TRUNCATE TABLE relay_dedupe`;
  }
}

module.exports = {
  CloudDb,
  encryptPayload,
  decryptPayload,
};
