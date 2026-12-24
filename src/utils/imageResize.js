function canvasToPreferredBlob(canvas, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob && webpBlob.type === 'image/webp') {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob(
          (jpegBlob) => resolve(jpegBlob || webpBlob || null),
          'image/jpeg',
          quality
        );
      },
      'image/webp',
      quality
    );
  });
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image in browser'));
    };
    img.src = url;
  });
}

async function renderScaledVariant(source, srcWidth, srcHeight, maxDimension, quality) {
  const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
  const targetW = Math.max(1, Math.round(srcWidth * scale));
  const targetH = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);

  return canvasToPreferredBlob(canvas, quality);
}

/**
 * Generates reasonable thumbnail (max 400px) and large display (max 1600px) variants
 * while keeping the untouched original File for upload.
 */
export async function preparePhotoUpload(file) {
  try {
    const decoded = await decodeImageSource(file);
    try {
      const [thumb, large] = await Promise.all([
        renderScaledVariant(decoded.source, decoded.width, decoded.height, 400, 0.82),
        renderScaledVariant(decoded.source, decoded.width, decoded.height, 1600, 0.88),
      ]);
      return {
        original: file,
        large,
        thumb,
        width: decoded.width,
        height: decoded.height,
      };
    } finally {
      decoded.cleanup();
    }
  } catch {
    // Graceful fallback: upload original untouched if browser cannot decode (e.g., HEIC in Chrome)
    return {
      original: file,
      large: null,
      thumb: null,
      width: null,
      height: null,
    };
  }
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDayOffset(firstIso, currentIso) {
  if (!firstIso || !currentIso) return '';
  const diffDays = Math.round(
    (new Date(currentIso).getTime() - new Date(firstIso).getTime()) / 86400_000
  );
  if (diffDays <= 0) return 'Day 0';
  return `Day ${diffDays}`;
}

/**
 * Reads JPEG EXIF DateTimeOriginal (0x9003) from the first 128 KB of a selected file
 * so older tank/coral photos automatically prefill with their original capture date.
 */
export async function readExifCaptureDate(file) {
  if (!file || typeof file.slice !== 'function') return null;
  try {
    const ab = await file.slice(0, 131072).arrayBuffer();
    const view = new DataView(ab);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return null;

    let pos = 2;
    while (pos + 4 <= view.byteLength) {
      if (view.getUint8(pos) !== 0xff) break;
      const marker = view.getUint8(pos + 1);
      if (marker === 0xda || marker === 0xd9) break;
      const segLen = view.getUint16(pos + 2, false);
      if (segLen < 2 || pos + 2 + segLen > view.byteLength) break;

      if (
        marker === 0xe1 &&
        pos + 10 <= view.byteLength &&
        view.getUint32(pos + 4, false) === 0x45786966 &&
        view.getUint16(pos + 8, false) === 0x0000
      ) {
        const tiffStart = pos + 10;
        const endian = view.getUint16(tiffStart, false);
        const le = endian === 0x4949;
        if (endian !== 0x4949 && endian !== 0x4d4d) return null;
        if (view.getUint16(tiffStart + 2, le) !== 42) return null;
        const ifd0 = view.getUint32(tiffStart + 4, le);

        const readAscii = (valOffset, count) => {
          const start = count <= 4 ? valOffset : tiffStart + view.getUint32(valOffset, le);
          if (start + count > view.byteLength) return '';
          let s = '';
          for (let i = 0; i < count; i += 1) {
            const ch = view.getUint8(start + i);
            if (ch === 0) break;
            s += String.fromCharCode(ch);
          }
          return s.trim();
        };

        const scanIfd = (ifdRelOffset) => {
          const abs = tiffStart + ifdRelOffset;
          if (abs + 2 > view.byteLength) return {};
          const count = view.getUint16(abs, le);
          const map = {};
          for (let i = 0; i < count && i < 300; i += 1) {
            const entry = abs + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = view.getUint16(entry, le);
            const type = view.getUint16(entry + 2, le);
            const cnt = view.getUint32(entry + 4, le);
            if (tag === 0x8769 && type === 4) {
              map.exifPtr = view.getUint32(entry + 8, le);
            } else if ((tag === 0x9003 || tag === 0x9004 || tag === 0x0132 || tag === 0x9011) && type === 2) {
              map[tag] = readAscii(entry + 8, cnt);
            }
          }
          return map;
        };

        const ifd0Map = scanIfd(ifd0);
        const exifMap = ifd0Map.exifPtr ? scanIfd(ifd0Map.exifPtr) : {};
        const rawDate = exifMap[0x9003] || exifMap[0x9004] || ifd0Map[0x0132];
        const m = rawDate?.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
        if (!m || m[1] === '0000') return null;
        const offsetStr = exifMap[0x9011];
        const dt =
          offsetStr && /^[+-]\d{2}:\d{2}$/.test(offsetStr)
            ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${offsetStr}`)
            : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
        return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
      }
      pos += 2 + segLen;
    }
  } catch {
    return null;
  }
  return null;
}
