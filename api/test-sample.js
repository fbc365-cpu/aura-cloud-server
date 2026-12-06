import { setCors, parseBody, verifyPin, generateElevenLabsMp3 } from './_utils.js';

export default async function handler(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = parseBody(req);

    if (!verifyPin(req, body)) {
      return res.status(401).json({ ok: false, error: 'Invalid Admin PIN' });
    }

    const lang = body.lang === 'ar' ? 'ar' : 'fr';
    const text =
      String(body.text || '').trim() ||
      (lang === 'ar'
        ? 'أهلاً بيك في تطبيق أورا، دلوقتي هتتعلم الفرنساوي بكل سهولة وروقان.'
        : "Bonjour ! Bienvenue sur Aura, votre compagnon pour parler français à Paris.");
    const apiKey = String(body.apiKey || process.env.ELEVENLABS_API_KEY || '').trim();
    const voiceId = String(
      body.voiceId ||
        (lang === 'ar' ? process.env.VOICE_ID_AR : process.env.VOICE_ID_FR) ||
        ''
    ).trim();
    const modelId = String(body.modelId || 'eleven_multilingual_v2').trim();

    if (!apiKey || !voiceId) {
      return res.status(400).json({ ok: false, error: 'Missing apiKey or voiceId' });
    }

    const mp3Buffer = await generateElevenLabsMp3({
      text,
      voiceId,
      apiKey,
      modelId,
      lang,
    });

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', String(mp3Buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(mp3Buffer);
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || 'Sample test failed' });
  }
}
