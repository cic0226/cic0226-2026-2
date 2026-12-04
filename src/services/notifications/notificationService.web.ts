import type { MensagemPushLocal } from './types';

export const notificationService = {
  async solicitarPermissoes(): Promise<boolean> {
    return false;
  },

  async obterToken(): Promise<{ expoPushToken: string } | null> {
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

  async enviarPushChat(_params: {
    senderId: string;
    recipientId: string;
    conversaId: string;
    mensagemId: string;
    texto: string;
  }): Promise<void> {},

  async enviarPushComentarioForum(_params: {
    forumId: string;
    comentarioId: string;
    autorComentarioId: string;
    texto: string;
  }): Promise<void> {},

  async enviarPushTesteParaMim(_uid: string): Promise<{ ok: boolean; detalhes: string }> {
    return { ok: false, detalhes: 'Disponível apenas no aplicativo Android.' };
  },

  async enviarNotificacaoLocal(_mensagem: MensagemPushLocal): Promise<void> {},

  configurarListeners(): () => void {
    return () => {};
  },
};
