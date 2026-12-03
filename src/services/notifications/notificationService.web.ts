import type { MensagemPushLocal } from './types';

export const notificationService = {
  async solicitarPermissoes(): Promise<boolean> {
    return false;
  },

  async obterToken(): Promise<{ fcmToken: string } | null> {
    return null;
  },

  async registrarDispositivo(_uid: string): Promise<string | null> {
    return null;
  },

  observarAtualizacaoToken(_uid: string): () => void {
    return () => {};
  },

  async desativarDispositivo(_uid: string): Promise<void> {},

  async removerDispositivo(_uid: string): Promise<void> {},

  async enviarNotificacaoLocal(_mensagem: MensagemPushLocal): Promise<void> {},

  configurarListeners(): () => void {
    return () => {};
  },
};
