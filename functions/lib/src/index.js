"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificarNovaPublicacaoForum = exports.notificarNovoComentarioForum = exports.notificarNovaMensagemChat = void 0;
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-functions/v2/firestore");
admin.initializeApp();
const db = admin.firestore();
const messaging = admin.messaging();
/**
 * Busca o nome público do usuário para exibição nas notificações.
 */
async function buscarNomeUsuario(uid) {
    try {
        const publicSnap = await db.doc(`perfisPublicos/${uid}`).get();
        if (publicSnap.exists) {
            const data = publicSnap.data();
            if (data?.nome && typeof data.nome === 'string') {
                return data.nome;
            }
        }
        const userSnap = await db.doc(`usuarios/${uid}`).get();
        if (userSnap.exists) {
            const data = userSnap.data();
            if (data?.nome && typeof data.nome === 'string') {
                return data.nome;
            }
        }
    }
    catch (error) {
        console.error(`Erro ao buscar nome do usuário ${uid}:`, error);
    }
    return 'Comunidade Mapeei';
}
/**
 * Verifica se o destinatário bloqueou o remetente da ação.
 */
async function verificarBloqueio(destinatarioUid, remetenteUid) {
    try {
        const snap = await db.doc(`usuarios/${destinatarioUid}/bloqueados/${remetenteUid}`).get();
        return snap.exists;
    }
    catch {
        return false;
    }
}
/**
 * Envia notificação push para todos os dispositivos ativos de um usuário.
 * Identifica e desativa tokens inválidos ou expirados automaticamente.
 */
async function enviarNotificacaoParaUsuario(destinatarioUid, payload) {
    try {
        const dispositivosSnap = await db
            .collection(`usuarios/${destinatarioUid}/dispositivos`)
            .where('ativo', '==', true)
            .get();
        if (dispositivosSnap.empty) {
            return;
        }
        const tokensMap = [];
        dispositivosSnap.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.fcmToken && typeof data.fcmToken === 'string' && data.fcmToken.trim().length > 0) {
                tokensMap.push({ docId: docSnap.id, token: data.fcmToken.trim() });
            }
        });
        if (tokensMap.length === 0)
            return;
        const tokens = tokensMap.map((t) => t.token);
        const message = {
            tokens,
            notification: {
                title: payload.titulo,
                body: payload.corpo,
            },
            data: payload.dados,
            android: {
                priority: 'high',
                notification: {
                    channelId: payload.canalId,
                    color: '#8D2857',
                    sound: 'default',
                },
            },
        };
        const response = await messaging.sendEachForMulticast(message);
        // Limpeza de tokens que se tornaram inválidos
        const batch = db.batch();
        let tokensInvalidosCount = 0;
        response.responses.forEach((res, idx) => {
            if (!res.success && res.error) {
                const code = res.error.code;
                if (code === 'messaging/invalid-registration-token' ||
                    code === 'messaging/registration-token-not-registered') {
                    const item = tokensMap[idx];
                    if (item) {
                        const ref = db.doc(`usuarios/${destinatarioUid}/dispositivos/${item.docId}`);
                        batch.update(ref, {
                            ativo: false,
                            desativadoEm: admin.firestore.FieldValue.serverTimestamp(),
                            motivo: code,
                        });
                        tokensInvalidosCount++;
                    }
                }
            }
        });
        if (tokensInvalidosCount > 0) {
            await batch.commit();
        }
    }
    catch (error) {
        console.error(`Erro ao enviar push para usuário ${destinatarioUid}:`, error);
    }
}
/**
 * Gatilho 1: Notificação de novas mensagens de chat.
 * Disparado ao criar documento em conversas/{conversaId}/mensagens/{messageId}
 */
exports.notificarNovaMensagemChat = (0, firestore_1.onDocumentCreated)('conversas/{conversaId}/mensagens/{messageId}', async (event) => {
    const data = event.data?.data();
    if (!data)
        return;
    const conversaId = event.params.conversaId;
    const messageId = event.params.messageId;
    const autorId = data.autorId;
    const texto = data.texto || '';
    if (!autorId || !texto)
        return;
    const conversaSnap = await db.doc(`conversas/${conversaId}`).get();
    if (!conversaSnap.exists)
        return;
    const conversaData = conversaSnap.data();
    const participantes = conversaData?.participantes || [];
    const destinatarioId = participantes.find((id) => id !== autorId);
    if (!destinatarioId)
        return;
    const bloqueado = await verificarBloqueio(destinatarioId, autorId);
    if (bloqueado)
        return;
    const nomeRemetente = await buscarNomeUsuario(autorId);
    const previa = texto.length > 120 ? `${texto.substring(0, 117)}...` : texto;
    await enviarNotificacaoParaUsuario(destinatarioId, {
        titulo: nomeRemetente,
        corpo: previa,
        dados: {
            tipo: 'chat',
            conversaId,
            remetenteId: autorId,
            mensagemId,
        },
        canalId: 'chat',
    });
});
/**
 * Gatilho 2: Notificação de novos comentários em tópicos do fórum.
 * Notifica o autor do tópico, participantes anteriores e usuários que favoritaram o tópico.
 */
exports.notificarNovoComentarioForum = (0, firestore_1.onDocumentCreated)('forum/{postId}/comentarios/{commentId}', async (event) => {
    const data = event.data?.data();
    if (!data)
        return;
    const postId = event.params.postId;
    const commentId = event.params.commentId;
    const autorComentarioId = data.autorId;
    const texto = data.texto || '';
    if (!autorComentarioId || !texto)
        return;
    const postSnap = await db.doc(`forum/${postId}`).get();
    if (!postSnap.exists)
        return;
    const postData = postSnap.data();
    const autorPostId = postData?.autorId || '';
    const tituloPost = postData?.titulo || 'Publicação no Fórum';
    const destinatariosSet = new Set();
    // 1. Autor do post
    if (autorPostId && autorPostId !== autorComentarioId) {
        destinatariosSet.add(autorPostId);
    }
    // 2. Outros participantes que comentaram
    try {
        const comentariosSnap = await db
            .collection(`forum/${postId}/comentarios`)
            .limit(50)
            .get();
        comentariosSnap.forEach((cDoc) => {
            const cAutorId = cDoc.data()?.autorId;
            if (cAutorId && cAutorId !== autorComentarioId) {
                destinatariosSet.add(cAutorId);
            }
        });
    }
    catch (e) {
        console.warn('Erro ao buscar participantes anteriores:', e);
    }
    // 3. Usuários que favoritaram este tópico
    try {
        const favoritosSnap = await db
            .collectionGroup('favoritos')
            .where('tipo', '==', 'forum')
            .where('refId', '==', postId)
            .limit(50)
            .get();
        favoritosSnap.forEach((favDoc) => {
            // ref do favorito: usuarios/{uid}/favoritos/{id}
            const userDocRef = favDoc.ref.parent.parent;
            if (userDocRef && userDocRef.id !== autorComentarioId) {
                destinatariosSet.add(userDocRef.id);
            }
        });
    }
    catch (e) {
        console.warn('Erro ao buscar favoritos do tópico:', e);
    }
    if (destinatariosSet.size === 0)
        return;
    const nomeComentador = await buscarNomeUsuario(autorComentarioId);
    const previa = texto.length > 90 ? `${texto.substring(0, 87)}...` : texto;
    for (const destUid of destinatariosSet) {
        const bloqueado = await verificarBloqueio(destUid, autorComentarioId);
        if (!bloqueado) {
            await enviarNotificacaoParaUsuario(destUid, {
                titulo: `Comentário em "${tituloPost}"`,
                corpo: `${nomeComentador}: ${previa}`,
                dados: {
                    tipo: 'forum_comentario',
                    postId,
                    comentarioId: commentId,
                },
                canalId: 'forum',
            });
        }
    }
});
/**
 * Gatilho 3: Notificação de nova publicação criada no fórum.
 * Notifica usuários que acompanham/favoritaram a região da publicação.
 */
exports.notificarNovaPublicacaoForum = (0, firestore_1.onDocumentCreated)('forum/{postId}', async (event) => {
    const data = event.data?.data();
    if (!data)
        return;
    const postId = event.params.postId;
    const autorPostId = data.autorId || '';
    const titulo = data.titulo || '';
    const regiao = data.regiao || '';
    if (!autorPostId || !titulo || !regiao)
        return;
    const destinatariosSet = new Set();
    try {
        // Usuários que favoritaram a região
        const favRegioesSnap = await db
            .collectionGroup('favoritos')
            .where('tipo', '==', 'regiao')
            .where('titulo', '==', regiao)
            .limit(100)
            .get();
        favRegioesSnap.forEach((favDoc) => {
            const userDocRef = favDoc.ref.parent.parent;
            if (userDocRef && userDocRef.id !== autorPostId) {
                destinatariosSet.add(userDocRef.id);
            }
        });
    }
    catch (e) {
        console.warn('Erro ao buscar favoritos da região:', e);
    }
    if (destinatariosSet.size === 0)
        return;
    for (const destUid of destinatariosSet) {
        await enviarNotificacaoParaUsuario(destUid, {
            titulo: `Nova publicação em ${regiao}`,
            corpo: titulo,
            dados: {
                tipo: 'forum_publicacao',
                postId,
                regiao,
            },
            canalId: 'forum',
        });
    }
});
//# sourceMappingURL=index.js.map