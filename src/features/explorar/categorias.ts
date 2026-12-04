import type { IconName } from '@/components/ui';

export type CategoriaOcorrencia =
  | 'arvore_caida'
  | 'buraco_via'
  | 'alagamento'
  | 'iluminacao'
  | 'seguranca'
  | 'transito'
  | 'outro';

export interface InfoCategoria {
  id: CategoriaOcorrencia;
  rotulo: string;
  icone: IconName;
  cor: string;
  corFundo: string;
}

export const CATEGORIAS_OCORRENCIA: Record<CategoriaOcorrencia, InfoCategoria> = {
  arvore_caida: {
    id: 'arvore_caida',
    rotulo: 'Árvore caída',
    icone: 'leaf-outline',
    cor: '#2E7D32',
    corFundo: '#E8F5E9',
  },
  buraco_via: {
    id: 'buraco_via',
    rotulo: 'Buraco na via',
    icone: 'warning-outline',
    cor: '#E65100',
    corFundo: '#FFF3E0',
  },
  alagamento: {
    id: 'alagamento',
    rotulo: 'Alagamento',
    icone: 'water-outline',
    cor: '#0277BD',
    corFundo: '#E1F5FE',
  },
  iluminacao: {
    id: 'iluminacao',
    rotulo: 'Iluminação',
    icone: 'bulb-outline',
    cor: '#F57F17',
    corFundo: '#FFFDE7',
  },
  seguranca: {
    id: 'seguranca',
    rotulo: 'Segurança',
    icone: 'shield-outline',
    cor: '#C62828',
    corFundo: '#FFEBEE',
  },
  transito: {
    id: 'transito',
    rotulo: 'Trânsito',
    icone: 'car-outline',
    cor: '#6A1B9A',
    corFundo: '#F3E5F5',
  },
  outro: {
    id: 'outro',
    rotulo: 'Outro',
    icone: 'alert-circle-outline',
    cor: '#8D2857',
    corFundo: '#F7E9EF',
  },
};

export const LISTA_CATEGORIAS_OCORRENCIA: InfoCategoria[] = Object.values(
  CATEGORIAS_OCORRENCIA,
);

export function obterInfoCategoria(categoria: string): InfoCategoria {
  if (Object.prototype.hasOwnProperty.call(CATEGORIAS_OCORRENCIA, categoria)) {
    return CATEGORIAS_OCORRENCIA[categoria as CategoriaOcorrencia];
  }
  return CATEGORIAS_OCORRENCIA.outro;
}
