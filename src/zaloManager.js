/**
 * Quản lý đồng thời nhiều tài khoản Zalo Web (zca-js): đăng nhập QR / JSON cho từng nick,
 * tải danh sách nhóm theo từng tài khoản và duy trì hàng đợi gửi tin độc lập mỗi nick.
 */
const fs = require("fs");
const { Zalo, ThreadType } = require("zca-js");
const { imageMetadataGetter } = require("./imageMeta");

const ZALO_SEND_TIMEOUT_MS = 25000;
const ZALO_TEXT_FALLBACK_TIMEOUT_MS = 15000;

/**
 * Giới hạn thời gian chờ cho một Promise bất đồng bộ và dọn sạch timer khi hoàn tất.
 */
function withTimeout(promise, ms, message) {
  let timer;
  const timeoutPromise = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => clearTimeout(timer));
}

/**
 * Điều phối nhiều phiên Zalo độc lập với hàng đợi gửi tin nhắn riêng biệt theo từng accountId.
 */
class ZaloManager {
  constructor(getConfig, updateConfig, emitLog, emitStatus) {
    this.getConfig = getConfig;
    this.updateConfig = updateConfig;
    this.emitLog = emitLog;
    this.emitStatus = emitStatus;
    this.runtimes = new Map();
    this.sentMessages = new Map();
  }

  // Lấy hoặc khởi tạo trạng thái runtime cho một tài khoản Zalo theo accountId
  _getRuntime(accountId) {
    if (!this.runtimes.has(accountId)) {
      this.runtimes.set(accountId, {
        api: null,
        status: "disconnected",
        userName: "",
        qrAbort: null,
        sendQueue: Promise.resolve(),
      });
    }
    return this.runtimes.get(accountId);
  }

  // Kích hoạt selfListen trên listener Zalo để thu thập TMessage đầy đủ phục vụ khung Quote thật
  _attachSelfMessageListener(accountId, api) {
    try {
      if (!api || !api.listener || typeof api.listener.on !== "function") return;
      api.listener.on("message", (msg) => {
        try {
          if (!msg || !msg.isSelf || !msg.data || !msg.data.msgId) return;
          const key = `${accountId}:${String(msg.data.msgId)}`;
          this.sentMessages.set(key, msg.data);
          while (this.sentMessages.size > 3000) {
            const oldest = this.sentMessages.keys().next().value;
            this.sentMessages.delete(oldest);
          }
        } catch {}
      });
      api.listener.on("error", () => {});
      api.listener.start();
    } catch {}
  }

  // Tra cứu object TMessage gốc của tin nhắn đã gửi để tạo khung Quote thật trên Zalo
  getQuoteByMsgId(accountId, zaloMsgId) {
    if (!accountId || !zaloMsgId) return null;
    return this.sentMessages.get(`${accountId}:${String(zaloMsgId)}`) || null;
  }

  // Trả về danh sách trạng thái tất cả tài khoản Zalo để hiển thị trên UI
  getStates() {
    const cfg = this.getConfig();
    return (cfg.zaloAccounts || []).map((acc) => {
      const rt = this._getRuntime(acc.id);
      return {
        id: acc.id,
        label: acc.label || acc.id,
        status: rt.status,
        userName: rt.userName,
        hasSavedCreds: Boolean(acc.creds),
      };
    });
  }

  // Thêm mới một hồ sơ tài khoản Zalo vào cấu hình
  addAccount(label) {
    const cfg = this.getConfig();
    const id = `zalo_${Date.now()}`;
    const nextIdx = (cfg.zaloAccounts || []).length + 1;
    const acc = {
      id,
      label: (label && String(label).trim()) || `Nick Zalo ${nextIdx}`,
      creds: null,
    };
    cfg.zaloAccounts.push(acc);
    this.updateConfig(cfg);
    this._getRuntime(id);
    this.emitLog("info", `[Zalo] Đã thêm hồ sơ: ${acc.label}`);
    this.emitStatus();
    return acc;
  }

  // Xóa một tài khoản Zalo, hủy phiên đang chạy và dọn cấu hình
  removeAccount(accountId) {
    this.logout(accountId, false);
    this.runtimes.delete(accountId);
    const cfg = this.getConfig();
    cfg.zaloAccounts = (cfg.zaloAccounts || []).filter((a) => a.id !== accountId);
    this.updateConfig(cfg);
    this.emitLog("info", `[Zalo] Đã xóa tài khoản ${accountId}`);
    this.emitStatus();
  }

  // Tự động đăng nhập lại toàn bộ tài khoản Zalo đã có cookie lưu sẵn
  async autoLoginAll() {
    const cfg = this.getConfig();
    const tasks = (cfg.zaloAccounts || [])
      .filter((acc) => Boolean(acc.creds))
      .map(async (acc) => {
        try {
          await this.loginWithCreds(acc.id, acc.creds, false);
        } catch (err) {
          this.emitLog(
            "warn",
            `[Zalo:${acc.label}] Tự đăng nhập thất bại: ${err.message}`
          );
        }
      });
    await Promise.allSettled(tasks);
  }

  // Đăng nhập một nick Zalo cụ thể bằng cookie, imei và userAgent
  async loginWithCreds(accountId, creds, persist = true) {
    const cfg = this.getConfig();
    const acc = (cfg.zaloAccounts || []).find((a) => a.id === accountId);
    if (!acc) throw new Error(`Không tìm thấy tài khoản Zalo: ${accountId}`);

    const rt = this._getRuntime(accountId);
    rt.status = "connecting";
    this.emitStatus();

    try {
      const zalo = new Zalo({
        selfListen: true,
        checkUpdate: false,
        logging: false,
        imageMetadataGetter,
      });
      const api = await zalo.login({
        cookie: creds.cookie,
        imei: creds.imei,
        userAgent: creds.userAgent,
      });
      rt.api = api;
      this._attachSelfMessageListener(accountId, api);
      rt.status = "connected";
      rt.userName = await this._fetchSelfName(api);

      if (persist) {
        const latest = this.getConfig();
        const target = latest.zaloAccounts.find((a) => a.id === accountId);
        if (target) {
          target.creds = creds;
          this.updateConfig(latest);
        }
      }

      this.emitLog(
        "info",
        `[Zalo:${acc.label}] Đã đăng nhập${rt.userName ? ` (${rt.userName})` : ""}`
      );
      this.emitStatus();
      return rt;
    } catch (err) {
      rt.api = null;
      rt.status = "disconnected";
      rt.userName = "";
      this.emitStatus();
      throw err;
    }
  }

  // Bắt đầu phiên quét QR cho một nick Zalo cụ thể và phát sự kiện kèm accountId
  startQRLogin(accountId, onQREvent) {
    const cfg = this.getConfig();
    const acc = (cfg.zaloAccounts || []).find((a) => a.id === accountId);
    if (!acc) throw new Error(`Không tìm thấy tài khoản Zalo: ${accountId}`);

    const rt = this._getRuntime(accountId);
    if (rt.qrAbort) {
      try {
        rt.qrAbort();
      } catch {}
      rt.qrAbort = null;
    }

    rt.status = "qr_pending";
    this.emitStatus();

    const zalo = new Zalo({
      selfListen: true,
      checkUpdate: false,
      logging: false,
      imageMetadataGetter,
    });

    // Theo dõi vòng đời mã QR: sinh mã, quét mã, xác nhận và lưu cookie
    zalo
      .loginQR({}, (event) => {
        if (event.actions && typeof event.actions.abort === "function") {
          rt.qrAbort = event.actions.abort;
        }
        if (event.type === 0 && event.data) {
          onQREvent({
            accountId,
            type: "qr",
            image: `data:image/png;base64,${event.data.image}`,
          });
          this.emitLog("info", `[Zalo:${acc.label}] Đã tạo mã QR, hãy quét bằng app Zalo`);
        } else if (event.type === 1) {
          onQREvent({ accountId, type: "expired" });
          this.emitLog("warn", `[Zalo:${acc.label}] Mã QR đã hết hạn`);
        } else if (event.type === 2 && event.data) {
          onQREvent({
            accountId,
            type: "scanned",
            displayName: event.data.display_name || "",
          });
          this.emitLog(
            "info",
            `[Zalo:${acc.label}] Đã quét QR (${event.data.display_name || ""}), chờ xác nhận...`
          );
        } else if (event.type === 3) {
          onQREvent({ accountId, type: "declined" });
          this.emitLog("warn", `[Zalo:${acc.label}] Đã từ chối đăng nhập QR`);
        } else if (event.type === 4 && event.data) {
          const latest = this.getConfig();
          const target = latest.zaloAccounts.find((a) => a.id === accountId);
          if (target) {
            target.creds = {
              cookie: event.data.cookie,
              imei: event.data.imei,
              userAgent: event.data.userAgent,
            };
            this.updateConfig(latest);
          }
          this.emitLog("info", `[Zalo:${acc.label}] Đã lưu phiên đăng nhập Zalo`);
        }
      })
      .then(async (api) => {
        rt.qrAbort = null;
        rt.api = api;
        this._attachSelfMessageListener(accountId, api);
        rt.status = "connected";
        rt.userName = await this._fetchSelfName(api);
        onQREvent({ accountId, type: "connected", userName: rt.userName });
        this.emitLog(
          "info",
          `[Zalo:${acc.label}] Đăng nhập QR thành công${rt.userName ? ` (${rt.userName})` : ""}`
        );
        this.emitStatus();
      })
      .catch((err) => {
        rt.qrAbort = null;
        if (rt.status === "qr_pending") {
          rt.status = "disconnected";
          this.emitStatus();
        }
        onQREvent({ accountId, type: "error", message: err.message || String(err) });
        this.emitLog("error", `[Zalo:${acc.label}] Lỗi đăng nhập QR: ${err.message || err}`);
      });
  }

  // Đăng xuất một tài khoản Zalo và xóa cookie đã lưu nếu được yêu cầu
  logout(accountId, clearSaved = true) {
    const rt = this._getRuntime(accountId);
    if (rt.qrAbort) {
      try {
        rt.qrAbort();
      } catch {}
      rt.qrAbort = null;
    }
    rt.api = null;
    rt.status = "disconnected";
    rt.userName = "";

    if (clearSaved) {
      const cfg = this.getConfig();
      const acc = (cfg.zaloAccounts || []).find((a) => a.id === accountId);
      if (acc) {
        acc.creds = null;
        this.updateConfig(cfg);
      }
      this.emitLog("info", `[Zalo:${accountId}] Đã đăng xuất và xóa phiên lưu`);
      this.emitStatus();
    }
  }

  // Lấy tên hiển thị của tài khoản Zalo từ API
  async _fetchSelfName(api) {
    try {
      const info = await api.fetchAccountInfo();
      return info?.profile?.displayName || info?.displayName || "";
    } catch {
      return "";
    }
  }

  // Lấy danh sách nhóm Zalo thuộc về một tài khoản Zalo cụ thể
  async listGroups(accountId) {
    const rt = this._getRuntime(accountId);
    if (!rt.api) throw new Error(`Tài khoản Zalo ${accountId} chưa đăng nhập`);
    const all = await rt.api.getAllGroups();
    const ids = Object.keys(all?.gridVerMap || {});
    if (ids.length === 0) return [];

    const groups = [];
    const chunkSize = 20;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const chunk = ids.slice(i, i + chunkSize);
      try {
        const res = await rt.api.getGroupInfo(chunk);
        const map = res?.gridInfoMap || {};
        for (const id of chunk) {
          const info = map[id];
          groups.push({
            id: String(id),
            name: info?.name || `Nhóm ${id}`,
            totalMember: info?.totalMember || 0,
          });
        }
      } catch {
        for (const id of chunk) {
          groups.push({ id: String(id), name: `Nhóm ${id}`, totalMember: 0 });
        }
      }
    }
    groups.sort((a, b) => a.name.localeCompare(b.name, "vi"));
    return groups;
  }

  // Đẩy tin nhắn và tệp vào hàng đợi riêng của từng nick Zalo, hỗ trợ khung Quote thật & timeout 25s
  enqueueSend(accountId, groupId, text, files, delayMs = 1200, quoteObj = null) {
    const rt = this._getRuntime(accountId);
    const task = rt.sendQueue.then(async () => {
      if (!rt.api) throw new Error(`Tài khoản Zalo ${accountId} chưa đăng nhập`);
      const validFiles = (files || []).filter((p) => fs.existsSync(p));
      const payload = { msg: text || "" };
      if (validFiles.length > 0) {
        payload.attachments = validFiles;
      }
      if (quoteObj && payload.msg.trim()) {
        payload.quote = quoteObj;
      }
      if (!payload.msg.trim() && validFiles.length === 0) return null;

      // Bọc sendMessage bằng timeout 25s; nếu upload tệp hoặc quote lỗi thì fallback gửi chữ an toàn
      let sentRes = null;
      try {
        sentRes = await withTimeout(
          rt.api.sendMessage(payload, String(groupId), ThreadType.Group),
          ZALO_SEND_TIMEOUT_MS,
          `Zalo sendMessage quá thời gian (${ZALO_SEND_TIMEOUT_MS / 1000}s)`
        );
      } catch (err) {
        if ((validFiles.length > 0 || quoteObj) && payload.msg.trim()) {
          this.emitLog(
            "warn",
            `[Zalo:${accountId}] Gửi kèm tệp/quote tới ${groupId} lỗi (${err.message || err}) → thử gửi lại phần chữ`
          );
          sentRes = await withTimeout(
            rt.api.sendMessage({ msg: payload.msg }, String(groupId), ThreadType.Group),
            ZALO_TEXT_FALLBACK_TIMEOUT_MS,
            `Zalo gửi chữ dự phòng quá thời gian (${ZALO_TEXT_FALLBACK_TIMEOUT_MS / 1000}s)`
          );
        } else {
          throw err;
        }
      }

      const wait = Math.max(300, Number(delayMs) || 1200);
      await new Promise((r) => setTimeout(r, wait));
      const attId = sentRes?.attachment?.[0]?.msgId;
      const txtId = sentRes?.message?.msgId;
      return attId || txtId || null;
    });
    rt.sendQueue = task.catch(() => {});
    return task;
  }
}

module.exports = { ZaloManager };
