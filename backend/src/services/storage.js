// Prescription file storage.
//  - Cloudinary (advanced feature 1) when CLOUDINARY_* is configured: files are uploaded as
//    "authenticated" assets, so the URL alone never opens them; only this API can fetch them.
//  - Otherwise the file bytes are kept in MongoDB (fallback so the app still works without keys).
const config = require('../config');

let cloudinary;
function client() {
  if (!cloudinary) {
    cloudinary = require('cloudinary').v2;
    if (config.cloudinary.cloudName) {
      cloudinary.config({ cloud_name: config.cloudinary.cloudName, api_key: config.cloudinary.apiKey, api_secret: config.cloudinary.apiSecret, secure: true });
    } else cloudinary.config({ secure: true }); // reads CLOUDINARY_URL
  }
  return cloudinary;
}

const provider = () => (config.cloudinary.enabled ? 'cloudinary' : 'database');

async function save({ buffer, mimeType, originalName }) {
  if (!config.cloudinary.enabled) return { storage: { provider: 'database' }, fileData: buffer };
  const result = await new Promise((resolve, reject) => {
    client().uploader.upload_stream(
      { folder: 'shifacare/prescriptions', type: 'authenticated', resource_type: 'auto', use_filename: false },
      (err, res) => (err ? reject(err) : resolve(res))
    ).end(buffer);
  });
  return { storage: { provider: 'cloudinary', publicId: result.public_id, resourceType: result.resource_type, format: result.format, url: undefined } };
}

async function read(prescription) {
  if (prescription.storage.provider === 'database') return prescription.fileData;
  const { publicId, resourceType, format } = prescription.storage;
  const url = client().url(publicId, { resource_type: resourceType, type: 'authenticated', sign_url: true, secure: true, format });
  const res = await fetch(url, { signal: AbortSignal.timeout(config.cloudinary.timeoutMs) });
  if (!res.ok) throw new Error(`Cloudinary returned ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// Check the real file signature, not just the name or the browser-sent type.
function detectType(buf) {
  if (buf.length > 4 && buf.slice(0, 4).toString('latin1') === '%PDF') return 'application/pdf';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

module.exports = { save, read, detectType, provider };
