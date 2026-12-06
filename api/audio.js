import { setCors, sanitizeAudioId, findExactBlob, AUDIO_PREFIX } from './_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const rawId = req.query.id || req.query.file || '';
    const audioId = sanitizeAudioId(rawId);
    if (!audioId) {
      return res.status(400).json({ error: 'Invalid audioId' });
    }

    const blob = await findExactBlob(`${AUDIO_PREFIX}${audioId}.mp3`);
    if (!blob) {
      return res.status(404).json({ error: 'Audio file not found' });
    }

    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
    return res.redirect(302, blob.url);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Audio lookup failed' });
  }
}
