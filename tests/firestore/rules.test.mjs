/** REAL rules integration tests, only against demo-mapeei on a local emulator.
 * Run from project root: npm --prefix tests/firestore install && npm run test:rules
 * Never loads the application's .env, Firebase project or credentials.
 */
import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
let env;
const projectId = 'demo-mapeei';
const time = Timestamp.fromMillis(1700000000000);
const dbFor = (uid) =>
  uid
    ? env.authenticatedContext(uid, { email: `${uid.toLowerCase()}@example.com` }).firestore()
    : env.unauthenticatedContext().firestore();
const postData = () => ({
  titulo: 'Vamos conversar?',
  texto: 'Uma pergunta.',
  categoria: 'Geral',
  regiao: '',
  autorId: 'Ana',
  criadoEm: time,
  ultimaAtividade: time,
  totalComentarios: 0,
  totalCurtidas: 0,
  ultimoComentarioId: null,
  ultimaCurtidaUid: null,
});
const newPost = (uid = 'Ana') => ({
  ...postData(),
  autorId: uid,
  criadoEm: serverTimestamp(),
  ultimaAtividade: serverTimestamp(),
});
const newConversation = (a = 'Ana', b = 'Bob') => ({
  participantes: [a, b],
  criadoEm: serverTimestamp(),
  atualizadoEm: serverTimestamp(),
  ultimaMensagem: '',
  ultimaMensagemAutorId: '',
  ultimaMensagemId: '',
});
async function createChat() {
  await assertSucceeds(setDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob'), newConversation()));
}
async function comment(uid, id = 'c1', overrides = {}) {
  const db = dbFor(uid);
  const p = doc(db, 'forum', 'p1');
  const existing = (await getDoc(p)).data();
  const batch = writeBatch(db);
  batch.set(doc(p, 'comentarios', id), {
    autorId: uid,
    texto: 'Comentario',
    criadoEm: serverTimestamp(),
    ...overrides,
  });
  batch.update(p, {
    totalComentarios: (existing.totalComentarios ?? 0) + 1,
    ultimoComentarioId: id,
    ultimaAtividade: serverTimestamp(),
  });
  return batch.commit();
}
async function like(uid, remove = false) {
  const db = dbFor(uid);
  const p = doc(db, 'forum', 'p1');
  const existing = (await getDoc(p)).data();
  const batch = writeBatch(db);
  if (remove) batch.delete(doc(p, 'curtidas', uid));
  else batch.set(doc(p, 'curtidas', uid), { usuarioId: uid, criadoEm: serverTimestamp() });
  batch.update(p, {
    totalCurtidas: (existing.totalCurtidas ?? 0) + (remove ? -1 : 1),
    ultimaCurtidaUid: uid,
  });
  return batch.commit();
}
async function send(uid, id = 'm1', body = 'Ola', overrides = {}) {
  const db = dbFor(uid);
  const p = doc(db, 'conversas', 'Ana:Bob');
  const batch = writeBatch(db);
  batch.set(doc(p, 'mensagens', id), {
    autorId: uid,
    texto: body,
    criadoEm: serverTimestamp(),
    ...overrides,
  });
  batch.update(p, {
    ultimaMensagem: body,
    ultimaMensagemAutorId: uid,
    ultimaMensagemId: id,
    atualizadoEm: serverTimestamp(),
  });
  return batch.commit();
}
before(async () => {
  const address = process.env.FIRESTORE_EMULATOR_HOST;
  if (!address || !/^(127\.0\.0\.1|localhost):[0-9]+$/.test(address))
    throw new Error('Use npm run test:rules: exige emulador local e nunca acessa producao.');
  const [host, port] = address.split(':');
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      host,
      port: Number(port),
      rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8'),
    },
  });
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = writeBatch(db);
    for (const uid of ['Ana', 'Bob', 'Carol']) {
      batch.set(doc(db, 'usuarios', uid), {
        uid,
        nome: uid + ' Silva',
        email: uid.toLowerCase() + '@example.com',
        fotoBase64: null,
        regiao: '',
        criadoEm: time,
        atualizadoEm: time,
      });
      batch.set(doc(db, 'perfisPublicos', uid), {
        uid,
        nome: uid + ' Silva',
        fotoBase64: null,
        atualizadoEm: time,
      });
    }
    batch.set(doc(db, 'forum', 'p1'), postData());
    await batch.commit();
  });
});
after(async () => {
  await env?.cleanup();
});

test('01 anonimo nao le forum nem perfis', async () => {
  await assertFails(getDoc(doc(dbFor(null), 'forum', 'p1')));
  await assertFails(getDoc(doc(dbFor(null), 'perfisPublicos', 'Ana')));
});
test('02 perfil privado somente do dono; perfil publico nao expoe email', async () => {
  await assertSucceeds(getDoc(doc(dbFor('Ana'), 'usuarios', 'Ana')));
  await assertFails(getDoc(doc(dbFor('Bob'), 'usuarios', 'Ana')));
  const p = await assertSucceeds(getDoc(doc(dbFor('Bob'), 'perfisPublicos', 'Ana')));
  assert.equal(p.data().email, undefined);
});
test('03 cadastro cria usuario e projecao atomica', async () => {
  const db = dbFor('Dora');
  const batch = writeBatch(db);
  const data = {
    uid: 'Dora',
    nome: 'Dora Silva',
    fotoBase64: null,
    atualizadoEm: serverTimestamp(),
  };
  batch.set(doc(db, 'usuarios', 'Dora'), {
    ...data,
    email: 'dora@example.com',
    regiao: '',
    criadoEm: serverTimestamp(),
  });
  batch.set(doc(db, 'perfisPublicos', 'Dora'), data);
  await assertSucceeds(batch.commit());
});
test('04 alterar foto requer projecao sincronizada', async () => {
  const db = dbFor('Ana');
  const fotoBase64 = 'data:image/jpeg;base64,/9j/AA==';
  await assertFails(
    updateDoc(doc(db, 'usuarios', 'Ana'), { fotoBase64, atualizadoEm: serverTimestamp() }),
  );
  const batch = writeBatch(db);
  batch.update(doc(db, 'usuarios', 'Ana'), { fotoBase64, atualizadoEm: serverTimestamp() });
  batch.update(doc(db, 'perfisPublicos', 'Ana'), { fotoBase64, atualizadoEm: serverTimestamp() });
  await assertSucceeds(batch.commit());
});
test('05 nao expoe email/CPF em perfil publico', async () => {
  await assertFails(
    updateDoc(doc(dbFor('Ana'), 'perfisPublicos', 'Ana'), {
      email: 'ana@example.com',
      atualizadoEm: serverTimestamp(),
    }),
  );
});
test('06 nao injeta papel administrativo no proprio perfil', async () => {
  await assertFails(
    updateDoc(doc(dbFor('Ana'), 'usuarios', 'Ana'), {
      role: 'admin',
      atualizadoEm: serverTimestamp(),
    }),
  );
});
test('07 rejeita foto que excede limite em ambos os documentos', async () => {
  const db = dbFor('Ana');
  const batch = writeBatch(db);
  const data = {
    fotoBase64: 'data:image/jpeg;base64,' + 'A'.repeat(180000),
    atualizadoEm: serverTimestamp(),
  };
  batch.update(doc(db, 'usuarios', 'Ana'), data);
  batch.update(doc(db, 'perfisPublicos', 'Ana'), data);
  await assertFails(batch.commit());
});
test('08 publica como usuario autenticado; nao impersona outro autor', async () => {
  await assertSucceeds(setDoc(doc(dbFor('Ana'), 'forum', 'p2'), newPost()));
  await assertFails(setDoc(doc(dbFor('Ana'), 'forum', 'p3'), newPost('Bob')));
});
test('09 somente autor edita conteudo da publicacao', async () => {
  const changes = { titulo: 'Titulo editado', editadoEm: serverTimestamp() };
  await assertSucceeds(updateDoc(doc(dbFor('Ana'), 'forum', 'p1'), changes));
  await assertFails(updateDoc(doc(dbFor('Bob'), 'forum', 'p1'), changes));
});
test('10 comentario e contador juntos sao aceitos', async () => {
  await assertSucceeds(comment('Bob'));
  assert.equal((await getDoc(doc(dbFor('Ana'), 'forum', 'p1'))).data().totalComentarios, 1);
});
test('11 comentario sem atualizar contador e negado', async () => {
  await assertFails(
    setDoc(doc(dbFor('Bob'), 'forum', 'p1', 'comentarios', 'solto'), {
      autorId: 'Bob',
      texto: 'Ola',
      criadoEm: serverTimestamp(),
    }),
  );
});
test('12 nao permite forjar contador sem comentario novo', async () => {
  await assertFails(
    updateDoc(doc(dbFor('Bob'), 'forum', 'p1'), {
      totalComentarios: 999,
      ultimoComentarioId: 'forjado',
      ultimaAtividade: serverTimestamp(),
    }),
  );
});
test('13 nao permite trocar autor, editar ou apagar comentario', async () => {
  await assertFails(comment('Bob', 'fake', { autorId: 'Ana' }));
  await assertSucceeds(comment('Bob'));
  await assertFails(
    updateDoc(doc(dbFor('Bob'), 'forum', 'p1', 'comentarios', 'c1'), { texto: 'Alterado' }),
  );
  await assertFails(deleteDoc(doc(dbFor('Bob'), 'forum', 'p1', 'comentarios', 'c1')));
});
test('14 curtida/descurtida atualizam contador atomicamente', async () => {
  await assertSucceeds(like('Bob'));
  assert.equal((await getDoc(doc(dbFor('Ana'), 'forum', 'p1'))).data().totalCurtidas, 1);
  await assertSucceeds(like('Bob', true));
  assert.equal((await getDoc(doc(dbFor('Ana'), 'forum', 'p1'))).data().totalCurtidas, 0);
});
test('15 duplicar curtida ou alterar contador sozinho e negado', async () => {
  await assertSucceeds(like('Bob'));
  await assertFails(like('Bob'));
  await assertFails(
    updateDoc(doc(dbFor('Bob'), 'forum', 'p1'), { totalCurtidas: 22, ultimaCurtidaUid: 'Bob' }),
  );
});
test('16 documento de curtida isolado e negado', async () => {
  await assertFails(
    setDoc(doc(dbFor('Bob'), 'forum', 'p1', 'curtidas', 'Bob'), {
      usuarioId: 'Bob',
      criadoEm: serverTimestamp(),
    }),
  );
});
test('17 chat tem dois participantes ordenados e ID canonico', async () => {
  await createChat();
  await assertFails(
    setDoc(doc(dbFor('Ana'), 'conversas', 'Bob:Ana'), newConversation('Bob', 'Ana')),
  );
});
test('18 chat nao aceita terceiro participante nem conversa consigo', async () => {
  await assertFails(
    setDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob'), {
      ...newConversation(),
      participantes: ['Ana', 'Bob', 'Carol'],
    }),
  );
  await assertFails(
    setDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Ana'), newConversation('Ana', 'Ana')),
  );
});
test('19 leitura inicial inexistente so para UID contido no ID', async () => {
  const missing = await assertSucceeds(getDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob')));
  assert.equal(missing.exists(), false);
  await assertFails(getDoc(doc(dbFor('Carol'), 'conversas', 'Ana:Bob')));
});
test('20 inbox exige filtro por participante', async () => {
  await createChat();
  const db = dbFor('Ana');
  await assertSucceeds(
    getDocs(query(collection(db, 'conversas'), where('participantes', 'array-contains', 'Ana'))),
  );
  await assertFails(getDocs(collection(db, 'conversas')));
});
test('21 terceiro nao le conversa ou mensagens', async () => {
  await createChat();
  await assertSucceeds(send('Ana'));
  await assertFails(getDoc(doc(dbFor('Carol'), 'conversas', 'Ana:Bob')));
  await assertFails(getDoc(doc(dbFor('Carol'), 'conversas', 'Ana:Bob', 'mensagens', 'm1')));
});
test('22 participantes nao podem ser trocados depois', async () => {
  await createChat();
  await assertFails(
    updateDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob'), { participantes: ['Ana', 'Carol'] }),
  );
});
test('23 mensagem e resumo juntos permitidos nos dois sentidos', async () => {
  await createChat();
  await assertSucceeds(send('Ana', 'm1', 'Oi'));
  await assertSucceeds(send('Bob', 'm2', 'Tudo bem'));
  assert.equal(
    (await getDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob'))).data().ultimaMensagemAutorId,
    'Bob',
  );
});
test('24 mensagem isolada e resumo forjado sao negados', async () => {
  await createChat();
  const db = dbFor('Ana');
  await assertFails(
    setDoc(doc(db, 'conversas', 'Ana:Bob', 'mensagens', 'm1'), {
      autorId: 'Ana',
      texto: 'Ola',
      criadoEm: serverTimestamp(),
    }),
  );
  await assertFails(
    updateDoc(doc(db, 'conversas', 'Ana:Bob'), {
      ultimaMensagem: 'Forjada',
      ultimaMensagemId: 'fake',
      ultimaMensagemAutorId: 'Ana',
      atualizadoEm: serverTimestamp(),
    }),
  );
});
test('25 nao impersona remetente nem envia como terceiro', async () => {
  await createChat();
  await assertFails(send('Ana', 'm1', 'Ola', { autorId: 'Bob' }));
  await assertFails(send('Carol', 'm2'));
});
test('26 mensagens rejeitam excesso, edicao e exclusao', async () => {
  await createChat();
  await assertFails(send('Ana', 'big', 'x'.repeat(4001)));
  await assertSucceeds(send('Ana'));
  await assertFails(
    updateDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob', 'mensagens', 'm1'), { texto: 'Editada' }),
  );
  await assertFails(deleteDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob', 'mensagens', 'm1')));
});
test('27 bloqueio impede ambos os sentidos, mas preserva leitura do historico', async () => {
  await createChat();
  await assertSucceeds(send('Ana'));
  const db = dbFor('Bob');
  await assertSucceeds(
    setDoc(doc(db, 'usuarios', 'Bob', 'bloqueados', 'Ana'), {
      uid: 'Ana',
      criadoEm: serverTimestamp(),
    }),
  );
  await assertFails(send('Ana', 'm2'));
  await assertFails(send('Bob', 'm3'));
  await assertSucceeds(getDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob', 'mensagens', 'm1')));
  await assertSucceeds(deleteDoc(doc(db, 'usuarios', 'Bob', 'bloqueados', 'Ana')));
  await assertSucceeds(send('Ana', 'm4'));
});
test('28 novo chat nao contorna bloqueio preexistente', async () => {
  await assertSucceeds(
    setDoc(doc(dbFor('Bob'), 'usuarios', 'Bob', 'bloqueados', 'Ana'), {
      uid: 'Ana',
      criadoEm: serverTimestamp(),
    }),
  );
  await assertFails(setDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob'), newConversation()));
});
test('29 somente dono altera o proprio bloqueio', async () => {
  await assertFails(
    setDoc(doc(dbFor('Ana'), 'usuarios', 'Bob', 'bloqueados', 'Ana'), {
      uid: 'Ana',
      criadoEm: serverTimestamp(),
    }),
  );
});
test('30 recibo de leitura deve referenciar timestamp de mensagem existente', async () => {
  await createChat();
  await assertSucceeds(send('Ana'));
  const db = dbFor('Bob');
  const message = (await getDoc(doc(db, 'conversas', 'Ana:Bob', 'mensagens', 'm1'))).data();
  await assertSucceeds(
    setDoc(doc(db, 'conversas', 'Ana:Bob', 'leituras', 'Bob'), {
      mensagemId: 'm1',
      lidoEm: message.criadoEm,
    }),
  );
  await assertFails(
    setDoc(doc(db, 'conversas', 'Ana:Bob', 'leituras', 'Bob'), {
      mensagemId: 'm1',
      lidoEm: Timestamp.fromMillis(Date.now() + 60000),
    }),
  );
  await assertFails(
    setDoc(doc(dbFor('Ana'), 'conversas', 'Ana:Bob', 'leituras', 'Bob'), {
      mensagemId: 'm1',
      lidoEm: message.criadoEm,
    }),
  );
});
test('31 favoritos sao privados e nao podem ser escritos por outros', async () => {
  const db = dbFor('Ana');
  const data = { tipo: 'forum', refId: 'p1', titulo: 'Publicacao', criadoEm: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db, 'usuarios', 'Ana', 'favoritos', 'forum_p1'), data));
  await assertFails(getDoc(doc(dbFor('Bob'), 'usuarios', 'Ana', 'favoritos', 'forum_p1')));
  await assertFails(setDoc(doc(dbFor('Bob'), 'usuarios', 'Ana', 'favoritos', 'forum_p1'), data));
});
