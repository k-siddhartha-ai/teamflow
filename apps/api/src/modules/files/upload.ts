import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { AppError } from '../../middleware/error';

// Vercel Functions have a read-only source tree; only /tmp is writable.
export const UPLOAD_DIR = process.env.VERCEL
  ? '/tmp/teamflow-uploads'
  : path.resolve(__dirname, '../../../uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/markdown': '.md',
  'text/csv': '.csv',
  'application/json': '.json',
  'text/html': '.html',
  'application/xml': '.xml',
  'text/yaml': '.yaml',
  'application/x-yaml': '.yaml',
  'application/zip': '.zip',
};

export function extensionFor(mimeType: string): string {
  return ALLOWED_MIME[mimeType] ?? '';
}

// Stored filename is always a random UUID + whitelisted extension,
// never derived from user-supplied originalname (path traversal protection).
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${randomUUID()}${extensionFor(file.mimetype)}`),
});

export const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      cb(new AppError(400, 'UNSUPPORTED_FILE_TYPE', 'Allowed: PNG, JPG, GIF, WebP, PDF, TXT, CSV, JSON, ZIP'));
      return;
    }
    cb(null, true);
  },
});
