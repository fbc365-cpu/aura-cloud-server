import { put, list, del } from '@vercel/blob';
import crypto from 'node:crypto';

export const AUDIO_PREFIX = 'audio/';
export const MANIFEST_PREFIX = 'meta/pack_manifest_';
export const LICENSES_PREFIX = 'meta/licenses_';

export function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-pin');
}

export function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

export function verifyPin(req, body = {}) {
  const expectedPin = (process.env.ADMIN_PIN || '202699').trim();
  const providedPin = String(
    req.headers['x-admin-pin'] || body.pin || req.query?.pin || ''
  ).trim();
  return providedPin.length > 0 && providedPin === expectedPin;
}

export function sanitizeAudioId(raw) {
  return String(raw || '').replace(/\.mp3$/i, '').replace(/[^a-zA-Z0-9_-]/g, '');
}

export function normalizeCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function generateLicenseCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += chars[bytes[i] % chars.length];
    }
    return out;
  };
  return `AURA-${part(4)}-${part(4)}`;
}

export function cleanTextForTTS(text) {
  if (!text) return '';
  return String(text)
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function findExactBlob(pathname) {
  const { blobs } = await list({ prefix: pathname, limit: 10 });
  return blobs.find((b) => b.pathname === pathname) || null;
}

export async function listAllAudioBlobs() {
  const all = [];
  let cursor = undefined;
  let hasMore = true;

  while (hasMore) {
    const page = await list({
      prefix: AUDIO_PREFIX,
      limit: 1000,
      cursor,
    });
    for (const blob of page.blobs) {
      if (blob.pathname.endsWith('.mp3')) {
        all.push(blob);
      }
    }
    hasMore = page.hasMore;
    cursor = page.cursor;
  }
  return all;
}

// Reads the latest timestamped JSON snapshot to guarantee 0-second CDN consistency
async function readLatestJsonSnapshot(prefix) {
  const { blobs } = await list({ prefix, limit: 50 });
  if (!blobs || blobs.length === 0) return null;
  const sorted = [...blobs].sort((a, b) => {
    const tA = new Date(a.uploadedAt).getTime();
    const tB = new Date(b.uploadedAt).getTime();
    if (tB !== tA) return tB - tA;
    return b.pathname.localeCompare(a.pathname);
  });
  const latest = sorted[0];
  try {
    const resp = await fetch(latest.url, { cache: 'no-store' });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

async function writeLatestJsonSnapshot(prefix, data) {
  const { blobs: existing } = await list({ prefix, limit: 50 });
  const uniqueName = `${prefix}${Date.now()}_${crypto.randomBytes(2).toString('hex')}.json`;

  const saved = await put(uniqueName, JSON.stringify(data, null, 2), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  });

  // Clean up previous snapshots asynchronously (keep storage clean)
  if (existing && existing.length > 0) {
    const oldUrls = existing.map((b) => b.url).filter((u) => u !== saved.url);
    if (oldUrls.length > 0) {
      try {
        await del(oldUrls);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
  return saved;
}

export async function readManifest() {
  return await readLatestJsonSnapshot(MANIFEST_PREFIX);
}

export async function writeManifest(manifest) {
  return await writeLatestJsonSnapshot(MANIFEST_PREFIX, manifest);
}

export async function readLicensesDb() {
  const db = await readLatestJsonSnapshot(LICENSES_PREFIX);
  if (db && Array.isArray(db.licenses)) {
    return db;
  }
  return { updatedAt: new Date().toISOString(), licenses: [] };
}

export async function writeLicensesDb(db) {
  db.updatedAt = new Date().toISOString();
  return await writeLatestJsonSnapshot(LICENSES_PREFIX, db);
}

export async function generateElevenLabsMp3({
  text,
  voiceId,
  apiKey,
  modelId = 'eleven_multilingual_v2',
  lang = 'fr',
}) {
  const cleaned = cleanTextForTTS(text);
  if (!cleaned) {
    throw new Error('Text is empty after cleaning.');
  }

  const voiceSettings =
    lang === 'ar'
      ? { stability: 0.42, similarity_boost: 0.80, style: 0.18, use_speaker_boost: true }
      : { stability: 0.50, similarity_boost: 0.78, style: 0.12, use_speaker_boost: true };

  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(
    voiceId
  )}?output_format=mp3_44100_64`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: cleaned,
      model_id: modelId || 'eleven_multilingual_v2',
      voice_settings: voiceSettings,
    }),
  });

  if (!response.ok) {
    let detail = '';
    try {
      detail = await response.text();
    } catch {
      detail = response.statusText;
    }
    throw new Error(`ElevenLabs HTTP ${response.status}: ${detail.slice(0, 300)}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}
