import {
  setCors,
  parseBody,
  verifyPin,
  normalizeCode,
  readLicensesDb,
  writeLicensesDb,
} from '../_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = parseBody(req);
    if (!verifyPin(req, body)) {
      return res.status(401).json({ ok: false, error: 'Invalid Admin PIN' });
    }

    const code = normalizeCode(body.code);
    const action = String(body.action || 'toggle').trim().toLowerCase();
    if (!code) {
      return res.status(400).json({ ok: false, error: 'Missing license code' });
    }

    const db = await readLicensesDb();
    const idx = db.licenses.findIndex((l) => l.code === code);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: 'الكود غير موجود' });
    }

    if (action === 'delete') {
      db.licenses.splice(idx, 1);
      await writeLicensesDb(db);
      return res.status(200).json({ ok: true, deleted: true, code });
    }

    const lic = db.licenses[idx];

    if (action === 'enable') {
      lic.active = true;
    } else if (action === 'disable' || action === 'suspend') {
      lic.active = false;
    } else if (action === 'toggle') {
      lic.active = typeof body.active === 'boolean' ? body.active : !lic.active;
    } else if (action === 'reset_device') {
      lic.deviceIds = [];
      lic.deviceNames = [];
    } else if (action === 'extend') {
      const addDays = Math.max(1, Number.parseInt(body.days ?? 30, 10) || 30);
      const baseTime =
        lic.expiresAt && new Date(lic.expiresAt).getTime() > Date.now()
          ? new Date(lic.expiresAt).getTime()
          : Date.now();
      lic.expiresAt = new Date(baseTime + addDays * 86400000).toISOString();
      lic.active = true;
    } else if (action === 'lifetime') {
      lic.durationDays = 0;
      lic.expiresAt = null;
      lic.active = true;
    }

    if (typeof body.customerName === 'string' && body.customerName.trim()) {
      lic.customerName = body.customerName.trim();
    }
    if (typeof body.notes === 'string') {
      lic.notes = body.notes.trim();
    }

    db.licenses[idx] = lic;
    await writeLicensesDb(db);

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      ok: true,
      license: lic,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Failed to update license' });
  }
}
