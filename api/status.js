import {
  setCors,
  verifyPin,
  readManifest,
  readLicensesDb,
  listAllAudioBlobs,
  AUDIO_PREFIX,
} from './_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const manifest = await readManifest();
    const isAdmin = verifyPin(req);

    const payload = {
      ok: true,
      serverOnline: true,
      ready: Boolean(manifest && manifest.packUrl && manifest.version > 0),
      version: manifest?.version || 0,
      packUrl: manifest?.packUrl || null,
      fileCount: manifest?.fileCount || 0,
      sizeBytes: manifest?.sizeBytes || 0,
      updatedAt: manifest?.updatedAt || null,
    };

    if (isAdmin) {
      const [blobs, licensesDb] = await Promise.all([
        listAllAudioBlobs(),
        readLicensesDb(),
      ]);
      const generatedIds = blobs.map((b) =>
        b.pathname.slice(AUDIO_PREFIX.length).replace(/\.mp3$/i, '')
      );
      const licenses = licensesDb.licenses || [];
      payload.generatedCount = generatedIds.length;
      payload.generatedIds = generatedIds;
      payload.totalLicenses = licenses.length;
      payload.activeLicenses = licenses.filter((l) => l.active).length;
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(payload);
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Server error' });
  }
}
