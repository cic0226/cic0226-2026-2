import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/services/firebase/firebase';
import type {
  DadosNotificacao,
  MensagemPushLocal,
} from './types';

const STORAGE_DEVICE_ID_KEY = '@mapeei:device_id';

// Configuração padrão de exibição em primeiro plano
if (Platform.OS !== 'web') {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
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
 * Cria canais de notificação específicos no Android ('chat' e 'forum') com prioridade máxima.
 */
export async function configurarCanaisAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;

  try {
    await Notifications.setNotificationChannelAsync('chat', {
      name: 'Mensagens do Chat',
      description: 'Notificações de novas mensagens recebidas',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#8D2857',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });

    await Notifications.setNotificationChannelAsync('forum', {
      name: 'Fórum da Comunidade',
      description: 'Notificações de respostas e novas publicações no fórum',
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

export const notificationService = {
  /**
   * Solicita permissão de notificações ao usuário de forma não-bloqueante.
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

      return statusFinal === 'granted';
    } catch {
      return false;
    }
  },

  /**
   * Obtém exclusivamente o token NATIVO FCM do dispositivo Android.
   */
  async obterToken(): Promise<{ fcmToken: string } | null> {
    if (Platform.OS !== 'android' || !Device.isDevice) return null;

    try {
      const nativeToken = await Notifications.getDevicePushTokenAsync();
      if (typeof nativeToken.data === 'string' && nativeToken.data.trim().length > 0) {
        return { fcmToken: nativeToken.data.trim() };
      }
      return null;
    } catch {
      return null;
    }
  },

  /**
   * Registra ou atualiza o token FCM nativo em `usuarios/{uid}/dispositivos/{deviceId}`.
   */
  async registrarDispositivo(uid: string): Promise<string | null> {
    if (Platform.OS !== 'android' || !uid) return null;

    try {
      const permitida = await this.solicitarPermissoes();
      if (!permitida) return null;

      const tokens = await this.obterToken();
      if (!tokens?.fcmToken) return null;

      const deviceId = await obterDeviceId();
      const ref = doc(db, 'usuarios', uid, 'dispositivos', deviceId);

      await setDoc(
        ref,
        {
          deviceId,
          fcmToken: tokens.fcmToken,
          plataforma: 'android',
          ativo: true,
          atualizadoEm: serverTimestamp(),
        },
        { merge: true },
      );

      return deviceId;
    } catch {
      return null;
    }
  },

  /**
   * Escuta renovações do token nativo FCM e sincroniza no Firestore.
   */
  observarAtualizacaoToken(uid: string): () => void {
    if (Platform.OS !== 'android' || !uid) return () => {};

    try {
      const sub = Notifications.addPushTokenListener(async (tokenInfo) => {
        const novoToken = typeof tokenInfo?.data === 'string' ? tokenInfo.data.trim() : '';
        if (!novoToken) return;

        try {
          const deviceId = await obterDeviceId();
          const ref = doc(db, 'usuarios', uid, 'dispositivos', deviceId);
          await setDoc(
            ref,
            {
              deviceId,
              fcmToken: novoToken,
              plataforma: 'android',
              ativo: true,
              atualizadoEm: serverTimestamp(),
            },
            { merge: true },
          );
        } catch {
          // Falha não-bloqueante ao sincronizar token renovado
        }
      });

      return () => {
        sub.remove();
      };
    } catch {
      return () => {};
    }
  },

  /**
   * Marca o dispositivo como inativo ao realizar logout.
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
  },

  /**
   * Remove completamente o token do Firestore se solicitado.
   */
  async removerDispositivo(uid: string): Promise<void> {
    if (Platform.OS !== 'android' || !uid) return;

    try {
      const deviceId = await obterDeviceId();
      const ref = doc(db, 'usuarios', uid, 'dispositivos', deviceId);
      await deleteDoc(ref);
    } catch {
      // Falha não-bloqueante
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
        | (DadosNotificacao & { forumId?: string; autorId?: string; senderId?: string })
        | undefined;
      if (!dados) return;

      const remetenteId =
        ('remetenteId' in dados && dados.remetenteId) ||
        dados.senderId;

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
