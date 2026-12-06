import { put, list, del } from '@vercel/blob';
import JSZip from 'jszip';
import {
  setCors,
  parseBody,
  verifyPin,
  listAllAudioBlobs,
  readManifest,
  writeManifest,
  AUDIO_PREFIX,
} from './_utils.js';

async function fetchInBatches(blobs, batchSize = 20) {
  const results = [];
  for (let i = 0; i < blobs.length; i += batchSize) {
    const slice = blobs.slice(i, i + batchSize);
    const chunk = await Promise.all(
      slice.map(async (blob) => {
        const resp = await fetch(blob.url);
        if (!resp.ok) {
          throw new Error(`Failed to read blob ${blob.pathname} (HTTP ${resp.status})`);
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        const fileName = blob.pathname.slice(AUDIO_PREFIX.length);
        return { fileName, buf };
      })
    );
    results.push(...chunk);
  }
  return results;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = parseBody(req);
    if (!verifyPin(req, body)) {
      return res.status(401).json({ ok: false, error: 'Invalid Admin PIN' });
    }

    const blobs = await listAllAudioBlobs();
    if (blobs.length === 0) {
      return res.status(400).json({ ok: false, error: 'No audio MP3 files generated yet' });
    }

    const files = await fetchInBatches(blobs, 20);
    const zip = new JSZip();

    for (const item of files) {
      zip.file(item.fileName, item.buf, { compression: 'STORE' });
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'STORE',
    });

    const prevManifest = await readManifest();
    const newVersion = (prevManifest?.version || 0) + 1;

    const latestPack = await put(`packs/aura_voices_pack_v${newVersion}.zip`, zipBuffer, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/zip',
    });

    // Clean up older pack zip versions to save Blob storage space
    try {
      const { blobs: oldPacks } = await list({ prefix: 'packs/aura_voices_pack_', limit: 20 });
      const toDelete = oldPacks.map((b) => b.url).filter((u) => u !== latestPack.url);
      if (toDelete.length > 0) await del(toDelete);
    } catch {
      // Ignore cleanup errors
    }

    const manifest = {
      version: newVersion,
      packUrl: latestPack.url,
      fileCount: files.length,
      sizeBytes: zipBuffer.length,
      updatedAt: new Date().toISOString(),
    };

    await writeManifest(manifest);

    return res.status(200).json({
      ok: true,
      ...manifest,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'ZIP pack build failed' });
  }
}
