import type { Timestamp } from 'firebase/firestore';

export type TipoNotificacao = 'chat' | 'forum' | 'forum_comentario' | 'forum_publicacao';

export interface DispositivoToken {
  deviceId: string;
  fcmToken: string;
  expoToken?: string;
  plataforma: 'android' | 'ios' | 'web';
  modelo?: string;
  versaoApp?: string;
  ativo: boolean;
  atualizadoEm: Timestamp | null;
  criadoEm?: Timestamp | null;
}

export interface DadosNotificacaoChat {
  tipo: 'chat';
  conversaId: string;
  remetenteId: string;
  mensagemId?: string;
}

export interface DadosNotificacaoForumComentario {
  tipo: 'forum_comentario';
  postId: string;
  comentarioId?: string;
}

export interface DadosNotificacaoForumPublicacao {
  tipo: 'forum_publicacao';
  postId: string;
  regiao?: string;
}

export interface DadosNotificacaoForum {
  tipo: 'forum';
  forumId: string;
  autorId?: string;
  comentarioId?: string;
}

export type DadosNotificacao =
  | DadosNotificacaoChat
  | DadosNotificacaoForum
  | DadosNotificacaoForumComentario
  | DadosNotificacaoForumPublicacao;

export interface PreferenciasNotificacao {
  chat: boolean;
  forumComentarios: boolean;
  forumPublicacoes: boolean;
}

export const PREFERENCIAS_PADRAO: PreferenciasNotificacao = {
  chat: true,
  forumComentarios: true,
  forumPublicacoes: true,
};

export interface MensagemPushLocal {
  titulo: string;
  corpo: string;
  dados?: Record<string, string>;
  canalId?: 'chat' | 'forum' | 'padrao';
}
