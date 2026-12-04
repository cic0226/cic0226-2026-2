import { REGIOES } from '@/lib/regions';
import { formatarMetrica } from './formatadores';
import type {
  CategoriaEstatistica,
  EstatisticasRegiao,
  MetricaEstatistica,
} from './tipos';

export interface DefinicaoMetrica {
  chave: string;
  rotulo: string;
  min: number;
  max: number;
  unidade: string;
  melhorQuando: 'maior' | 'menor';
  casasDecimais?: number;
  principal?: boolean;
}

export interface ConfiguracaoCategoria {
  categoria: CategoriaEstatistica;
  indiceMin: number;
  indiceMax: number;
  metricas: DefinicaoMetrica[];
}

/**
 * Tabela única de configuração com todas as métricas e suas respectivas faixas.
 * Qualquer alteração de faixa ou métrica deve ser feita exclusivamente nesta tabela.
 */
export const TABELA_CONFIGURACAO_METRICAS: Record<
  CategoriaEstatistica,
  ConfiguracaoCategoria
> = {
  seguranca: {
    categoria: 'seguranca',
    indiceMin: 35,
    indiceMax: 95,
    metricas: [
      {
        chave: 'ocorrencias',
        rotulo: 'Ocorrências por mês',
        min: 8,
        max: 120,
        unidade: '/10 mil hab',
        melhorQuando: 'menor',
        principal: true,
      },
      {
        chave: 'seguranca_noturna',
        rotulo: 'Segurança noturna',
        min: 3.0,
        max: 9.5,
        unidade: 'nota',
        melhorQuando: 'maior',
        casasDecimais: 1,
        principal: true,
      },
      {
        chave: 'variacao_mensal',
        rotulo: 'Variação mensal de ocorrências',
        min: -15,
        max: 15,
        unidade: '%',
        melhorQuando: 'menor',
      },
    ],
  },
  transporte: {
    categoria: 'transporte',
    indiceMin: 30,
    indiceMax: 95,
    metricas: [
      {
        chave: 'tempo_centro',
        rotulo: 'Tempo até o centro',
        min: 10,
        max: 90,
        unidade: 'min',
        melhorQuando: 'menor',
        principal: true,
      },
      {
        chave: 'frequencia_media',
        rotulo: 'Frequência média do transporte',
        min: 5,
        max: 40,
        unidade: 'min',
        melhorQuando: 'menor',
        principal: true,
      },
      {
        chave: 'linhas_onibus',
        rotulo: 'Linhas de ônibus ativas',
        min: 5,
        max: 60,
        unidade: 'linhas',
        melhorQuando: 'maior',
      },
      {
        chave: 'estacoes_metro',
        rotulo: 'Estações de metrô próximas',
        min: 0,
        max: 4,
        unidade: 'estações',
        melhorQuando: 'maior',
      },
    ],
  },
  lazer: {
    categoria: 'lazer',
    indiceMin: 30,
    indiceMax: 95,
    metricas: [
      {
        chave: 'parques_pracas',
        rotulo: 'Parques e praças públicas',
        min: 1,
        max: 25,
        unidade: 'espaços',
        melhorQuando: 'maior',
        principal: true,
      },
      {
        chave: 'bares_restaurantes',
        rotulo: 'Bares e restaurantes',
        min: 10,
        max: 400,
        unidade: 'locais',
        melhorQuando: 'maior',
        principal: true,
      },
      {
        chave: 'eventos_mes',
        rotulo: 'Eventos culturais por mês',
        min: 2,
        max: 60,
        unidade: 'eventos',
        melhorQuando: 'maior',
      },
      {
        chave: 'area_verde',
        rotulo: 'Área verde por habitante',
        min: 5,
        max: 80,
        unidade: 'm²/hab',
        melhorQuando: 'maior',
      },
    ],
  },
  custo_vida: {
    categoria: 'custo_vida',
    indiceMin: 30,
    indiceMax: 95,
    metricas: [
      {
        chave: 'aluguel_1q',
        rotulo: 'Aluguel médio de 1 quarto',
        min: 900,
        max: 3500,
        unidade: 'R$',
        melhorQuando: 'menor',
        principal: true,
      },
      {
        chave: 'mercado_mensal',
        rotulo: 'Gasto mensal com alimentação',
        min: 600,
        max: 1400,
        unidade: 'R$',
        melhorQuando: 'menor',
        principal: true,
      },
      {
        chave: 'transporte_mensal',
        rotulo: 'Custo mensal com transporte',
        min: 120,
        max: 450,
        unidade: 'R$',
        melhorQuando: 'menor',
      },
    ],
  },
};

/**
 * Função de hash determinística FNV-1a de 32 bits para converter strings em seeds numéricas.
 */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * PRNG Mulberry32: gerador pseudoaleatório determinístico e de alta qualidade.
 */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Gera um número estável e pseudoaleatório dentro de uma faixa [min, max]
 * utilizando semente derivada de `${regiaoId}:${categoria}:${chave}`.
 */
export function gerarNumeroFaixa(
  regiaoId: string,
  categoria: string,
  chave: string,
  min: number,
  max: number,
  casasDecimais: number = 0,
): number {
  const seed = hashString(`${regiaoId}:${categoria}:${chave}`);
  const rng = mulberry32(seed);
  const u = rng();

  if (casasDecimais > 0) {
    const fator = Math.pow(10, casasDecimais);
    const passos = Math.round((max - min) * fator);
    const valor = min + Math.floor(u * (passos + 1)) / fator;
    const arredondado = Math.round(valor * fator) / fator;
    return Math.min(max, Math.max(min, arredondado));
  }

  const valor = min + Math.floor(u * (max - min + 1));
  return Math.min(max, Math.max(min, valor));
}

/**
 * Determina se o valor de uma métrica é considerado favorável (verde)
 * com base no ponto médio da faixa e na direção 'melhorQuando'.
 */
export function calcularFavorabilidade(
  valor: number,
  min: number,
  max: number,
  melhorQuando: 'maior' | 'menor',
  chave?: string,
): boolean {
  if (chave === 'variacao_mensal') {
    return valor <= 0;
  }
  const pontoMedio = (min + max) / 2;
  return melhorQuando === 'maior' ? valor >= pontoMedio : valor <= pontoMedio;
}

/**
 * Função pura que gera as estatísticas ilustrativas para uma região e categoria específicas.
 */
export function gerarEstatisticas(
  regiaoId: string,
  categoria: CategoriaEstatistica,
): EstatisticasRegiao {
  const regiao = REGIOES.find((item) => item.id === regiaoId);
  const regiaoNome = regiao ? regiao.nome : regiaoId;
  const config = TABELA_CONFIGURACAO_METRICAS[categoria];

  const indice = gerarNumeroFaixa(
    regiaoId,
    categoria,
    'indice',
    config.indiceMin,
    config.indiceMax,
    0,
  );

  const metricas: MetricaEstatistica[] = config.metricas.map((def) => {
    const valor = gerarNumeroFaixa(
      regiaoId,
      categoria,
      def.chave,
      def.min,
      def.max,
      def.casasDecimais ?? 0,
    );

    const valorFormatado = formatarMetrica(valor, def.unidade, def.casasDecimais ?? 0);
    const favoravel = calcularFavorabilidade(
      valor,
      def.min,
      def.max,
      def.melhorQuando,
      def.chave,
    );

    return {
      chave: def.chave,
      rotulo: def.rotulo,
      valor,
      unidade: def.unidade,
      valorFormatado,
      melhorQuando: def.melhorQuando,
      principal: def.principal,
      favoravel,
    };
  });

  return {
    regiaoId,
    regiaoNome,
    categoria,
    indice,
    metricas,
  };
}

/**
 * Gera estatísticas para todas as regiões do catálogo em uma categoria,
 * calcula o ranking por índice decrescente e retorna a lista ordenada.
 */
export function gerarEstatisticasTodasRegioes(
  categoria: CategoriaEstatistica,
): EstatisticasRegiao[] {
  const lista = REGIOES.map((regiao) => gerarEstatisticas(regiao.id, categoria));

  // Ordena inicialmente pelo índice decrescente para estabelecer posições no ranking
  lista.sort((a, b) => b.indice - a.indice);

  return lista.map((item, index) => ({
    ...item,
    posicaoRanking: index + 1,
  }));
}
