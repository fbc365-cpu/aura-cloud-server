import {
  setCors,
  parseBody,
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
    const code = normalizeCode(body.code);
    const deviceId = String(body.deviceId || '').trim();
    const deviceName = String(body.deviceName || 'Android Device').trim().slice(0, 60);

    if (!code) {
      return res.status(200).json({
        ok: true,
        valid: false,
        reason: 'INVALID_CODE',
        message: 'من فضلك اكتب كود التفعيل الصحيح.',
      });
    }

    const db = await readLicensesDb();
    const idx = db.licenses.findIndex((l) => l.code === code);
    if (idx === -1) {
      return res.status(200).json({
        ok: true,
        valid: false,
        reason: 'NOT_FOUND',
        message: 'كود التفعيل غير صحيح أو غير مسجل.',
      });
    }

    const lic = db.licenses[idx];

    if (!lic.active) {
      return res.status(200).json({
        ok: true,
        valid: false,
        reason: 'SUSPENDED',
        message: 'تم إيقاف هذا الحساب من الإدارة. تواصل مع الدعم لإعادة التفعيل.',
      });
    }

    const now = Date.now();
    if (lic.expiresAt && new Date(lic.expiresAt).getTime() < now) {
      return res.status(200).json({
        ok: true,
        valid: false,
        reason: 'EXPIRED',
        message: 'انتهت مدة اشتراكك. تواصل لتجديد الكود.',
      });
    }

    let dirty = false;
    if (!Array.isArray(lic.deviceIds)) lic.deviceIds = [];
    if (!Array.isArray(lic.deviceNames)) lic.deviceNames = [];
    const maxDevices = Math.max(1, lic.maxDevices || 1);

    if (deviceId) {
      if (!lic.deviceIds.includes(deviceId)) {
        if (lic.deviceIds.length >= maxDevices) {
          return res.status(200).json({
            ok: true,
            valid: false,
            reason: 'DEVICE_LIMIT',
            message: 'هذا الكود مفعل بالفعل على جهاز آخر.',
          });
        }
        lic.deviceIds.push(deviceId);
        lic.deviceNames.push(deviceName);
        dirty = true;
      }
    }

    if (!lic.activatedAt) {
      lic.activatedAt = new Date(now).toISOString();
      if (lic.durationDays > 0 && !lic.expiresAt) {
        lic.expiresAt = new Date(now + lic.durationDays * 86400000).toISOString();
      }
      dirty = true;
    }

    // Update lastSeenAt if more than 10 minutes passed to reduce unnecessary writes
    const lastSeenMs = lic.lastSeenAt ? new Date(lic.lastSeenAt).getTime() : 0;
    if (now - lastSeenMs > 600000) {
      lic.lastSeenAt = new Date(now).toISOString();
      dirty = true;
    }

    if (dirty) {
      db.licenses[idx] = lic;
      await writeLicensesDb(db);
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      ok: true,
      valid: true,
      reason: 'ACTIVE',
      message: 'حسابك مفعل بنجاح!',
      customerName: lic.customerName,
      expiresAt: lic.expiresAt,
      durationDays: lic.durationDays,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      valid: false,
      reason: 'SERVER_ERROR',
      message: err.message || 'خطأ في السيرفر',
    });
  }
}
