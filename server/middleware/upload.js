/** MOVENTRA — file uploads (multer). Listings are public; documents are private. */
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');
export const LISTING_DIR = path.join(UPLOAD_ROOT, 'listings');
export const DOC_DIR = path.join(UPLOAD_ROOT, 'documents');
fs.mkdirSync(LISTING_DIR, { recursive: true });
fs.mkdirSync(DOC_DIR, { recursive: true });

const imageTypes = /^(image\/(jpeg|png|webp|gif|avif))$/;
const docTypes = /^(image\/(jpeg|png|webp)|application\/pdf)$/;

function storage(dir, allowed) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dir),
    filename: (_req, file, cb) => {
      const ext = (path.extname(file.originalname) || '.jpg').toLowerCase().slice(0, 8);
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
    }
  });
}

export const uploadListingPhoto = multer({
  storage: storage(LISTING_DIR, imageTypes),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) =>
    imageTypes.test(file.mimetype) ? cb(null, true) : cb(new Error('Only JPEG, PNG, WEBP, GIF or AVIF images are allowed.'))
});

export const uploadDocument = multer({
  storage: storage(DOC_DIR, docTypes),
  limits: { fileSize: 8 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) =>
    docTypes.test(file.mimetype) ? cb(null, true) : cb(new Error('Only images or PDF documents are allowed.'))
});

export function listingPhotoUrl(file) { return `/uploads/listings/${file.filename}`; }
export function documentPath(file) { return `/api/documents/${file.filename}`; } // gated route