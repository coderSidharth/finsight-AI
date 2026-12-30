const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const multer = require('multer');

const uploadsDir = path.resolve(__dirname, '..', 'uploads');

function localStorage(directory = uploadsDir) {
  return multer.diskStorage({
    destination(req, file, done) {
      // The directory is ignored by Git and may disappear between uploads.
      fs.mkdir(directory, { recursive: true, mode: 0o700 }, err => done(err, directory));
    },
    filename(req, file, done) {
      const extension = path.extname(file.originalname).toLowerCase();
      done(null, randomUUID() + extension);
    },
  });
}

function isRemote(filePath) {
  return /^https?:\/\//i.test(filePath);
}

// Never pass a database path to sendFile. Accept both legacy absolute paths
// and portable uploads/<name> references, confined to the managed directory.
function localFilename(filePath) {
  if (!filePath || isRemote(filePath)) return null;
  const normalized = filePath.replace(/\\/g, '/');
  const name = path.posix.basename(normalized);
  if (path.posix.basename(path.posix.dirname(normalized)) !== 'uploads' ||
      !/^[a-z0-9_-]+\.(pdf|jpe?g|png)$/i.test(name)) return null;
  return name;
}

function clientReceipt(row) {
  if (isRemote(row.file_path)) return row;
  return { ...row, file_path: `/api/receipts/${row.id}/file` };
}

// Discard only the new Multer file on failed processing. Never resolve a
// stored receipt path or a third-party URL for deletion.
async function discardUpload(file) {
  if (file.destination !== uploadsDir || !/^[a-f0-9-]{36}\.(pdf|jpe?g|png)$/.test(file.filename)) return;
  const target = path.join(uploadsDir, file.filename);
  if (target === file.path) await fs.promises.unlink(target);
}

module.exports = { uploadsDir, localStorage, localFilename, clientReceipt, discardUpload };
