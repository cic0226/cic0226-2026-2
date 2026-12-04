import { auth } from './firebase/auth';

function getPushApiUrl(): string {
  const raw = process.env.EXPO_PUBLIC_PUSH_API_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

async function postPushEndpoint(
  endpoint: '/api/notificar-chat' | '/api/notificar-forum',
  body: Record<string, string>,
): Promise<void> {
  const baseUrl = getPushApiUrl();
  if (!baseUrl) return;

  const user = auth.currentUser;
  if (!user) return;

  try {
    const idToken = await user.getIdToken();
    if (!idToken) return;

    await fetch(`${baseUrl}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    // Falha silenciosa para nunca bloquear a interface do usuário
  }
}

export const pushApi = {
  async notificarChat(conversaId: string, mensagemId: string): Promise<void> {
    if (!conversaId || !mensagemId) return;
    await postPushEndpoint('/api/notificar-chat', { conversaId, mensagemId });
  },

  async notificarForum(forumId: string, comentarioId?: string): Promise<void> {
    if (!forumId) return;
    const payload: Record<string, string> = { forumId };
    if (comentarioId) {
      payload.comentarioId = comentarioId;
    }
    await postPushEndpoint('/api/notificar-forum', payload);
  },
};
