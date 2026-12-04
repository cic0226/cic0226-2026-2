import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAdminAuth, getAdminDb, getAdminMessaging } from '../lib/firebaseAdmin';
import { applyCors, authenticateRequest, checkRateLimit, parseJsonBody } from '../lib/http';
import { processarNotificarForum } from '../lib/pushService';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido. Use POST.' });
    return;
  }

  try {
    const uid = await authenticateRequest(req, getAdminAuth());
    if (!uid) {
      res.status(401).json({ error: 'Não autorizado.' });
      return;
    }

    if (!checkRateLimit(uid)) {
      res.status(429).json({ error: 'Muitas requisições. Aguarde um minuto.' });
      return;
    }

    const body = parseJsonBody(req);
    const result = await processarNotificarForum(
      { db: getAdminDb(), messaging: getAdminMessaging() },
      uid,
      body,
    );

    res.status(result.status).json(result.body);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno.';
    console.error('[notificar-forum] erro:', message);
    res.status(500).json({ error: 'Falha ao processar notificação.' });
  }
}
