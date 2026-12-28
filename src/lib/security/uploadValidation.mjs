/**
 * Shared Upload Validation & EXIF Stripping (2026-12-12, security wave 3).
 *
 * Never trusts client-supplied Content-Type or filename extension alone:
 *   - verifies binary magic-byte signatures (JPEG, PNG, WEBP, GIF, PDF, MP4,
 *     MOV/QuickTime, HEIC/HEIF, WebM/MKV, AVI, 3GP);
 *   - explicitly rejects SVG, HTML, XHTML, XML, JS, and active-markup payloads
 *     even when disguised under an image Content-Type or filename;
 *   - enforces strict byte-size caps;
 *   - strips EXIF/GPS/camera metadata from raster images via sharp when available.
 */

export const DANGEROUS_EXTENSIONS = Object.freeze(new Set([
    'svg', 'svgz', 'html', 'htm', 'xhtml', 'xht', 'shtml',
    'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx',
    'xml', 'xsl', 'xslt', 'xsd', 'dtd',
    'swf', 'php', 'phtml', 'phar', 'asp', 'aspx', 'jsp', 'jspx',
    'sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1', 'vbs', 'hta',
    'exe', 'dll', 'msi', 'com', 'scr', 'jar', 'wasm',
]));

const DANGEROUS_MIME_RE = /(?:^|\/)(?:svg(?:\+xml)?|html|xhtml(?:\+xml)?|xml|javascript|ecmascript|x-javascript|x-shockwave-flash|x-sh|x-msdownload|x-dosexec|x-httpd-php)(?:$|;)/i;

export const CANONICAL_EXT_FOR_MIME = Object.freeze({
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'application/pdf': 'pdf',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/x-m4v': 'm4v',
    'video/3gpp': '3gp',
    'video/3gpp2': '3g2',
    'video/webm': 'webm',
    'video/x-matroska': 'mkv',
    'video/x-msvideo': 'avi',
    'video/hevc': 'mp4',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'audio/x-m4a': 'm4a',
    'audio/aac': 'aac',
    'text/csv': 'csv',
    'text/plain': 'txt',
});

const EXT_TO_KNOWN_MIME = Object.freeze({
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
    pdf: 'application/pdf',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    m4v: 'video/x-m4v',
    '3gp': 'video/3gpp',
    '3g2': 'video/3gpp2',
    webm: 'video/webm',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    hevc: 'video/hevc',
    ogg: 'audio/ogg',
    mp3: 'audio/mpeg',
    m4a: 'audio/x-m4a',
    aac: 'audio/aac',
    wav: 'audio/wav',
    csv: 'text/csv',
    txt: 'text/plain',
});

const ACTIVE_MARKUP_RE = /(?:<\s*!doctype\s+html\b|<\s*html\b|<\s*svg\b|<\s*script\b|<\s*\?xml\b|<\s*iframe\b|<\s*object\b|<\s*embed\b|xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']|\bjavascript\s*:|\bon(?:error|load|click|mouseover)\s*=)/i;

const EXIF_STRIPPABLE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

export function normalizeMime(raw) {
    const base = String(raw || '').split(';')[0].trim().toLowerCase();
    if (base === 'image/jpg' || base === 'image/pjpeg') return 'image/jpeg';
    return base;
}

export function extractExtension(fileName) {
    const raw = String(fileName || '').trim();
    if (!raw) return '';
    const base = raw.split(/[\\/]/).pop() || '';
    const idx = base.lastIndexOf('.');
    if (idx <= 0 || idx === base.length - 1) return '';
    return base.slice(idx + 1).toLowerCase();
}

export function isDangerousFileName(fileName) {
    const raw = String(fileName || '').trim();
    if (!raw) return false;
    if (raw.includes('\0') || raw.includes('..') || raw.includes('/') || raw.includes('\\')) return true;
    const ext = extractExtension(raw);
    if (ext && DANGEROUS_EXTENSIONS.has(ext)) return true;
    return false;
}

export function isDangerousMime(mime) {
    const clean = normalizeMime(mime);
    if (!clean) return false;
    return DANGEROUS_MIME_RE.test(clean);
}

/**
 * Inspect leading bytes for SVG, HTML, XML, or JS payloads disguised as media.
 */
export function looksLikeActiveScriptOrMarkup(input) {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    if (!buf.length) return false;
    // Strip UTF-8 BOM and inspect first 4096 bytes as latin1/utf8 text.
    let offset = 0;
    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) offset = 3;
    const head = buf.subarray(offset, Math.min(buf.length, offset + 4096)).toString('utf8');
    const trimmed = head.trimStart();
    if (/^(?:<\s*(?:svg|html|!doctype|script|\?xml|iframe|body|head)\b|(?:function|const|let|var|import|export)\s+)/i.test(trimmed)) {
        return true;
    }
    return ACTIVE_MARKUP_RE.test(head);
}

/**
 * Detect canonical MIME type strictly from binary magic bytes.
 * Returns null if bytes do not match a known allowed binary format.
 */
export function detectMagicMime(input) {
    const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
    if (buf.length < 4) return null;

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf.length >= 8
        && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
        && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) {
        return 'image/png';
    }
    // GIF: GIF87a / GIF89a
    if (
        buf.length >= 6
        && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38
        && (buf[4] === 0x37 || buf[4] === 0x39) && buf[5] === 0x61
    ) {
        return 'image/gif';
    }
    // RIFF container: WEBP or AVI
    if (
        buf.length >= 12
        && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
    ) {
        const fourcc = buf.subarray(8, 12).toString('ascii');
        if (fourcc === 'WEBP') return 'image/webp';
        if (fourcc === 'AVI ') return 'video/x-msvideo';
    }
    // PDF: %PDF-
    if (
        buf.length >= 5
        && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d
    ) {
        return 'application/pdf';
    }
    // EBML container: WebM / Matroska (1A 45 DF A3)
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
        const probe = buf.subarray(0, Math.min(buf.length, 64)).toString('latin1').toLowerCase();
        if (probe.includes('matroska')) return 'video/x-matroska';
        return 'video/webm';
    }
    // ISO Base Media File Format: ftyp at offset 4 (MP4, MOV, M4V, HEIC, HEIF, 3GP)
    if (
        buf.length >= 12
        && buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70
    ) {
        const major = buf.subarray(8, 12).toString('ascii');
        const lower = major.toLowerCase();
        if (lower === 'heic' || lower === 'heix' || lower === 'hevc' || lower === 'hevx') return 'image/heic';
        if (lower === 'mif1' || lower === 'msf1' || lower === 'heif') return 'image/heif';
        if (lower === 'qt  ') return 'video/quicktime';
        if (lower.startsWith('3g2')) return 'video/3gpp2';
        if (lower.startsWith('3gp')) return 'video/3gpp';
        if (major === 'M4V ' || lower === 'm4v ') return 'video/x-m4v';
        return 'video/mp4';
    }

    return null;
}

const ISO_BMFF_VIDEO_FAMILY = new Set([
    'video/mp4', 'video/quicktime', 'video/x-m4v', 'video/3gpp', 'video/3gpp2', 'video/hevc',
]);
const EBML_VIDEO_FAMILY = new Set(['video/webm', 'video/x-matroska']);
const HEIF_FAMILY = new Set(['image/heic', 'image/heif']);

function mimesCompatible(detected, declared) {
    if (!declared || declared === 'application/octet-stream') return true;
    if (detected === declared) return true;
    if (ISO_BMFF_VIDEO_FAMILY.has(detected) && ISO_BMFF_VIDEO_FAMILY.has(declared)) return true;
    if (EBML_VIDEO_FAMILY.has(detected) && EBML_VIDEO_FAMILY.has(declared)) return true;
    if (HEIF_FAMILY.has(detected) && HEIF_FAMILY.has(declared)) return true;
    return false;
}

/**
 * Validate a raw upload buffer using magic-byte verification, active-payload
 * rejection, extension safety, MIME allowlist, and byte-size cap.
 */
export function validateUploadBuffer(
    input,
    { declaredMime = '', fileName = '', allowedMimes = [], maxBytes = 10 * 1024 * 1024 } = {}
) {
    const buf = Buffer.isBuffer(input) ? input : (input instanceof Uint8Array ? Buffer.from(input) : null);
    if (!buf || buf.length === 0) {
        return { ok: false, status: 400, code: 'EMPTY_FILE', error: 'File is empty' };
    }
    if (!Number.isFinite(maxBytes) || maxBytes <= 0 || buf.length > maxBytes) {
        return {
            ok: false,
            status: 413,
            code: 'FILE_TOO_LARGE',
            error: `File too large (max ${Math.round(maxBytes / (1024 * 1024))}MB)`,
        };
    }

    const cleanDeclared = normalizeMime(declaredMime);
    if (isDangerousMime(cleanDeclared)) {
        return { ok: false, status: 400, code: 'DISALLOWED_MIME', error: 'Active script or markup uploads are not allowed' };
    }
    if (fileName && isDangerousFileName(fileName)) {
        return { ok: false, status: 400, code: 'DISALLOWED_FILENAME', error: 'File name or extension is not allowed' };
    }

    // Explicitly inspect for SVG/HTML/JS before trusting any signature.
    if (looksLikeActiveScriptOrMarkup(buf)) {
        return { ok: false, status: 400, code: 'ACTIVE_PAYLOAD_REJECTED', error: 'SVG, HTML, and script payloads are not allowed' };
    }

    const detected = detectMagicMime(buf);
    if (!detected) {
        return { ok: false, status: 400, code: 'INVALID_MAGIC_BYTES', error: 'File contents do not match a supported media signature' };
    }

    const allowedSet = new Set(allowedMimes.map(normalizeMime));
    if (allowedSet.size > 0 && !allowedSet.has(detected)) {
        return { ok: false, status: 400, code: 'DISALLOWED_TYPE', error: `File type not allowed: ${detected}` };
    }

    if (cleanDeclared && !mimesCompatible(detected, cleanDeclared)) {
        return {
            ok: false,
            status: 400,
            code: 'MIME_SIGNATURE_MISMATCH',
            error: 'File contents do not match declared Content-Type',
        };
    }

    return {
        ok: true,
        mime: detected,
        ext: CANONICAL_EXT_FOR_MIME[detected] || 'bin',
        byteLength: buf.length,
    };
}

/**
 * Validate upload metadata for signed-URL routes (where bytes upload directly
 * to object storage and never traverse the Node handler).
 */
export function validateUploadMetadata({
    fileName = '',
    fileSize = 0,
    mimeType = '',
    allowedMimes = [],
    maxBytes = 10 * 1024 * 1024,
} = {}) {
    if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 255) {
        return { ok: false, status: 400, code: 'INVALID_FILENAME', error: 'Invalid fileName' };
    }
    if (isDangerousFileName(fileName)) {
        return { ok: false, status: 400, code: 'DISALLOWED_FILENAME', error: 'File extension is not allowed' };
    }

    const sizeNum = Number(fileSize);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
        return { ok: false, status: 400, code: 'INVALID_SIZE', error: 'File size must be a positive number' };
    }
    if (sizeNum > maxBytes) {
        return {
            ok: false,
            status: 400,
            code: 'FILE_TOO_LARGE',
            error: `File too large (max ${Math.round(maxBytes / (1024 * 1024))}MB)`,
        };
    }

    const cleanMime = normalizeMime(mimeType);
    if (!cleanMime || isDangerousMime(cleanMime)) {
        return { ok: false, status: 400, code: 'DISALLOWED_MIME', error: `File type not allowed: ${cleanMime || 'unknown'}` };
    }

    const allowedSet = new Set(allowedMimes.map(normalizeMime));
    if (allowedSet.size > 0 && !allowedSet.has(cleanMime)) {
        return { ok: false, status: 400, code: 'DISALLOWED_MIME', error: `File type not allowed: ${cleanMime}` };
    }

    const ext = extractExtension(fileName);
    const extMime = ext ? EXT_TO_KNOWN_MIME[ext] : null;
    if (extMime && !mimesCompatible(extMime, cleanMime)) {
        return {
            ok: false,
            status: 400,
            code: 'EXTENSION_MIME_MISMATCH',
            error: 'File extension does not match declared file type',
        };
    }

    return {
        ok: true,
        mime: cleanMime,
        ext: ext || CANONICAL_EXT_FOR_MIME[cleanMime] || 'bin',
        size: sizeNum,
    };
}

const NOT_BASE64_RE = /[^A-Za-z0-9+/=\s]/;

/**
 * Validate a base64 or data-URI image payload (rejects SVG, HTML, JS, URLs,
 * oversized blobs, and spoofed Content-Type headers).
 */
export function validateBase64Image(
    rawInput,
    { allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], maxBytes = 10 * 1024 * 1024 } = {}
) {
    if (typeof rawInput !== 'string' || !rawInput.trim()) {
        return { ok: false, status: 400, code: 'INVALID_IMAGE', error: 'Image payload is required' };
    }
    const trimmed = rawInput.trim();
    if (/^(?:https?:|file:|javascript:|vbscript:)/i.test(trimmed)) {
        return { ok: false, status: 400, code: 'INVALID_IMAGE_SCHEME', error: 'Image must be a base64-encoded raster image' };
    }

    let declaredMime = '';
    let b64 = trimmed;
    if (trimmed.startsWith('data:')) {
        // Only the header is matched. One expression over the whole picture keeps a
        // step per character and ran out of stack on a few megabytes.
        const match = /^data:([^;,]+);base64,/i.exec(trimmed.slice(0, 200));
        b64 = match ? trimmed.slice(match[0].length) : '';
        if (!b64 || NOT_BASE64_RE.test(b64)) {
            return { ok: false, status: 400, code: 'INVALID_DATA_URI', error: 'Invalid base64 image data URI' };
        }
        declaredMime = normalizeMime(match[1]);
        b64 = b64.replace(/\s+/g, '');
        if (isDangerousMime(declaredMime)) {
            return { ok: false, status: 400, code: 'DISALLOWED_MIME', error: 'SVG, HTML, and script payloads are not allowed' };
        }
    } else if (NOT_BASE64_RE.test(trimmed)) {
        return { ok: false, status: 400, code: 'INVALID_BASE64', error: 'Invalid base64 image encoding' };
    } else {
        b64 = trimmed.replace(/\s+/g, '');
    }

    // Reject oversized base64 strings BEFORE allocating decoded buffer.
    const maxB64Chars = Math.ceil((maxBytes * 4) / 3) + 16;
    if (b64.length > maxB64Chars) {
        return {
            ok: false,
            status: 413,
            code: 'FILE_TOO_LARGE',
            error: `Image too large (max ${Math.round(maxBytes / (1024 * 1024))}MB)`,
        };
    }

    const buffer = Buffer.from(b64, 'base64');
    const checked = validateUploadBuffer(buffer, { declaredMime, allowedMimes, maxBytes });
    if (!checked.ok) return checked;

    return {
        ...checked,
        buffer,
        dataUri: `data:${checked.mime};base64,${buffer.toString('base64')}`,
    };
}

let _sharpLoader = null;
async function loadSharp() {
    if (_sharpLoader === undefined) return null;
    if (!_sharpLoader) {
        _sharpLoader = import('sharp')
            .then((mod) => mod?.default || mod)
            .catch(() => null);
    }
    return _sharpLoader;
}

/**
 * Strip EXIF/GPS/camera metadata from raster images (JPEG, PNG, WebP) while
 * applying EXIF orientation so rotated phone photos remain upright.
 * GIF animations and non-raster uploads are returned untouched.
 */
export async function stripImageExif(buffer, mime, { sharpImpl = null } = {}) {
    const cleanMime = normalizeMime(mime);
    const isHeif = HEIF_FAMILY.has(cleanMime);
    if (!Buffer.isBuffer(buffer) || !EXIF_STRIPPABLE_MIMES.has(cleanMime)) {
        return { buffer, stripped: false };
    }
    const sharpFn = sharpImpl || (await loadSharp());
    if (typeof sharpFn !== 'function') {
        return isHeif ? { buffer, stripped: false, unstrippedHeif: true } : { buffer, stripped: false };
    }
    try {
        // sharp strips EXIF/IPTC/XMP by default unless .withMetadata() is called.
        // .rotate() honors EXIF orientation tag before stripping it.
        const pipeline = sharpFn(buffer).rotate();
        let cleaned;
        if (cleanMime === 'image/jpeg') {
            cleaned = await pipeline.jpeg({ quality: 92, mozjpeg: false }).toBuffer();
        } else if (cleanMime === 'image/png') {
            cleaned = await pipeline.png().toBuffer();
        } else if (isHeif) {
            cleaned = await pipeline.jpeg({ quality: 92, mozjpeg: false }).toBuffer();
            return { buffer: cleaned, stripped: true, mime: 'image/jpeg', ext: 'jpg' };
        } else {
            cleaned = await pipeline.webp({ quality: 92 }).toBuffer();
        }
        return { buffer: cleaned, stripped: true };
    } catch {
        // If sharp cannot decode HEIC/HEIF on this runtime, flag unstrippedHeif
        // so public upload routes can fail closed instead of publishing GPS EXIF.
        return isHeif ? { buffer, stripped: false, unstrippedHeif: true } : { buffer, stripped: false };
    }
}
