import assert from 'node:assert/strict';
import test from 'node:test';
import type * as admin from 'firebase-admin';
import { authenticateRequest } from '../lib/http';
import { processarNotificarChat, processarNotificarForum } from '../lib/pushService';

function createMockDb(initialDocs: Record<string, Record<string, unknown>>) {
  const store = new Map<string, Record<string, unknown>>(
    Object.entries(initialDocs).map(([k, v]) => [k, { ...v }]),
  );

  const makeDocRef = (path: string) => ({
    id: path.split('/').pop() || '',
    path,
    parent: {
      parent: {
        id: path.split('/')[1] || '',
      },
    },
    async get() {
      const data = store.get(path);
      return {
        exists: data !== undefined,
        id: path.split('/').pop() || '',
        ref: makeDocRef(path),
        data: () => (data ? { ...data } : undefined),
      };
    },
    async update(patch: Record<string, unknown>) {
      const current = store.get(path) || {};
      store.set(path, { ...current, ...patch });
    },
  });

  const queryCollection = (prefix: string, onlyActive: boolean) => ({
    where(_field: string, _op: string, val: unknown) {
      return queryCollection(prefix, val === true);
    },
    async get() {
      const docs: unknown[] = [];
      for (const [p, data] of store.entries()) {
        if (p.startsWith(prefix + '/') && p.slice(prefix.length + 1).indexOf('/') === -1) {
          if (!onlyActive || data.ativo === true) {
            docs.push({
              id: p.split('/').pop() || '',
              ref: makeDocRef(p),
              data: () => ({ ...data }),
            });
          }
        }
      }
      return {
        empty: docs.length === 0,
        forEach(cb: (d: { id: string; ref: ReturnType<typeof makeDocRef>; data: () => Record<string, unknown> }) => void) {
          (docs as Array<{ id: string; ref: ReturnType<typeof makeDocRef>; data: () => Record<string, unknown> }>).forEach(cb);
        },
      };
    },
  });

  const db = {
    doc: (path: string) => makeDocRef(path),
    collection: (path: string) => queryCollection(path, false),
    collectionGroup: (name: string) => ({
      where(_field: string, _op: string, val: unknown) {
        return {
          async get() {
            const docs: unknown[] = [];
            for (const [p, data] of store.entries()) {
              const parts = p.split('/');
              if (parts[2] === name && (val !== true || data.ativo === true)) {
                docs.push({
                  id: parts[3] || '',
                  ref: makeDocRef(p),
                  data: () => ({ ...data }),
                });
              }
            }
            return {
              empty: docs.length === 0,
              forEach(cb: (d: { id: string; ref: ReturnType<typeof makeDocRef>; data: () => Record<string, unknown> }) => void) {
                (docs as Array<{ id: string; ref: ReturnType<typeof makeDocRef>; data: () => Record<string, unknown> }>).forEach(cb);
              },
            };
          },
        };
      },
    }),
    batch() {
      const ops: Array<() => void> = [];
      return {
        update(ref: ReturnType<typeof makeDocRef>, patch: Record<string, unknown>) {
          ops.push(() => {
            const current = store.get(ref.path) || {};
            store.set(ref.path, { ...current, ...patch });
          });
        },
        async commit() {
          ops.forEach((fn) => fn());
        },
      };
    },
  };

  return { db: db as unknown as admin.firestore.Firestore, store };
}

test('authenticateRequest retorna null sem Bearer token e uid quando válido', async () => {
  const mockAuth = {
    async verifyIdToken(token: string) {
      if (token === 'valid-jwt') return { uid: 'user-1' } as admin.auth.DecodedIdToken;
      throw new Error('invalid');
    },
  };

  const uidMissing = await authenticateRequest({ headers: {} } as never, mockAuth);
  assert.equal(uidMissing, null);

  const uidInvalid = await authenticateRequest(
    { headers: { authorization: 'Bearer wrong' } } as never,
    mockAuth,
  );
  assert.equal(uidInvalid, null);

  const uidOk = await authenticateRequest(
    { headers: { authorization: 'Bearer valid-jwt' } } as never,
    mockAuth,
  );
  assert.equal(uidOk, 'user-1');
});

test('processarNotificarChat envia para destinatário, lê texto do Firestore, desativa token inválido e garante idempotência', async () => {
  const { db, store } = createMockDb({
    'conversas/u1:u2': { participantes: ['u1', 'u2'] },
    'conversas/u1:u2/mensagens/m1': { autorId: 'u1', texto: 'Olá do Firestore!' },
    'perfisPublicos/u1': { nome: 'Alice' },
    'usuarios/u2/dispositivos/devA': { fcmToken: 'tok-valid', ativo: true },
    'usuarios/u2/dispositivos/devB': { fcmToken: 'tok-dead', ativo: true },
  });

  const sentPayloads: Array<{
    tokens: string[];
    notification?: unknown;
    data: Record<string, string>;
    android?: { priority?: string };
  }> = [];
  const messaging = {
    async sendEachForMulticast(msg: {
      tokens: string[];
      notification?: unknown;
      data: Record<string, string>;
      android?: { priority?: string };
    }) {
      sentPayloads.push(msg);
      return {
        successCount: 1,
        failureCount: 1,
        responses: [
          { success: true },
          { success: false, error: { code: 'messaging/registration-token-not-registered' } },
        ],
      };
    },
  } as unknown as admin.messaging.Messaging;

  const res1 = await processarNotificarChat({ db, messaging }, 'u1', {
    conversaId: 'u1:u2',
    mensagemId: 'm1',
    texto: 'TEXTO FALSO DO CLIENTE',
  });

  assert.equal(res1.status, 200);
  assert.equal(sentPayloads.length, 1);
  assert.equal(sentPayloads[0]?.notification, undefined);
  assert.equal(sentPayloads[0]?.android?.priority, 'high');
  assert.equal(sentPayloads[0]?.data.title, 'Alice');
  assert.equal(sentPayloads[0]?.data.message, 'Olá do Firestore!');
  assert.equal(sentPayloads[0]?.data.channelId, 'chat');
  assert.equal(JSON.parse(sentPayloads[0]?.data.body || '{}').conversaId, 'u1:u2');
  assert.equal(store.get('usuarios/u2/dispositivos/devB')?.ativo, false);
  assert.ok(store.get('conversas/u1:u2/mensagens/m1')?.pushEnviadoEm);

  // Idempotência: segunda chamada não reenvia
  const res2 = await processarNotificarChat({ db, messaging }, 'u1', {
    conversaId: 'u1:u2',
    mensagemId: 'm1',
  });
  assert.equal(res2.status, 200);
  assert.equal(res2.body.skipped, true);
  assert.equal(sentPayloads.length, 1);
});

test('processarNotificarForum envia post em lotes de 500 excluindo autor e comentário apenas para autor do post', async () => {
  const docs: Record<string, Record<string, unknown>> = {
    'forum/p1': { autorId: 'u1', titulo: 'Buraco na via' },
    'forum/p1/comentarios/c1': { autorId: 'u2', texto: 'Concordo totalmente!' },
    'perfisPublicos/u1': { nome: 'Alice' },
    'perfisPublicos/u2': { nome: 'Bruno' },
    'usuarios/u1/dispositivos/d1': { fcmToken: 'tok-author', ativo: true },
  };

  for (let i = 0; i < 520; i++) {
    docs[`usuarios/dest${i}/dispositivos/d`] = { fcmToken: `tok-${i}`, ativo: true };
  }

  const { db } = createMockDb(docs);
  const batches: string[][] = [];
  const messaging = {
    async sendEachForMulticast(msg: { tokens: string[] }) {
      batches.push(msg.tokens);
      return {
        successCount: msg.tokens.length,
        failureCount: 0,
        responses: msg.tokens.map(() => ({ success: true })),
      };
    },
  } as unknown as admin.messaging.Messaging;

  const resPost = await processarNotificarForum({ db, messaging }, 'u1', { forumId: 'p1' });
  assert.equal(resPost.status, 200);
  assert.equal(batches.length, 2);
  assert.equal(batches[0]?.length, 500);
  assert.equal(batches[1]?.length, 20);
  assert.ok(!batches.flat().includes('tok-author'));

  batches.length = 0;
  const resComment = await processarNotificarForum({ db, messaging }, 'u2', {
    forumId: 'p1',
    comentarioId: 'c1',
  });
  assert.equal(resComment.status, 200);
  assert.equal(batches.length, 1);
  assert.deepEqual(batches[0], ['tok-author']);
});
