import type { IconName } from '@/components/ui';

export type CategoriaEstatistica = 'seguranca' | 'transporte' | 'lazer' | 'custo_vida';

export const CATEGORIAS_ESTATISTICA: readonly CategoriaEstatistica[] = [
  'seguranca',
  'transporte',
  'lazer',
  'custo_vida',
] as const;

export interface MetricaEstatistica {
  chave: string;
  rotulo: string;
  valor: number;
  unidade: string;
  valorFormatado: string;
  melhorQuando: 'maior' | 'menor';
  principal?: boolean;
  favoravel?: boolean;
}

export interface EstatisticasRegiao {
  regiaoId: string;
  regiaoNome: string;
  categoria: CategoriaEstatistica;
  indice: number;
  posicaoRanking?: number;
  metricas: MetricaEstatistica[];
}

export interface CategoriaInfo {
  id: CategoriaEstatistica;
  titulo: string;
  rotuloIndice: string;
  descricaoIndice: string;
  icone: IconName;
  cor: string;
  corFundo: string;
}

export const CATEGORIAS_METADADOS: Record<CategoriaEstatistica, CategoriaInfo> = {
  seguranca: {
    id: 'seguranca',
    titulo: 'Segurança',
    rotuloIndice: 'Índice de Segurança',
    descricaoIndice: 'Maior índice indica menor incidência e maior sensação de segurança',
    icone: 'shield-checkmark-outline',
    cor: '#2E7D32',
    corFundo: '#E8F5E9',
  },
  transporte: {
    id: 'transporte',
    titulo: 'Transporte',
    rotuloIndice: 'Índice de Mobilidade',
    descricaoIndice: 'Maior índice reflete melhor tempo de deslocamento e malha de transporte',
    icone: 'bus-outline',
    cor: '#1976D2',
    corFundo: '#E3F2FD',
  },
  lazer: {
    id: 'lazer',
    titulo: 'Lazer',
    rotuloIndice: 'Índice de Lazer e Cultura',
    descricaoIndice: 'Maior índice representa mais opções de parques, bares, eventos e áreas verdes',
    icone: 'sunny-outline',
    cor: '#E65100',
    corFundo: '#FFF3E0',
  },
  custo_vida: {
    id: 'custo_vida',
    titulo: 'Custo de vida',
    rotuloIndice: 'Índice de Acessibilidade Financeira',
    descricaoIndice: 'Maior índice significa custo mais acessível e custos médios menores',
    icone: 'wallet-outline',
    cor: '#8D2857',
    corFundo: '#F7E9EF',
  },
};

export function obterCategoriaInfo(categoria: string): CategoriaInfo | null {
  if (Object.prototype.hasOwnProperty.call(CATEGORIAS_METADADOS, categoria)) {
    return CATEGORIAS_METADADOS[categoria as CategoriaEstatistica];
  }
  return null;
}
