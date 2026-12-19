/**
 * Quản lý đồng thời nhiều tài khoản Telegram MTProto (GramJS): mỗi nick kết nối song song,
 * nghe tin nhắn đơn/album từ các nhóm nguồn riêng biệt và phân phối tới nhiều đích TG + Zalo.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { TelegramClient, Api } = require("telegram");
const { StringSession } = require("telegram/sessions");
const { NewMessage } = require("telegram/events");
const { Album } = require("telegram/events/Album");
const { buildMsgKey, buildContentKey } = require("./dedupe");

/**
 * Kiểm tra thời điểm hiện tại (theo múi giờ Việt Nam GMT+7) có rơi vào Thứ 7 (6) hoặc Chủ Nhật (0) hay không.
 */
function isVietnamWeekend(now = new Date()) {
  const vnDate = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const day = vnDate.getUTCDay();
  return day === 0 || day === 6;
}

/**
 * Chuẩn hóa ID nhóm/kênh Telegram (bỏ tiền tố -100 hoặc -) để so khớp nhất quán.
 */
function normalizeChatId(id) {
  if (id === null || id === undefined) return "";
  const s = String(id).trim();
  if (!s) return "";
  return s.replace(/^-100/, "").replace(/^-/, "");
}

/**
 * Trích xuất ID hội thoại an toàn từ đối tượng message, event hoặc peerId của GramJS.
 */
function extractChatId(msg, eventChatId) {
  // Ưu tiên lấy trực tiếp chatId từ message hoặc event của GramJS
  if (msg && msg.chatId !== undefined && msg.chatId !== null) {
    return String(msg.chatId);
  }
  if (eventChatId !== undefined && eventChatId !== null) {
    return String(eventChatId);
  }
  const peer = msg && msg.peerId;
  if (peer) {
    if (peer.channelId !== undefined && peer.channelId !== null) {
      return `-100${String(peer.channelId)}`;
    }
    if (peer.chatId !== undefined && peer.chatId !== null) {
      return `-${String(peer.chatId)}`;
    }
    if (peer.userId !== undefined && peer.userId !== null) {
      return String(peer.userId);
    }
  }
  return "";
}

/**
 * Trích xuất ID tin nhắn gốc được trả lời (phân biệt rõ tin Reply thật với tin thường trong Forum Topic).
 */
function extractReplyToMsgId(msg) {
  const r = msg && msg.replyTo;
  if (!r || !r.replyToMsgId) return 0;
  // Trong Forum Topic, tin thường không reply vẫn có forumTopic=true và replyToTopId rỗng
  if (r.forumTopic) {
    if (!r.replyToTopId) return 0;
    if (Number(r.replyToMsgId) === Number(r.replyToTopId)) return 0;
  }
  return Number(r.replyToMsgId) || 0;
}

/**
 * Ghép đoạn trích dẫn tin gốc vào đầu nội dung tin reply (dùng cho Zalo hoặc fallback Telegram).
 */
function formatReplyQuote(snippet, bodyText) {
  const cleanSnippet = String(snippet || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanSnippet) return bodyText || "";
  const clipped =
    cleanSnippet.length > 120 ? `${cleanSnippet.slice(0, 120)}...` : cleanSnippet;
  const header = `↩️ Trả lời: "${clipped}"`;
  return bodyText && bodyText.trim() ? `${header}\n---\n${bodyText}` : header;
}

/**
 * Tách chuỗi từ khóa cách nhau bởi dấu phẩy thành mảng chữ thường đã cắt khoảng trắng.
 */
function parseKeywordList(raw) {
  if (!raw) return [];
  return String(raw)
    .split(",")
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Thoát các ký tự đặc biệt của biểu thức chính quy (RegExp).
 */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Kiểm tra một từ khóa có xuất hiện trong văn bản theo chế độ chứa chuỗi con hoặc khớp nguyên từ.
 */
function keywordMatchesText(lowerText, keyword, wholeWord = false) {
  if (!wholeWord) {
    return lowerText.includes(keyword);
  }
  // Chỉ chặn chữ cái liền kề (\p{L}) để 150PIP / TP1 / SL1 vẫn khớp, còn ănnnn / http vẫn bị loại
  const re = new RegExp(`(?<![\\p{L}])${escapeRegex(keyword)}(?![\\p{L}])`, "iu");
  return re.test(lowerText);
}

/**
 * Phân loại tin nhắn không có chữ (caption rỗng) là chỉ có hình ảnh, chỉ có video hay pha trộn cả hai.
 */
function classifyMediaOnly(messages, rawText) {
  if (String(rawText || "").trim() !== "") {
    return { isPhotoOnly: false, isVideoOnly: false, isMixedMediaOnly: false };
  }
  let hasPhoto = false;
  let hasVideo = false;
  let hasOtherMedia = false;

  // Kiểm tra từng phần tử media (hỗ trợ cả tin đơn và album nhiều tệp)
  for (const m of messages || []) {
    if (!m || !m.media) continue;
    const doc = m.media.document;
    const mime = String(doc?.mimeType || "").toLowerCase();
    const isVidAttr = Boolean(
      doc && (doc.attributes || []).some((a) => a.className === "DocumentAttributeVideo")
    );
    if (m.media.photo || mime.startsWith("image/")) {
      hasPhoto = true;
    } else if (mime.startsWith("video/") || isVidAttr) {
      hasVideo = true;
    } else {
      hasOtherMedia = true;
    }
  }

  if (hasOtherMedia) {
    return { isPhotoOnly: false, isVideoOnly: false, isMixedMediaOnly: false };
  }
  return {
    isPhotoOnly: hasPhoto && !hasVideo,
    isVideoOnly: hasVideo && !hasPhoto,
    isMixedMediaOnly: hasPhoto && hasVideo,
  };
}

/**
 * Kiểm tra văn bản có thỏa bộ lọc Whitelist/Blacklist hay không (Blacklist ưu tiên hơn Whitelist),
 * đồng thời hỗ trợ cho phép riêng tin chỉ có ảnh hoặc chỉ có video (không chữ) vượt qua Whitelist.
 */
function matchesKeywordFilter(
  text,
  includeKeywords,
  excludeKeywords,
  wholeWord = false,
  mediaOnlyFlags = null
) {
  const trimmedText = String(text || "").trim();
  const lowerText = trimmedText.toLowerCase();
  const excludes = parseKeywordList(excludeKeywords);
  const includes = parseKeywordList(includeKeywords);

  // Kiểm tra danh sách chặn trước: chứa bất kỳ từ cấm nào là loại ngay
  for (const kw of excludes) {
    if (keywordMatchesText(lowerText, kw, wholeWord)) {
      return { pass: false, reason: "blacklist", keyword: kw };
    }
  }

  // Kiểm tra danh sách bắt buộc: nếu có cấu hình thì phải chứa ít nhất 1 từ khóa (trừ khi bật ngoại lệ ảnh/video không chữ)
  if (includes.length > 0) {
    if (!trimmedText && mediaOnlyFlags) {
      if (mediaOnlyFlags.isPhotoOnly && mediaOnlyFlags.allowPhotoOnly) {
        return { pass: true };
      }
      if (mediaOnlyFlags.isVideoOnly && mediaOnlyFlags.allowVideoOnly) {
        return { pass: true };
      }
      if (
        mediaOnlyFlags.isMixedMediaOnly &&
        mediaOnlyFlags.allowPhotoOnly &&
        mediaOnlyFlags.allowVideoOnly
      ) {
        return { pass: true };
      }
    }
    const matched = includes.some((kw) => keywordMatchesText(lowerText, kw, wholeWord));
    if (!matched) {
      return { pass: false, reason: "whitelist" };
    }
  }

  return { pass: true };
}

/**
 * Áp dụng danh sách quy tắc thay thế văn bản dạng "từ cũ => từ mới" theo từng dòng.
 */
function applyReplacements(text, replacementsText) {
  if (!text || !replacementsText) return text || "";
  let out = text;
  const lines = String(replacementsText)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const idx = line.indexOf("=>");
    if (idx === -1) continue;
    const from = line.slice(0, idx).trim();
    const to = line.slice(idx + 2).trim();
    if (!from) continue;
    out = out.split(from).join(to);
  }
  return out;
}

/**
 * Đoán phần mở rộng tệp (extension) dựa trên tên tệp hoặc MIME type của media Telegram.
 */
function guessExt(msg) {
  try {
    // Ưu tiên lấy extension từ thuộc tính tên tệp gốc nếu có
    const doc = msg.media?.document;
    if (doc) {
      const fileAttr = (doc.attributes || []).find(
        (a) => a.className === "DocumentAttributeFilename" && a.fileName
      );
      if (fileAttr) {
        const ext = path.extname(fileAttr.fileName);
        if (ext) return ext;
      }
      const mime = doc.mimeType || "";
      if (mime.includes("mp4")) return ".mp4";
      if (mime.includes("webm")) return ".webm";
      if (mime.includes("quicktime")) return ".mov";
      if (mime.includes("png")) return ".png";
      if (mime.includes("jpeg") || mime.includes("jpg")) return ".jpg";
      if (mime.includes("webp")) return ".webp";
      if (mime.includes("gif")) return ".gif";
      if (mime.includes("pdf")) return ".pdf";
      if (mime.includes("mpeg")) return ".mp3";
      if (mime.includes("ogg")) return ".ogg";
    }
    if (msg.media?.photo) return ".jpg";
  } catch {}
  return ".bin";
}

/**
 * Điều phối nhiều phiên Telegram MTProto song song và định tuyến tin nhắn theo từng luồng cấu hình.
 */
class TelegramManager {
  constructor(getConfig, updateConfig, zaloManager, dedupeStore, emitLog, emitStatus) {
    this.getConfig = getConfig;
    this.updateConfig = updateConfig;
    this.zaloManager = zaloManager;
    this.dedupeStore = dedupeStore;
    this.emitLog = emitLog;
    this.emitStatus = emitStatus;

    this.runtimes = new Map();
    this.relayActive = false;
    this._lastPausedLogTs = 0;
    this._lastWeekendLogTs = 0;
    this._pollTimer = null;
    this._polling = false;
    this._lastSeenMsgId = new Map();
    this._replyMap = new Map();
    this._zaloReplyMap = new Map();
    this._chatDispatchQueue = new Map();
    this._startPoller();
  }

  // Lấy hoặc khởi tạo đối tượng runtime cho một tài khoản Telegram
  _getRuntime(accountId) {
    if (!this.runtimes.has(accountId)) {
      this.runtimes.set(accountId, {
        client: null,
        status: "disconnected",
        userName: "",
        pendingCodeResolver: null,
        pendingPasswordResolver: null,
        handlersRegistered: false,
      });
    }
    return this.runtimes.get(accountId);
  }

  // Lấy tên gợi nhớ ngắn gọn của tài khoản Telegram để in log
  _getLabel(accountId) {
    const cfg = this.getConfig();
    const acc = (cfg.tgAccounts || []).find((a) => a.id === accountId);
    return acc?.label || accountId;
  }

  // Trả về trạng thái toàn bộ các nick Telegram và trạng thái bật/tắt relay
  getStates() {
    const cfg = this.getConfig();
    return {
      relayActive: this.relayActive,
      accounts: (cfg.tgAccounts || []).map((acc) => {
        const rt = this._getRuntime(acc.id);
        return {
          id: acc.id,
          label: acc.label || acc.id,
          apiId: acc.apiId || "",
          apiHash: acc.apiHash || "",
          phone: acc.phone || "",
          hasSession: Boolean(acc.session),
          status: rt.status,
          userName: rt.userName,
        };
      }),
    };
  }

  // Thêm mới một hồ sơ nick Telegram vào cấu hình
  addAccount(label) {
    const cfg = this.getConfig();
    const id = `tg_${Date.now()}`;
    const nextIdx = (cfg.tgAccounts || []).length + 1;
    const acc = {
      id,
      label: (label && String(label).trim()) || `Nick Telegram ${nextIdx}`,
      apiId: "",
      apiHash: "",
      phone: "",
      session: "",
    };
    cfg.tgAccounts.push(acc);
    this.updateConfig(cfg);
    this._getRuntime(id);
    this.emitLog("info", `[Telegram] Đã thêm hồ sơ: ${acc.label}`);
    this.emitStatus();
    return acc;
  }

  // Xóa một hồ sơ nick Telegram, ngắt kết nối và xóa khỏi config.json
  async removeAccount(accountId) {
    await this.disconnectAccount(accountId, false);
    this.runtimes.delete(accountId);
    const cfg = this.getConfig();
    cfg.tgAccounts = (cfg.tgAccounts || []).filter((a) => a.id !== accountId);
    this.updateConfig(cfg);
    this.emitLog("info", `[Telegram] Đã xóa tài khoản ${accountId}`);
    this.emitStatus();
  }

  // Tự động khôi phục kết nối cho tất cả các nick Telegram đã lưu StringSession
  async autoConnectAll() {
    const cfg = this.getConfig();
    this.relayActive = Boolean(cfg.relayRunning);
    const tasks = (cfg.tgAccounts || [])
      .filter((acc) => acc.apiId && acc.apiHash && acc.session)
      .map(async (acc) => {
        const rt = this._getRuntime(acc.id);
        try {
          rt.status = "connecting";
          this.emitStatus();
          const client = new TelegramClient(
            new StringSession(acc.session),
            Number(acc.apiId),
            String(acc.apiHash),
            { connectionRetries: 5 }
          );
          await client.connect();
          const authorized = await client.checkAuthorization();
          if (!authorized) {
            await client.disconnect();
            rt.status = "disconnected";
            this.emitStatus();
            return;
          }
          rt.client = client;
          const me = await client.getMe();
          rt.userName =
            [me.firstName, me.lastName].filter(Boolean).join(" ") ||
            me.username ||
            String(me.id);
          rt.status = "connected";
          // Nạp trước entity cache để GramJS nhận diện được ID nhóm/kênh ngay sau khi khởi động lại
          await client.getDialogs({ limit: 150 }).catch(() => {});
          this._registerHandlers(acc.id);
          this.emitLog("info", `[TG:${acc.label}] Đã tự kết nối (${rt.userName})`);
          this.emitStatus();
        } catch (err) {
          rt.status = "disconnected";
          this.emitLog("warn", `[TG:${acc.label}] Tự kết nối thất bại: ${err.message}`);
          this.emitStatus();
        }
      });
    await Promise.allSettled(tasks);
  }

  // Khởi động đăng nhập mới cho một nick Telegram cụ thể
  async startLogin(accountId, apiId, apiHash, phone, label) {
    if (!apiId || !apiHash || !phone) {
      throw new Error("Cần nhập đủ API ID, API Hash và Số điện thoại");
    }
    const cfg = this.getConfig();
    const acc = (cfg.tgAccounts || []).find((a) => a.id === accountId);
    if (!acc) throw new Error(`Không tìm thấy tài khoản Telegram: ${accountId}`);

    await this.disconnectAccount(accountId, false);

    // Cập nhật thông tin cấu hình của nick trước khi kết nối
    if (label && String(label).trim()) acc.label = String(label).trim();
    acc.apiId = String(apiId).trim();
    acc.apiHash = String(apiHash).trim();
    acc.phone = String(phone).trim();
    this.updateConfig(cfg);

    const rt = this._getRuntime(accountId);
    rt.status = "connecting";
    this.emitStatus();

    const client = new TelegramClient(
      new StringSession(""),
      Number(apiId),
      String(apiHash).trim(),
      { connectionRetries: 5 }
    );
    rt.client = client;

    // Chạy luồng xác thực OTP / 2FA bất đồng bộ chờ người dùng nhập từ giao diện
    client
      .start({
        phoneNumber: async () => String(phone).trim(),
        phoneCode: async () => {
          rt.status = "awaiting_code";
          this.emitLog("info", `[TG:${acc.label}] Đã gửi mã OTP, hãy nhập mã xác nhận`);
          this.emitStatus();
          return new Promise((resolve, reject) => {
            rt.pendingCodeResolver = { resolve, reject };
          });
        },
        password: async () => {
          rt.status = "awaiting_password";
          this.emitLog("info", `[TG:${acc.label}] Tài khoản bật 2FA, hãy nhập Cloud Password`);
          this.emitStatus();
          return new Promise((resolve, reject) => {
            rt.pendingPasswordResolver = { resolve, reject };
          });
        },
        onError: (err) => {
          this.emitLog("error", `[TG:${acc.label}] Lỗi đăng nhập: ${err.message || err}`);
        },
      })
      .then(async () => {
        const savedSession = client.session.save();
        const latest = this.getConfig();
        const target = latest.tgAccounts.find((a) => a.id === accountId);
        if (target) {
          target.session = savedSession;
          this.updateConfig(latest);
        }
        const me = await client.getMe();
        rt.userName =
          [me.firstName, me.lastName].filter(Boolean).join(" ") ||
          me.username ||
          String(me.id);
        rt.status = "connected";
        // Nạp trước entity cache ngay sau khi đăng nhập thành công
        await client.getDialogs({ limit: 150 }).catch(() => {});
        this._registerHandlers(accountId);
        this.emitLog("info", `[TG:${acc.label}] Đăng nhập thành công (${rt.userName})`);
        this.emitStatus();
      })
      .catch((err) => {
        rt.status = "disconnected";
        rt.userName = "";
        this.emitLog("error", `[TG:${acc.label}] Đăng nhập thất bại: ${err.message || err}`);
        this.emitStatus();
      });

    return { ok: true };
  }

  // Nạp mã OTP cho nick Telegram đang chờ xác thực
  submitCode(accountId, code) {
    const rt = this._getRuntime(accountId);
    if (!rt.pendingCodeResolver) {
      throw new Error("Không có yêu cầu OTP nào đang chờ cho tài khoản này");
    }
    const { resolve } = rt.pendingCodeResolver;
    rt.pendingCodeResolver = null;
    resolve(String(code).trim());
  }

  // Nạp mật khẩu 2FA cho nick Telegram đang chờ xác thực
  submitPassword(accountId, password) {
    const rt = this._getRuntime(accountId);
    if (!rt.pendingPasswordResolver) {
      throw new Error("Không có yêu cầu mật khẩu 2FA nào đang chờ cho tài khoản này");
    }
    const { resolve } = rt.pendingPasswordResolver;
    rt.pendingPasswordResolver = null;
    resolve(String(password));
  }

  // Ngắt kết nối một nick Telegram và tùy chọn xóa session đã lưu
  async disconnectAccount(accountId, clearSession = false) {
    const rt = this._getRuntime(accountId);
    rt.handlersRegistered = false;
    if (rt.pendingCodeResolver) {
      rt.pendingCodeResolver.reject(new Error("Đã hủy đăng nhập"));
      rt.pendingCodeResolver = null;
    }
    if (rt.pendingPasswordResolver) {
      rt.pendingPasswordResolver.reject(new Error("Đã hủy đăng nhập"));
      rt.pendingPasswordResolver = null;
    }
    if (rt.client) {
      try {
        await rt.client.disconnect();
      } catch {}
      rt.client = null;
    }
    rt.status = "disconnected";
    rt.userName = "";

    if (clearSession) {
      const cfg = this.getConfig();
      const acc = (cfg.tgAccounts || []).find((a) => a.id === accountId);
      if (acc) {
        acc.session = "";
        this.updateConfig(cfg);
      }
      this.emitLog("info", `[TG:${this._getLabel(accountId)}] Đã đăng xuất và xóa session`);
    }
    this.emitStatus();
  }

  // Ngắt kết nối toàn bộ các nick Telegram và dừng bộ poller khi tắt ứng dụng
  async disconnectAll() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    for (const id of this.runtimes.keys()) {
      await this.disconnectAccount(id, false);
    }
  }

  // Khởi động bộ quét dự phòng mỗi 5 giây để bắt tin Broadcast Channel bị GramJS bỏ sót UpdateChannelTooLong
  _startPoller() {
    if (this._pollTimer) return;
    this._pollTimer = setInterval(() => {
      this._pollOnce().catch(() => {});
    }, 5000);
  }

  // Quét một lượt tất cả cặp (nick nguồn, nhóm nguồn) của các luồng đang bật
  async _pollOnce() {
    if (!this.relayActive || this._polling) return;
    this._polling = true;
    try {
      // Gom danh sách duy nhất các cặp (nick nguồn, ID nhóm nguồn) từ mọi luồng đang bật
      const cfg = this.getConfig();
      const targets = new Map();
      for (const r of cfg.rules || []) {
        if (!r.enabled || !r.sourceTgAccountId) continue;
        const rt = this._getRuntime(r.sourceTgAccountId);
        if (!rt.client || rt.status !== "connected") continue;
        for (const sid of Array.isArray(r.sourceTgIds) ? r.sourceTgIds : []) {
          const norm = normalizeChatId(sid);
          if (!norm) continue;
          const key = `${r.sourceTgAccountId}:${norm}`;
          if (!targets.has(key)) {
            targets.set(key, { accountId: r.sourceTgAccountId, sourceId: String(sid).trim(), key });
          }
        }
      }

      // Kiểm tra tin nhắn mới cho từng kênh/nhóm nguồn bằng minId
      for (const item of targets.values()) {
        if (!this.relayActive) break;
        const rt = this._getRuntime(item.accountId);
        if (!rt.client || rt.status !== "connected") continue;
        try {
          const target = this._parseTgTarget(item.sourceId);
          const lastSeen = this._lastSeenMsgId.get(item.key);
          if (lastSeen === undefined) {
            const latest = await rt.client.getMessages(target, { limit: 1 });
            this._lastSeenMsgId.set(item.key, latest && latest[0] ? Number(latest[0].id) : 0);
            continue;
          }

          const fetched = await rt.client.getMessages(target, { limit: 15, minId: lastSeen });
          const fresh = (fetched || []).filter((m) => m && Number(m.id) > lastSeen);
          if (fresh.length === 0) continue;

          const maxId = Math.max(...fresh.map((m) => Number(m.id)));
          this._lastSeenMsgId.set(item.key, maxId);

          // Nếu đang nghỉ cuối tuần giờ VN, vẫn cập nhật mốc maxId để sang Thứ 2 không xả lại tin cũ
          if (cfg.blockWeekendVn && isVietnamWeekend()) continue;

          const batches = this._groupMessagesForDispatch(fresh);
          for (const batch of batches) {
            await this._handleMessages(item.accountId, batch, item.sourceId);
          }
        } catch (pollErr) {
          const msg = String(pollErr?.message || pollErr);
          if (msg.includes("Could not find the input entity")) {
            await rt.client.getDialogs({ limit: 150 }).catch(() => {});
          }
        }
      }
    } finally {
      this._polling = false;
    }
  }

  // Gom các tin có cùng groupedId thành album và sắp xếp từ cũ đến mới trước khi gửi
  _groupMessagesForDispatch(messages) {
    const sorted = [...messages].sort((a, b) => Number(a.id) - Number(b.id));
    const batches = [];
    const albumMap = new Map();
    for (const m of sorted) {
      if (m.groupedId) {
        const gKey = String(m.groupedId);
        if (!albumMap.has(gKey)) {
          const arr = [];
          albumMap.set(gKey, arr);
          batches.push(arr);
        }
        albumMap.get(gKey).push(m);
      } else {
        batches.push([m]);
      }
    }
    return batches;
  }

  // Bật hoặc tắt chế độ chuyển tiếp chung cho toàn bộ luồng
  setRelayActive(active) {
    this.relayActive = Boolean(active);
    const cfg = this.getConfig();
    cfg.relayRunning = this.relayActive;
    this.updateConfig(cfg);
    this.emitLog(
      "info",
      this.relayActive
        ? "[Relay] ĐÃ BẬT chế độ tự động chuyển tiếp"
        : "[Relay] ĐÃ TẠM DỪNG chuyển tiếp"
    );
    this.emitStatus();
  }

  // Lấy danh sách tối đa 150 hội thoại của một nick Telegram cụ thể
  async listChats(accountId) {
    const rt = this._getRuntime(accountId);
    if (!rt.client || rt.status !== "connected") {
      throw new Error(`Tài khoản ${this._getLabel(accountId)} chưa kết nối`);
    }
    const dialogs = await rt.client.getDialogs({ limit: 150 });
    return dialogs.map((d) => ({
      id: String(d.id),
      title: d.title || d.name || String(d.id),
      type: d.isChannel ? "Channel" : d.isGroup ? "Group" : "User",
    }));
  }

  // Lấy danh sách Forum Topics (nếu nhóm đích bật Topics) để chọn trên giao diện
  async listTopics(accountId, chatId) {
    const rt = this._getRuntime(accountId);
    if (!rt.client || rt.status !== "connected") {
      throw new Error(`Tài khoản ${this._getLabel(accountId)} chưa kết nối`);
    }
    const target = this._parseTgTarget(chatId);
    if (!target) return [];

    /** Gọi MTProto channels.GetForumTopics và trả về mảng { id, title }. */
    const fetchTopics = async () => {
      const entity = await rt.client.getInputEntity(target);
      const res = await rt.client.invoke(
        new Api.channels.GetForumTopics({
          channel: entity,
          offsetDate: 0,
          offsetId: 0,
          offsetTopic: 0,
          limit: 100,
        })
      );
      return (res?.topics || [])
        .filter((t) => t && t.id !== undefined)
        .map((t) => ({
          id: Number(t.id),
          title: t.title || `Topic #${t.id}`,
        }));
    };

    try {
      return await fetchTopics();
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes("Could not find the input entity")) {
        await rt.client.getDialogs({ limit: 200 }).catch(() => {});
        try {
          return await fetchTopics();
        } catch {
          return [];
        }
      }
      // Nhóm thường không bật Forum sẽ trả CHANNEL_FORUM_MISSING → trả mảng rỗng an toàn
      return [];
    }
  }

  // Gắn 2 listener (tin đơn và album) lên client MTProto của từng nick Telegram
  _registerHandlers(accountId) {
    const rt = this._getRuntime(accountId);
    if (!rt.client || rt.handlersRegistered) return;
    rt.handlersRegistered = true;

    rt.client.addEventHandler(async (event) => {
      try {
        const msg = event.message;
        if (!msg || msg.groupedId) return;
        await this._handleMessages(accountId, [msg], event.chatId);
      } catch (err) {
        this.emitLog(
          "error",
          `[Relay:${this._getLabel(accountId)}] Lỗi xử lý tin đơn: ${err.message || err}`
        );
      }
    }, new NewMessage({}));

    rt.client.addEventHandler(async (event) => {
      try {
        if (!event.messages || event.messages.length === 0) return;
        await this._handleMessages(accountId, event.messages, event.chatId);
      } catch (err) {
        this.emitLog(
          "error",
          `[Relay:${this._getLabel(accountId)}] Lỗi xử lý album: ${err.message || err}`
        );
      }
    }, new Album({}));
  }

  // Xếp hàng tuần tự (FIFO) theo từng nhóm nguồn để tin ảnh luôn xử lý xong trước tin chữ đến sau
  _handleMessages(sourceAccountId, messages, eventChatId) {
    const first = messages && messages[0];
    const chatId = extractChatId(first, eventChatId);
    const normIncoming = normalizeChatId(chatId);
    if (!normIncoming) return Promise.resolve();

    const queueKey = `${sourceAccountId}:${normIncoming}`;
    const prev = this._chatDispatchQueue.get(queueKey) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(() => this._handleMessagesInternal(sourceAccountId, messages, eventChatId));
    this._chatDispatchQueue.set(queueKey, next);
    return next;
  }

  // Lọc luật khớp đúng nick nguồn + nhóm nguồn, tải media 1 lần rồi fan-out sang nhiều đích TG & Zalo
  async _handleMessagesInternal(sourceAccountId, messages, eventChatId) {
    const sourceRt = this._getRuntime(sourceAccountId);
    if (!sourceRt.client) return;

    const first = messages[0];
    const chatId = extractChatId(first, eventChatId);
    const normIncoming = normalizeChatId(chatId);
    if (!normIncoming) return;

    // Cập nhật mốc tin nhắn mới nhất để poller dự phòng không kéo lại tin đã nhận qua Push
    const pollKey = `${sourceAccountId}:${normIncoming}`;
    const maxIncomingId = Math.max(...messages.map((m) => Number(m.id) || 0));
    if (maxIncomingId > (this._lastSeenMsgId.get(pollKey) || 0)) {
      this._lastSeenMsgId.set(pollKey, maxIncomingId);
    }

    // Chỉ khớp các luồng đang bật có cùng nick nguồn và chứa ID nhóm nguồn
    const cfg = this.getConfig();
    const matchedRules = (cfg.rules || []).filter((r) => {
      if (!r.enabled) return false;
      if (r.sourceTgAccountId !== sourceAccountId) return false;
      const srcList = Array.isArray(r.sourceTgIds) ? r.sourceTgIds : [];
      return srcList.some((id) => normalizeChatId(id) === normIncoming);
    });
    if (matchedRules.length === 0) return;

    // Báo rõ trong Live Log nếu có tin từ nhóm nguồn nhưng người dùng chưa bấm "Bắt đầu chạy"
    if (!this.relayActive) {
      const now = Date.now();
      if (now - this._lastPausedLogTs > 8000) {
        this._lastPausedLogTs = now;
        this.emitLog(
          "warn",
          `[Relay] Có tin mới ở nhóm nguồn (${chatId}) nhưng đang TẠM DỪNG — hãy bấm nút "Bắt đầu chạy" ở góc trên phải`
        );
      }
      return;
    }

    // Bỏ qua toàn bộ tin nhắn nếu đang bật cấm chuyển tiếp vào Thứ 7 & Chủ Nhật (giờ VN GMT+7)
    if (cfg.blockWeekendVn && isVietnamWeekend()) {
      const now = Date.now();
      if (now - this._lastWeekendLogTs > 60000) {
        this._lastWeekendLogTs = now;
        this.emitLog(
          "info",
          "[Schedule] Đang bật cấm chuyển tiếp Thứ 7 & Chủ Nhật (giờ VN) — bỏ qua tin nhắn cuối tuần"
        );
      }
      return;
    }

    const captionMsg = messages.find((m) => m.message && m.message.trim()) || first;
    const rawText = captionMsg.message || "";
    const entities = captionMsg.entities || [];

    // Lọc sớm theo Whitelist/Blacklist độc lập cho từng luồng trước khi tải media
    const eligibleRules = [];
    const srcAccLabel = this._getLabel(sourceAccountId);
    const mediaOnlyKind = classifyMediaOnly(messages, rawText);
    for (const rule of matchedRules) {
      const check = matchesKeywordFilter(
        rawText,
        rule.includeKeywords,
        rule.excludeKeywords,
        Boolean(rule.wholeWordFilter),
        {
          ...mediaOnlyKind,
          allowPhotoOnly: Boolean(rule.allowPhotoOnly),
          allowVideoOnly: Boolean(rule.allowVideoOnly),
        }
      );
      if (!check.pass) {
        const why =
          check.reason === "blacklist"
            ? `chứa từ chặn "${check.keyword}"`
            : "không chứa từ khóa bắt buộc";
        this.emitLog(
          "info",
          `[Filter:${srcAccLabel}] Bỏ qua tin cho luồng "${rule.name || chatId}" (${why})`
        );
        continue;
      }
      eligibleRules.push(rule);
    }
    if (eligibleRules.length === 0) return;

    const hasMedia = messages.some((m) => Boolean(m.media));
    const needMediaDownload =
      hasMedia && eligibleRules.some((r) => r.includeMedia !== false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tg_zalo_relay_"));
    const downloadedFiles = [];

    try {
      // Tải toàn bộ ảnh/video/file về thư mục tạm 1 lần duy nhất cho mọi đích
      if (needMediaDownload) {
        for (let i = 0; i < messages.length; i++) {
          const m = messages[i];
          if (!m.media) continue;
          try {
            const ext = guessExt(m);
            const outPath = path.join(tmpDir, `media_${Date.now()}_${i}${ext}`);
            const buf = await sourceRt.client.downloadMedia(m, {});
            if (buf && Buffer.isBuffer(buf) && buf.length > 0) {
              fs.writeFileSync(outPath, buf);
              downloadedFiles.push(outPath);
            }
          } catch (dlErr) {
            this.emitLog(
              "warn",
              `[Media] Không tải được tệp #${i + 1}: ${dlErr.message || dlErr}`
            );
          }
        }
      }

      const srcLabel = this._getLabel(sourceAccountId);
      const msgUniqueId = first.groupedId ? `g_${first.groupedId}` : String(first.id);
      const replyToSourceId = extractReplyToMsgId(first);
      const needReplySnippet =
        replyToSourceId > 0 && eligibleRules.some((r) => r.preserveReply !== false);
      const replySnippet = needReplySnippet
        ? await this._fetchReplySnippet(sourceRt.client, first.peerId || chatId, replyToSourceId)
        : "";
      const totalMediaBytes = downloadedFiles.reduce((sum, f) => {
        try {
          return sum + fs.statSync(f).size;
        } catch {
          return sum;
        }
      }, 0);

      // Phát tán nội dung sang tất cả đích Telegram và Zalo đã cấu hình trong từng luồng
      for (const rule of eligibleRules) {
        const hasReplacements = Boolean(rule.replacements && rule.replacements.trim());
        const finalText = hasReplacements
          ? applyReplacements(rawText, rule.replacements)
          : rawText;
        const filesForRule = rule.includeMedia === false ? [] : downloadedFiles;
        const contentDedupeMs = rule.dedupeContent
          ? Math.max(1, Number(rule.dedupeWindowMin || 15)) * 60 * 1000
          : 0;

        if (!finalText.trim() && filesForRule.length === 0) continue;

        // Gửi tới danh sách nhiều nhóm/kênh Telegram đích (kèm kiểm tra chống lặp 2 tầng)
        const tgDests = Array.isArray(rule.tgDestinations) ? rule.tgDestinations : [];
        for (const dest of tgDests) {
          if (!dest || !dest.chatId) continue;
          const sendAccId = dest.accountId || sourceAccountId;
          const sendRt = this._getRuntime(sendAccId);
          if (!sendRt.client || sendRt.status !== "connected") {
            this.emitLog(
              "warn",
              `[TG → TG] Bỏ qua đích ${dest.chatId}: nick ${this._getLabel(sendAccId)} chưa kết nối`
            );
            continue;
          }

          const topicNum = dest.topicId ? Number(dest.topicId) : 0;
          const validTopicId = Number.isInteger(topicNum) && topicNum > 0 ? topicNum : 0;
          const dedupeDestId = validTopicId ? `${dest.chatId}#${validTopicId}` : dest.chatId;

          const msgKey = buildMsgKey("tg", dedupeDestId, normIncoming, msgUniqueId);
          const contentKey = contentDedupeMs
            ? buildContentKey("tg", dedupeDestId, finalText, totalMediaBytes)
            : null;
          if (!this.dedupeStore.tryAcquire(msgKey)) {
            this.emitLog("info", `[Dedupe] Bỏ qua tin trùng tới TG ${dedupeDestId}`);
            continue;
          }
          if (contentKey && !this.dedupeStore.tryAcquire(contentKey, contentDedupeMs)) {
            this.dedupeStore.release(msgKey);
            this.emitLog("info", `[Dedupe] Bỏ qua nội dung trùng tới TG ${dedupeDestId}`);
            continue;
          }

          try {
            const target = this._parseTgTarget(dest.chatId);
            const keepReply = rule.preserveReply !== false && replyToSourceId > 0;
            const mappedReplyId = keepReply
              ? this._replyMap.get(`${dedupeDestId}:${normIncoming}:${replyToSourceId}`) || 0
              : 0;
            const tgText =
              keepReply && !mappedReplyId && replySnippet
                ? formatReplyQuote(replySnippet, finalText)
                : finalText;
            const sendEntities =
              hasReplacements || tgText !== finalText ? undefined : entities;
            const effectiveReplyTo = mappedReplyId || validTopicId;

            const sentMsg = await this._sendTgWithRetry(sendRt.client, target, {
              files: filesForRule,
              text: tgText,
              entities: sendEntities,
              replyToId: effectiveReplyTo,
            });
            this._rememberSentMapping(dedupeDestId, normIncoming, messages, sentMsg);
            this.dedupeStore.commit(msgKey);
            if (contentKey) this.dedupeStore.commit(contentKey);
            this.emitLog(
              "info",
              `[${srcLabel} → TG:${this._getLabel(sendAccId)}] "${rule.name || chatId}" → ${dedupeDestId} (${filesForRule.length} tệp)`
            );
          } catch (tgErr) {
            this.dedupeStore.release(msgKey);
            if (contentKey) this.dedupeStore.release(contentKey);
            this.emitLog(
              "error",
              `[TG → TG] Lỗi gửi tới ${dedupeDestId}: ${tgErr.message || tgErr}`
            );
          }
        }

        // Gửi tới danh sách nhiều nhóm Zalo đích (kèm kiểm tra chống lặp 2 tầng)
        const zaloDests = Array.isArray(rule.zaloDestinations) ? rule.zaloDestinations : [];
        for (const dest of zaloDests) {
          if (!dest || !dest.accountId || !dest.groupId) continue;

          const msgKey = buildMsgKey("zalo", dest.groupId, normIncoming, msgUniqueId);
          const contentKey = contentDedupeMs
            ? buildContentKey("zalo", dest.groupId, finalText, totalMediaBytes)
            : null;
          if (!this.dedupeStore.tryAcquire(msgKey)) {
            this.emitLog("info", `[Dedupe] Bỏ qua tin trùng tới Zalo ${dest.groupId}`);
            continue;
          }
          if (contentKey && !this.dedupeStore.tryAcquire(contentKey, contentDedupeMs)) {
            this.dedupeStore.release(msgKey);
            this.emitLog("info", `[Dedupe] Bỏ qua nội dung trùng tới Zalo ${dest.groupId}`);
            continue;
          }

          try {
            const keepReply = rule.preserveReply !== false && replyToSourceId > 0;
            const zaloMapKey = `${dest.accountId}:${dest.groupId}:${normIncoming}:${replyToSourceId}`;
            const mappedZaloMsgId = keepReply ? this._zaloReplyMap.get(zaloMapKey) : null;
            const nativeQuote =
              mappedZaloMsgId && typeof this.zaloManager.getQuoteByMsgId === "function"
                ? this.zaloManager.getQuoteByMsgId(dest.accountId, mappedZaloMsgId)
                : null;
            const zaloText =
              keepReply && !nativeQuote && replySnippet
                ? formatReplyQuote(replySnippet, finalText)
                : finalText;
            const sentZaloMsgId = await this.zaloManager.enqueueSend(
              dest.accountId,
              dest.groupId,
              zaloText,
              filesForRule,
              rule.zaloDelayMs,
              nativeQuote
            );
            if (sentZaloMsgId) {
              for (const m of messages || []) {
                if (!m || !m.id) continue;
                this._zaloReplyMap.set(
                  `${dest.accountId}:${dest.groupId}:${normIncoming}:${m.id}`,
                  sentZaloMsgId
                );
              }
              while (this._zaloReplyMap.size > 5000) {
                const oldest = this._zaloReplyMap.keys().next().value;
                this._zaloReplyMap.delete(oldest);
              }
            }
            this.dedupeStore.commit(msgKey);
            if (contentKey) this.dedupeStore.commit(contentKey);
            this.emitLog(
              "info",
              `[${srcLabel} → Zalo:${dest.accountId}] "${rule.name || chatId}" → ${dest.groupId} (${filesForRule.length} tệp)`
            );
          } catch (zErr) {
            this.dedupeStore.release(msgKey);
            if (contentKey) this.dedupeStore.release(contentKey);
            this.emitLog(
              "error",
              `[TG → Zalo] Lỗi gửi tới ${dest.groupId}: ${zErr.message || zErr}`
            );
          }
        }
      }
    } finally {
      // Dọn sạch tệp media tạm sau khi toàn bộ các đích đã nhận xong
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {}
    }
  }

  // Lấy trích dẫn ngắn nội dung tin gốc tại nhóm nguồn để hiển thị ngữ cảnh reply
  async _fetchReplySnippet(client, peer, replyToMsgId) {
    try {
      const res = await client.getMessages(peer, { ids: [replyToMsgId] });
      const orig = res && res[0];
      if (!orig) return "";
      const txt = String(orig.message || "").trim();
      if (txt) return txt;
      if (orig.media) return "[Hình ảnh / Media]";
      return "";
    } catch {
      return "";
    }
  }

  // Lưu ánh xạ sourceMsgId → destMsgId (giữ tối đa 5.000 mục) để giữ khung Reply gốc trên Telegram
  _rememberSentMapping(dedupeDestId, normSourceChatId, sourceMessages, sentResult) {
    const firstSent = Array.isArray(sentResult) ? sentResult[0] : sentResult;
    const destMsgId = firstSent && Number(firstSent.id);
    if (!destMsgId) return;
    for (const m of sourceMessages || []) {
      if (!m || !m.id) continue;
      this._replyMap.set(`${dedupeDestId}:${normSourceChatId}:${m.id}`, destMsgId);
    }
    while (this._replyMap.size > 5000) {
      const oldest = this._replyMap.keys().next().value;
      this._replyMap.delete(oldest);
    }
  }

  // Gửi tin nhắn/tệp tới đích Telegram (hỗ trợ Reply gốc hoặc Forum Topic qua replyTo) và tự làm mới entity cache 1 lần
  async _sendTgWithRetry(client, target, { files, text, entities, replyToId = 0 }) {
    /** Thực hiện gọi API sendFile hoặc sendMessage tới đích Telegram và trả về tin đã gửi. */
    const doSend = async () => {
      const replyOpts = replyToId > 0 ? { replyTo: replyToId } : {};
      if (files.length > 0) {
        return client.sendFile(target, {
          file: files.length === 1 ? files[0] : files,
          caption: text,
          formattingEntities: entities,
          ...replyOpts,
        });
      }
      return client.sendMessage(target, {
        message: text,
        formattingEntities: entities,
        ...replyOpts,
      });
    };
    try {
      return await doSend();
    } catch (err) {
      const msg = String(err?.message || err);
      if (msg.includes("Could not find the input entity") || msg.includes("PEER_ID_INVALID")) {
        await client.getDialogs({ limit: 200 }).catch(() => {});
        return await doSend();
      }
      throw err;
    }
  }

  // Giữ nguyên chuỗi ID hoặc username để GramJS phân giải đúng bằng big-integer nội bộ
  _parseTgTarget(dest) {
    return String(dest).trim();
  }
}

module.exports = {
  TelegramManager,
  parseKeywordList,
  classifyMediaOnly,
  matchesKeywordFilter,
  extractReplyToMsgId,
  formatReplyQuote,
  isVietnamWeekend,
};
