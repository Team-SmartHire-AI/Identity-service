import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { z } from 'zod';
import { VALIDATION_MESSAGES, type RESUME_CONFIG } from '../constants/index.js';

export const resumeIdParamsSchema = z.object({
  resumeId: z.uuid(VALIDATION_MESSAGES.RESUME_ID_INVALID),
});

export interface ValidatedResumeFile {
  originalFilename: string;
  extension: '.pdf' | '.docx';
  mimeType: (typeof RESUME_CONFIG.ALLOWED_MIME_TYPES)[number];
}

const MAX_FILENAME_LENGTH = 255;

// PDF structural limits
const PDF_HEADER_REGEX = /^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/;
const PDF_TAIL_SCAN_BYTES = 1024;
const PDF_MIN_BYTES = 64;
const PDF_STARTXREF_REGEX = /startxref[\r\n\s]+(\d+)[\r\n\s]+%%EOF[\r\n\s]*$/;

// DOCX / ZIP structural & decompression-bomb limits
const ZIP_LOCAL_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_HEADER_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const ZIP_EOCD_MIN_BYTES = 22;
const ZIP_MAX_COMMENT_BYTES = 65_535;
const ZIP_MAX_ENTRIES = 200;
const ZIP_MAX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB
const ZIP_MAX_XML_PART_BYTES = 2 * 1024 * 1024; // 2 MB
const ZIP_MAX_COMPRESSION_RATIO = 100;
const ZIP_METHOD_STORE = 0;
const ZIP_METHOD_DEFLATE = 8;

const DOCX_MAIN_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';

const CRC32_TABLE = new Uint32Array(256).map((_, index) => {
  let c = index;
  for (let bit = 0; bit < 8; bit += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return c >>> 0;
});

function computeCrc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    const tableIndex = (crc ^ buffer[i]!) & 0xff;
    crc = (CRC32_TABLE[tableIndex]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function sanitizeResumeFilename(rawName: string): string {
  const baseName = path.posix.basename(rawName.replace(/\\/g, '/'));
  // Remove control chars, quotes, and semicolons that can break headers
  // eslint-disable-next-line no-control-regex
  const cleaned = baseName.replace(/[\u0000-\u001f\u007f"';<>|:*?]/g, '_').trim();
  if (!cleaned) {
    return 'resume';
  }
  if (cleaned.length <= MAX_FILENAME_LENGTH) {
    return cleaned;
  }
  const ext = path.extname(cleaned);
  const stem = cleaned.slice(0, MAX_FILENAME_LENGTH - ext.length);
  return `${stem}${ext}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function isValidPdfStructure(buffer: Buffer): boolean {
  if (buffer.length < PDF_MIN_BYTES) {
    return false;
  }

  const headerText = buffer.subarray(0, 16).toString('latin1');
  if (!PDF_HEADER_REGEX.test(headerText)) {
    return false;
  }

  const tailStart = Math.max(0, buffer.length - PDF_TAIL_SCAN_BYTES);
  const tailText = buffer.subarray(tailStart).toString('latin1');
  const startXrefMatch = PDF_STARTXREF_REGEX.exec(tailText);
  if (!startXrefMatch) {
    return false;
  }

  const xrefOffset = Number.parseInt(startXrefMatch[1]!, 10);
  if (!Number.isSafeInteger(xrefOffset) || xrefOffset <= 0 || xrefOffset >= buffer.length) {
    return false;
  }

  const atXref = buffer.subarray(xrefOffset).toString('latin1');

  // Case 1: Classic PDF cross-reference table + trailer + /Root Catalog referencing /Pages
  if (/^xref[\r\n\s]+\d+\s+\d+/.test(atXref)) {
    const trailerIndex = atXref.indexOf('trailer');
    if (trailerIndex === -1) {
      return false;
    }

    const trailerSlice = atXref.slice(trailerIndex);
    const sizeMatch = /\/Size\s+(\d+)/.exec(trailerSlice);
    const rootMatch = /\/Root\s+(\d+)\s+(\d+)\s+R/.exec(trailerSlice);
    if (!sizeMatch || !rootMatch) {
      return false;
    }

    const objCount = Number.parseInt(sizeMatch[1]!, 10);
    if (!Number.isSafeInteger(objCount) || objCount < 2) {
      return false;
    }

    const fullText = buffer.toString('latin1');
    const rootObjRegex = new RegExp(
      `(?:^|[\\r\\n])${escapeRegExp(rootMatch[1]!)}\\s+${escapeRegExp(rootMatch[2]!)}\\s+obj\\b([\\s\\S]*?)endobj`,
    );
    const rootObjMatch = rootObjRegex.exec(fullText);
    if (!rootObjMatch) {
      return false;
    }

    const rootDict = rootObjMatch[1]!;
    return /\/Type\s*\/Catalog\b/.test(rootDict) && /\/Pages\s+\d+\s+\d+\s+R/.test(rootDict);
  }

  // Case 2: PDF 1.5+ cross-reference stream object (/Type /XRef)
  const xrefStreamMatch = /^\d+\s+\d+\s+obj\b([\s\S]*?)endobj/.exec(atXref);
  if (xrefStreamMatch) {
    const dict = xrefStreamMatch[1]!;
    return (
      /\/Type\s*\/XRef\b/.test(dict) &&
      /\/Size\s+\d+/.test(dict) &&
      /\/Root\s+\d+\s+\d+\s+R/.test(dict) &&
      /\bstream[\r\n]/.test(dict) &&
      /[\r\n]endstream\b/.test(dict)
    );
  }

  return false;
}

interface ZipEntryMeta {
  name: string;
  compressionMethod: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function findZipEocdOffset(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - ZIP_EOCD_MIN_BYTES - ZIP_MAX_COMMENT_BYTES);
  for (let offset = buffer.length - ZIP_EOCD_MIN_BYTES; offset >= minOffset; offset -= 1) {
    if (buffer.readUInt32LE(offset) === ZIP_EOCD_SIG) {
      const commentLength = buffer.readUInt16LE(offset + 20);
      if (offset + ZIP_EOCD_MIN_BYTES + commentLength === buffer.length) {
        return offset;
      }
    }
  }
  return -1;
}

function isSafeZipEntryName(name: string): boolean {
  if (!name || name.includes('\0') || name.includes('\\') || name.startsWith('/')) {
    return false;
  }
  const segments = name.split('/');
  return segments.every((segment) => segment !== '..');
}

function extractZipEntry(buffer: Buffer, entry: ZipEntryMeta): Buffer | null {
  const offset = entry.localHeaderOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== ZIP_LOCAL_HEADER_SIG) {
    return null;
  }

  const localNameLen = buffer.readUInt16LE(offset + 26);
  const localExtraLen = buffer.readUInt16LE(offset + 28);
  const nameStart = offset + 30;
  const dataStart = nameStart + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > buffer.length) {
    return null;
  }

  const localName = buffer.subarray(nameStart, nameStart + localNameLen).toString('utf8');
  if (localName !== entry.name) {
    return null;
  }

  const compressedData = buffer.subarray(dataStart, dataEnd);
  let extracted: Buffer;
  if (entry.compressionMethod === ZIP_METHOD_STORE) {
    if (compressedData.length > ZIP_MAX_XML_PART_BYTES) {
      return null;
    }
    extracted = compressedData;
  } else if (entry.compressionMethod === ZIP_METHOD_DEFLATE) {
    try {
      extracted = inflateRawSync(compressedData, { maxOutputLength: ZIP_MAX_XML_PART_BYTES });
    } catch {
      return null;
    }
  } else {
    return null;
  }

  if (extracted.length !== entry.uncompressedSize) {
    return null;
  }

  if (computeCrc32(extracted) !== entry.crc32) {
    return null;
  }

  return extracted;
}

function isSafeXmlFragment(xml: string): boolean {
  return !/<!DOCTYPE\b/i.test(xml) && !/<!ENTITY\b/i.test(xml);
}

export function isValidDocxStructure(buffer: Buffer): boolean {
  if (buffer.length < ZIP_EOCD_MIN_BYTES) {
    return false;
  }

  if (buffer.readUInt32LE(0) !== ZIP_LOCAL_HEADER_SIG) {
    return false;
  }

  const eocdOffset = findZipEocdOffset(buffer);
  if (eocdOffset === -1) {
    return false;
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const centralDirDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirSize = buffer.readUInt32LE(eocdOffset + 12);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    diskNumber !== 0 ||
    centralDirDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries === 0 ||
    totalEntries > ZIP_MAX_ENTRIES ||
    centralDirOffset + centralDirSize > eocdOffset
  ) {
    return false;
  }

  const entries = new Map<string, ZipEntryMeta>();
  let cursor = centralDirOffset;
  let totalUncompressedBytes = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > eocdOffset || buffer.readUInt32LE(cursor) !== ZIP_CENTRAL_HEADER_SIG) {
      return false;
    }

    const flags = buffer.readUInt16LE(cursor + 8);
    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const crc32 = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const recordEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (recordEnd > centralDirOffset + centralDirSize) {
      return false;
    }

    // Reject encrypted entries
    if ((flags & 0x1) !== 0) {
      return false;
    }

    // Allow only STORE or DEFLATE
    if (compressionMethod !== ZIP_METHOD_STORE && compressionMethod !== ZIP_METHOD_DEFLATE) {
      return false;
    }

    // Basic decompression-bomb guards
    if (uncompressedSize > ZIP_MAX_UNCOMPRESSED_BYTES) {
      return false;
    }
    if (compressedSize === 0 && uncompressedSize > 0) {
      return false;
    }
    if (compressedSize > 0 && uncompressedSize > 1024) {
      if (uncompressedSize / compressedSize > ZIP_MAX_COMPRESSION_RATIO) {
        return false;
      }
    }

    totalUncompressedBytes += uncompressedSize;
    if (totalUncompressedBytes > ZIP_MAX_UNCOMPRESSED_BYTES) {
      return false;
    }

    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (!isSafeZipEntryName(name) || entries.has(name)) {
      return false;
    }

    // Reject macro-enabled Word documents
    if (name.toLowerCase().endsWith('vbaproject.bin')) {
      return false;
    }

    entries.set(name, {
      name,
      compressionMethod,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cursor = recordEnd;
  }

  if (cursor !== centralDirOffset + centralDirSize) {
    return false;
  }

  const contentTypesEntry = entries.get('[Content_Types].xml');
  const rootRelsEntry = entries.get('_rels/.rels');
  const documentEntry = entries.get('word/document.xml');
  if (!contentTypesEntry || !rootRelsEntry || !documentEntry) {
    return false;
  }

  const contentTypesBuf = extractZipEntry(buffer, contentTypesEntry);
  const rootRelsBuf = extractZipEntry(buffer, rootRelsEntry);
  const documentBuf = extractZipEntry(buffer, documentEntry);
  if (!contentTypesBuf || !rootRelsBuf || !documentBuf) {
    return false;
  }

  const contentTypesXml = contentTypesBuf.toString('utf8');
  const rootRelsXml = rootRelsBuf.toString('utf8');
  const documentXml = documentBuf.toString('utf8');

  if (
    !isSafeXmlFragment(contentTypesXml) ||
    !isSafeXmlFragment(rootRelsXml) ||
    !isSafeXmlFragment(documentXml)
  ) {
    return false;
  }

  const validContentTypes =
    /<Types\b/.test(contentTypesXml) &&
    /<\/Types>/.test(contentTypesXml) &&
    contentTypesXml.includes(DOCX_MAIN_CONTENT_TYPE) &&
    /PartName="\/?word\/document\.xml"/i.test(contentTypesXml);

  const validRootRels =
    /<Relationships\b/.test(rootRelsXml) &&
    /<\/Relationships>/.test(rootRelsXml) &&
    /officeDocument/i.test(rootRelsXml) &&
    /Target="\/?word\/document\.xml"/i.test(rootRelsXml);

  const validDocument =
    /<w:document\b/.test(documentXml) &&
    /<\/w:document>/.test(documentXml) &&
    /<w:body\b/.test(documentXml) &&
    /<\/w:body>/.test(documentXml);

  return validContentTypes && validRootRels && validDocument;
}

export function detectVerifiedResumeType(
  buffer: Buffer,
  extension: string,
): {
  extension: '.pdf' | '.docx';
  mimeType: (typeof RESUME_CONFIG.ALLOWED_MIME_TYPES)[number];
} | null {
  if (extension === '.pdf' && isValidPdfStructure(buffer)) {
    return { extension: '.pdf', mimeType: 'application/pdf' };
  }

  if (extension === '.docx' && isValidDocxStructure(buffer)) {
    return {
      extension: '.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  return null;
}
