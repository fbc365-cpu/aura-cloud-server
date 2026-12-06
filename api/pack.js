import { setCors, readManifest } from './_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const manifest = await readManifest();
    if (!manifest || !manifest.packUrl) {
      return res.status(404).json({ ok: false, error: 'Voice ZIP pack not built yet' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, manifest.packUrl);
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Pack lookup failed' });
  }
}
