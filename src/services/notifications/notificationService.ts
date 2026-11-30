import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

const isExpoGo =
  Constants.executionEnvironment === 'storeClient';

import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/services/firebase/firebase';
import type {
  DadosNotificacao,
  MensagemPushLocal,
  PreferenciasNotificacao,
  PREFERENCIAS_PADRAO,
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
 * Cria canais de notificação específicos no Android (Chat, Fórum, Geral).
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
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#8D2857',
      sound: 'default',
      enableVibrate: true,
      showBadge: true,
    });

    await Notifications.setNotificationChannelAsync('padrao', {
      name: 'Notificações Gerais',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#8D2857',
    });
  } catch (error) {
    // Falha não-bloqueante ao registrar canais
  }
}

export const notificationService = {
  /**
   * Solicita permissão de notificações ao usuário de forma não-bloqueante.
   */
  async solicitarPermissoes(): Promise<boolean> {
    if (Platform.OS === 'web') return false;

    try {
      const { status: statusAtual } = await Notifications.getPermissionsAsync();
      let statusFinal = statusAtual;

      if (statusAtual !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        statusFinal = status;
      }

      await configurarCanaisAndroid();
      return statusFinal === 'granted';
    } catch {
      return false;
    }
  },

  /**
   * Obtém o token do FCM ou token do Expo no dispositivo Android/iOS.
   */
  async obterToken(): Promise<{ fcmToken: string; expoToken?: string } | null> {
    if (Platform.OS === 'web') return null;

    try {
      let fcmToken = '';
      let expoToken: string | undefined;

      // 1. Tentar obter o token nativo do FCM (necessário no Android com google-services.json)
      try {
        const nativeToken = await Notifications.getDevicePushTokenAsync();
        if (typeof nativeToken.data === 'string') {
          fcmToken = nativeToken.data;
        }
      } catch {
        // Fallback quando executando em ambiente que não expõe token nativo direto
      }

      // 2. Obter token Expo como suporte complementar
      try {
        const projectId =
          Constants.expoConfig?.extra?.eas?.projectId ??
          Constants.easConfig?.projectId ??
          '5f945ff5-4ce4-42a0-a33f-dfdb99178ba0';

        const expoPush = await Notifications.getExpoPushTokenAsync({
          projectId,
        });
        expoToken = expoPush.data;

        // Se o token FCM direto não pôde ser obtido (ex.: Expo Go), usa o expoToken como identificador
        if (!fcmToken && expoToken) {
          fcmToken = expoToken;
        }
      } catch {
        // Silencioso se estiver offline ou em ambiente simulado
      }

      if (!fcmToken) return null;

      return { fcmToken, expoToken };
    } catch {
      return null;
    }
  },

  /**
   * Registra ou atualiza o dispositivo do usuário logado no Firestore em `usuarios/{uid}/dispositivos/{deviceId}`.
   */
  async registrarDispositivo(uid: string): Promise<string | null> {
    if (Platform.OS === 'web' || !uid) return null;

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
          expoToken: tokens.expoToken ?? null,
          plataforma: Platform.OS,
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
   * Desativa o dispositivo ao realizar logout ou exclusão de conta.
   */
  async desativarDispositivo(uid: string): Promise<void> {
    if (Platform.OS === 'web' || !uid) return;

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
    if (Platform.OS === 'web' || !uid) return;

    try {
      const deviceId = await obterDeviceId();
      const ref = doc(db, 'usuarios', uid, 'dispositivos', deviceId);
      await deleteDoc(ref);
    } catch {
      // Falha não-bloqueante
    }
  },

  /**
   * Dispara uma notificação local (útil para testes em Expo Go e alertas imediatos).
   */
  async enviarNotificacaoLocal({
    titulo,
    corpo,
    dados,
    canalId = 'padrao',
  }: MensagemPushLocal): Promise<void> {
    if (Platform.OS === 'web') return;

    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: titulo,
          body: corpo,
          data: dados ?? {},
          sound: true,
          color: '#8D2857',
        },
        trigger: null, // dispara imediatamente
      });
    } catch {
      // Silencioso
    }
  },

  /**
   * Configura os ouvintes de toque e recebimento de notificações para deep linking.
   * Evita inicializações duplicadas e garante limpeza adequada no desmonte do componente.
   */
  configurarListeners(): () => void {
    if (Platform.OS === 'web') return () => {};

    let isMounted = true;

    const tratarResposta = (response: Notifications.NotificationResponse) => {
      const dados = response?.notification?.request?.content?.data as DadosNotificacao | undefined;
      if (!dados) return;

      if (dados.tipo === 'chat' && dados.remetenteId) {
        router.push({
          pathname: '/conversa/[uid]',
          params: { uid: dados.remetenteId },
        });
      } else if (
        (dados.tipo === 'forum_comentario' || dados.tipo === 'forum_publicacao') &&
        dados.postId
      ) {
        router.push({
          pathname: '/forum/[id]',
          params: { id: dados.postId },
        });
      }
    };

    // 1. Trata abertura a partir do estado fechado (cold start)
    Notifications.getLastNotificationResponseAsync()
      .then((response: Notifications.NotificationResponse | null) => {
        if (isMounted && response) {
          tratarResposta(response);
        }
      })
      .catch(() => {});

    // 2. Ouvinte de interação do usuário com a notificação
    const responseSub = Notifications.addNotificationResponseReceivedListener(tratarResposta);

    return () => {
      isMounted = false;
      responseSub.remove();
    };
  },
};
