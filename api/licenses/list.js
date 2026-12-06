import { setCors, verifyPin, readLicensesDb } from '../_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    if (!verifyPin(req)) {
      return res.status(401).json({ ok: false, error: 'Invalid Admin PIN' });
    }

    const db = await readLicensesDb();
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      ok: true,
      count: db.licenses.length,
      licenses: db.licenses,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Failed to load licenses' });
  }
}
