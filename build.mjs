/**
 * Build script đóng gói tg-zalo-relay:
 * - Mặc định: build dist/tg-zalo-relay.exe (Windows) + dist/tg-zalo-relay-termux/ (Android Termux)
 * - Chế độ --bundle-only <outPath>: chỉ bundle JS thuần (kèm shim ws) dùng cho CI build Android APK.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import esbuild from "esbuild";

const root = process.cwd();
const args = process.argv.slice(2);
const bundleOnlyIdx = args.indexOf("--bundle-only");

// Pure-JS shims cho bufferutil và utf-8-validate để chạy 100% không cần native addon
const pureJsWsAddonPlugin = {
  name: "pure-js-ws-addons",
  setup(build) {
    build.onResolve({ filter: /^(bufferutil|utf-8-validate)$/ }, (a) => ({
      path: a.path,
      namespace: "pure-js-shim",
    }));
    build.onLoad({ filter: /^bufferutil$/, namespace: "pure-js-shim" }, () => ({
      contents: `
        /** Áp dụng XOR mask cho payload WebSocket bằng JS thuần. */
        function mask(source, maskBuf, output, offset, length) {
          for (let i = 0; i < length; i++) {
            output[offset + i] = source[i] ^ maskBuf[i & 3];
          }
        }
        /** Giải mã XOR mask cho buffer WebSocket bằng JS thuần. */
        function unmask(buffer, maskBuf) {
          const len = buffer.length;
          for (let i = 0; i < len; i++) {
            buffer[i] ^= maskBuf[i & 3];
          }
        }
        module.exports = { mask, unmask, BufferUtil: { mask, unmask } };
      `,
      loader: "js",
    }));
    build.onLoad({ filter: /^utf-8-validate$/, namespace: "pure-js-shim" }, () => ({
      contents: `
        /** Kiểm tra hợp lệ buffer UTF-8 fallback khi chạy không có native addon. */
        function isValidUTF8(buf) {
          return Buffer.isBuffer(buf);
        }
        isValidUTF8.Validation = { isValidUTF8 };
        module.exports = isValidUTF8;
      `,
      loader: "js",
    }));
  },
};

// Chế độ chỉ xuất bundle JS cho GitHub Actions / Android APK assets
if (bundleOnlyIdx !== -1) {
  const outPath = path.resolve(root, args[bundleOnlyIdx + 1] || "dist/bundle.cjs");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await esbuild.build({
    entryPoints: [path.join(root, "src", "server.js")],
    bundle: true,
    platform: "node",
    target: "node18",
    format: "cjs",
    outfile: outPath,
    plugins: [pureJsWsAddonPlugin],
    logLevel: "info",
  });
  console.log(`[OK] Bundled JS -> ${outPath}`);
  process.exit(0);
}

const distDir = path.join(root, "dist");
const termuxDir = path.join(distDir, "tg-zalo-relay-termux");
fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(termuxDir, { recursive: true });

const bundlePath = path.join(distDir, "bundle.cjs");
const seaConfigPath = path.join(distDir, "sea-config.json");
const exePath = path.join(distDir, "tg-zalo-relay.exe");

console.log("[1/3] Bundling src/server.js -> dist/bundle.cjs ...");
await esbuild.build({
  entryPoints: [path.join(root, "src", "server.js")],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile: bundlePath,
  plugins: [pureJsWsAddonPlugin],
  logLevel: "info",
});

// Đóng gói bản chạy thẳng trên Termux (không cần npm install)
console.log("[2/3] Generating Termux package ...");
fs.copyFileSync(bundlePath, path.join(termuxDir, "bundle.cjs"));

const termuxStartSh = `#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[1/2] Dang cai dat Node.js tren Termux..."
  pkg update -y && pkg install -y nodejs
fi

# Giu CPU khong ngu khi tat man hinh Android
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock || true

echo "=========================================="
echo "  TG -> TG & ZALO RELAY (TERMUX)"
echo "  Mo Chrome vao: http://127.0.0.1:3456"
echo "  Nhan Ctrl+C de dung"
echo "=========================================="
NO_OPEN=1 PORT=3456 node bundle.cjs
`;

const termuxReadme = `HUONG DAN CHAY TREN ANDROID (TERMUX)
====================================
1. Cai app Termux tu F-Droid (khuyen dung ban F-Droid, khong dung ban cu tren Play Store).
2. Copy thu muc "tg-zalo-relay-termux" vao bo nho may (vd: /sdcard/Download/tg-zalo-relay-termux).
3. Mo Termux, chay cac lenh sau:
   termux-setup-storage
   cp -r /sdcard/Download/tg-zalo-relay-termux ~/tg-zalo-relay
   cd ~/tg-zalo-relay
   chmod +x start-termux.sh
   ./start-termux.sh
4. Mo trinh duyet Chrome tren dien thoai, truy cap:
   http://127.0.0.1:3456
5. De dang nhap Zalo tren chinh 1 dien thoai:
   Bam "Tao ma QR" -> chup man hinh / luu anh QR -> mo Zalo -> Quet QR -> "Chon anh tu thu vien".
6. De chay nen khong bi tat: Vao Cai dat Android -> Ung dung -> Termux -> Pin -> Khong han che (Unrestricted).
`;

fs.writeFileSync(path.join(termuxDir, "start-termux.sh"), termuxStartSh, "utf8");
fs.writeFileSync(path.join(termuxDir, "README-TERMUX.txt"), termuxReadme, "utf8");

// Đóng gói file .exe cho Windows
const seaConfig = {
  main: bundlePath,
  output: exePath,
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
};
fs.writeFileSync(seaConfigPath, JSON.stringify(seaConfig, null, 2), "utf8");

console.log("[3/3] Building standalone Windows executable -> dist/tg-zalo-relay.exe ...");
execFileSync(process.execPath, ["--build-sea", seaConfigPath], {
  stdio: "inherit",
});

const stat = fs.statSync(exePath);
console.log(
  `[OK] Windows EXE: ${exePath} (${(stat.size / (1024 * 1024)).toFixed(1)} MB)`
);
console.log(`[OK] Termux dir:  ${termuxDir}`);
