import {
  setCors,
  parseBody,
  verifyPin,
  normalizeCode,
  generateLicenseCode,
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

    const customerName = String(body.customerName || 'عميل جديد').trim();
    const phone = String(body.phone || '').trim();
    const notes = String(body.notes || '').trim();
    const durationDays = Math.max(0, Number.parseInt(body.durationDays ?? 0, 10) || 0);
    const maxDevices = Math.max(1, Number.parseInt(body.maxDevices ?? 1, 10) || 1);

    const db = await readLicensesDb();
    let code = normalizeCode(body.code);
    if (!code) {
      do {
        code = generateLicenseCode();
      } while (db.licenses.some((l) => l.code === code));
    } else if (db.licenses.some((l) => l.code === code)) {
      return res.status(409).json({ ok: false, error: 'هذا الكود موجود بالفعل' });
    }

    const nowIso = new Date().toISOString();
    const newLicense = {
      code,
      customerName,
      phone,
      notes,
      active: true,
      durationDays, // 0 = lifetime
      maxDevices,
      deviceIds: [],
      deviceNames: [],
      createdAt: nowIso,
      activatedAt: null,
      expiresAt: null,
      lastSeenAt: null,
    };

    db.licenses.unshift(newLicense);
    await writeLicensesDb(db);

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      ok: true,
      license: newLicense,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Failed to create license' });
  }
}
