const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');

const SYMLINK_MODE = 0o120000;

class ZipSecurityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ZipSecurityError';
  }
}

/**
 * Extracts a ZIP archive into destDir with zip-slip, symlink, file-count, and size-bomb guards.
 */
function safeExtractZip(zipPath, destDir, options = {}) {
  const maxBytes = options.maxExtractedBytes || 100 * 1024 * 1024;
  const maxFiles = options.maxExtractedFiles || 5000;

  let zip;
  try {
    zip = new AdmZip(zipPath);
  } catch (err) {
    throw new ZipSecurityError(`Invalid or corrupted ZIP archive: ${err.message}`);
  }

  const entries = zip.getEntries();
  if (!entries || entries.length === 0) {
    throw new ZipSecurityError('ZIP archive is empty.');
  }

  if (entries.length > maxFiles) {
    throw new ZipSecurityError(
      `Archive contains ${entries.length} entries, exceeding the ${maxFiles} entry limit.`
    );
  }

  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  let totalBytes = 0;
  let extractedCount = 0;

  for (const entry of entries) {
    const rawName = entry.entryName;
    if (!rawName || rawName.includes('\0')) {
      throw new ZipSecurityError('Archive entry contains an invalid filename.');
    }

    // Reject Windows drive letters or absolute POSIX paths before resolving
    if (/^[a-zA-Z]:/.test(rawName) || rawName.startsWith('/') || rawName.startsWith('\\')) {
      throw new ZipSecurityError(`Unsafe absolute path in ZIP entry: ${rawName}`);
    }

    const normalized = rawName.replace(/\\/g, '/');
    const segments = normalized.split('/');
    if (segments.includes('..')) {
      throw new ZipSecurityError(`Path traversal detected in ZIP entry: ${rawName}`);
    }

    const targetPath = path.resolve(resolvedDest, normalized);

    if (
      targetPath !== resolvedDest &&
      !targetPath.startsWith(resolvedDest + path.sep)
    ) {
      throw new ZipSecurityError(`Path traversal detected in ZIP entry: ${rawName}`);
    }

    // Detect Unix symlinks encoded in external file attributes
    const unixMode = (entry.header.attr >>> 16) & 0o170000;
    if (unixMode === SYMLINK_MODE) {
      throw new ZipSecurityError(`Symbolic links are not permitted in uploads: ${rawName}`);
    }

    // Skip dependency and git internals after validating path safety
    if (segments.includes('node_modules') || segments.includes('.git')) {
      continue;
    }

    if (entry.isDirectory) {
      fs.mkdirSync(targetPath, { recursive: true });
      continue;
    }

    const declaredSize = entry.header.size || 0;
    if (totalBytes + declaredSize > maxBytes) {
      throw new ZipSecurityError(
        `Extracted archive exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`
      );
    }

    const data = entry.getData();
    totalBytes += data.length;
    if (totalBytes > maxBytes) {
      throw new ZipSecurityError(
        `Extracted archive exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`
      );
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, data);
    extractedCount += 1;
  }

  return { extractedCount, totalBytes };
}

module.exports = { safeExtractZip, ZipSecurityError };
