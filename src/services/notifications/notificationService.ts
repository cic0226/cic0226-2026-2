import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Alert, Platform } from 'react-native';

import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db } from '@/services/firebase/firebase';
import type {
  DadosNotificacao,
  MensagemPushLocal,
} from './types';

const STORAGE_DEVICE_ID_KEY = '@mapeei:device_id';
const STORAGE_EXPO_TOKEN_KEY = '@mapeei:expo_push_token';
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHANNEL_CHAT = 'chat_v2';
const CHANNEL_FORUM = 'forum_v2';
const MAX_TOKENS_POR_USUARIO = 5;
const MAX_MENSAGENS_POR_REQUISICAO = 100;

let avisoPermissaoNegadaExibido = false;

// Handler em foreground: garante exibição visual (banner/lista) e som com o app aberto
if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        priority: Notifications.AndroidNotificationPriority.HIGH,
      }),
    });
  } catch {
    // Handler configurado com segurança
  }
}

/**
 * Obtém ou gera um ID persistente para este dispositivo físico.
 */
export async function obterDeviceId(): Promise<string> {
  try {
    const salvo = await AsyncStorage.getItem(STORAGE_DEVICE_ID_KEY);
    if (salvo && salvo.trim().length > 0) {
      return salvo;
    }
    const novoId = `dev_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
    await AsyncStorage.setItem(STORAGE_DEVICE_ID_KEY, novoId);
    return novoId;
  } catch {
    return `dev_fallback_${Date.now()}`;
  }
}

/**
 * Cria canais de notificação específicos no Android ('chat_v2' e 'forum_v2') com importância máxima.
 */
export async function configurarCanaisAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    await Notifications.setNotificationChannelAsync(CHANNEL_CHAT, {
      name: 'Mensagens do Chat',
      description: 'Notificações de novas mensagens recebidas',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#8D2857',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });

    await Notifications.setNotificationChannelAsync(CHANNEL_FORUM, {
      name: 'Fórum da Comunidade',
      description: 'Notificações de respostas no fórum',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#8D2857',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });
  } catch {
    // Falha não-bloqueante ao registrar canais
  }
}

// Garante criação dos canais na inicialização do app (antes de qualquer notificação)
if (Platform.OS === 'android') {
  void configurarCanaisAndroid();
}

interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: {
    error?: string;
  };
}

async function enviarParaExpoPushService(
  mensagens: Array<{
    to: string;
    title: string;
    body: string;
    sound: 'default';
    priority: 'high';
    channelId: string;
    data: Record<string, string>;
  }>,
): Promise<ExpoPushTicket[]> {
  const todosTickets: ExpoPushTicket[] = [];

  for (let i = 0; i < mensagens.length; i += MAX_MENSAGENS_POR_REQUISICAO) {
    const lote = mensagens.slice(i, i + MAX_MENSAGENS_POR_REQUISICAO);

    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(lote),
    });

    const json = (await response.json().catch(() => null)) as
      | { data?: ExpoPushTicket[] }
      | null;

    const tickets = Array.isArray(json?.data) ? json.data : [];
    for (const ticket of tickets) {
      todosTickets.push(ticket);
      if (ticket.status === 'error' && __DEV__) {
        console.warn(
          '[Push] Erro no ticket Expo:',
          ticket.details?.error ?? 'erro_desconhecido',
          ticket.message ?? '',
        );
      }
    }
  }

  return todosTickets;
}

async function atualizarTokensPushUsuario(
  uid: string,
  tokenAdicionar?: string,
  tokenRemover?: string,
): Promise<void> {
  const ref = doc(db, 'tokensPush', uid);
  const snap = await getDoc(ref);
  const existentes = snap.exists() && Array.isArray(snap.data()?.tokens)
    ? (snap.data().tokens as unknown[]).filter(
        (t): t is string => typeof t === 'string' && t.trim().length > 0,
      )
    : [];

  let atualizados = [...existentes];

  if (tokenRemover) {
    atualizados = atualizados.filter((t) => t !== tokenRemover);
  }

  if (tokenAdicionar) {
    atualizados = atualizados.filter((t) => t !== tokenAdicionar);
    atualizados.push(tokenAdicionar);
    if (atualizados.length > MAX_TOKENS_POR_USUARIO) {
      atualizados = atualizados.slice(-MAX_TOKENS_POR_USUARIO);
    }
  }

  await setDoc(ref, {
    tokens: atualizados,
    atualizadoEm: serverTimestamp(),
  });
}

async function buscarNomePublico(uid: string): Promise<string> {
  try {
    const perfilSnap = await getDoc(doc(db, 'perfisPublicos', uid));
    if (perfilSnap.exists()) {
      const nome = perfilSnap.data()?.nome;
      if (typeof nome === 'string' && nome.trim().length > 0) {
        return nome.trim();
      }
    }
  } catch {
    // Fallback seguro
  }
  return 'Mapeei';
}

export const notificationService = {
  /**
   * Solicita permissão de notificações (POST_NOTIFICATIONS no Android 13+) com aviso claro se negada.
   */
  async solicitarPermissoes(): Promise<boolean> {
    if (Platform.OS !== 'android') return false;

    try {
      await configurarCanaisAndroid();
      const { status: statusAtual } = await Notifications.getPermissionsAsync();
      let statusFinal = statusAtual;

      if (statusAtual !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        statusFinal = status;
      }

      if (statusFinal !== 'granted') {
        if (!avisoPermissaoNegadaExibido) {
          avisoPermissaoNegadaExibido = true;
          Alert.alert(
            'Notificações desativadas',
            'Ative as notificações nas configurações do sistema para receber alertas de novas mensagens e respostas no fórum.',
          );
        }
        return false;
      }

      return true;
    } catch {
      return false;
    }
  },

  /**
   * Obtém o Expo Push Token (integrado ao FCM V1 via google-services.json + EAS).
   */
  async obterToken(): Promise<{ expoPushToken: string } | null> {
    if (Platform.OS !== 'android' || !Device.isDevice) return null;

    try {
      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfig?.projectId;

      if (!projectId || typeof projectId !== 'string') {
        return null;
      }

      const expoPush = await Notifications.getExpoPushTokenAsync({ projectId });
      const token = typeof expoPush.data === 'string' ? expoPush.data.trim() : '';
      return token ? { expoPushToken: token } : null;
    } catch {
      return null;
    }
  },

  /**
   * Registra o dispositivo em `usuarios/{uid}/dispositivos/{deviceId}` e atualiza `tokensPush/{uid}`.
   */
  async registrarDispositivo(uid: string): Promise<string | null> {
    if (Platform.OS !== 'android' || !uid) return null;

    try {
      const permitida = await this.solicitarPermissoes();
      if (!permitida) return null;

      const tokens = await this.obterToken();
      if (!tokens?.expoPushToken) return null;

      const deviceId = await obterDeviceId();
      await AsyncStorage.setItem(STORAGE_EXPO_TOKEN_KEY, tokens.expoPushToken);

      const ref = doc(db, 'usuarios', uid, 'dispositivos', deviceId);
      await setDoc(
        ref,
        {
          deviceId,
          expoPushToken: tokens.expoPushToken,
          plataforma: 'android',
          ativo: true,
          atualizadoEm: serverTimestamp(),
        },
        { merge: true },
      );

      await atualizarTokensPushUsuario(uid, tokens.expoPushToken);
      return deviceId;
    } catch {
      return null;
    }
  },

  /**
   * Escuta renovações do token no dispositivo e ressincroniza o Expo Push Token.
   */
  observarAtualizacaoToken(uid: string): () => void {
    if (Platform.OS !== 'android' || !uid) return () => {};

    try {
      const sub = Notifications.addPushTokenListener(() => {
        void this.registrarDispositivo(uid);
      });

      return () => {
        sub.remove();
      };
    } catch {
      return () => {};
    }
  },

  /**
   * No logout, marca o dispositivo como inativo e remove o token de `tokensPush/{uid}`.
   */
  async desativarDispositivo(uid: string): Promise<void> {
    if (Platform.OS !== 'android' || !uid) return;

    try {
      const deviceId = await obterDeviceId();
      const ref = doc(db, 'usuarios', uid, 'dispositivos', deviceId);
      await updateDoc(ref, {
        ativo: false,
        atualizadoEm: serverTimestamp(),
      });
    } catch {
      // Ignora erro se documento já não existir
    }

    try {
      const tokenSalvo = await AsyncStorage.getItem(STORAGE_EXPO_TOKEN_KEY);
      if (tokenSalvo) {
        await atualizarTokensPushUsuario(uid, undefined, tokenSalvo.trim());
      }
    } catch {
      // Falha não-bloqueante ao remover token de tokensPush
    }
  },

  /**
   * Remove completamente o dispositivo do Firestore se solicitado.
   */
  async removerDispositivo(uid: string): Promise<void> {
    if (Platform.OS !== 'android' || !uid) return;

    try {
      const deviceId = await obterDeviceId();
      await deleteDoc(doc(db, 'usuarios', uid, 'dispositivos', deviceId));
      const tokenSalvo = await AsyncStorage.getItem(STORAGE_EXPO_TOKEN_KEY);
      if (tokenSalvo) {
        await atualizarTokensPushUsuario(uid, undefined, tokenSalvo.trim());
      }
    } catch {
      // Falha não-bloqueante
    }
  },

  /**
   * Envia push remoto de chat via Expo Push Service lendo `tokensPush/{recipientId}`.
   * Nunca lança exceção para a UI.
   */
  async enviarPushChat(params: {
    senderId: string;
    recipientId: string;
    conversaId: string;
    mensagemId: string;
    texto: string;
  }): Promise<void> {
    const { senderId, recipientId, conversaId, mensagemId, texto } = params;
    if (!senderId || !recipientId || !conversaId || !mensagemId || senderId === recipientId) {
      return;
    }

    try {
      const tokensSnap = await getDoc(doc(db, 'tokensPush', recipientId));
      if (!tokensSnap.exists()) return;

      const rawTokens = tokensSnap.data()?.tokens;
      const tokens = Array.isArray(rawTokens)
        ? Array.from(
            new Set(
              rawTokens.filter((t): t is string => typeof t === 'string' && t.trim().length > 0),
            ),
          )
        : [];

      if (tokens.length === 0) return;

      const nomeRemetente = await buscarNomePublico(senderId);
      const textoLimpo = texto.trim();
      const corpo = textoLimpo.length > 120 ? `${textoLimpo.substring(0, 117)}...` : textoLimpo;

      const mensagens = tokens.map((to) => ({
        to,
        title: nomeRemetente,
        body: corpo,
        sound: 'default' as const,
        priority: 'high' as const,
        channelId: CHANNEL_CHAT,
        data: {
          tipo: 'chat',
          conversaId,
          remetenteId: senderId,
          mensagemId,
        },
      }));

      await enviarParaExpoPushService(mensagens);
    } catch {
      // Falha silenciosa para nunca travar o envio no chat
    }
  },

  /**
   * Envia push remoto ao autor do post quando alguém comenta no fórum.
   */
  async enviarPushComentarioForum(params: {
    forumId: string;
    comentarioId: string;
    autorComentarioId: string;
    texto: string;
  }): Promise<void> {
    const { forumId, comentarioId, autorComentarioId, texto } = params;
    if (!forumId || !comentarioId || !autorComentarioId) return;

    try {
      const postSnap = await getDoc(doc(db, 'forum', forumId));
      if (!postSnap.exists()) return;

      const postData = postSnap.data();
      const autorPostId = typeof postData?.autorId === 'string' ? postData.autorId : '';
      const tituloPost = typeof postData?.titulo === 'string' ? postData.titulo : 'Fórum Mapeei';

      if (!autorPostId || autorPostId === autorComentarioId) return;

      const tokensSnap = await getDoc(doc(db, 'tokensPush', autorPostId));
      if (!tokensSnap.exists()) return;

      const rawTokens = tokensSnap.data()?.tokens;
      const tokens = Array.isArray(rawTokens)
        ? Array.from(
            new Set(
              rawTokens.filter((t): t is string => typeof t === 'string' && t.trim().length > 0),
            ),
          )
        : [];

      if (tokens.length === 0) return;

      const nomeComentador = await buscarNomePublico(autorComentarioId);
      const textoLimpo = texto.trim();
      const previa = textoLimpo.length > 90 ? `${textoLimpo.substring(0, 87)}...` : textoLimpo;

      const mensagens = tokens.map((to) => ({
        to,
        title: `Comentário em "${tituloPost.slice(0, 60)}"`,
        body: `${nomeComentador}: ${previa}`,
        sound: 'default' as const,
        priority: 'high' as const,
        channelId: CHANNEL_FORUM,
        data: {
          tipo: 'forum',
          forumId,
          comentarioId,
        },
      }));

      await enviarParaExpoPushService(mensagens);
    } catch {
      // Falha silenciosa
    }
  },

  /**
   * Método temporário de diagnóstico para enviar um push de teste para o próprio dispositivo.
   */
  async enviarPushTesteParaMim(uid: string): Promise<{ ok: boolean; detalhes: string }> {
    if (Platform.OS !== 'android') {
      return { ok: false, detalhes: 'Disponível apenas no aplicativo Android.' };
    }

    try {
      const resToken = await this.obterToken();
      const token = resToken?.expoPushToken;
      if (!token) {
        return {
          ok: false,
          detalhes: 'Token Expo não obtido (verifique se está em aparelho físico e com permissão).',
        };
      }

      const tickets = await enviarParaExpoPushService([
        {
          to: token,
          title: 'Teste de Push — Mapeei',
          body: 'Se você está vendo este banner, FCM V1 + Expo Push estão funcionando!',
          sound: 'default',
          priority: 'high',
          channelId: CHANNEL_CHAT,
          data: {
            tipo: 'chat',
            remetenteId: uid,
          },
        },
      ]);

      const ticket = tickets[0];
      if (!ticket) {
        return { ok: false, detalhes: 'Sem resposta de ticket do Expo Push Service.' };
      }

      if (ticket.status === 'ok') {
        return { ok: true, detalhes: `Ticket OK (id: ${ticket.id ?? '—'})` };
      }

      return {
        ok: false,
        detalhes: `Erro: ${ticket.details?.error ?? 'desconhecido'} — ${ticket.message ?? ''}`,
      };
    } catch (err) {
      return {
        ok: false,
        detalhes: err instanceof Error ? err.message : 'Falha na requisição ao Expo Push.',
      };
    }
  },

  /**
   * Dispara uma notificação local para alertas imediatos no dispositivo.
   */
  async enviarNotificacaoLocal({
    titulo,
    corpo,
    dados,
  }: MensagemPushLocal): Promise<void> {
    if (Platform.OS !== 'android') return;

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: titulo,
          body: corpo,
          data: dados ?? {},
          sound: true,
          color: '#8D2857',
        },
        trigger: null,
      });
    } catch {
      // Silencioso
    }
  },

  /**
   * Configura os ouvintes de toque em notificações para deep linking (foreground, background e quit).
   */
  configurarListeners(): () => void {
    if (Platform.OS !== 'android') return () => {};

    let isMounted = true;

    const tratarResposta = (response: Notifications.NotificationResponse) => {
      const dados = response?.notification?.request?.content?.data as
        | (DadosNotificacao & { forumId?: string; senderId?: string })
        | undefined;
      if (!dados) return;

      let remetenteId =
        ('remetenteId' in dados && dados.remetenteId) ||
        dados.senderId;

      if (!remetenteId && 'conversaId' in dados && typeof dados.conversaId === 'string') {
        const meuUid = auth.currentUser?.uid;
        const partes = dados.conversaId.split(':');
        if (partes.length === 2 && meuUid) {
          remetenteId = partes.find((p) => p !== meuUid);
        }
      }

      if (dados.tipo === 'chat' && remetenteId) {
        router.push({
          pathname: '/conversa/[uid]',
          params: { uid: remetenteId },
        });
      } else if (
        (dados.tipo === 'forum' ||
          dados.tipo === 'forum_comentario' ||
          dados.tipo === 'forum_publicacao') &&
        (dados.forumId || ('postId' in dados && dados.postId))
      ) {
        const id = dados.forumId || ('postId' in dados ? dados.postId : '');
        if (id) {
          router.push({
            pathname: '/forum/[id]',
            params: { id },
          });
        }
      }
    };

    Notifications.getLastNotificationResponseAsync()
      .then((response: Notifications.NotificationResponse | null) => {
        if (isMounted && response) {
          tratarResposta(response);
        }
      })
      .catch(() => {});

    const responseSub = Notifications.addNotificationResponseReceivedListener(tratarResposta);

    return () => {
      isMounted = false;
      responseSub.remove();
    };
  },
};
