import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Empty, Field, Icon, Page } from '@/components/ui';
import {
  gerarEstatisticasTodasRegioes,
} from '@/features/estatisticas/gerarEstatisticas';
import {
  CATEGORIAS_ESTATISTICA,
  obterCategoriaInfo,
  type CategoriaEstatistica,
  type EstatisticasRegiao,
  type MetricaEstatistica,
} from '@/features/estatisticas/tipos';
import { colors, ui } from '@/theme/theme';
import { normalizar } from '@/utils/validation';

export default function EstatisticasCategoriaScreen() {
  const { categoria: paramCategoria } = useLocalSearchParams<{ categoria?: string }>();
  const [busca, setBusca] = useState('');
  const [ordemDecrescente, setOrdemDecrescente] = useState(true);
  const [expandidos, setExpandidos] = useState<Record<string, boolean>>({});

  const categoriaValida = useMemo(() => {
    if (!paramCategoria) return null;
    return CATEGORIAS_ESTATISTICA.includes(paramCategoria as CategoriaEstatistica)
      ? (paramCategoria as CategoriaEstatistica)
      : null;
  }, [paramCategoria]);

  const infoCategoria = useMemo(() => {
    if (!categoriaValida) return null;
    return obterCategoriaInfo(categoriaValida);
  }, [categoriaValida]);

  // Carrega e calcula estatísticas para todas as regiões do catálogo
  const estatisticas = useMemo(() => {
    if (!categoriaValida) return [];
    return gerarEstatisticasTodasRegioes(categoriaValida);
  }, [categoriaValida]);

  // Filtra por busca e aplica ordenação (maior índice ou menor índice)
  const dadosFiltrados = useMemo(() => {
    const termo = normalizar(busca);
    const filtrados = estatisticas.filter((item) =>
      normalizar(item.regiaoNome).includes(termo),
    );

    return [...filtrados].sort((a, b) =>
      ordemDecrescente ? b.indice - a.indice : a.indice - b.indice,
    );
  }, [estatisticas, busca, ordemDecrescente]);

  const toggleExpandir = (regiaoId: string) => {
    setExpandidos((prev) => ({
      ...prev,
      [regiaoId]: !prev[regiaoId],
    }));
  };

  if (!categoriaValida || !infoCategoria) {
    return (
      <Page title="Estatísticas" back>
        <Empty
          icon="alert-circle-outline"
          title="Categoria não encontrada"
          text="A categoria solicitada não existe ou é inválida. Escolha uma das categorias disponíveis."
          action={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar para o início"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={[ui.card, styles.btnVoltarErro]}
            >
              <Icon name="arrow-back" color="#FFFFFF" size={18} />
              <Text style={styles.btnVoltarErroTexto}>Voltar para o início</Text>
            </Pressable>
          }
        />
      </Page>
    );
  }

  return (
    <Page
      title={infoCategoria.titulo}
      subtitle={infoCategoria.rotuloIndice}
      back
      right={
        <View style={[styles.headerIconBadge, { backgroundColor: infoCategoria.corFundo }]}>
          <Icon name={infoCategoria.icone} size={22} color={infoCategoria.cor} />
        </View>
      }
    >
      <FlatList
        data={dadosFiltrados}
        keyExtractor={(item) => item.regiaoId}
        contentContainerStyle={ui.content}
        ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
        ListHeaderComponent={
          <View style={styles.headerContainer}>
            {/* Aviso fixo e obrigatório em destaque */}
            <View style={styles.avisoCard}>
              <View style={styles.avisoIconContainer}>
                <Icon name="information-circle-outline" size={20} color={colors.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.avisoTitulo}>Aviso Importante</Text>
                <Text style={styles.avisoTexto}>
                  Dados ilustrativos. Não representam números reais.
                </Text>
              </View>
            </View>

            {/* Descrição do índice */}
            <Text style={ui.muted}>{infoCategoria.descricaoIndice}.</Text>

            {/* Campo de busca e alternador de ordenação */}
            <View style={{ gap: 10 }}>
              <Field
                value={busca}
                onChangeText={setBusca}
                placeholder="Buscar região por nome..."
              />
              <View style={ui.between}>
                <Text style={ui.caption}>
                  Exibindo {dadosFiltrados.length} de {estatisticas.length} regiões
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ordenar por: ${
                    ordemDecrescente ? 'Maior pontuação primeiro' : 'Menor pontuação primeiro'
                  }. Toque para alternar.`}
                  onPress={() => setOrdemDecrescente((prev) => !prev)}
                  style={styles.ordenacaoBotao}
                >
                  <Icon
                    name={ordemDecrescente ? 'arrow-down-outline' : 'arrow-up-outline'}
                    size={16}
                    color={colors.brand}
                  />
                  <Text style={styles.ordenacaoTexto}>
                    {ordemDecrescente ? 'Maior pontuação' : 'Menor pontuação'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          <Empty
            icon="search-outline"
            title="Nenhuma região encontrada"
            text="Experimente buscar por outro nome de região administrativa."
          />
        }
        renderItem={({ item }) => {
          const isExpandido = !!expandidos[item.regiaoId];
          const metricasPrincipais = item.metricas.filter((m) => m.principal);
          const outrasMetricas = item.metricas.filter((m) => !m.principal);

          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isExpandido }}
              accessibilityLabel={`Região ${item.regiaoNome}, ${item.posicaoRanking}º lugar no ranking com índice ${item.indice}. Toque para ${
                isExpandido ? 'recolher' : 'expandir'
              } detalhes.`}
              onPress={() => toggleExpandir(item.regiaoId)}
              style={[ui.card, styles.cardRegiao]}
            >
              {/* Cabeçalho do card: posição, nome e chevron */}
              <View style={ui.between}>
                <View style={styles.regiaoHeader}>
                  <View
                    style={[
                      styles.rankingBadge,
                      item.posicaoRanking === 1 && styles.rankingBadgeTop1,
                      item.posicaoRanking === 2 && styles.rankingBadgeTop2,
                      item.posicaoRanking === 3 && styles.rankingBadgeTop3,
                    ]}
                  >
                    <Text
                      style={[
                        styles.rankingTexto,
                        item.posicaoRanking && item.posicaoRanking <= 3
                          ? styles.rankingTextoDestaque
                          : null,
                      ]}
                    >
                      #{item.posicaoRanking}
                    </Text>
                  </View>
                  <Text style={[ui.heading, { fontSize: 18 }]}>{item.regiaoNome}</Text>
                </View>
                <Icon
                  name={isExpandido ? 'chevron-up' : 'chevron-down'}
                  size={19}
                  color={colors.muted}
                />
              </View>

              {/* Barra de progresso do índice */}
              <View style={{ gap: 6 }}>
                <View style={ui.between}>
                  <Text style={styles.indiceRotulo}>Índice</Text>
                  <Text style={styles.indiceValor}>{item.indice}/100</Text>
                </View>
                <View style={styles.barraProgressoTrilha}>
                  <View
                    style={[
                      styles.barraProgressoPreenchimento,
                      {
                        width: `${Math.min(100, Math.max(0, item.indice))}%`,
                        backgroundColor: infoCategoria.cor,
                      },
                    ]}
                  />
                </View>
              </View>

              {/* 2 Métricas principais (visíveis sempre) */}
              <View style={styles.metricasPrincipaisGrid}>
                {metricasPrincipais.map((metrica) => (
                  <View key={metrica.chave} style={styles.metricaMiniCard}>
                    <Text style={styles.metricaMiniRotulo} numberOfLines={1}>
                      {metrica.rotulo}
                    </Text>
                    <View style={styles.metricaValorLinha}>
                      <Text style={styles.metricaMiniValor}>{metrica.valorFormatado}</Text>
                      <View
                        style={[
                          styles.favorabilidadePill,
                          metrica.favoravel
                            ? styles.favorabilidadeVerde
                            : styles.favorabilidadeVermelho,
                        ]}
                      >
                        <Icon
                          name={
                            metrica.favoravel ? 'checkmark-outline' : 'alert-outline'
                          }
                          size={12}
                          color={metrica.favoravel ? '#2E7D32' : '#C62828'}
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </View>

              {/* Acordeão: métricas completas e detalhes ao expandir */}
              {isExpandido ? (
                <View style={styles.acordeaoConteudo}>
                  <View style={styles.divisor} />
                  <Text style={styles.acordeaoTitulo}>Todas as métricas da categoria:</Text>
                  <View style={{ gap: 10 }}>
                    {item.metricas.map((metrica) => (
                      <View
                        key={metrica.chave}
                        style={[
                          styles.metricaCompletaLinha,
                          metrica.favoravel
                            ? styles.metricaCompletaVerde
                            : styles.metricaCompletaVermelho,
                        ]}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={styles.metricaCompletaRotulo}>{metrica.rotulo}</Text>
                          <Text style={ui.caption}>
                            {metrica.melhorQuando === 'maior'
                              ? 'Critério: quanto maior, melhor'
                              : 'Critério: quanto menor, melhor'}
                          </Text>
                        </View>
                        <View style={styles.metricaCompletaValorContainer}>
                          <Text
                            style={[
                              styles.metricaCompletaValor,
                              { color: metrica.favoravel ? '#2E7D32' : '#C62828' },
                            ]}
                          >
                            {metrica.valorFormatado}
                          </Text>
                          <Text
                            style={[
                              styles.metricaCompletaStatus,
                              { color: metrica.favoravel ? '#2E7D32' : '#C62828' },
                            ]}
                          >
                            {metrica.favoravel ? 'Favorável' : 'Atenção'}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  headerContainer: {
    gap: 14,
    marginBottom: 10,
  },
  headerIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avisoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.soft,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E8D4DD',
  },
  avisoIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avisoTitulo: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brand,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  avisoTexto: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.brandDark,
  },
  ordenacaoBotao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ordenacaoTexto: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brand,
  },
  cardRegiao: {
    padding: 18,
    gap: 14,
  },
  regiaoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  rankingBadge: {
    minWidth: 32,
    height: 32,
    paddingHorizontal: 6,
    borderRadius: 16,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankingBadgeTop1: {
    backgroundColor: '#FFF8E1',
    borderWidth: 1,
    borderColor: '#FFD54F',
  },
  rankingBadgeTop2: {
    backgroundColor: '#ECEFF1',
    borderWidth: 1,
    borderColor: '#CFD8DC',
  },
  rankingBadgeTop3: {
    backgroundColor: '#EFEBE9',
    borderWidth: 1,
    borderColor: '#D7CCC8',
  },
  rankingTexto: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  rankingTextoDestaque: {
    color: colors.brandDark,
    fontWeight: '800',
  },
  indiceRotulo: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  indiceValor: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  barraProgressoTrilha: {
    height: 9,
    borderRadius: 5,
    backgroundColor: '#EAE2E5',
    overflow: 'hidden',
  },
  barraProgressoPreenchimento: {
    height: '100%',
    borderRadius: 5,
  },
  metricasPrincipaisGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  metricaMiniCard: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: 14,
    padding: 10,
    gap: 4,
  },
  metricaMiniRotulo: {
    fontSize: 11,
    color: colors.muted,
    fontWeight: '500',
  },
  metricaValorLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  metricaMiniValor: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    flex: 1,
  },
  favorabilidadePill: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  favorabilidadeVerde: {
    backgroundColor: '#E8F5E9',
  },
  favorabilidadeVermelho: {
    backgroundColor: '#FFEBEE',
  },
  acordeaoConteudo: {
    gap: 12,
    paddingTop: 6,
  },
  divisor: {
    height: 1,
    backgroundColor: colors.border,
  },
  acordeaoTitulo: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  metricaCompletaLinha: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  metricaCompletaVerde: {
    backgroundColor: '#F1F8E9',
    borderColor: '#C8E6C9',
  },
  metricaCompletaVermelho: {
    backgroundColor: '#FFEBEE',
    borderColor: '#FFCDD2',
  },
  metricaCompletaRotulo: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  metricaCompletaValorContainer: {
    alignItems: 'flex-end',
    gap: 2,
  },
  metricaCompletaValor: {
    fontSize: 15,
    fontWeight: '800',
  },
  metricaCompletaStatus: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  btnVoltarErro: {
    backgroundColor: colors.brand,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    marginTop: 10,
  },
  btnVoltarErroTexto: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
