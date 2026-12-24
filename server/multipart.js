const DEFAULT_MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

function extractBoundary(contentType) {
  if (!contentType || !contentType.toLowerCase().includes('multipart/form-data')) {
    return null;
  }
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  return match ? (match[1] || match[2]) : null;
}

function parseHeaders(headerText) {
  const headers = {};
  for (const line of headerText.split('\r\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    headers[key] = val;
  }
  return headers;
}

function parseContentDisposition(value) {
  if (!value) return {};
  const nameMatch = value.match(/\bname="([^"]*)"/i);
  const filenameMatch = value.match(/\bfilename="([^"]*)"/i);
  const filenameStarMatch = value.match(/\bfilename\*=(?:UTF-8''|utf-8'')([^;\s]+)/i);
  let filename = filenameMatch ? filenameMatch[1] : undefined;
  if (!filename && filenameStarMatch) {
    try {
      filename = decodeURIComponent(filenameStarMatch[1]);
    } catch {
      filename = filenameStarMatch[1];
    }
  }
  return {
    name: nameMatch ? nameMatch[1] : undefined,
    filename,
  };
}

export async function parseMultipartRequest(req, { maxBytes } = {}) {
  const limit = maxBytes || Number(process.env.REEFLOG_MAX_UPLOAD_MB || 50) * 1024 * 1024 || DEFAULT_MAX_UPLOAD_BYTES;
  const boundary = extractBoundary(req.headers['content-type']);
  if (!boundary) {
    const err = new Error('Expected multipart/form-data request');
    err.status = 400;
    throw err;
  }

  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > limit) {
    const err = new Error(`Upload exceeds maximum size of ${Math.round(limit / (1024 * 1024))} MB`);
    err.status = 413;
    throw err;
  }

  const body = await new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > limit) {
        settled = true;
        const err = new Error(`Upload exceeds maximum size of ${Math.round(limit / (1024 * 1024))} MB`);
        err.status = 413;
        req.resume();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks));
      }
    });

    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });

  const boundaryBuf = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');
  const fields = {};
  const files = {};

  let pos = body.indexOf(boundaryBuf);
  if (pos === -1) {
    const err = new Error('Malformed multipart payload: boundary not found');
    err.status = 400;
    throw err;
  }

  while (pos !== -1) {
    const afterBoundary = pos + boundaryBuf.length;
    // Check for closing boundary `--`
    if (body[afterBoundary] === 0x2d && body[afterBoundary + 1] === 0x2d) {
      break;
    }
    // Skip `\r\n` right after boundary
    let partStart = afterBoundary;
    if (body[partStart] === 0x0d && body[partStart + 1] === 0x0a) {
      partStart += 2;
    } else if (body[partStart] === 0x0a) {
      partStart += 1;
    }

    const nextBoundary = body.indexOf(boundaryBuf, partStart);
    if (nextBoundary === -1) break;

    const headerEnd = body.indexOf(headerSep, partStart);
    if (headerEnd !== -1 && headerEnd < nextBoundary) {
      const headerText = body.subarray(partStart, headerEnd).toString('utf8');
      const headers = parseHeaders(headerText);
      const disp = parseContentDisposition(headers['content-disposition']);

      let contentEnd = nextBoundary;
      if (body[contentEnd - 2] === 0x0d && body[contentEnd - 1] === 0x0a) {
        contentEnd -= 2;
      } else if (body[contentEnd - 1] === 0x0a) {
        contentEnd -= 1;
      }
      const partData = body.subarray(headerEnd + headerSep.length, contentEnd);

      if (disp.name) {
        if (disp.filename !== undefined) {
          const entry = {
            filename: disp.filename,
            mimeType: headers['content-type'] || 'application/octet-stream',
            buffer: partData,
          };
          if (!files[disp.name]) {
            files[disp.name] = entry;
          } else if (Array.isArray(files[disp.name])) {
            files[disp.name].push(entry);
          } else {
            files[disp.name] = [files[disp.name], entry];
          }
        } else {
          fields[disp.name] = partData.toString('utf8');
        }
      }
    }

    pos = nextBoundary;
  }

  return { fields, files };
}
