/**
 * Chứa toàn bộ giao diện Web UI nội bộ đa tài khoản (HTML/CSS/JS) dạng chuỗi nhúng sẵn
 * để esbuild và Node SEA đóng gói trọn gói trong 1 file tg-zalo-relay.exe duy nhất.
 */
const UI_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>TG → TG & Zalo Relay (Multi-Account)</title>
<style>
  :root {
    --bg: #0d1117;
    --panel: #161b22;
    --panel-2: #1f2630;
    --border: #30363d;
    --text: #e6edf3;
    --muted: #8b949e;
    --accent: #2f81f7;
    --accent-hover: #388bfd;
    --green: #3fb950;
    --yellow: #d29922;
    --red: #f85149;
    --radius: 10px;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.45;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 22px;
    background: var(--panel);
    border-bottom: 1px solid var(--border);
    position: sticky;
    top: 0;
    z-index: 10;
  }
  .brand { font-weight: 700; font-size: 16px; }
  .badges { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 999px;
    font-size: 12px;
    background: var(--panel-2);
    border: 1px solid var(--border);
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--red); display: inline-block; }
  .dot.ok { background: var(--green); }
  .dot.wait { background: var(--yellow); }

  .container { max-width: 1180px; margin: 20px auto; padding: 0 18px 40px; }
  .tabs { display: flex; gap: 8px; margin-bottom: 18px; border-bottom: 1px solid var(--border); padding-bottom: 10px; }
  .tab-btn {
    background: transparent;
    color: var(--muted);
    border: 1px solid transparent;
    padding: 8px 16px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 14px;
    font-weight: 600;
  }
  .tab-btn:hover { color: var(--text); background: var(--panel); }
  .tab-btn.active { color: #fff; background: var(--accent); }

  .tab-panel { display: none; }
  .tab-panel.active { display: block; }

  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 18px; align-items: start; }
  .card {
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    margin-bottom: 14px;
  }
  .sub-box {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    margin-top: 10px;
  }
  .card h3 { margin: 0 0 10px; font-size: 15px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .section-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
  .section-head h2 { margin: 0; font-size: 16px; }
  label { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; margin-top: 8px; }
  input[type="text"], input[type="password"], input[type="number"], select, textarea {
    width: 100%;
    padding: 8px 10px;
    border-radius: 7px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    font-size: 13px;
    font-family: inherit;
  }
  .sub-box input[type="text"], .sub-box select { background: var(--panel); }
  textarea { resize: vertical; min-height: 64px; font-family: Consolas, monospace; font-size: 12px; }
  input:focus, select:focus, textarea:focus { outline: none; border-color: var(--accent); }

  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .row > .grow { flex: 1; min-width: 150px; }
  .dest-row { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
  .dest-row select.acc-sel { width: 170px; flex-shrink: 0; }
  .dest-row input { flex: 1; min-width: 140px; }
  .dest-row select.chat-sel { flex: 1.2; min-width: 180px; }

  button {
    padding: 7px 12px;
    border-radius: 7px;
    border: 1px solid var(--border);
    background: var(--panel-2);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
  }
  button:hover { border-color: var(--muted); }
  button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
  button.primary:hover { background: var(--accent-hover); }
  button.success { background: #238636; border-color: #2ea043; color: #fff; }
  button.danger { background: #b62324; border-color: #da3633; color: #fff; }
  button.sm { padding: 5px 9px; font-size: 12px; }

  .qr-box {
    margin-top: 10px;
    text-align: center;
    padding: 12px;
    background: var(--bg);
    border: 1px dashed var(--border);
    border-radius: 8px;
  }
  .qr-box img { max-width: 200px; border-radius: 8px; background: #fff; padding: 6px; }
  .hint { font-size: 12px; color: var(--muted); margin-top: 4px; }
  .check-line { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 13px; cursor: pointer; }
  .check-line input { width: auto; }

  .rule-card {
    border: 2px solid #3b4c63;
    border-left: 5px solid var(--accent);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    margin-bottom: 18px;
  }
  .rule-card.collapsed {
    padding: 12px 16px;
    border-color: #2f3b4c;
  }
  .rule-card.collapsed h3 { margin-bottom: 0; }
  .rule-card.disabled { border-left-color: var(--border); opacity: 0.72; }
  .rule-title { font-size: 15px; font-weight: 700; color: var(--text); }
  .rule-title-name { color: #79c0ff; font-weight: 600; }

  .log-box {
    background: #090c10;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    height: 480px;
    overflow-y: auto;
    font-family: Consolas, "Courier New", monospace;
    font-size: 12.5px;
  }
  .log-line { padding: 3px 0; border-bottom: 1px solid rgba(48,54,61,0.35); word-break: break-word; }
  .log-ts { color: var(--muted); margin-right: 8px; }
  .log-info { color: #79c0ff; }
  .log-warn { color: var(--yellow); }
  .log-error { color: var(--red); }

  .toast {
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: var(--panel-2);
    border: 1px solid var(--accent);
    color: var(--text);
    padding: 10px 16px;
    border-radius: 8px;
    font-size: 13px;
    display: none;
    z-index: 100;
  }
  .guide-list { margin: 8px 0 0; padding-left: 20px; font-size: 13.5px; }
  .guide-list li { margin-bottom: 6px; }
  .code-inline {
    background: var(--bg);
    border: 1px solid var(--border);
    padding: 1px 6px;
    border-radius: 5px;
    font-family: Consolas, monospace;
    font-size: 12px;
    color: #79c0ff;
  }
  .code-block {
    background: #090c10;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    font-family: Consolas, monospace;
    font-size: 12px;
    color: #c9d1d9;
    overflow-x: auto;
    margin: 8px 0 0;
    white-space: pre;
  }
  .callout {
    background: rgba(47,129,247,0.1);
    border-left: 3px solid var(--accent);
    padding: 10px 12px;
    border-radius: 6px;
    font-size: 13px;
    margin-top: 10px;
  }
  .callout.warn {
    background: rgba(210,153,34,0.12);
    border-left-color: var(--yellow);
  }
</style>
</head>
<body>
<header>
  <div class="brand">TG → TG &amp; Zalo Relay (Multi-Account)</div>
  <div class="badges">
    <div class="badge"><span id="dotTgSummary" class="dot"></span><span id="lblTgSummary">Telegram: 0/0</span></div>
    <div class="badge"><span id="dotZaloSummary" class="dot"></span><span id="lblZaloSummary">Zalo: 0/0</span></div>
    <button id="btnRelayToggle" class="success" onclick="toggleRelay()">Bắt đầu chạy</button>
    <span id="userBadge" class="badge" style="display:none;"></span>
    <button id="btnWebLogout" class="sm" style="display:none;" onclick="webLogout()">Đăng xuất</button>
  </div>
</header>

<div class="container">
  <div class="tabs">
    <button class="tab-btn active" onclick="switchTab('auth', this)">1. Tài khoản (Nhiều nick)</button>
    <button class="tab-btn" onclick="switchTab('rules', this)">2. Cấu hình Luồng (Nhiều nguồn → Nhiều đích)</button>
    <button class="tab-btn" onclick="switchTab('logs', this)">3. Nhật ký (Live Log)</button>
    <button class="tab-btn" onclick="switchTab('guide', this)">4. Hướng dẫn sử dụng</button>
    <button id="tabBtnUsers" class="tab-btn" style="display:none;" onclick="switchTab('users', this); loadUsers();">5. Thành viên (Superadmin)</button>
  </div>

  <!-- TAB 1: MULTI ACCOUNTS -->
  <div id="tab-auth" class="tab-panel active">
    <div class="grid-2">
      <div>
        <div class="section-head">
          <h2>Tài khoản Telegram (MTProto)</h2>
          <button class="primary sm" onclick="addTgAccount()">+ Thêm nick Telegram</button>
        </div>
        <div class="hint" style="margin-bottom:12px;">Lấy API ID &amp; API Hash tại <b>https://my.telegram.org</b>. Mỗi nick có thể nằm ở nhóm nguồn hoặc nhóm đích khác nhau.</div>
        <div id="tgAccountsContainer"></div>
      </div>

      <div>
        <div class="section-head">
          <h2>Tài khoản Zalo (Zalo Web)</h2>
          <button class="primary sm" onclick="addZaloAccount()">+ Thêm nick Zalo</button>
        </div>
        <div class="hint" style="margin-bottom:12px;">Quét mã QR trực tiếp cho từng nick Zalo, phiên tự động lưu lại.</div>
        <div id="zaloAccountsContainer"></div>
      </div>
    </div>
  </div>

  <!-- TAB 2: MULTI-DESTINATION RULES -->
  <div id="tab-rules" class="tab-panel">
    <div id="relayPausedBanner" class="callout warn" style="display:none; margin-bottom:14px;">
      <div class="row" style="justify-content:space-between;">
        <span><b>Chuyển tiếp đang TẠM DỪNG.</b> Tin nhắn mới sẽ chưa được copy cho tới khi bấm Bắt đầu chạy.</span>
        <button class="success sm" onclick="toggleRelay()">Bật chạy ngay</button>
      </div>
    </div>
    <div class="card">
      <div class="row" style="justify-content:space-between;">
        <div class="row">
          <button onclick="loadAllGroups()">Tải danh sách nhóm tất cả nick</button>
          <button class="sm" onclick="collapseAllRules(true)">Thu gọn tất cả</button>
          <button class="sm" onclick="collapseAllRules(false)">Mở rộng tất cả</button>
          <span id="listStats" class="hint" style="margin:0;"></span>
        </div>
        <div class="row">
          <button onclick="addRule()">+ Thêm luồng mới</button>
          <button class="primary" onclick="saveRules()">Lưu cấu hình</button>
        </div>
      </div>
      <div class="row" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
        <label class="check-line" style="margin:0;">
          <input id="chkBlockWeekendVn" type="checkbox" onchange="toggleWeekendBlock(this.checked)" />
          <span><b>Cấm chuyển tiếp vào Thứ 7 &amp; Chủ Nhật (giờ VN GMT+7)</b> — tích để tạm nghỉ cuối tuần cho tất cả các luồng, bỏ tích để fw bình thường</span>
        </label>
      </div>
    </div>
    <div id="rulesContainer"></div>
  </div>

  <!-- TAB 3: LOGS -->
  <div id="tab-logs" class="tab-panel">
    <div class="card">
      <div class="row" style="justify-content:space-between; margin-bottom:10px;">
        <span id="dataDirLbl" class="hint" style="margin:0;">Thư mục dữ liệu: ...</span>
        <div class="row">
          <span id="dedupeLbl" class="hint" style="margin:0;">Chống lặp: 0 khóa</span>
          <button class="sm" onclick="clearDedupe()">Xóa bộ nhớ chống lặp</button>
          <button class="sm" onclick="clearLogs()">Xóa nhật ký</button>
        </div>
      </div>
      <div id="logBox" class="log-box"></div>
    </div>
  </div>

  <!-- TAB 4: GUIDE -->
  <div id="tab-guide" class="tab-panel">
    <div class="card">
      <h3>Quy trình thiết lập nhanh (4 bước)</h3>
      <ol class="guide-list">
        <li>Sang <b>Tab 1 (Tài khoản)</b>: đăng nhập ít nhất 1 nick Telegram (và nick Zalo nếu muốn gửi sang Zalo). Có thể bấm <b>+ Thêm nick</b> để chạy song song nhiều tài khoản.</li>
        <li>Sang <b>Tab 2 (Cấu hình Luồng)</b>: bấm <b>Tải danh sách nhóm tất cả nick</b> để tool tự lấy ID các nhóm/kênh đưa vào dropdown.</li>
        <li>Bấm <b>+ Thêm luồng mới</b> → chọn Nick nguồn + Nhóm nguồn Telegram → thêm 1 hoặc nhiều Đích Telegram / Đích Zalo → bấm <b>Lưu cấu hình</b>.</li>
        <li>Bấm nút <b>Bắt đầu chạy</b> (màu xanh góc trên bên phải) và theo dõi tin nhắn được chuyển tiếp ở <b>Tab 3 (Nhật ký)</b>.</li>
      </ol>
      <div class="callout">Toàn bộ thông tin đăng nhập, phiên Telegram/Zalo và danh sách luồng được tự động lưu vào thư mục <span class="code-inline">data\\config.json</span> cạnh file <span class="code-inline">.exe</span>. Lần sau mở lại tool sẽ tự đăng nhập và chạy tiếp.</div>
    </div>

    <div class="card">
      <h3>1. Cách lấy API ID, API Hash và Số điện thoại Telegram</h3>
      <ol class="guide-list">
        <li>Mở trình duyệt truy cập <b>https://my.telegram.org</b>.</li>
        <li>Nhập số điện thoại tài khoản Telegram theo chuẩn quốc tế (bỏ số 0 đầu, thêm <span class="code-inline">+84</span> — ví dụ <span class="code-inline">0901234567</span> nhập thành <span class="code-inline">+84901234567</span>) rồi bấm <b>Next</b>.</li>
        <li>Mở ứng dụng <b>Telegram</b> (tin nhắn từ tài khoản chính thức <i>Telegram</i>) để lấy mã xác nhận (không phải SMS) và dán vào web để đăng nhập.</li>
        <li>Chọn mục <b>API development tools</b>. Nếu lần đầu tạo, điền form:
          <ul class="guide-list">
            <li><b>App title</b>: đặt tên bất kỳ (ví dụ <span class="code-inline">MyRelayTool</span>).</li>
            <li><b>Short name</b>: viết liền không dấu (ví dụ <span class="code-inline">myrelay</span>).</li>
            <li><b>Platform</b>: chọn <span class="code-inline">Desktop</span>. Các ô URL/Description có thể để trống.</li>
          </ul>
        </li>
        <li>Bấm <b>Create application</b> → sao chép 2 giá trị:
          <ul class="guide-list">
            <li><b>App api_id</b>: dãy số (ví dụ <span class="code-inline">28491023</span>) → dán vào ô <b>API ID</b>.</li>
            <li><b>App api_hash</b>: chuỗi 32 ký tự chữ + số → dán vào ô <b>API Hash</b>.</li>
          </ul>
        </li>
        <li>Quay lại <b>Tab 1</b>, bấm <b>Gửi mã đăng nhập</b> → nhập mã <b>OTP</b> gửi về app Telegram (và mật khẩu <b>2FA</b> nếu tài khoản có bật).</li>
      </ol>
      <div class="callout">Mỗi nick Telegram nên lấy cặp <span class="code-inline">API ID / API Hash</span> riêng của chính số điện thoại đó để ổn định nhất.</div>
    </div>

    <div class="card">
      <h3>2. Cách đăng nhập Zalo (QR &amp; JSON Cookie/IMEI)</h3>
      <ol class="guide-list">
        <li><b>Cách 1 — Quét mã QR (khuyên dùng, nhanh nhất):</b> Tại <b>Tab 1</b>, bấm <b>Tạo mã QR đăng nhập</b> trên thẻ nick Zalo → mở app Zalo trên điện thoại → quét mã QR hiện trên màn hình → bấm <b>Đăng nhập</b> trên điện thoại. Tool sẽ tự động lưu phiên.</li>
        <li><b>Cách 2 — Dán JSON Cookie/IMEI thủ công (dự phòng):</b>
          <ul class="guide-list">
            <li>Đăng nhập <b>https://chat.zalo.me</b> trên Chrome/Edge.</li>
            <li>Dùng tiện ích xuất cookie dạng JSON (ví dụ <i>J2TEAM Cookies</i> hoặc <i>Cookie-Editor</i>) để lấy mảng <span class="code-inline">cookie</span>.</li>
            <li>Mở DevTools (<span class="code-inline">F12</span>) → tab <b>Console</b> → gõ <span class="code-inline">localStorage.getItem("z_uuid")</span> để lấy <span class="code-inline">imei</span>, và gõ <span class="code-inline">navigator.userAgent</span> để lấy <span class="code-inline">userAgent</span>.</li>
            <li>Ghép theo đúng cấu trúc JSON rồi dán vào mục <i>Hoặc dán JSON Cookie / IMEI thủ công</i>:</li>
          </ul>
        </li>
      </ol>
      <div class="code-block">{
  "imei": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
  "userAgent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ...",
  "cookie": [ ...mảng cookie xuất từ chat.zalo.me... ]
}</div>
    </div>

    <div class="card">
      <h3>3. Cách lấy ID Nhóm / Kênh Telegram và ID Nhóm Zalo</h3>
      <ol class="guide-list">
        <li><b>Cách tự động (nhanh nhất):</b> Sau khi đăng nhập ở Tab 1, sang <b>Tab 2</b> bấm nút <b>Tải danh sách nhóm tất cả nick</b>. Toàn bộ nhóm/kênh của từng nick sẽ hiện sẵn trong các ô dropdown — chỉ cần chọn là tool tự điền đúng ID.</li>
        <li><b>Cách lấy thủ công ID Telegram:</b>
          <ul class="guide-list">
            <li>Mở <b>https://web.telegram.org/a/</b>, bấm vào nhóm/kênh cần lấy.</li>
            <li>Nhìn thanh địa chỉ trình duyệt: ví dụ <span class="code-inline">https://web.telegram.org/a/#-1001987654321</span> → ID là <span class="code-inline">-1001987654321</span>.</li>
            <li>Với kênh công khai (Public Channel) ở mục Đích Telegram, có thể nhập trực tiếp username dạng <span class="code-inline">@ten_kenh</span>.</li>
          </ul>
        </li>
        <li><b>Nhóm nguồn bị chặn copy / chuyển tiếp:</b> Tool đọc trực tiếp luồng MTProto và tải tệp media về thư mục tạm rồi đăng lại như tin nhắn mới (không hiện tag <i>Forwarded from</i>), nên hoạt động bình thường với cả nhóm bật <i>Restrict Saving Content</i>.</li>
      </ol>
    </div>

    <div class="card">
      <h3>4. Giải thích các tùy chọn trong Tab Cấu hình Luồng</h3>
      <ul class="guide-list">
        <li><b>Nick nguồn &amp; Nhiều nhóm nguồn:</b> Chọn nick Telegram đang nằm trong nhóm nguồn, có thể bấm <b>+ Thêm nhóm nguồn</b> để 1 luồng gom tin từ nhiều nhóm cùng lúc.</li>
        <li><b>Đích Telegram (nhiều nhóm/kênh):</b> Bấm <b>+ Thêm đích TG</b> để nhân bản 1 tin ra nhiều nơi cùng lúc. Có thể chọn <b>nick Telegram gửi khác</b> với nick nguồn (miễn nick gửi đã tham gia và có quyền nhắn/đăng bài ở nhóm/kênh đích).</li>
        <li><b>Đích Zalo (nhiều nhóm):</b> Bấm <b>+ Thêm đích Zalo</b> để gửi sang nhiều nhóm Zalo cùng lúc, chọn được nick Zalo gửi riêng cho từng nhóm.</li>
        <li><b>Tải &amp; gửi kèm Hình ảnh / Video / Album:</b> Khi bật, tool tự gom đủ album nhiều ảnh/video thành 1 lần gửi y hệt gốc và tự xóa sạch tệp tạm khỏi ổ cứng ngay sau khi gửi xong.</li>
        <li><b>Delay Zalo (ms):</b> Thời gian nghỉ giữa 2 tin liên tiếp trên cùng 1 nick Zalo (mặc định <span class="code-inline">1200</span> ms = 1.2 giây). Nếu nhóm nguồn nhiều tin nên đặt <span class="code-inline">1500–2500</span> ms để tránh Zalo đánh dấu spam.</li>
        <li><b>Chỉ copy/fw tin nhắn chứa (Whitelist) &amp; Không copy tin nhắn chứa (Blacklist):</b> Nhập các từ khóa cách nhau bởi dấu phẩy (ví dụ <span class="code-inline">Ăn, Uống, Ngủ</span>), không phân biệt chữ hoa/thường. Nếu điền Whitelist, tin phải chứa ít nhất 1 từ mới được copy; nếu chứa bất kỳ từ nào trong Blacklist sẽ bị chặn ngay (Blacklist ưu tiên cao hơn Whitelist).</li>
        <li><b>Thay thế chữ trước khi gửi:</b> Mỗi dòng 1 cặp theo cú pháp <span class="code-inline">từ cũ =&gt; từ mới</span>. Để xóa một chuỗi, để trống vế phải (ví dụ <span class="code-inline">@nguoncu =&gt;</span>). Nếu để trống hoàn toàn ô này, tin nhắn gửi sang Telegram đích sẽ giữ nguyên 100% định dạng gốc (in đậm, nghiêng, hyperlink, spoiler).</li>
      </ul>
      <div class="callout warn"><b>Lưu ý an toàn:</b> Không chia sẻ thư mục <span class="code-inline">data\\</span> (vì chứa phiên đăng nhập thật). Khuyên dùng nick Telegram/Zalo phụ khi chạy với nhóm có tần suất tin nhắn rất lớn để tránh giới hạn <span class="code-inline">FloodWait</span> hoặc khóa phiên tạm thời.</div>
    </div>
  </div>

  <!-- TAB 5: MEMBERS (SUPERADMIN ONLY) -->
  <div id="tab-users" class="tab-panel">
    <div class="card">
      <h3>Tạo tài khoản thành viên mới</h3>
      <div class="row">
        <div class="grow">
          <label>Tên đăng nhập (3-32 ký tự: a-z, 0-9, _, ., -)</label>
          <input id="newUserUsername" type="text" placeholder="vd: thanhvien1" />
        </div>
        <div class="grow">
          <label>Tên hiển thị</label>
          <input id="newUserDisplay" type="text" placeholder="vd: Thành viên 1" />
        </div>
        <div class="grow">
          <label>Mật khẩu (tối thiểu 6 ký tự)</label>
          <input id="newUserPassword" type="password" placeholder="••••••" />
        </div>
      </div>
      <div class="row" style="margin-top:12px;">
        <button class="primary" onclick="createMember()">+ Tạo thành viên</button>
        <button onclick="loadUsers()">Làm mới danh sách</button>
      </div>
    </div>
    <div class="card">
      <h3>Danh sách thành viên được phép đăng nhập</h3>
      <div id="usersListContainer" class="hint">Đang tải...</div>
    </div>
  </div>
</div>

<div id="toast" class="toast"></div>

<script>
let state = { telegram: { relayActive: false, accounts: [] }, zalo: { accounts: [] }, config: { rules: [] } };
let tgChatsByAcc = {};
let tgTopicsByKey = {};
let zaloGroupsByAcc = {};
let qrStateByAcc = {};
let rules = [];
let collapsedRuleIds = new Set();
let autoLoadingIds = new Set();
let currentUser = null;
let authEnabled = false;

/** Hiển thị thông báo nổi góc dưới bên phải. */
function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => { el.style.display = "none"; }, 3000);
}

/** Chuyển tab giao diện chính. */
function switchTab(name, btn) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.getElementById("tab-" + name).classList.add("active");
  btn.classList.add("active");
}

/** Gọi REST API cục bộ và tự động ném lỗi khi thất bại. */
async function api(url, method = "GET", body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || "Yêu cầu thất bại");
  }
  return data;
}

/** Thoát ký tự đặc biệt HTML. */
function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

/** Cập nhật thanh trạng thái tổng quan ở header. */
function renderHeader() {
  // Đếm số lượng tài khoản Telegram và Zalo đang kết nối
  const tgAccs = state.telegram?.accounts || [];
  const tgOk = tgAccs.filter(a => a.status === "connected").length;
  document.getElementById("dotTgSummary").className = "dot " + (tgOk > 0 ? "ok" : "");
  document.getElementById("lblTgSummary").textContent = "Telegram: " + tgOk + "/" + tgAccs.length + " kết nối";

  const zAccs = state.zalo?.accounts || [];
  const zOk = zAccs.filter(a => a.status === "connected").length;
  document.getElementById("dotZaloSummary").className = "dot " + (zOk > 0 ? "ok" : "");
  document.getElementById("lblZaloSummary").textContent = "Zalo: " + zOk + "/" + zAccs.length + " kết nối";

  const btn = document.getElementById("btnRelayToggle");
  const banner = document.getElementById("relayPausedBanner");
  if (state.telegram?.relayActive) {
    btn.textContent = "Đang chạy (Bấm để dừng)";
    btn.className = "danger";
    if (banner) banner.style.display = "none";
  } else {
    btn.textContent = "Bắt đầu chạy";
    btn.className = "success";
    if (banner) banner.style.display = "block";
  }

  if (state.config?.dataDir) {
    document.getElementById("dataDirLbl").textContent = "Thư mục lưu cấu hình: " + state.config.dataDir;
  }
  const chkWeekend = document.getElementById("chkBlockWeekendVn");
  if (chkWeekend) {
    chkWeekend.checked = Boolean(state.config?.blockWeekendVn);
  }
  const dedupeLbl = document.getElementById("dedupeLbl");
  if (dedupeLbl) {
    dedupeLbl.textContent = "Chống lặp: " + (state.dedupeCount || 0) + " khóa";
  }

  // Hiển thị thông tin tài khoản web và Tab Thành viên nếu là superadmin
  const uBadge = document.getElementById("userBadge");
  const btnLogout = document.getElementById("btnWebLogout");
  const tabUsers = document.getElementById("tabBtnUsers");
  if (authEnabled && currentUser) {
    uBadge.style.display = "inline-flex";
    uBadge.textContent = currentUser.username + " (" + currentUser.role + ")";
    btnLogout.style.display = "inline-block";
    tabUsers.style.display = currentUser.role === "superadmin" ? "inline-block" : "none";
  } else {
    uBadge.style.display = "none";
    btnLogout.style.display = "none";
    tabUsers.style.display = "none";
  }
}

/** Kết xuất danh sách thẻ tài khoản Telegram ở Tab 1. */
function renderTgAccounts() {
  const accs = state.telegram?.accounts || [];
  const el = document.getElementById("tgAccountsContainer");
  if (accs.length === 0) {
    el.innerHTML = '<div class="card hint">Chưa có nick Telegram nào. Bấm <b>+ Thêm nick Telegram</b>.</div>';
    return;
  }

  // Giữ lại giá trị người dùng đang gõ trong các ô input trước khi vẽ lại
  const draft = {};
  accs.forEach(a => {
    const lbl = document.getElementById("tg_lbl_" + a.id);
    const idEl = document.getElementById("tg_apiId_" + a.id);
    const hashEl = document.getElementById("tg_apiHash_" + a.id);
    const phoneEl = document.getElementById("tg_phone_" + a.id);
    if (lbl || idEl) {
      draft[a.id] = {
        label: lbl ? lbl.value : a.label,
        apiId: idEl ? idEl.value : a.apiId,
        apiHash: hashEl ? hashEl.value : a.apiHash,
        phone: phoneEl ? phoneEl.value : a.phone,
      };
    }
  });

  // Render từng thẻ nick Telegram kèm form OTP/2FA động theo trạng thái
  el.innerHTML = accs.map(a => {
    const d = draft[a.id] || a;
    const dotCls = a.status === "connected" ? "ok" : a.status === "disconnected" ? "" : "wait";
    const statusText = a.status === "connected" ? ("Đã kết nối: " + (a.userName || "")) : a.status;
    return \`
      <div class="card">
        <h3>
          <span><span class="dot \${dotCls}"></span> \${escapeHtml(a.label)} <span class="hint" style="display:inline;margin-left:6px;">(\${escapeHtml(statusText)})</span></span>
          <div class="row">
            <button class="sm" onclick="tgLogout('\${a.id}')">Đăng xuất</button>
            <button class="danger sm" onclick="removeTgAccount('\${a.id}')">Xóa</button>
          </div>
        </h3>
        <label>Tên gợi nhớ</label>
        <input id="tg_lbl_\${a.id}" type="text" value="\${escapeHtml(d.label)}" />
        <div class="row">
          <div class="grow">
            <label>API ID</label>
            <input id="tg_apiId_\${a.id}" type="text" value="\${escapeHtml(d.apiId)}" placeholder="12345678" />
          </div>
          <div class="grow">
            <label>Số điện thoại</label>
            <input id="tg_phone_\${a.id}" type="text" value="\${escapeHtml(d.phone)}" placeholder="+84901234567" />
          </div>
        </div>
        <label>API Hash</label>
        <input id="tg_apiHash_\${a.id}" type="text" value="\${escapeHtml(d.apiHash)}" placeholder="0123456789abcdef..." />
        <div class="row" style="margin-top:10px;">
          <button class="primary sm" onclick="tgLogin('\${a.id}')">Gửi mã đăng nhập</button>
          <button class="sm" onclick="loadSingleTgChats('\${a.id}')">Tải nhóm nick này</button>
        </div>
        \${a.status === "awaiting_code" ? \`
          <div class="sub-box">
            <label style="margin-top:0;">Nhập mã OTP Telegram gửi về</label>
            <div class="row">
              <input id="tg_otp_\${a.id}" class="grow" type="text" placeholder="12345" />
              <button class="success sm" onclick="tgSubmitCode('\${a.id}')">Xác nhận OTP</button>
            </div>
          </div>
        \` : ""}
        \${a.status === "awaiting_password" ? \`
          <div class="sub-box">
            <label style="margin-top:0;">Nhập mật khẩu 2FA (Cloud Password)</label>
            <div class="row">
              <input id="tg_2fa_\${a.id}" class="grow" type="password" placeholder="Mật khẩu 2FA" />
              <button class="success sm" onclick="tgSubmitPassword('\${a.id}')">Xác nhận 2FA</button>
            </div>
          </div>
        \` : ""}
      </div>
    \`;
  }).join("");
}

/** Kết xuất danh sách thẻ tài khoản Zalo ở Tab 1. */
function renderZaloAccounts() {
  const accs = state.zalo?.accounts || [];
  const el = document.getElementById("zaloAccountsContainer");
  if (accs.length === 0) {
    el.innerHTML = '<div class="card hint">Chưa có nick Zalo nào. Bấm <b>+ Thêm nick Zalo</b>.</div>';
    return;
  }

  // Render từng thẻ nick Zalo kèm khung QR riêng và phần dán JSON dự phòng
  el.innerHTML = accs.map(a => {
    const dotCls = a.status === "connected" ? "ok" : a.status === "disconnected" ? "" : "wait";
    const statusText = a.status === "connected" ? ("Đã kết nối: " + (a.userName || "")) : a.status;
    const qr = qrStateByAcc[a.id];
    return \`
      <div class="card">
        <h3>
          <span><span class="dot \${dotCls}"></span> \${escapeHtml(a.label)} <span class="hint" style="display:inline;margin-left:6px;">(\${escapeHtml(statusText)})</span></span>
          <div class="row">
            <button class="sm" onclick="zaloLogout('\${a.id}')">Đăng xuất</button>
            <button class="danger sm" onclick="removeZaloAccount('\${a.id}')">Xóa</button>
          </div>
        </h3>
        <div class="row" style="margin-top:8px;">
          <button class="primary sm" onclick="zaloStartQR('\${a.id}')">Tạo mã QR đăng nhập</button>
          <button class="sm" onclick="loadSingleZaloGroups('\${a.id}')">Tải nhóm nick này</button>
        </div>
        \${qr ? \`
          <div class="qr-box">
            \${qr.image ? '<img src="' + qr.image + '" alt="Zalo QR" />' : ""}
            <div class="hint">\${escapeHtml(qr.text || "")}</div>
          </div>
        \` : ""}
        <details style="margin-top:10px;">
          <summary style="cursor:pointer;font-size:12px;color:var(--muted);">Hoặc dán JSON Cookie / IMEI thủ công</summary>
          <textarea id="zalo_json_\${a.id}" style="margin-top:6px;" placeholder='{"imei":"...","userAgent":"...","cookie":[...]}'></textarea>
          <button class="sm" style="margin-top:6px;" onclick="zaloLoginCreds('\${a.id}')">Đăng nhập bằng JSON</button>
        </details>
      </div>
    \`;
  }).join("");
}

/** Tạo thẻ option danh sách tài khoản Telegram. */
function tgAccountOptions(selectedId) {
  const accs = state.telegram?.accounts || [];
  return ['<option value="">-- Chọn nick Telegram --</option>']
    .concat(accs.map(a => '<option value="' + escapeHtml(a.id) + '"' + (a.id === selectedId ? ' selected' : '') + '>' + escapeHtml(a.label + (a.userName ? ' (' + a.userName + ')' : '')) + '</option>'))
    .join("");
}

/** Tạo thẻ option danh sách tài khoản Zalo. */
function zaloAccountOptions(selectedId) {
  const accs = state.zalo?.accounts || [];
  return ['<option value="">-- Chọn nick Zalo --</option>']
    .concat(accs.map(a => '<option value="' + escapeHtml(a.id) + '"' + (a.id === selectedId ? ' selected' : '') + '>' + escapeHtml(a.label + (a.userName ? ' (' + a.userName + ')' : '')) + '</option>'))
    .join("");
}

/** Tạo thẻ option nhóm Telegram thuộc về đúng nick đã chọn và đánh dấu selected. */
function tgChatOptions(accountId, selectedId) {
  const list = tgChatsByAcc[accountId] || [];
  const sel = String(selectedId || "").trim();
  const normSel = sel.replace(/^-100/, "").replace(/^-/, "");
  let matched = false;

  // Đánh dấu selected đúng nhóm khớp ID (kể cả khác tiền tố -100)
  const opts = list.map(c => {
    const cid = String(c.id);
    const normCid = cid.replace(/^-100/, "").replace(/^-/, "");
    const isSel = Boolean(sel) && (cid === sel || (normSel && normCid === normSel));
    if (isSel) matched = true;
    return '<option value="' + escapeHtml(cid) + '"' + (isSel ? ' selected' : '') + '>[' + c.type + '] ' + escapeHtml(c.title) + ' (' + cid + ')</option>';
  });

  if (sel && !matched) {
    opts.unshift('<option value="' + escapeHtml(sel) + '" selected>Đã chọn: ' + escapeHtml(sel) + '</option>');
  }
  return ['<option value="">-- Chọn nhanh nhóm TG (' + list.length + ') --</option>'].concat(opts).join("");
}

/** Tạo thẻ option Forum Topic cho nhóm đích Telegram (nếu nhóm bật Topics). */
function tgTopicOptions(accountId, chatId, selectedTopicId) {
  const key = accountId + ":" + String(chatId || "").trim();
  const list = tgTopicsByKey[key] || [];
  const sel = String(selectedTopicId || "").trim();
  let matched = false;

  // Đánh dấu selected đúng topic theo topicId
  const opts = list.map(t => {
    const tid = String(t.id);
    const isSel = Boolean(sel) && tid === sel;
    if (isSel) matched = true;
    return '<option value="' + escapeHtml(tid) + '"' + (isSel ? ' selected' : '') + '>#' + escapeHtml(t.title) + ' (Topic ' + tid + ')</option>';
  });

  if (sel && !matched) {
    opts.unshift('<option value="' + escapeHtml(sel) + '" selected>Topic ID: ' + escapeHtml(sel) + '</option>');
  }
  const placeholder = list.length > 0
    ? "-- Không chọn Topic (gửi vào General) --"
    : "-- Topic (bấm ↻ nếu là nhóm Forum) --";
  return ['<option value="">' + placeholder + '</option>'].concat(opts).join("");
}

/** Tạo thẻ option nhóm Zalo thuộc về đúng nick đã chọn và đánh dấu selected. */
function zaloGroupOptions(accountId, selectedId) {
  const list = zaloGroupsByAcc[accountId] || [];
  const sel = String(selectedId || "").trim();
  let matched = false;

  // Đánh dấu selected đúng nhóm Zalo khớp ID
  const opts = list.map(g => {
    const gid = String(g.id);
    const isSel = Boolean(sel) && gid === sel;
    if (isSel) matched = true;
    return '<option value="' + escapeHtml(gid) + '"' + (isSel ? ' selected' : '') + '>' + escapeHtml(g.name) + ' (' + gid + ')</option>';
  });

  if (sel && !matched) {
    opts.unshift('<option value="' + escapeHtml(sel) + '" selected>Đã chọn: ' + escapeHtml(sel) + '</option>');
  }
  return ['<option value="">-- Chọn nhanh nhóm Zalo (' + list.length + ') --</option>'].concat(opts).join("");
}

/** Vẽ lại toàn bộ danh sách luồng chuyển tiếp đa nguồn / đa đích ở Tab 2. */
function renderRules() {
  const container = document.getElementById("rulesContainer");
  if (rules.length === 0) {
    container.innerHTML = '<div class="card hint">Chưa có luồng nào. Bấm <b>+ Thêm luồng mới</b> để cấu hình.</div>';
    return;
  }

  // Kết xuất từng thẻ luồng gồm khối Nguồn TG, khối Đích TG (nhiều) và khối Đích Zalo (nhiều)
  container.innerHTML = rules.map((r, i) => {
    const srcIds = Array.isArray(r.sourceTgIds) ? r.sourceTgIds : [];
    const tgDests = Array.isArray(r.tgDestinations) ? r.tgDestinations : [];
    const zaloDests = Array.isArray(r.zaloDestinations) ? r.zaloDestinations : [];

    // Dựng danh sách dòng nhóm nguồn Telegram
    const srcRows = srcIds.map((sid, sIdx) => \`
      <div class="dest-row">
        <input type="text" value="\${escapeHtml(sid)}" placeholder="-1001234567890"
          onchange="updateSourceId(\${i}, \${sIdx}, this.value)" />
        <select class="chat-sel" onchange="if(this.value){ updateSourceId(\${i}, \${sIdx}, this.value); }">
          \${tgChatOptions(r.sourceTgAccountId, sid)}
        </select>
        <button class="danger sm" onclick="removeSourceId(\${i}, \${sIdx})">×</button>
      </div>
    \`).join("");

    // Dựng danh sách dòng đích Telegram (nhiều nhóm/kênh, hỗ trợ chọn nick gửi riêng và Forum Topic)
    const tgDestRows = tgDests.map((d, dIdx) => {
      const sendAcc = d.accountId || r.sourceTgAccountId;
      return \`
      <div class="dest-row">
        <select class="acc-sel" onchange="updateTgDest(\${i}, \${dIdx}, 'accountId', this.value)">
          \${tgAccountOptions(d.accountId)}
        </select>
        <input type="text" value="\${escapeHtml(d.chatId || "")}" placeholder="-1009876543210 hoặc @channel"
          onchange="updateTgDest(\${i}, \${dIdx}, 'chatId', this.value)" />
        <select class="chat-sel" onchange="if(this.value){ updateTgDest(\${i}, \${dIdx}, 'chatId', this.value); }">
          \${tgChatOptions(sendAcc, d.chatId)}
        </select>
        <input type="text" style="max-width:95px;" value="\${escapeHtml(d.topicId || "")}" placeholder="Topic ID"
          onchange="updateTgDest(\${i}, \${dIdx}, 'topicId', this.value)" />
        <select style="flex:0.9;min-width:150px;" onchange="updateTgDest(\${i}, \${dIdx}, 'topicId', this.value)">
          \${tgTopicOptions(sendAcc, d.chatId, d.topicId)}
        </select>
        <button class="sm" title="Tải danh sách Topic của nhóm này" onclick="loadTopicsForDest('\${escapeHtml(sendAcc)}', '\${escapeHtml(d.chatId || "")}', true)">↻</button>
        <button class="danger sm" onclick="removeTgDest(\${i}, \${dIdx})">×</button>
      </div>
    \`;
    }).join("");

    // Dựng danh sách dòng đích Zalo (nhiều nhóm Zalo, chọn được nick Zalo riêng)
    const zaloDestRows = zaloDests.map((d, dIdx) => \`
      <div class="dest-row">
        <select class="acc-sel" onchange="updateZaloDest(\${i}, \${dIdx}, 'accountId', this.value)">
          \${zaloAccountOptions(d.accountId)}
        </select>
        <input type="text" value="\${escapeHtml(d.groupId || "")}" placeholder="ID nhóm Zalo"
          onchange="updateZaloDest(\${i}, \${dIdx}, 'groupId', this.value)" />
        <select class="chat-sel" onchange="if(this.value){ updateZaloDest(\${i}, \${dIdx}, 'groupId', this.value); }">
          \${zaloGroupOptions(d.accountId, d.groupId)}
        </select>
        <button class="danger sm" onclick="removeZaloDest(\${i}, \${dIdx})">×</button>
      </div>
    \`).join("");

    // Xác định trạng thái thu gọn/mở rộng và tiêu đề hiển thị của từng thẻ luồng
    const ruleId = r.id || ("idx_" + i);
    const isCollapsed = collapsedRuleIds.has(ruleId);
    const titleSuffix = r.name && r.name.trim() ? ' - <span class="rule-title-name">' + escapeHtml(r.name.trim()) + '</span>' : "";

    return \`
      <div class="card rule-card \${r.enabled ? "" : "disabled"} \${isCollapsed ? "collapsed" : ""}">
        <h3>
          <span class="rule-title">Luồng \${i + 1}\${titleSuffix}</span>
          <div class="row">
            <label class="check-line" style="margin:0;">
              <input type="checkbox" \${r.enabled ? "checked" : ""} onchange="updateRule(\${i}, 'enabled', this.checked)" />
              Kích hoạt
            </label>
            <button class="sm" onclick="toggleRuleCollapse('\${escapeHtml(ruleId)}')">\${isCollapsed ? "Mở rộng" : "Thu gọn"}</button>
            <button class="danger sm" onclick="removeRule(\${i})">Xóa luồng</button>
          </div>
        </h3>

        \${isCollapsed ? "" : \`
        <label>Tên gợi nhớ</label>
        <input type="text" value="\${escapeHtml(r.name || "")}" placeholder="Ví dụ: Nick 1 (Nhóm VIP) → 2 Kênh TG + 3 Nhóm Zalo"
          onchange="updateRule(\${i}, 'name', this.value)" />

        <div class="sub-box">
          <div class="row" style="justify-content:space-between;">
            <b style="font-size:13px;">NGUỒN TELEGRAM (nghe tin nhắn từ)</b>
            <button class="sm" onclick="addSourceId(\${i})">+ Thêm nhóm nguồn</button>
          </div>
          <label>Nick Telegram đang ở trong nhóm nguồn</label>
          <select onchange="updateRule(\${i}, 'sourceTgAccountId', this.value)">
            \${tgAccountOptions(r.sourceTgAccountId)}
          </select>
          <label>Danh sách nhóm nguồn Telegram (ID nhóm bị chặn copy/fw)</label>
          \${srcRows || '<div class="hint">Chưa có nhóm nguồn nào. Bấm + Thêm nhóm nguồn.</div>'}
        </div>

        <div class="sub-box">
          <div class="row" style="justify-content:space-between;">
            <b style="font-size:13px;">ĐÍCH TELEGRAM (gửi đến nhiều nhóm / kênh TG)</b>
            <button class="sm" onclick="addTgDest(\${i})">+ Thêm đích TG</button>
          </div>
          \${tgDestRows || '<div class="hint">Không gửi sang Telegram (bấm + Thêm đích TG nếu cần).</div>'}
        </div>

        <div class="sub-box">
          <div class="row" style="justify-content:space-between;">
            <b style="font-size:13px;">ĐÍCH ZALO (gửi đến nhiều nhóm Zalo)</b>
            <button class="sm" onclick="addZaloDest(\${i})">+ Thêm đích Zalo</button>
          </div>
          \${zaloDestRows || '<div class="hint">Không gửi sang Zalo (bấm + Thêm đích Zalo nếu cần).</div>'}
        </div>

        <div class="row" style="margin-top:10px;">
          <label class="check-line" style="margin:0;">
            <input type="checkbox" \${r.includeMedia !== false ? "checked" : ""} onchange="updateRule(\${i}, 'includeMedia', this.checked)" />
            Tải &amp; gửi kèm Hình ảnh / Video / Album
          </label>
          <label class="check-line" style="margin:0;">
            <input type="checkbox" \${r.preserveReply !== false ? "checked" : ""} onchange="updateRule(\${i}, 'preserveReply', this.checked)" />
            Giữ ngữ cảnh Reply (khung trả lời TG + trích dẫn Zalo)
          </label>
          <label class="check-line" style="margin:0;">
            <input type="checkbox" \${r.dedupeContent ? "checked" : ""} onchange="updateRule(\${i}, 'dedupeContent', this.checked)" />
            Chống trùng nội dung chéo nhóm (15 phút)
          </label>
          <div style="margin-left:auto; display:flex; align-items:center; gap:6px;">
            <span class="hint" style="margin:0;">Delay Zalo (ms):</span>
            <input type="number" style="width:100px;" value="\${Number(r.zaloDelayMs || 1200)}" min="300" step="100"
              onchange="updateRule(\${i}, 'zaloDelayMs', Number(this.value))" />
          </div>
        </div>

        <div class="sub-box">
          <b style="font-size:13px;">BỘ LỌC TỪ KHÓA (không phân biệt hoa/thường, cách nhau bởi dấu phẩy)</b>
          <label>Chỉ copy/fw các tin nhắn chứa (để trống = copy tất cả)</label>
          <input type="text" value="\${escapeHtml(r.includeKeywords || "")}" placeholder="Ví dụ: Ăn, Uống, Ngủ"
            onchange="updateRule(\${i}, 'includeKeywords', this.value)" />
          <label>Không copy/fw các tin nhắn chứa (ưu tiên chặn trước)</label>
          <input type="text" value="\${escapeHtml(r.excludeKeywords || "")}" placeholder="Ví dụ: quảng cáo, spam, hết hạn"
            onchange="updateRule(\${i}, 'excludeKeywords', this.value)" />
          <label class="check-line">
            <input type="checkbox" \${r.wholeWordFilter ? "checked" : ""} onchange="updateRule(\${i}, 'wholeWordFilter', this.checked)" />
            Khớp chính xác nguyên từ (bật: cấm "ăn" không chặn "ănnnn" / "chăn"; tắt: chặn mọi từ có chứa chuỗi con)
          </label>
          <div class="row" style="margin-top:6px; gap:16px;">
            <label class="check-line" style="margin:0;">
              <input type="checkbox" \${r.allowPhotoOnly ? "checked" : ""} onchange="updateRule(\${i}, 'allowPhotoOnly', this.checked)" />
              Vẫn gửi tin <b>chỉ có hình ảnh</b> (không chữ) khi bật lọc bắt buộc
            </label>
            <label class="check-line" style="margin:0;">
              <input type="checkbox" \${r.allowVideoOnly ? "checked" : ""} onchange="updateRule(\${i}, 'allowVideoOnly', this.checked)" />
              Vẫn gửi tin <b>chỉ có video</b> (không chữ) khi bật lọc bắt buộc
            </label>
          </div>
        </div>

        <label>Thay thế chữ trước khi gửi (tùy chọn — mỗi dòng 1 cặp: từ cũ => từ mới)</label>
        <textarea placeholder="@nhomcu => @nhommoi" onchange="updateRule(\${i}, 'replacements', this.value)">\${escapeHtml(r.replacements || "")}</textarea>
        \`}
      </div>
    \`;
  }).join("");
}

/** Thêm luồng chuyển tiếp mới với tài khoản mặc định đầu tiên. */
function addRule() {
  const firstTg = state.telegram?.accounts?.[0]?.id || "";
  const firstZalo = state.zalo?.accounts?.[0]?.id || "";
  rules.push({
    id: "rule_" + Date.now(),
    name: "",
    enabled: true,
    sourceTgAccountId: firstTg,
    sourceTgIds: [""],
    tgDestinations: firstTg ? [{ accountId: firstTg, chatId: "" }] : [],
    zaloDestinations: firstZalo ? [{ accountId: firstZalo, groupId: "" }] : [],
    includeMedia: true,
    preserveReply: true,
    zaloDelayMs: 1200,
    includeKeywords: "",
    excludeKeywords: "",
    wholeWordFilter: false,
    allowPhotoOnly: false,
    allowVideoOnly: false,
    replacements: "",
  });
  renderRules();
}

/** Thu gọn hoặc mở rộng một luồng cụ thể theo ruleId. */
function toggleRuleCollapse(ruleId) {
  if (collapsedRuleIds.has(ruleId)) {
    collapsedRuleIds.delete(ruleId);
  } else {
    collapsedRuleIds.add(ruleId);
  }
  renderRules();
}

/** Thu gọn hoặc mở rộng toàn bộ danh sách luồng cùng lúc. */
function collapseAllRules(collapse) {
  collapsedRuleIds.clear();
  if (collapse) {
    rules.forEach((r, i) => collapsedRuleIds.add(r.id || ("idx_" + i)));
  }
  renderRules();
}

/** Cập nhật thuộc tính cấp cao của một luồng. */
function updateRule(idx, key, val) {
  rules[idx][key] = val;
  if (key === "enabled" || key === "sourceTgAccountId" || key === "name") renderRules();
}

/** Xóa một luồng khỏi danh sách. */
function removeRule(idx) {
  rules.splice(idx, 1);
  renderRules();
}

/** Thêm 1 ô nhóm nguồn Telegram vào luồng. */
function addSourceId(ruleIdx) {
  if (!Array.isArray(rules[ruleIdx].sourceTgIds)) rules[ruleIdx].sourceTgIds = [];
  rules[ruleIdx].sourceTgIds.push("");
  renderRules();
}

/** Cập nhật ID nhóm nguồn Telegram trong luồng. */
function updateSourceId(ruleIdx, sIdx, val) {
  rules[ruleIdx].sourceTgIds[sIdx] = val.trim();
  renderRules();
}

/** Xóa một nhóm nguồn Telegram khỏi luồng. */
function removeSourceId(ruleIdx, sIdx) {
  rules[ruleIdx].sourceTgIds.splice(sIdx, 1);
  renderRules();
}

/** Thêm 1 đích Telegram mới vào luồng. */
function addTgDest(ruleIdx) {
  const defAcc = rules[ruleIdx].sourceTgAccountId || state.telegram?.accounts?.[0]?.id || "";
  if (!Array.isArray(rules[ruleIdx].tgDestinations)) rules[ruleIdx].tgDestinations = [];
  rules[ruleIdx].tgDestinations.push({ accountId: defAcc, chatId: "", topicId: "" });
  renderRules();
}

/** Cập nhật thông tin một đích Telegram trong luồng và tự tải Topic nếu đổi nhóm. */
function updateTgDest(ruleIdx, dIdx, key, val) {
  rules[ruleIdx].tgDestinations[dIdx][key] = String(val || "").trim();
  if (key === "chatId" || key === "accountId") {
    const dest = rules[ruleIdx].tgDestinations[dIdx];
    const accId = dest.accountId || rules[ruleIdx].sourceTgAccountId;
    if (accId && dest.chatId) {
      loadTopicsForDest(accId, dest.chatId, false);
    }
  }
  renderRules();
}

/** Tải danh sách Forum Topics của một nhóm đích Telegram. */
async function loadTopicsForDest(accountId, chatId, notify = false) {
  if (!accountId || !chatId) return;
  const key = accountId + ":" + String(chatId).trim();
  if (autoLoadingIds.has("topic:" + key)) return;
  autoLoadingIds.add("topic:" + key);
  try {
    const res = await api(
      "/api/tg/accounts/" + encodeURIComponent(accountId) + "/topics?chatId=" + encodeURIComponent(chatId)
    );
    tgTopicsByKey[key] = res.topics || [];
    renderRules();
    if (notify) {
      showToast(
        tgTopicsByKey[key].length > 0
          ? "Đã tải " + tgTopicsByKey[key].length + " Topic của nhóm"
          : "Nhóm này không bật Forum Topics"
      );
    }
  } catch (e) {
    if (notify) showToast("Lỗi tải Topic: " + e.message);
  } finally {
    autoLoadingIds.delete("topic:" + key);
  }
}

/** Xóa một đích Telegram khỏi luồng. */
function removeTgDest(ruleIdx, dIdx) {
  rules[ruleIdx].tgDestinations.splice(dIdx, 1);
  renderRules();
}

/** Thêm 1 đích Zalo mới vào luồng. */
function addZaloDest(ruleIdx) {
  const defAcc = state.zalo?.accounts?.[0]?.id || "";
  if (!Array.isArray(rules[ruleIdx].zaloDestinations)) rules[ruleIdx].zaloDestinations = [];
  rules[ruleIdx].zaloDestinations.push({ accountId: defAcc, groupId: "" });
  renderRules();
}

/** Cập nhật thông tin một đích Zalo trong luồng. */
function updateZaloDest(ruleIdx, dIdx, key, val) {
  rules[ruleIdx].zaloDestinations[dIdx][key] = val.trim();
  renderRules();
}

/** Xóa một đích Zalo khỏi luồng. */
function removeZaloDest(ruleIdx, dIdx) {
  rules[ruleIdx].zaloDestinations.splice(dIdx, 1);
  renderRules();
}

/** Lưu toàn bộ danh sách luồng về config.json. */
async function saveRules() {
  try {
    await api("/api/rules", "POST", { rules });
    if (!state.telegram?.relayActive) {
      showToast("Đã lưu cấu hình! Hãy bấm 'Bắt đầu chạy' để kích hoạt.");
    } else {
      showToast("Đã lưu toàn bộ cấu hình luồng!");
    }
  } catch (e) {
    showToast("Lỗi lưu: " + e.message);
  }
}

/** Thêm hồ sơ nick Telegram mới. */
async function addTgAccount() {
  const label = prompt("Nhập tên gợi nhớ cho nick Telegram mới:", "Nick Telegram " + ((state.telegram?.accounts?.length || 0) + 1));
  if (label === null) return;
  await api("/api/tg/accounts", "POST", { label });
  showToast("Đã thêm nick Telegram mới");
}

/** Xóa hồ sơ nick Telegram. */
async function removeTgAccount(id) {
  if (!confirm("Xóa nick Telegram này?")) return;
  await api("/api/tg/accounts/" + encodeURIComponent(id), "DELETE");
  showToast("Đã xóa nick Telegram");
}

/** Đăng nhập nick Telegram theo ID. */
async function tgLogin(id) {
  try {
    const label = document.getElementById("tg_lbl_" + id)?.value.trim();
    const apiId = document.getElementById("tg_apiId_" + id)?.value.trim();
    const apiHash = document.getElementById("tg_apiHash_" + id)?.value.trim();
    const phone = document.getElementById("tg_phone_" + id)?.value.trim();
    await api("/api/tg/accounts/" + encodeURIComponent(id) + "/login", "POST", { label, apiId, apiHash, phone });
    showToast("Đang gửi mã OTP Telegram...");
  } catch (e) {
    showToast("Lỗi TG: " + e.message);
  }
}

/** Gửi mã OTP cho nick Telegram. */
async function tgSubmitCode(id) {
  try {
    const code = document.getElementById("tg_otp_" + id)?.value.trim();
    await api("/api/tg/accounts/" + encodeURIComponent(id) + "/code", "POST", { code });
    showToast("Đã gửi mã OTP");
  } catch (e) {
    showToast("Lỗi OTP: " + e.message);
  }
}

/** Gửi mật khẩu 2FA cho nick Telegram. */
async function tgSubmitPassword(id) {
  try {
    const password = document.getElementById("tg_2fa_" + id)?.value || "";
    await api("/api/tg/accounts/" + encodeURIComponent(id) + "/password", "POST", { password });
    showToast("Đã gửi mật khẩu 2FA");
  } catch (e) {
    showToast("Lỗi 2FA: " + e.message);
  }
}

/** Đăng xuất nick Telegram. */
async function tgLogout(id) {
  await api("/api/tg/accounts/" + encodeURIComponent(id) + "/logout", "POST");
  showToast("Đã đăng xuất nick Telegram");
}

/** Thêm hồ sơ nick Zalo mới. */
async function addZaloAccount() {
  const label = prompt("Nhập tên gợi nhớ cho nick Zalo mới:", "Nick Zalo " + ((state.zalo?.accounts?.length || 0) + 1));
  if (label === null) return;
  await api("/api/zalo/accounts", "POST", { label });
  showToast("Đã thêm nick Zalo mới");
}

/** Xóa hồ sơ nick Zalo. */
async function removeZaloAccount(id) {
  if (!confirm("Xóa nick Zalo này?")) return;
  await api("/api/zalo/accounts/" + encodeURIComponent(id), "DELETE");
  delete qrStateByAcc[id];
  showToast("Đã xóa nick Zalo");
}

/** Tạo mã QR đăng nhập cho một nick Zalo cụ thể. */
async function zaloStartQR(id) {
  try {
    qrStateByAcc[id] = { text: "Đang tạo mã QR..." };
    renderZaloAccounts();
    await api("/api/zalo/accounts/" + encodeURIComponent(id) + "/qr", "POST");
  } catch (e) {
    showToast("Lỗi Zalo QR: " + e.message);
  }
}

/** Đăng nhập nick Zalo bằng JSON cookie/IMEI. */
async function zaloLoginCreds(id) {
  try {
    const creds = document.getElementById("zalo_json_" + id)?.value.trim();
    await api("/api/zalo/accounts/" + encodeURIComponent(id) + "/creds", "POST", { creds });
    showToast("Đăng nhập Zalo thành công!");
  } catch (e) {
    showToast("Lỗi Zalo JSON: " + e.message);
  }
}

/** Đăng xuất nick Zalo. */
async function zaloLogout(id) {
  await api("/api/zalo/accounts/" + encodeURIComponent(id) + "/logout", "POST");
  delete qrStateByAcc[id];
  renderZaloAccounts();
  showToast("Đã đăng xuất nick Zalo");
}

/** Tải danh sách nhóm của một nick Telegram cụ thể. */
async function loadSingleTgChats(id) {
  try {
    const res = await api("/api/tg/accounts/" + encodeURIComponent(id) + "/chats");
    tgChatsByAcc[id] = res.chats || [];
    updateListStats();
    renderRules();
    showToast("Đã tải " + tgChatsByAcc[id].length + " hội thoại Telegram");
  } catch (e) {
    showToast("Lỗi tải nhóm TG: " + e.message);
  }
}

/** Tải danh sách nhóm của một nick Zalo cụ thể. */
async function loadSingleZaloGroups(id) {
  try {
    const res = await api("/api/zalo/accounts/" + encodeURIComponent(id) + "/groups");
    zaloGroupsByAcc[id] = res.groups || [];
    updateListStats();
    renderRules();
    showToast("Đã tải " + zaloGroupsByAcc[id].length + " nhóm Zalo");
  } catch (e) {
    showToast("Lỗi tải nhóm Zalo: " + e.message);
  }
}

/** Tự động tải ngầm danh sách nhóm cho các nick vừa kết nối mà chưa có dữ liệu tên nhóm. */
function autoLoadGroupsIfNeeded() {
  const tgAccs = (state.telegram?.accounts || []).filter(
    a => a.status === "connected" && !tgChatsByAcc[a.id] && !autoLoadingIds.has("tg:" + a.id)
  );
  const zAccs = (state.zalo?.accounts || []).filter(
    a => a.status === "connected" && !zaloGroupsByAcc[a.id] && !autoLoadingIds.has("zalo:" + a.id)
  );
  if (tgAccs.length === 0 && zAccs.length === 0) return;

  // Tải song song danh sách nhóm của từng nick mới kết nối và vẽ lại dropdown ngay khi có dữ liệu
  tgAccs.forEach(a => {
    const k = "tg:" + a.id;
    autoLoadingIds.add(k);
    api("/api/tg/accounts/" + encodeURIComponent(a.id) + "/chats")
      .then(r => {
        tgChatsByAcc[a.id] = r.chats || [];
        updateListStats();
        renderRules();
      })
      .catch(() => {})
      .finally(() => autoLoadingIds.delete(k));
  });

  zAccs.forEach(a => {
    const k = "zalo:" + a.id;
    autoLoadingIds.add(k);
    api("/api/zalo/accounts/" + encodeURIComponent(a.id) + "/groups")
      .then(r => {
        zaloGroupsByAcc[a.id] = r.groups || [];
        updateListStats();
        renderRules();
      })
      .catch(() => {})
      .finally(() => autoLoadingIds.delete(k));
  });

  // Tự tải trước danh sách Topic cho các đích Telegram đã có sẵn trong rules
  const connectedTgIds = new Set(
    (state.telegram?.accounts || []).filter(a => a.status === "connected").map(a => a.id)
  );
  (rules || []).forEach(r => {
    (r.tgDestinations || []).forEach(d => {
      const accId = d.accountId || r.sourceTgAccountId;
      const key = accId + ":" + String(d.chatId || "").trim();
      if (accId && d.chatId && connectedTgIds.has(accId) && tgTopicsByKey[key] === undefined) {
        loadTopicsForDest(accId, d.chatId, false);
      }
    });
  });
}

/** Tải đồng loạt danh sách nhóm của mọi nick Telegram và Zalo đang kết nối. */
async function loadAllGroups() {
  showToast("Đang tải danh sách nhóm các nick đã kết nối...");
  const tgAccs = (state.telegram?.accounts || []).filter(a => a.status === "connected");
  const zAccs = (state.zalo?.accounts || []).filter(a => a.status === "connected");
  await Promise.allSettled([
    ...tgAccs.map(a => api("/api/tg/accounts/" + encodeURIComponent(a.id) + "/chats").then(r => { tgChatsByAcc[a.id] = r.chats || []; })),
    ...zAccs.map(a => api("/api/zalo/accounts/" + encodeURIComponent(a.id) + "/groups").then(r => { zaloGroupsByAcc[a.id] = r.groups || []; })),
  ]);
  updateListStats();
  renderRules();
  showToast("Đã cập nhật xong danh sách nhóm!");
}

/** Cập nhật tổng số nhóm Telegram và Zalo đã nạp vào bộ nhớ trình duyệt. */
function updateListStats() {
  const tgTotal = Object.values(tgChatsByAcc).reduce((s, arr) => s + arr.length, 0);
  const zTotal = Object.values(zaloGroupsByAcc).reduce((s, arr) => s + arr.length, 0);
  document.getElementById("listStats").textContent = "Đã tải: " + tgTotal + " hội thoại TG | " + zTotal + " nhóm Zalo";
}

/** Bật hoặc tắt chế độ cấm chuyển tiếp vào Thứ 7 & Chủ Nhật (giờ VN GMT+7). */
async function toggleWeekendBlock(enabled) {
  try {
    await api("/api/settings/weekend", "POST", { blockWeekendVn: Boolean(enabled) });
    showToast(
      enabled
        ? "Đã bật cấm chuyển tiếp Thứ 7 & Chủ Nhật (giờ VN)"
        : "Đã cho phép chuyển tiếp cả Thứ 7 & Chủ Nhật"
    );
  } catch (e) {
    showToast("Lỗi lưu lịch cuối tuần: " + e.message);
  }
}

/** Bật hoặc tắt trạng thái chuyển tiếp toàn cục. */
async function toggleRelay() {
  try {
    const next = !state.telegram?.relayActive;
    await api("/api/relay/toggle", "POST", { active: next });
  } catch (e) {
    showToast("Lỗi: " + e.message);
  }
}

/** Thêm một dòng nhật ký mới vào khung Live Log. */
function appendLog(entry) {
  const box = document.getElementById("logBox");
  const div = document.createElement("div");
  div.className = "log-line log-" + (entry.level || "info");
  div.innerHTML = '<span class="log-ts">[' + escapeHtml(entry.ts) + ']</span>' + escapeHtml(entry.text);
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

/** Xóa nhật ký hiện tại. */
async function clearLogs() {
  await api("/api/logs/clear", "POST");
  document.getElementById("logBox").innerHTML = "";
}

/** Đăng xuất phiên Web UI hiện tại và quay lại màn hình đăng nhập. */
async function webLogout() {
  await api("/api/auth/logout", "POST");
  location.reload();
}

/** Tải danh sách tài khoản thành viên (chỉ dành cho superadmin). */
async function loadUsers() {
  const el = document.getElementById("usersListContainer");
  if (!el) return;
  try {
    const res = await api("/api/users");
    const list = res.users || [];
    if (list.length === 0) {
      el.innerHTML = '<div class="hint">Chưa có thành viên nào (hiện chỉ có superadmin).</div>';
      return;
    }
    el.innerHTML = list.map(u => \`
      <div class="sub-box row" style="justify-content:space-between;">
        <div>
          <b>\${escapeHtml(u.username)}</b> (\${escapeHtml(u.displayName)})
          <span class="hint" style="display:inline;margin-left:8px;">\${u.disabled ? "Đang khóa" : "Đang hoạt động"}</span>
        </div>
        <div class="row">
          <button class="sm" onclick="toggleMemberDisabled('\${escapeHtml(u.username)}', \${!u.disabled})">\${u.disabled ? "Mở khóa" : "Khóa"}</button>
          <button class="sm" onclick="resetMemberPassword('\${escapeHtml(u.username)}')">Đổi mật khẩu</button>
          <button class="danger sm" onclick="deleteMember('\${escapeHtml(u.username)}')">Xóa</button>
        </div>
      </div>
    \`).join("");
  } catch (e) {
    el.innerHTML = '<div class="hint">Lỗi: ' + escapeHtml(e.message) + '</div>';
  }
}

/** Tạo tài khoản thành viên mới (superadmin). */
async function createMember() {
  try {
    const username = document.getElementById("newUserUsername").value.trim();
    const displayName = document.getElementById("newUserDisplay").value.trim();
    const password = document.getElementById("newUserPassword").value;
    await api("/api/users", "POST", { username, displayName, password });
    document.getElementById("newUserUsername").value = "";
    document.getElementById("newUserDisplay").value = "";
    document.getElementById("newUserPassword").value = "";
    showToast("Đã tạo thành viên " + username);
    loadUsers();
  } catch (e) {
    showToast("Lỗi: " + e.message);
  }
}

/** Khóa hoặc mở khóa tài khoản thành viên. */
async function toggleMemberDisabled(username, disabled) {
  try {
    await api("/api/users/" + encodeURIComponent(username), "PATCH", { disabled });
    showToast(disabled ? "Đã khóa " + username : "Đã mở khóa " + username);
    loadUsers();
  } catch (e) {
    showToast("Lỗi: " + e.message);
  }
}

/** Đặt lại mật khẩu cho một thành viên. */
async function resetMemberPassword(username) {
  const pw = prompt("Nhập mật khẩu mới cho " + username + " (tối thiểu 6 ký tự):");
  if (!pw) return;
  try {
    await api("/api/users/" + encodeURIComponent(username), "PATCH", { password: pw });
    showToast("Đã đổi mật khẩu cho " + username);
  } catch (e) {
    showToast("Lỗi: " + e.message);
  }
}

/** Xóa vĩnh viễn tài khoản thành viên và thu hồi phiên ngay lập tức. */
async function deleteMember(username) {
  if (!confirm("Xóa thành viên " + username + "?")) return;
  try {
    await api("/api/users/" + encodeURIComponent(username), "DELETE");
    showToast("Đã xóa thành viên " + username);
    loadUsers();
  } catch (e) {
    showToast("Lỗi: " + e.message);
  }
}

/** Xóa bộ nhớ chống lặp dedupe.json trên máy chủ. */
async function clearDedupe() {
  if (!confirm("Xóa toàn bộ lịch sử chống lặp?")) return;
  await api("/api/dedupe/clear", "POST");
  showToast("Đã xóa bộ nhớ chống lặp");
}

/** Kết nối WebSocket tới server cục bộ để nhận trạng thái, log và mã QR từng nick Zalo. */
function connectWS() {
  const proto = location.protocol === "https:" ? "wss://" : "ws://";
  const ws = new WebSocket(proto + location.host);
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    // Đồng bộ toàn bộ trạng thái khi mở trang hoặc khi có cập nhật từ server
    if (msg.type === "init") {
      state = { telegram: msg.data.telegram, zalo: msg.data.zalo, config: msg.data.config, dedupeCount: msg.data.dedupeCount };
      authEnabled = Boolean(msg.data.authEnabled);
      currentUser = msg.data.currentUser || null;
      rules = JSON.parse(JSON.stringify(msg.data.config?.rules || []));
      renderHeader();
      renderTgAccounts();
      renderZaloAccounts();
      renderRules();
      autoLoadGroupsIfNeeded();
      const box = document.getElementById("logBox");
      box.innerHTML = "";
      (msg.data.logs || []).forEach(appendLog);
    } else if (msg.type === "status") {
      state = msg.data;
      renderHeader();
      renderTgAccounts();
      renderZaloAccounts();
      renderRules();
      autoLoadGroupsIfNeeded();
    } else if (msg.type === "log") {
      appendLog(msg.data);
    } else if (msg.type === "zalo_qr") {
      const id = msg.data.accountId;
      if (msg.data.type === "qr") {
        qrStateByAcc[id] = { image: msg.data.image, text: "Quét mã bằng ứng dụng Zalo trên điện thoại" };
      } else if (msg.data.type === "scanned") {
        qrStateByAcc[id] = { ...(qrStateByAcc[id] || {}), text: "Đã quét (" + (msg.data.displayName || "") + "), chờ xác nhận trên điện thoại..." };
      } else if (msg.data.type === "connected") {
        delete qrStateByAcc[id];
        showToast("Đăng nhập Zalo thành công!");
      } else if (msg.data.type === "expired") {
        qrStateByAcc[id] = { text: "Mã QR đã hết hạn. Bấm Tạo mã QR đăng nhập lại." };
      } else if (msg.data.type === "error") {
        qrStateByAcc[id] = { text: "Lỗi: " + msg.data.message };
      }
      renderZaloAccounts();
    }
  };
  ws.onclose = () => setTimeout(connectWS, 2000);
}

connectWS();
</script>
</body>
</html>`;

module.exports = { UI_HTML };
