import { put } from '@vercel/blob';
import {
  setCors,
  parseBody,
  verifyPin,
  sanitizeAudioId,
  findExactBlob,
  generateElevenLabsMp3,
  AUDIO_PREFIX,
} from './_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = parseBody(req);

    if (!verifyPin(req, body)) {
      return res.status(401).json({ ok: false, error: 'Invalid Admin PIN' });
    }

    const audioId = sanitizeAudioId(body.audioId);
    const text = String(body.text || '').trim();
    const lang = body.lang === 'ar' ? 'ar' : 'fr';
    const force = Boolean(body.force);
    const modelId = String(body.modelId || 'eleven_multilingual_v2').trim();
    const copyToIds = Array.isArray(body.copyToIds)
      ? body.copyToIds.map(sanitizeAudioId).filter((id) => id && id !== audioId)
      : [];

    if (!audioId || !text) {
      return res.status(400).json({ ok: false, error: 'Missing audioId or text' });
    }

    const pathname = `${AUDIO_PREFIX}${audioId}.mp3`;

    if (!force) {
      const existing = await findExactBlob(pathname);
      if (existing) {
        let copiedCount = 0;
        if (copyToIds.length > 0) {
          const existingBuf = Buffer.from(await (await fetch(existing.url)).arrayBuffer());
          for (const dupId of copyToIds) {
            const dupPath = `${AUDIO_PREFIX}${dupId}.mp3`;
            const dupExisting = await findExactBlob(dupPath);
            if (!dupExisting) {
              await put(dupPath, existingBuf, {
                access: 'public',
                addRandomSuffix: false,
                allowOverwrite: true,
                contentType: 'audio/mpeg',
              });
              copiedCount++;
            }
          }
        }
        return res.status(200).json({
          ok: true,
          audioId,
          url: existing.url,
          skipped: true,
          bytes: existing.size,
          copiedCount,
        });
      }
    }

    const apiKey = String(body.apiKey || process.env.ELEVENLABS_API_KEY || '').trim();
    const voiceId = String(
      body.voiceId ||
        (lang === 'ar' ? process.env.VOICE_ID_AR : process.env.VOICE_ID_FR) ||
        ''
    ).trim();

    if (!apiKey) {
      return res.status(400).json({ ok: false, error: 'Missing ElevenLabs API Key' });
    }
    if (!voiceId) {
      return res.status(400).json({ ok: false, error: `Missing Voice ID for lang=${lang}` });
    }

    const mp3Buffer = await generateElevenLabsMp3({
      text,
      voiceId,
      apiKey,
      modelId,
      lang,
    });

    const saved = await put(pathname, mp3Buffer, {
      access: 'public',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'audio/mpeg',
    });

    let copiedCount = 0;
    for (const dupId of copyToIds) {
      await put(`${AUDIO_PREFIX}${dupId}.mp3`, mp3Buffer, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'audio/mpeg',
      });
      copiedCount++;
    }

    return res.status(200).json({
      ok: true,
      audioId,
      url: saved.url,
      skipped: false,
      bytes: mp3Buffer.length,
      copiedCount,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Generation failed' });
  }
}
