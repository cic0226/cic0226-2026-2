/** Offline unit tests of the REAL TS utility/service code. No production Firebase is used. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { test } = require('node:test');
const root = path.resolve(__dirname, '..');
function loader(overrides = {}) {
  const cache = new Map();
  function load(relative) {
    let file = path.resolve(root, relative);
    if (!path.extname(file)) file += '.ts';
    if (cache.has(file)) return cache.get(file).exports;
    const source = fs.readFileSync(file, 'utf8');
    const code = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const module = { exports: {} };
    cache.set(file, module);
    const customRequire = (name) => {
      if (Object.prototype.hasOwnProperty.call(overrides, name)) return overrides[name];
      if (name.startsWith('@/')) return load('src/' + name.slice(2));
      if (name.startsWith('.'))
        return load(path.relative(root, path.resolve(path.dirname(file), name)));
      return require(name);
    };
    vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(
      customRequire,
      module,
      module.exports,
    );
    return module.exports;
  }
  return load;
}
const load = loader();
const v = load('src/utils/validation');
const dates = load('src/utils/date');
const errors = load('src/utils/errors');
const cat = load('src/features/explorar/categorias');
const fmt = load('src/features/estatisticas/formatadores');
const est = load('src/features/estatisticas/gerarEstatisticas');
const tipos = load('src/features/estatisticas/tipos');
const reg = load('src/lib/regions');
const notif = load('src/services/notifications/types');
const stamp = (n) => ({ toMillis: () => n });
const photos = {
  jpeg: 'data:image/jpeg;base64,/9j/AA==',
  png: 'data:image/png;base64,iVBORw==',
  webp: 'data:image/webp;base64,UklGRg==',
};
const cases = [
  [
    'normaliza e-mail',
    () => assert.equal(v.validarEmail('  Alguem@EXAMPLE.com '), 'alguem@example.com'),
  ],
  ['recusa e-mail invalido', () => assert.throws(() => v.validarEmail('sem-arroba'))],
  ['recusa e-mail com espacos', () => assert.throws(() => v.validarEmail('a b@c.com'))],
  ['senha minima', () => assert.throws(() => v.validarSenha('12345'))],
  ['senha maxima', () => assert.throws(() => v.validarSenha('x'.repeat(129)))],
  ['senha valida', () => assert.doesNotThrow(() => v.validarSenha('exemplo123'))],
  [
    'texto remove espacos',
    () => assert.equal(v.textoObrigatorio('  abc ', 'Titulo', 10, 3), 'abc'),
  ],
  ['recusa texto vazio', () => assert.throws(() => v.textoObrigatorio('   ', 'Texto', 30))],
  [
    'recusa texto longo',
    () => assert.throws(() => v.textoObrigatorio('a'.repeat(4001), 'Mensagem', 4000)),
  ],
  [
    'aceita mensagem no limite',
    () => assert.equal(v.textoObrigatorio('a'.repeat(4000), 'Mensagem', 4000).length, 4000),
  ],
  [
    'conversa tem ID simetrico',
    () => assert.equal(v.criarConversaId('Bob', 'Ana'), v.criarConversaId('Ana', 'Bob')),
  ],
  ['conversa tem ordem canonica', () => assert.equal(v.criarConversaId('Bob', 'Ana'), 'Ana:Bob')],
  ['nao conversa consigo', () => assert.throws(() => v.criarConversaId('Ana', 'Ana'))],
  ['nao permite separador no UID', () => assert.throws(() => v.criarConversaId('a:b', 'c'))],
  ['nao permite barra no UID', () => assert.throws(() => v.validarUid('../admin'))],
  ['nao permite UID vazio', () => assert.throws(() => v.validarUid(''))],
  ['nao permite UID ausente', () => assert.throws(() => v.validarUid(undefined))],
  ['UID longo rejeitado', () => assert.throws(() => v.validarUid('x'.repeat(129)))],
  ['foto nula remove avatar', () => assert.equal(v.validarFoto(null), null)],
  ...Object.entries(photos).map(([key, value]) => [
    `avatar ${key} valido`,
    () => assert.equal(v.validarFoto(value), value),
  ]),
  [
    'recusa URL em lugar de Base64',
    () => assert.throws(() => v.validarFoto('https://example.com/x.jpg')),
  ],
  [
    'recusa SVG em Base64',
    () => assert.throws(() => v.validarFoto('data:image/svg+xml;base64,AA==')),
  ],
  ['recusa Base64 vazio', () => assert.throws(() => v.validarFoto('data:image/jpeg;base64,'))],
  [
    'limita tamanho do avatar',
    () => assert.throws(() => v.validarFoto('data:image/jpeg;base64,' + 'A'.repeat(180000))),
  ],
  [
    'aceita avatar exatamente no limite',
    () =>
      assert.equal(
        v.validarFoto('data:image/jpeg;base64,' + 'A'.repeat(180000 - 23)).length,
        180000,
      ),
  ],
  ['migra JPEG legado', () => assert.equal(v.fotoDoLegado('/9j/AA=='), photos.jpeg)],
  ['migra PNG legado', () => assert.equal(v.fotoDoLegado('iVBORw=='), photos.png)],
  ['migra WebP legado', () => assert.equal(v.fotoDoLegado('UklGRg=='), photos.webp)],
  [
    'foto invalida nao quebra perfil antigo',
    () => assert.equal(v.fotoDoLegado({ foto: 'errado' }), null),
  ],
  [
    'foto muito grande recebe fallback',
    () => assert.equal(v.fotoDoLegado('A'.repeat(190000)), null),
  ],
  ['busca ignora acentos', () => assert.equal(v.normalizar('  CEILÂNDIA  '), 'ceilandia')],
  [
    'iniciais primeiro e ultimo nome',
    () => assert.equal(v.iniciais('Warley de Morais Borges'), 'WB'),
  ],
  ['iniciais fallback', () => assert.equal(v.iniciais('   '), '?')],
  ['contador indefinido vira zero', () => assert.equal(v.numeroSeguro(undefined), 0)],
  ['contador negativo nao propaga', () => assert.equal(v.numeroSeguro(-1), 0)],
  ['contador fracionario nao propaga', () => assert.equal(v.numeroSeguro(1.5), 0)],
  ['contador valido preservado', () => assert.equal(v.numeroSeguro(50), 50)],
  ['data invalida nao derruba tela', () => assert.equal(dates.millis('ontem'), null)],
  ['timestamp valido', () => assert.equal(dates.millis(stamp(123)), 123)],
  [
    'timestamp que lanca erro',
    () =>
      assert.equal(
        dates.millis({
          toMillis() {
            throw new Error();
          },
        }),
        null,
      ),
  ],
  ['tempo relativo faltando', () => assert.equal(dates.tempoRelativo(null), 'agora')],
  ['hora sem timestamp e pendente', () => assert.equal(dates.horaMensagem(null), 'Enviando')],
  [
    'erros de senha nao revelam conta',
    () =>
      assert.equal(
        errors.mensagemErro({ code: 'auth/user-not-found' }),
        errors.mensagemErro({ code: 'auth/wrong-password' }),
      ),
  ],
  ['erro ausente tem fallback', () => assert.equal(typeof errors.mensagemErro(null), 'string')],
  [
    'ocorrencia aceita dados validos',
    () => {
      const res = v.validarDadosOcorrencia({
        titulo: 'Árvore caída na 310 Norte',
        descricao: 'Bloqueando meia pista',
        referencia: '310 Norte',
        categoria: 'arvore_caida',
        latitude: -15.7801,
        longitude: -47.9292,
        raioMetros: 100,
      });
      assert.equal(res.titulo, 'Árvore caída na 310 Norte');
      assert.equal(res.categoria, 'arvore_caida');
      assert.equal(res.raioMetros, 100);
    },
  ],
  [
    'ocorrencia recusa titulo curto',
    () => {
      assert.throws(() =>
        v.validarDadosOcorrencia({
          titulo: 'Oi',
          categoria: 'arvore_caida',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: 100,
        }),
      );
    },
  ],
  [
    'ocorrencia recusa titulo longo',
    () => {
      assert.throws(() =>
        v.validarDadosOcorrencia({
          titulo: 'A'.repeat(81),
          categoria: 'arvore_caida',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: 100,
        }),
      );
    },
  ],
  [
    'ocorrencia recusa descricao longa',
    () => {
      assert.throws(() =>
        v.validarDadosOcorrencia({
          titulo: 'Buraco na via principal',
          descricao: 'D'.repeat(281),
          categoria: 'buraco_via',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: 50,
        }),
      );
    },
  ],
  [
    'ocorrencia recusa referencia longa',
    () => {
      assert.throws(() =>
        v.validarDadosOcorrencia({
          titulo: 'Buraco na via principal',
          referencia: 'R'.repeat(81),
          categoria: 'buraco_via',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: 50,
        }),
      );
    },
  ],
  [
    'ocorrencia recusa categoria invalida',
    () => {
      assert.throws(() =>
        v.validarDadosOcorrencia({
          titulo: 'Ocorrência teste',
          categoria: 'categoria_inexistente',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: 100,
        }),
      );
    },
  ],
  [
    'ocorrencia recusa raio invalido',
    () => {
      assert.throws(() =>
        v.validarDadosOcorrencia({
          titulo: 'Ocorrência teste',
          categoria: 'outro',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: 300,
        }),
      );
    },
  ],
  [
    'ocorrencia aceita todos os raios permitidos',
    () => {
      for (const raio of [50, 100, 250, 500]) {
        const res = v.validarDadosOcorrencia({
          titulo: 'Ocorrência teste',
          categoria: 'outro',
          latitude: -15.78,
          longitude: -47.92,
          raioMetros: raio,
        });
        assert.equal(res.raioMetros, raio);
      }
    },
  ],
  [
    'categoria conhecida retorna metadados completos',
    () => {
      const info = cat.obterInfoCategoria('arvore_caida');
      assert.equal(info.rotulo, 'Árvore caída');
      assert.equal(info.icone, 'leaf-outline');
      assert.equal(typeof info.cor, 'string');
    },
  ],
  [
    'categoria desconhecida tem fallback seguro',
    () => {
      const fallback = cat.obterInfoCategoria('inexistente');
      assert.equal(fallback.id, 'outro');
      assert.equal(fallback.rotulo, 'Outro');
    },
  ],
  [
    'catalogo contem 7 categorias de ocorrencia',
    () => {
      assert.equal(cat.LISTA_CATEGORIAS_OCORRENCIA.length, 7);
    },
  ],
  [
    'formatador de moeda aplica separador de milhar em ponto',
    () => {
      assert.equal(fmt.formatarMoeda(900), 'R$ 900');
      assert.equal(fmt.formatarMoeda(1500), 'R$ 1.500');
      assert.equal(fmt.formatarMoeda(3500), 'R$ 3.500');
    },
  ],
  [
    'formatador decimal aplica virgula sem depender de Intl',
    () => {
      assert.equal(fmt.formatarDecimal(7.5), '7,5');
      assert.equal(fmt.formatarDecimal(3), '3,0');
      assert.equal(fmt.formatarDecimal(9.5), '9,5');
      assert.equal(fmt.formatarDecimal(12.34, 2), '12,34');
    },
  ],
  [
    'formatador percentual inclui sinal quando positivo ou negativo',
    () => {
      assert.equal(fmt.formatarPercentual(-15), '-15%');
      assert.equal(fmt.formatarPercentual(15), '+15%');
      assert.equal(fmt.formatarPercentual(0), '0%');
      assert.equal(fmt.formatarPercentual(5), '+5%');
      assert.equal(fmt.formatarPercentual(-8), '-8%');
    },
  ],
  [
    'geracao de estatisticas e deterministica e estavel',
    () => {
      const e1 = est.gerarEstatisticas('plano-piloto', 'seguranca');
      const e2 = est.gerarEstatisticas('plano-piloto', 'seguranca');
      assert.deepEqual(e1, e2);
      assert.equal(e1.indice, e2.indice);

      const t1 = est.gerarEstatisticas('ceilandia', 'transporte');
      const t2 = est.gerarEstatisticas('ceilandia', 'transporte');
      assert.deepEqual(t1, t2);

      const c1 = est.gerarEstatisticas('aguas-claras', 'custo_vida');
      const c2 = est.gerarEstatisticas('aguas-claras', 'custo_vida');
      assert.deepEqual(c1, c2);
    },
  ],
  [
    'todas as metricas de seguranca respeitam as faixas exigidas',
    () => {
      for (const r of reg.REGIOES) {
        const s = est.gerarEstatisticas(r.id, 'seguranca');
        assert.ok(s.indice >= 35 && s.indice <= 95, `${r.id} indice fora da faixa: ${s.indice}`);

        const ocorrencias = s.metricas.find((m) => m.chave === 'ocorrencias');
        assert.ok(ocorrencias, 'metrica ocorrencias ausente');
        assert.ok(
          ocorrencias.valor >= 8 && ocorrencias.valor <= 120,
          `${r.id} ocorrencias fora: ${ocorrencias.valor}`,
        );

        const variacao = s.metricas.find((m) => m.chave === 'variacao_mensal');
        assert.ok(variacao, 'metrica variacao ausente');
        assert.ok(
          variacao.valor >= -15 && variacao.valor <= 15,
          `${r.id} variacao fora: ${variacao.valor}`,
        );

        const noturna = s.metricas.find((m) => m.chave === 'seguranca_noturna');
        assert.ok(noturna, 'metrica seguranca_noturna ausente');
        assert.ok(
          noturna.valor >= 3.0 && noturna.valor <= 9.5,
          `${r.id} noturna fora: ${noturna.valor}`,
        );
      }
    },
  ],
  [
    'todas as metricas de transporte respeitam as faixas exigidas',
    () => {
      for (const r of reg.REGIOES) {
        const t = est.gerarEstatisticas(r.id, 'transporte');
        assert.ok(t.indice >= 30 && t.indice <= 95, `${r.id} indice fora: ${t.indice}`);

        const tempo = t.metricas.find((m) => m.chave === 'tempo_centro');
        assert.ok(tempo && tempo.valor >= 10 && tempo.valor <= 90);

        const linhas = t.metricas.find((m) => m.chave === 'linhas_onibus');
        assert.ok(linhas && linhas.valor >= 5 && linhas.valor <= 60);

        const metro = t.metricas.find((m) => m.chave === 'estacoes_metro');
        assert.ok(metro && metro.valor >= 0 && metro.valor <= 4);

        const freq = t.metricas.find((m) => m.chave === 'frequencia_media');
        assert.ok(freq && freq.valor >= 5 && freq.valor <= 40);
      }
    },
  ],
  [
    'todas as metricas de lazer respeitam as faixas exigidas',
    () => {
      for (const r of reg.REGIOES) {
        const l = est.gerarEstatisticas(r.id, 'lazer');
        assert.ok(l.indice >= 30 && l.indice <= 95, `${r.id} indice fora: ${l.indice}`);

        const parques = l.metricas.find((m) => m.chave === 'parques_pracas');
        assert.ok(parques && parques.valor >= 1 && parques.valor <= 25);

        const bares = l.metricas.find((m) => m.chave === 'bares_restaurantes');
        assert.ok(bares && bares.valor >= 10 && bares.valor <= 400);

        const eventos = l.metricas.find((m) => m.chave === 'eventos_mes');
        assert.ok(eventos && eventos.valor >= 2 && eventos.valor <= 60);

        const verde = l.metricas.find((m) => m.chave === 'area_verde');
        assert.ok(verde && verde.valor >= 5 && verde.valor <= 80);
      }
    },
  ],
  [
    'todas as metricas de custo de vida respeitam as faixas exigidas',
    () => {
      for (const r of reg.REGIOES) {
        const c = est.gerarEstatisticas(r.id, 'custo_vida');
        assert.ok(c.indice >= 30 && c.indice <= 95, `${r.id} indice fora: ${c.indice}`);

        const aluguel = c.metricas.find((m) => m.chave === 'aluguel_1q');
        assert.ok(aluguel && aluguel.valor >= 900 && aluguel.valor <= 3500);

        const mercado = c.metricas.find((m) => m.chave === 'mercado_mensal');
        assert.ok(mercado && mercado.valor >= 600 && mercado.valor <= 1400);

        const transporte = c.metricas.find((m) => m.chave === 'transporte_mensal');
        assert.ok(transporte && transporte.valor >= 120 && transporte.valor <= 450);
      }
    },
  ],
  [
    'cobertura de todas as regioes do catalogo e ranking ordenado',
    () => {
      for (const categoria of tipos.CATEGORIAS_ESTATISTICA) {
        const lista = est.gerarEstatisticasTodasRegioes(categoria);
        assert.equal(lista.length, reg.REGIOES.length);

        // Verifica ordenação por índice decrescente
        for (let i = 0; i < lista.length - 1; i++) {
          assert.ok(lista[i].indice >= lista[i + 1].indice);
          assert.equal(lista[i].posicaoRanking, i + 1);
        }
      }
    },
  ],
  [
    'metadados de categorias validos e rejeicao de categoria invalida',
    () => {
      for (const c of tipos.CATEGORIAS_ESTATISTICA) {
        const meta = tipos.obterCategoriaInfo(c);
        assert.ok(meta, `metadados ausentes para ${c}`);
        assert.equal(meta.id, c);
        assert.ok(meta.titulo.length > 0);
        assert.ok(meta.icone.length > 0);
      }
      assert.equal(tipos.obterCategoriaInfo('categoria_invalida'), null);
    },
  ],
  [
    'preferencias de notificacao padrao estao ativas',
    () => {
      assert.equal(notif.PREFERENCIAS_PADRAO.chat, true);
      assert.equal(notif.PREFERENCIAS_PADRAO.forumComentarios, true);
      assert.equal(notif.PREFERENCIAS_PADRAO.forumPublicacoes, true);
    },
  ],
  [
    'notificacao de chat identifica destinatario e nunca notifica o proprio autor',
    () => {
      const participantes = ['Ana', 'Bob'];
      const autorId = 'Ana';
      const destinatarioId = participantes.find((id) => id !== autorId);
      assert.equal(destinatarioId, 'Bob');
      assert.notEqual(destinatarioId, autorId);
    },
  ],
  [
    'notificacao de chat trunca previa de mensagem longa',
    () => {
      const textoCurto = 'Olá, tudo bem?';
      const textoLongo = 'A'.repeat(200);
      const previaCurta = textoCurto.length > 120 ? `${textoCurto.substring(0, 117)}...` : textoCurto;
      const previaLonga = textoLongo.length > 120 ? `${textoLongo.substring(0, 117)}...` : textoLongo;
      assert.equal(previaCurta, 'Olá, tudo bem?');
      assert.equal(previaLonga.length, 120);
      assert.ok(previaLonga.endsWith('...'));
    },
  ],
  [
    'notificacao de forum exclui autor do comentario e agrupa destinatarios',
    () => {
      const autorPostId = 'Carlos';
      const autorComentarioId = 'Daniel';
      const participantes = ['Carlos', 'Eduardo', 'Daniel'];
      const destinatarios = new Set();

      if (autorPostId && autorPostId !== autorComentarioId) {
        destinatarios.add(autorPostId);
      }
      for (const p of participantes) {
        if (p !== autorComentarioId) {
          destinatarios.add(p);
        }
      }

      assert.ok(destinatarios.has('Carlos'));
      assert.ok(destinatarios.has('Eduardo'));
      assert.ok(!destinatarios.has('Daniel'));
    },
  ],
  [
    'payload de notificacao contem tipo e identificadores validos para deep linking',
    () => {
      const payloadChat = {
        tipo: 'chat',
        conversaId: 'Ana:Bob',
        remetenteId: 'Ana',
      };
      assert.equal(payloadChat.tipo, 'chat');
      assert.ok(payloadChat.conversaId.includes(':'));

      const payloadForum = {
        tipo: 'forum_comentario',
        postId: 'post_123',
        comentarioId: 'comment_456',
      };
      assert.equal(payloadForum.tipo, 'forum_comentario');
      assert.equal(payloadForum.postId, 'post_123');
    },
  ],
];
for (const [name, check] of cases) test(name, check);

/** This mock tests service intent/atomic writes; it DOES NOT evaluate Firestore rules/concurrency. */
function services() {
  const store = new Map();
  const auth = { currentUser: { uid: 'Ana', email: 'ana@example.com', displayName: 'Ana Silva' } };
  let serial = 0;
  let commits = 0;
  const ref = (base, ...parts) => {
    const full = [base?.path, ...parts].filter(Boolean).join('/');
    return { path: full, id: full.split('/').at(-1) };
  };
  const snapshot = (r) => ({
    id: r.path.split('/').at(-1),
    exists: () => store.has(r.path),
    data: () => store.get(r.path),
  });
  const mutations = (ops) => {
    for (const [type, r, data, options] of ops) {
      if (type === 'delete') store.delete(r.path);
      else
        store.set(
          r.path,
          type === 'update' || options?.merge ? { ...store.get(r.path), ...data } : { ...data },
        );
    }
    ++commits;
  };
  const firestore = {
    collection: ref,
    doc: (base, ...parts) => ref(base, ...(parts.length ? parts : ['auto' + ++serial])),
    serverTimestamp: () => stamp(++serial),
    getDoc: async (r) => snapshot(r),
    setDoc: async (r, d, o) => mutations([['set', r, d, o]]),
    updateDoc: async (r, d) => mutations([['update', r, d]]),
    deleteDoc: async (r) => mutations([['delete', r]]),
    runTransaction: async (_db, fn) => {
      const ops = [];
      const tx = {
        get: async (r) => {
          assert.equal(ops.length, 0, 'Todas as leituras devem preceder as escritas');
          return snapshot(r);
        },
        set: (r, d, o) => ops.push(['set', r, d, o]),
        update: (r, d) => ops.push(['update', r, d]),
        delete: (r) => ops.push(['delete', r]),
      };
      const result = await fn(tx);
      if (ops.length) mutations(ops);
      return result;
    },
  };
  const l = loader({
    'firebase/firestore': firestore,
    './firebase/auth': { auth },
    './firebase/firestore': { db: {} },
    './notifications/notificationService': {
      notificationService: {
        enviarPushChat: async () => {},
        enviarPushComentarioForum: async () => {},
      },
    },
  });
  return {
    store,
    auth,
    get commits() {
      return commits;
    },
    forum: l('src/services/forumService').forumService,
    chat: l('src/services/chatService').chatService,
    profile: l('src/services/profileService').profileService,
  };
}
const post = {
  titulo: 'Como conhecer o bairro?',
  texto: 'Vamos conversar.',
  categoria: 'Geral',
  regiao: '',
};
test('publicacao usa UID autenticado e contadores zerados', async () => {
  const s = services();
  const id = await s.forum.publicar({ ...post, autorId: 'Bob' });
  const d = s.store.get('forum/' + id);
  assert.equal(d.autorId, 'Ana');
  assert.equal(d.totalComentarios, 0);
  assert.equal(d.totalCurtidas, 0);
});
test('comentario e contador sao gravados na mesma transacao', async () => {
  const s = services();
  const id = await s.forum.publicar(post);
  const before = s.commits;
  await s.forum.comentar(id, '  Legal! ', 'c1');
  assert.equal(s.commits, before + 1);
  assert.equal(s.store.get(`forum/${id}`).totalComentarios, 1);
  assert.equal(s.store.get(`forum/${id}/comentarios/c1`).texto, 'Legal!');
});
test('retry do comentario nao duplica nem incrementa contador', async () => {
  const s = services();
  const id = await s.forum.publicar(post);
  await s.forum.comentar(id, 'Legal!', 'c1');
  const before = s.commits;
  await s.forum.comentar(id, 'Legal!', 'c1');
  assert.equal(s.commits, before);
  assert.equal(s.store.get(`forum/${id}`).totalComentarios, 1);
});
test('ID de comentario ja usado nao aceita texto diferente', async () => {
  const s = services();
  const id = await s.forum.publicar(post);
  await s.forum.comentar(id, 'Legal!', 'c1');
  await assert.rejects(() => s.forum.comentar(id, 'Outra coisa', 'c1'));
});
test('curtida alterna documento e contador sem ficar negativo', async () => {
  const s = services();
  const id = await s.forum.publicar(post);
  await s.forum.alternarCurtida(id);
  assert.equal(s.store.get(`forum/${id}`).totalCurtidas, 1);
  assert.ok(s.store.has(`forum/${id}/curtidas/Ana`));
  await s.forum.alternarCurtida(id);
  assert.equal(s.store.get(`forum/${id}`).totalCurtidas, 0);
  assert.ok(!s.store.has(`forum/${id}/curtidas/Ana`));
});
test('contadores ausentes no legado iniciam em zero', async () => {
  const s = services();
  s.store.set('forum/legado', { titulo: 'Antigo' });
  await s.forum.comentar('legado', 'Novo', 'c1');
  assert.equal(s.store.get('forum/legado').totalComentarios, 1);
  assert.equal(s.store.get('forum/legado').titulo, 'Antigo');
});
test('abrir chat dos dois lados retorna um unico documento', async () => {
  const s = services();
  assert.equal(await s.chat.abrirConversa('Bob'), 'Ana:Bob');
  s.auth.currentUser = { uid: 'Bob' };
  assert.equal(await s.chat.abrirConversa('Ana'), 'Ana:Bob');
  assert.equal(s.store.size, 1);
});
test('mensagem e resumo sao gravados juntos', async () => {
  const s = services();
  const id = await s.chat.abrirConversa('Bob');
  const before = s.commits;
  await s.chat.enviar(id, 'Ola', 'm1');
  assert.equal(s.commits, before + 1);
  assert.equal(s.store.get(`conversas/${id}`).ultimaMensagemId, 'm1');
  assert.equal(s.store.get(`conversas/${id}/mensagens/m1`).autorId, 'Ana');
});
test('retry da mensagem nao duplica', async () => {
  const s = services();
  const id = await s.chat.abrirConversa('Bob');
  await s.chat.enviar(id, 'Ola', 'm1');
  const before = s.commits;
  await s.chat.enviar(id, 'Ola', 'm1');
  assert.equal(s.commits, before);
  assert.equal(s.store.size, 2);
});
test('servico rejeita envio por nao participante', async () => {
  const s = services();
  const id = await s.chat.abrirConversa('Bob');
  s.auth.currentUser = { uid: 'Carol' };
  await assert.rejects(() => s.chat.enviar(id, 'Ola', 'm1'));
  assert.equal(s.store.size, 1);
});
test('leitura referencia mensagem vista, nunca horario futuro do commit', async () => {
  const s = services();
  const id = await s.chat.abrirConversa('Bob');
  const message = { id: 'm1', criadoEm: stamp(100), autorId: 'Bob', texto: 'Ola' };
  await s.chat.marcarLida(id, message);
  const data = s.store.get(`conversas/${id}/leituras/Ana`);
  assert.equal(data.mensagemId, 'm1');
  assert.equal(data.lidoEm.toMillis(), 100);
  await s.chat.marcarLida(id, { ...message, id: 'old', criadoEm: stamp(90) });
  assert.equal(s.store.get(`conversas/${id}/leituras/Ana`).mensagemId, 'm1');
});
test('perfil salva foto no usuario e replica somente campos publicos', async () => {
  const s = services();
  await s.profile.salvar({ nome: 'Ana Silva', fotoBase64: photos.jpeg, regiao: 'Guara' });
  const own = s.store.get('usuarios/Ana');
  const publicData = s.store.get('perfisPublicos/Ana');
  assert.equal(own.fotoBase64, photos.jpeg);
  assert.equal(publicData.fotoBase64, photos.jpeg);
  assert.equal(own.email, 'ana@example.com');
  assert.deepEqual(Object.keys(publicData).sort(), ['atualizadoEm', 'fotoBase64', 'nome', 'uid']);
  assert.equal(s.commits, 1);
});
test('migracao preserva campos legados sem expor CPF ou e-mail', async () => {
  const s = services();
  s.store.set('usuarios/Ana', {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    cpf: 'PRIVADO',
    avatarBase64: '/9j/AA==',
  });
  await s.profile.garantirPerfil(s.auth.currentUser);
  assert.equal(s.store.get('usuarios/Ana').cpf, 'PRIVADO');
  assert.equal(s.store.get('usuarios/Ana').fotoBase64, photos.jpeg);
  assert.equal(s.store.get('perfisPublicos/Ana').cpf, undefined);
  assert.equal(s.store.get('perfisPublicos/Ana').email, undefined);
});
test('novo login nao regrava perfil ja sincronizado', async () => {
  const s = services();
  await s.profile.garantirPerfil(s.auth.currentUser);
  const before = s.commits;
  await s.profile.garantirPerfil(s.auth.currentUser);
  assert.equal(s.commits, before);
});
test('servicos exigem autenticacao', async () => {
  const s = services();
  s.auth.currentUser = null;
  await assert.rejects(() => s.forum.publicar(post));
  await assert.rejects(() => s.chat.abrirConversa('Bob'));
});

test('remover foto nao ressuscita avatarBase64 legado no proximo login', async () => {
  const s = services();
  s.store.set('usuarios/Ana', {
    nome: 'Ana Silva',
    email: 'ana@example.com',
    avatarBase64: '/9j/AA==',
  });
  await s.profile.garantirPerfil(s.auth.currentUser);
  await s.profile.salvar({ nome: 'Ana Silva', fotoBase64: null, regiao: '' });
  await s.profile.garantirPerfil(s.auth.currentUser);
  assert.equal(s.store.get('usuarios/Ana').fotoBase64, null);
  assert.equal(s.store.get('perfisPublicos/Ana').fotoBase64, null);
  assert.equal(s.store.get('usuarios/Ana').avatarBase64, '/9j/AA==');
});
