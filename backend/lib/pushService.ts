import * as admin from 'firebase-admin';

const BATCH_LIMIT = 500;
const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export interface DeviceEntry {
  uid: string;
  docId: string;
  token: string;
}

export interface PushDeps {
  db: admin.firestore.Firestore;
  messaging: admin.messaging.Messaging;
}

export interface PushResult {
  status: number;
  body: Record<string, unknown>;
}

function truncarTexto(texto: string, limite = 120): string {
  const limpo = texto.trim();
  if (limpo.length <= limite) return limpo;
  return `${limpo.substring(0, limite - 3)}...`;
}

async function buscarNomeUsuario(db: admin.firestore.Firestore, uid: string): Promise<string> {
  try {
    const publicSnap = await db.doc(`perfisPublicos/${uid}`).get();
    if (publicSnap.exists) {
      const nome = publicSnap.data()?.nome;
      if (typeof nome === 'string' && nome.trim().length > 0) {
        return nome.trim();
      }
    }
  } catch {
    // Fallback seguro
  }
  return 'Mapeei';
}

export async function enviarLotesFcm(
  deps: PushDeps,
  entries: DeviceEntry[],
  payload: {
    title: string;
    body: string;
    data: Record<string, string>;
    channelId: 'chat' | 'forum';
  },
): Promise<{ sent: number; failed: number; deactivated: number }> {
  const vistos = new Set<string>();
  const unicos: DeviceEntry[] = [];

  for (const entry of entries) {
    const token = entry.token.trim();
    if (token.length > 0 && !vistos.has(token)) {
      vistos.add(token);
      unicos.push({ ...entry, token });
    }
  }

  if (unicos.length === 0) {
    return { sent: 0, failed: 0, deactivated: 0 };
  }

  let sent = 0;
  let failed = 0;
  let deactivated = 0;

  for (let i = 0; i < unicos.length; i += BATCH_LIMIT) {
    const lote = unicos.slice(i, i + BATCH_LIMIT);
    const tokens = lote.map((item) => item.token);

    const response = await deps.messaging.sendEachForMulticast({
      tokens,
      data: {
        ...payload.data,
        title: payload.title,
        message: payload.body,
        channelId: payload.channelId,
        body: JSON.stringify(payload.data),
      },
      android: {
        priority: 'high',
      },
    });

    sent += response.successCount;
    failed += response.failureCount;

    const batch = deps.db.batch();
    let batchCount = 0;

    response.responses.forEach((res, idx) => {
      if (!res.success && res.error && INVALID_TOKEN_CODES.has(res.error.code)) {
        const item = lote[idx];
        if (item) {
          const ref = deps.db.doc(`usuarios/${item.uid}/dispositivos/${item.docId}`);
          batch.update(ref, {
            ativo: false,
            desativadoEm: admin.firestore.FieldValue.serverTimestamp(),
            motivo: res.error.code,
          });
          batchCount += 1;
        }
      }
    });

    if (batchCount > 0) {
      await batch.commit();
      deactivated += batchCount;
    }
  }

  return { sent, failed, deactivated };
}

export async function processarNotificarChat(
  deps: PushDeps,
  uid: string,
  rawBody: Record<string, unknown>,
): Promise<PushResult> {
  const conversaId = typeof rawBody.conversaId === 'string' ? rawBody.conversaId.trim() : '';
  const mensagemId = typeof rawBody.mensagemId === 'string' ? rawBody.mensagemId.trim() : '';

  if (!conversaId || !mensagemId) {
    return { status: 400, body: { error: 'conversaId e mensagemId são obrigatórios.' } };
  }

  const conversaRef = deps.db.doc(`conversas/${conversaId}`);
  const msgRef = deps.db.doc(`conversas/${conversaId}/mensagens/${mensagemId}`);

  const [conversaSnap, msgSnap] = await Promise.all([conversaRef.get(), msgRef.get()]);

  if (!conversaSnap.exists || !msgSnap.exists) {
    return { status: 404, body: { error: 'Conversa ou mensagem não encontrada.' } };
  }

  const conversaData = conversaSnap.data() || {};
  const msgData = msgSnap.data() || {};

  const participantes = Array.isArray(conversaData.participantes)
    ? (conversaData.participantes as string[])
    : [];

  const remetenteId = String(msgData.autorId || msgData.remetenteId || '');
  if (remetenteId !== uid || !participantes.includes(uid)) {
    return { status: 403, body: { error: 'Sem permissão para notificar esta mensagem.' } };
  }

  // Idempotência
  if (msgData.pushEnviadoEm) {
    return { status: 200, body: { ok: true, skipped: true, reason: 'already_sent' } };
  }

  const destinatarioId = participantes.find((p) => p !== uid) || '';
  if (!destinatarioId) {
    return { status: 200, body: { ok: true, skipped: true, reason: 'no_recipient' } };
  }

  const bloqueioSnap = await deps.db
    .doc(`usuarios/${destinatarioId}/bloqueados/${uid}`)
    .get();
  if (bloqueioSnap.exists) {
    await msgRef.update({ pushEnviadoEm: admin.firestore.FieldValue.serverTimestamp() });
    return { status: 200, body: { ok: true, skipped: true, reason: 'blocked' } };
  }

  const textoMensagem = String(msgData.texto || '');
  if (!textoMensagem.trim()) {
    return { status: 200, body: { ok: true, skipped: true, reason: 'empty_message' } };
  }

  const [nomeRemetente, dispositivosSnap] = await Promise.all([
    buscarNomeUsuario(deps.db, uid),
    deps.db
      .collection(`usuarios/${destinatarioId}/dispositivos`)
      .where('ativo', '==', true)
      .get(),
  ]);

  const entries: DeviceEntry[] = [];
  dispositivosSnap.forEach((docSnap) => {
    const d = docSnap.data();
    const token = typeof d.fcmToken === 'string' ? d.fcmToken.trim() : '';
    if (token) {
      entries.push({ uid: destinatarioId, docId: docSnap.id, token });
    }
  });

  const stats = await enviarLotesFcm(deps, entries, {
    title: nomeRemetente,
    body: truncarTexto(textoMensagem, 120),
    data: {
      tipo: 'chat',
      conversaId,
      remetenteId: uid,
      mensagemId,
    },
    channelId: 'chat',
  });

  await msgRef.update({ pushEnviadoEm: admin.firestore.FieldValue.serverTimestamp() });

  return { status: 200, body: { ok: true, ...stats } };
}

export async function processarNotificarForum(
  deps: PushDeps,
  uid: string,
  rawBody: Record<string, unknown>,
): Promise<PushResult> {
  const forumId = typeof rawBody.forumId === 'string' ? rawBody.forumId.trim() : '';
  const comentarioId =
    typeof rawBody.comentarioId === 'string' && rawBody.comentarioId.trim().length > 0
      ? rawBody.comentarioId.trim()
      : undefined;

  if (!forumId) {
    return { status: 400, body: { error: 'forumId é obrigatório.' } };
  }

  const postRef = deps.db.doc(`forum/${forumId}`);
  const postSnap = await postRef.get();

  if (!postSnap.exists) {
    return { status: 404, body: { error: 'Publicação do fórum não encontrada.' } };
  }

  const postData = postSnap.data() || {};
  const postAutorId = String(postData.autorId || '');
  const tituloPost = String(postData.titulo || 'Publicação no Fórum');

  // Caso B: Novo comentário -> notifica apenas o autor do post (exceto se for ele mesmo)
  if (comentarioId) {
    const commentRef = deps.db.doc(`forum/${forumId}/comentarios/${comentarioId}`);
    const commentSnap = await commentRef.get();

    if (!commentSnap.exists) {
      return { status: 404, body: { error: 'Comentário não encontrado.' } };
    }

    const commentData = commentSnap.data() || {};
    if (String(commentData.autorId || '') !== uid) {
      return { status: 403, body: { error: 'Sem permissão para notificar este comentário.' } };
    }

    if (commentData.pushEnviadoEm) {
      return { status: 200, body: { ok: true, skipped: true, reason: 'already_sent' } };
    }

    if (!postAutorId || postAutorId === uid) {
      await commentRef.update({ pushEnviadoEm: admin.firestore.FieldValue.serverTimestamp() });
      return { status: 200, body: { ok: true, skipped: true, reason: 'self_comment' } };
    }

    const textoComentario = String(commentData.texto || '');
    const [nomeComentador, dispositivosSnap] = await Promise.all([
      buscarNomeUsuario(deps.db, uid),
      deps.db
        .collection(`usuarios/${postAutorId}/dispositivos`)
        .where('ativo', '==', true)
        .get(),
    ]);

    const entries: DeviceEntry[] = [];
    dispositivosSnap.forEach((docSnap) => {
      const d = docSnap.data();
      const token = typeof d.fcmToken === 'string' ? d.fcmToken.trim() : '';
      if (token) {
        entries.push({ uid: postAutorId, docId: docSnap.id, token });
      }
    });

    const stats = await enviarLotesFcm(deps, entries, {
      title: `Comentário em "${truncarTexto(tituloPost, 60)}"`,
      body: truncarTexto(`${nomeComentador}: ${textoComentario}`, 120),
      data: {
        tipo: 'forum',
        forumId,
        autorId: uid,
        comentarioId,
      },
      channelId: 'forum',
    });

    await commentRef.update({ pushEnviadoEm: admin.firestore.FieldValue.serverTimestamp() });
    return { status: 200, body: { ok: true, ...stats } };
  }

  // Caso A: Novo post -> todos os usuários com dispositivo ativo, exceto o autor
  if (postAutorId !== uid) {
    return { status: 403, body: { error: 'Sem permissão para notificar esta publicação.' } };
  }

  if (postData.pushEnviadoEm) {
    return { status: 200, body: { ok: true, skipped: true, reason: 'already_sent' } };
  }

  const [nomeAutor, dispositivosSnap] = await Promise.all([
    buscarNomeUsuario(deps.db, uid),
    deps.db.collectionGroup('dispositivos').where('ativo', '==', true).get(),
  ]);

  const entries: DeviceEntry[] = [];
  dispositivosSnap.forEach((docSnap) => {
    const parentUid = docSnap.ref.parent.parent?.id;
    if (!parentUid || parentUid === uid) return;

    const d = docSnap.data();
    const token = typeof d.fcmToken === 'string' ? d.fcmToken.trim() : '';
    if (token) {
      entries.push({ uid: parentUid, docId: docSnap.id, token });
    }
  });

  const stats = await enviarLotesFcm(deps, entries, {
    title: 'Nova publicação no Fórum',
    body: truncarTexto(`${nomeAutor}: ${tituloPost}`, 120),
    data: {
      tipo: 'forum',
      forumId,
      autorId: uid,
    },
    channelId: 'forum',
  });

  await postRef.update({ pushEnviadoEm: admin.firestore.FieldValue.serverTimestamp() });
  return { status: 200, body: { ok: true, ...stats } };
}
