/**
 * Đọc kích thước (width, height, size) của ảnh PNG/GIF/WEBP/JPEG bằng JS thuần
 * để cung cấp cho zca-js imageMetadataGetter mà không cần native addon.
 */
const fs = require("fs");

/**
 * Phân tích header byte của buffer ảnh để trích xuất chiều rộng và chiều cao.
 */
function getImageDimensions(buf) {
  if (!buf || buf.length < 16) return null;

  // Kiểm tra định dạng PNG (IHDR nằm tại byte 16..23)
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf.length >= 24
  ) {
    return {
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }

  // Kiểm tra định dạng GIF (width/height little-endian tại byte 6..9)
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf.length >= 10
  ) {
    return {
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8),
    };
  }

  // Kiểm tra định dạng WEBP (hỗ trợ VP8, VP8L và VP8X)
  if (
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP" &&
    buf.length >= 30
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8 " && buf.length >= 30) {
      return {
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
    if (chunk === "VP8X" && buf.length >= 30) {
      return {
        width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
        height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
      };
    }
  }

  // Quét các marker SOF của định dạng JPEG để lấy kích thước ảnh
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0x01) continue;
      if (marker === 0xd9 || marker === 0xda) break;
      if (offset + 2 > buf.length) break;
      const len = buf.readUInt16BE(offset);
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (offset + 7 <= buf.length) {
          return {
            height: buf.readUInt16BE(offset + 3),
            width: buf.readUInt16BE(offset + 5),
          };
        }
      }
      offset += len;
    }
  }

  return null;
}

/**
 * Callback trả về metadata { width, height, size } cho tệp ảnh dùng bởi zca-js.
 */
async function imageMetadataGetter(filePath) {
  try {
    const stat = fs.statSync(filePath);
    const fd = fs.openSync(filePath, "r");
    const header = Buffer.alloc(Math.min(stat.size, 65536));
    fs.readSync(fd, header, 0, header.length, 0);
    fs.closeSync(fd);
    const dims = getImageDimensions(header);
    if (!dims) return null;
    return {
      width: dims.width,
      height: dims.height,
      size: stat.size,
    };
  } catch {
    return null;
  }
}

module.exports = { imageMetadataGetter };
