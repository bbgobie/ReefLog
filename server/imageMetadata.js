import { crc32 } from 'node:zlib';

const XMP_HEADER = Buffer.from('http://ns.adobe.com/xap/1.0/\0', 'ascii');
const EXIF_HEADER = Buffer.from('Exif\0\0', 'ascii');
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_XMP_KEYWORD = Buffer.from('XML:com.adobe.xmp\0\0\0\0\0', 'latin1');

function escapeXml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function readU16(buf, offset, littleEndian) {
  if (offset + 2 > buf.length) return null;
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readU32(buf, offset, littleEndian) {
  if (offset + 4 > buf.length) return null;
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

function readTiffValue(tiff, type, count, valueOffsetBytes, littleEndian) {
  const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const unitSize = typeSizes[type];
  if (!unitSize || count <= 0) return null;
  const totalBytes = unitSize * count;
  let dataStart;
  if (totalBytes <= 4) {
    dataStart = valueOffsetBytes;
  } else {
    const ptr = readU32(tiff, valueOffsetBytes, littleEndian);
    if (ptr === null || ptr + totalBytes > tiff.length) return null;
    dataStart = ptr;
  }

  if (type === 2) {
    const raw = tiff.subarray(dataStart, dataStart + count).toString('utf8');
    return raw.replace(/\0+$/, '').trim();
  }
  if (type === 3) {
    return readU16(tiff, dataStart, littleEndian);
  }
  if (type === 4) {
    return readU32(tiff, dataStart, littleEndian);
  }
  if (type === 5) {
    const num = readU32(tiff, dataStart, littleEndian);
    const den = readU32(tiff, dataStart + 4, littleEndian);
    if (num === null || !den) return null;
    return num / den;
  }
  return null;
}

function parseIfd(tiff, ifdOffset, littleEndian) {
  const entries = new Map();
  const count = readU16(tiff, ifdOffset, littleEndian);
  if (count === null || count > 500) return entries;
  for (let i = 0; i < count; i += 1) {
    const entryOffset = ifdOffset + 2 + i * 12;
    if (entryOffset + 12 > tiff.length) break;
    const tag = readU16(tiff, entryOffset, littleEndian);
    const type = readU16(tiff, entryOffset + 2, littleEndian);
    const valCount = readU32(tiff, entryOffset + 4, littleEndian);
    if (tag === null || type === null || valCount === null) break;
    const val = readTiffValue(tiff, type, valCount, entryOffset + 8, littleEndian);
    if (val !== null && val !== '') {
      entries.set(tag, val);
    }
  }
  return entries;
}

function parseExifDate(dateStr, offsetStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const m = dateStr.trim().match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  if (y === '0000') return null;
  const tz =
    offsetStr && /^[+-]\d{2}:\d{2}$/.test(offsetStr.trim())
      ? offsetStr.trim()
      : '';
  const candidate = tz
    ? new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${tz}`)
    : new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
  if (Number.isNaN(candidate.getTime())) return null;
  return candidate.toISOString();
}

function formatExposure(sec) {
  if (!sec || sec <= 0) return null;
  if (sec >= 1) return `${Number(sec.toFixed(2))}s`;
  const recip = Math.round(1 / sec);
  return recip > 1 ? `1/${recip}s` : `${Number(sec.toFixed(3))}s`;
}

function parseTiffBuffer(tiff) {
  if (!tiff || tiff.length < 8) return null;
  const endian = tiff.subarray(0, 2).toString('ascii');
  if (endian !== 'II' && endian !== 'MM') return null;
  const littleEndian = endian === 'II';
  const magic = readU16(tiff, 2, littleEndian);
  if (magic !== 42) return null;
  const ifd0Offset = readU32(tiff, 4, littleEndian);
  if (ifd0Offset === null || ifd0Offset >= tiff.length) return null;

  const ifd0 = parseIfd(tiff, ifd0Offset, littleEndian);
  const exifPtr = ifd0.get(0x8769);
  const exifIfd = typeof exifPtr === 'number' && exifPtr < tiff.length
    ? parseIfd(tiff, exifPtr, littleEndian)
    : new Map();

  const make = ifd0.get(0x010f) || null;
  const model = ifd0.get(0x0110) || null;
  const lens = exifIfd.get(0xa434) || null;
  const rawDate = exifIfd.get(0x9003) || exifIfd.get(0x9004) || ifd0.get(0x0132) || null;
  const offsetTime = exifIfd.get(0x9011) || exifIfd.get(0x9010) || null;
  const taken_at_exif = parseExifDate(rawDate, offsetTime);
  const exposure = formatExposure(exifIfd.get(0x829a));
  const fNum = exifIfd.get(0x829d);
  const f_number = typeof fNum === 'number' && fNum > 0 ? `f/${Number(fNum.toFixed(1))}` : null;
  const isoVal = exifIfd.get(0x8827);
  const iso = typeof isoVal === 'number' && isoVal > 0 ? isoVal : null;
  const focalVal = exifIfd.get(0x920a);
  const focal_length = typeof focalVal === 'number' && focalVal > 0 ? `${Math.round(focalVal)}mm` : null;

  const out = {};
  if (make) out.make = make;
  if (model) out.model = model;
  if (lens) out.lens = lens;
  if (taken_at_exif) out.taken_at_exif = taken_at_exif;
  if (exposure) out.exposure = exposure;
  if (f_number) out.f_number = f_number;
  if (iso) out.iso = iso;
  if (focal_length) out.focal_length = focal_length;
  return Object.keys(out).length ? out : null;
}

export function extractExifMetadata(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  try {
    // JPEG
    if (buffer[0] === 0xff && buffer[1] === 0xd8) {
      let pos = 2;
      while (pos + 4 <= buffer.length) {
        if (buffer[pos] !== 0xff) break;
        const marker = buffer[pos + 1];
        if (marker === 0xda || marker === 0xd9) break;
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
          pos += 2;
          continue;
        }
        const segLen = buffer.readUInt16BE(pos + 2);
        if (segLen < 2 || pos + 2 + segLen > buffer.length) break;
        if (marker === 0xe1 && buffer.subarray(pos + 4, pos + 10).equals(EXIF_HEADER)) {
          return parseTiffBuffer(buffer.subarray(pos + 10, pos + 2 + segLen));
        }
        pos += 2 + segLen;
      }
      return null;
    }

    // PNG eXIf chunk
    if (buffer.subarray(0, 8).equals(PNG_SIG)) {
      let pos = 8;
      while (pos + 12 <= buffer.length) {
        const chunkLen = buffer.readUInt32BE(pos);
        const type = buffer.subarray(pos + 4, pos + 8).toString('ascii');
        if (pos + 12 + chunkLen > buffer.length) break;
        if (type === 'eXIf') {
          return parseTiffBuffer(buffer.subarray(pos + 8, pos + 8 + chunkLen));
        }
        if (type === 'IEND') break;
        pos += 12 + chunkLen;
      }
      return null;
    }

    // WebP EXIF chunk
    if (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      let pos = 12;
      while (pos + 8 <= buffer.length) {
        const fourcc = buffer.subarray(pos, pos + 4).toString('ascii');
        const chunkLen = buffer.readUInt32LE(pos + 4);
        const dataStart = pos + 8;
        if (dataStart + chunkLen > buffer.length) break;
        if (fourcc === 'EXIF') {
          const payload = buffer.subarray(dataStart, dataStart + chunkLen);
          const tiff = payload.subarray(0, 6).equals(EXIF_HEADER) ? payload.subarray(6) : payload;
          return parseTiffBuffer(tiff);
        }
        pos = dataStart + chunkLen + (chunkLen % 2);
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function buildXmpXml(meta = {}) {
  const scopeLabel = meta.scope === 'livestock' ? 'Livestock' : 'Full Tank Shot';
  const titleParts = [];
  if (meta.livestock_name) titleParts.push(meta.livestock_name);
  else titleParts.push(scopeLabel);
  if (meta.title) titleParts.push(meta.title);
  const fullTitle = titleParts.join(' — ');

  const descParts = [];
  if (meta.notes) descParts.push(meta.notes);
  if (meta.tank_name) descParts.push(`Tank: ${meta.tank_name}`);
  if (meta.livestock_name) {
    const sp = meta.livestock_species ? ` (${meta.livestock_species})` : '';
    descParts.push(`Livestock: ${meta.livestock_name}${sp}`);
  }
  if (meta.livestock_category) descParts.push(`Category: ${meta.livestock_category}`);
  if (meta.livestock_placement) descParts.push(`Placement: ${meta.livestock_placement}`);
  const description = descParts.join(' | ');

  const keywords = Array.from(
    new Set(
      [
        'ReefLog',
        meta.tank_name,
        scopeLabel,
        meta.livestock_name,
        meta.livestock_species,
        meta.livestock_category,
        meta.livestock_placement,
        meta.title,
      ]
        .filter(Boolean)
        .map((s) => String(s).trim())
        .filter(Boolean)
    )
  );

  const takenAt = meta.taken_at ? escapeXml(meta.taken_at) : '';
  const bagItems = keywords.map((kw) => `<rdf:li>${escapeXml(kw)}</rdf:li>`).join('');

  return (
    `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>` +
    `<x:xmpmeta xmlns:x="adobe:ns:meta/">` +
    `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
    `<rdf:Description rdf:about=""` +
    ` xmlns:dc="http://purl.org/dc/elements/1.1/"` +
    ` xmlns:xmp="http://ns.adobe.com/xap/1.0/"` +
    ` xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"` +
    ` xmlns:reeflog="https://reeflog.local/ns/1.0/">` +
    `<xmp:CreatorTool>ReefLog</xmp:CreatorTool>` +
    (takenAt ? `<xmp:CreateDate>${takenAt}</xmp:CreateDate><photoshop:DateCreated>${takenAt}</photoshop:DateCreated>` : '') +
    `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(fullTitle)}</rdf:li></rdf:Alt></dc:title>` +
    (description
      ? `<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(description)}</rdf:li></rdf:Alt></dc:description>`
      : '') +
    `<dc:subject><rdf:Bag>${bagItems}</rdf:Bag></dc:subject>` +
    `<reeflog:scope>${escapeXml(meta.scope || 'tank')}</reeflog:scope>` +
    (meta.tank_name ? `<reeflog:tankName>${escapeXml(meta.tank_name)}</reeflog:tankName>` : '') +
    (meta.livestock_id ? `<reeflog:livestockId>${escapeXml(meta.livestock_id)}</reeflog:livestockId>` : '') +
    (meta.livestock_name ? `<reeflog:livestockName>${escapeXml(meta.livestock_name)}</reeflog:livestockName>` : '') +
    (meta.livestock_species ? `<reeflog:species>${escapeXml(meta.livestock_species)}</reeflog:species>` : '') +
    (meta.livestock_category ? `<reeflog:category>${escapeXml(meta.livestock_category)}</reeflog:category>` : '') +
    (meta.livestock_placement ? `<reeflog:placement>${escapeXml(meta.livestock_placement)}</reeflog:placement>` : '') +
    `</rdf:Description>` +
    `</rdf:RDF>` +
    `</x:xmpmeta>` +
    `<?xpacket end="w"?>`
  );
}

function makePngChunk(typeStr, dataBuf) {
  const typeBuf = Buffer.from(typeStr, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(dataBuf.length, 0);
  const crcInput = Buffer.concat([typeBuf, dataBuf]);
  const crcVal = crc32(crcInput) >>> 0;
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function embedXmpIntoJpeg(buffer, xmpBuf) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return buffer;
  const app1Payload = Buffer.concat([XMP_HEADER, xmpBuf]);
  if (app1Payload.length + 2 > 0xffff) return buffer;

  const app1Header = Buffer.alloc(4);
  app1Header[0] = 0xff;
  app1Header[1] = 0xe1;
  app1Header.writeUInt16BE(app1Payload.length + 2, 2);
  const xmpSegment = Buffer.concat([app1Header, app1Payload]);

  const segments = [buffer.subarray(0, 2)];
  let pos = 2;
  let inserted = false;

  while (pos < buffer.length) {
    if (buffer[pos] !== 0xff) {
      if (!inserted) {
        segments.push(xmpSegment);
        inserted = true;
      }
      segments.push(buffer.subarray(pos));
      break;
    }
    if (pos + 1 >= buffer.length) {
      segments.push(buffer.subarray(pos));
      break;
    }
    const marker = buffer[pos + 1];
    // SOS: everything from here to end is scan data
    if (marker === 0xda) {
      if (!inserted) {
        segments.push(xmpSegment);
        inserted = true;
      }
      segments.push(buffer.subarray(pos));
      break;
    }
    // Standalone markers (RSTn, SOI, EOI, 0x00)
    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      segments.push(buffer.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    if (pos + 4 > buffer.length) {
      segments.push(buffer.subarray(pos));
      break;
    }
    const segLen = buffer.readUInt16BE(pos + 2);
    const totalSegLen = 2 + segLen;
    if (segLen < 2 || pos + totalSegLen > buffer.length) {
      return buffer;
    }
    const seg = buffer.subarray(pos, pos + totalSegLen);
    const isExistingXmp =
      marker === 0xe1 &&
      seg.length >= 4 + XMP_HEADER.length &&
      seg.subarray(4, 4 + XMP_HEADER.length).equals(XMP_HEADER);

    if (!isExistingXmp) {
      segments.push(seg);
      // Insert right after APP0 or EXIF APP1 so standard readers see EXIF first then XMP
      const isApp0OrExif =
        marker === 0xe0 ||
        (marker === 0xe1 && seg.length >= 10 && seg.subarray(4, 10).equals(EXIF_HEADER));
      if (!inserted && !isApp0OrExif) {
        // Put XMP before this segment (right after SOI/APP0/EXIF)
        segments.pop();
        segments.push(xmpSegment);
        segments.push(seg);
        inserted = true;
      }
    }
    pos += totalSegLen;
  }

  if (!inserted) {
    segments.splice(1, 0, xmpSegment);
  }
  return Buffer.concat(segments);
}

function embedXmpIntoPng(buffer, xmpBuf) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIG)) return buffer;
  const itxtChunk = makePngChunk('iTXt', Buffer.concat([PNG_XMP_KEYWORD, xmpBuf]));

  const chunks = [PNG_SIG];
  let pos = 8;
  let inserted = false;

  while (pos + 12 <= buffer.length) {
    const chunkLen = buffer.readUInt32BE(pos);
    const totalLen = 12 + chunkLen;
    if (pos + totalLen > buffer.length) return buffer;
    const type = buffer.subarray(pos + 4, pos + 8).toString('ascii');
    const chunkBuf = buffer.subarray(pos, pos + totalLen);

    const isExistingXmp =
      type === 'iTXt' &&
      chunkLen >= 18 &&
      buffer.subarray(pos + 8, pos + 26).toString('latin1') === 'XML:com.adobe.xmp\0';

    if (!isExistingXmp) {
      chunks.push(chunkBuf);
      if (type === 'IHDR' && !inserted) {
        chunks.push(itxtChunk);
        inserted = true;
      }
    }
    pos += totalLen;
    if (type === 'IEND') break;
  }

  if (!inserted) return buffer;
  return Buffer.concat(chunks);
}

function embedXmpIntoWebp(buffer, xmpBuf) {
  if (
    buffer.length < 20 ||
    buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return buffer;
  }

  const firstFourcc = buffer.subarray(12, 16).toString('ascii');
  if (firstFourcc !== 'VP8X') {
    // Only inject XMP directly into extended VP8X WebP containers to keep simple VP8/VP8L untouched
    return buffer;
  }

  const chunks = [];
  let pos = 12;
  while (pos + 8 <= buffer.length) {
    const fourcc = buffer.subarray(pos, pos + 4).toString('ascii');
    const chunkLen = buffer.readUInt32LE(pos + 4);
    const paddedLen = chunkLen + (chunkLen % 2);
    if (pos + 8 + paddedLen > buffer.length) return buffer;

    if (fourcc !== 'XMP ') {
      const chunkSlice = Buffer.from(buffer.subarray(pos, pos + 8 + paddedLen));
      if (fourcc === 'VP8X' && chunkSlice.length >= 12) {
        chunkSlice[8] |= 0x04; // Set XMP metadata flag
      }
      chunks.push(chunkSlice);
    }
    pos += 8 + paddedLen;
  }

  const xmpHeader = Buffer.alloc(8);
  xmpHeader.write('XMP ', 0, 'ascii');
  xmpHeader.writeUInt32LE(xmpBuf.length, 4);
  const padByte = xmpBuf.length % 2 === 1 ? Buffer.from([0x00]) : Buffer.alloc(0);
  chunks.push(xmpHeader, xmpBuf, padByte);

  const payload = Buffer.concat(chunks);
  const riffHeader = Buffer.alloc(12);
  riffHeader.write('RIFF', 0, 'ascii');
  riffHeader.writeUInt32LE(4 + payload.length, 4);
  riffHeader.write('WEBP', 8, 'ascii');
  return Buffer.concat([riffHeader, payload]);
}

export function embedXmpMetadata(buffer, mimeType, meta) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return buffer;
  const xmpBuf = Buffer.from(buildXmpXml(meta), 'utf8');
  const normMime = String(mimeType || '').split(';')[0].trim().toLowerCase();

  try {
    if (normMime === 'image/jpeg' || normMime === 'image/jpg' || (buffer[0] === 0xff && buffer[1] === 0xd8)) {
      return embedXmpIntoJpeg(buffer, xmpBuf);
    }
    if (normMime === 'image/png' || buffer.subarray(0, 8).equals(PNG_SIG)) {
      return embedXmpIntoPng(buffer, xmpBuf);
    }
    if (
      normMime === 'image/webp' ||
      (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP')
    ) {
      return embedXmpIntoWebp(buffer, xmpBuf);
    }
  } catch {
    return buffer;
  }
  return buffer;
}
