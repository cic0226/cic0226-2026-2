import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MapView, { Circle, Marker, PROVIDER_GOOGLE, type Region } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Empty, Field, Icon, IconButton } from '@/components/ui';
import { REGIOES } from '@/data/regions';
import { auth } from '@/services/firebase/firebase';
import { ocorrenciasService } from '@/services/ocorrenciasService';
import { colors, ui } from '@/theme/theme';
import {
  RAIOS_DISPONIVEIS,
  type Ocorrencia,
  type RaioOcorrencia,
} from '@/types/models';
import { tempoRelativo } from '@/utils/date';
import { normalizar } from '@/utils/validation';
import {
  CATEGORIAS_OCORRENCIA,
  LISTA_CATEGORIAS_OCORRENCIA,
  obterInfoCategoria,
  type CategoriaOcorrencia,
} from './categorias';

const CENTRO_BRASILIA: Region = {
  latitude: -15.7801,
  longitude: -47.9292,
  latitudeDelta: 0.12,
  longitudeDelta: 0.12,
};

interface RascunhoOcorrencia {
  latitude: number;
  longitude: number;
  raioMetros: RaioOcorrencia;
}

export default function MapaExplorar() {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView>(null);

  // Estado do mapa e localização
  const [region, setRegion] = useState<Region>(CENTRO_BRASILIA);
  const [localizacaoPermitida, setLocalizacaoPermitida] = useState(false);
  const [carregandoLocalizacao, setCarregandoLocalizacao] = useState(true);

  // Ocorrências
  const [ocorrencias, setOcorrencias] = useState<Ocorrencia[]>([]);
  const [ocorrenciaSelecionada, setOcorrenciaSelecionada] = useState<Ocorrencia | null>(null);
  const [jaConfirmadaPorMim, setJaConfirmadaPorMim] = useState(false);
  const [processandoAcao, setProcessandoAcao] = useState(false);

  // Modo marcação e formulário
  const [modoMarcacao, setModoMarcacao] = useState(false);
  const [rascunho, setRascunho] = useState<RascunhoOcorrencia | null>(null);
  const [modalFormularioVisivel, setModalFormularioVisivel] = useState(false);

  // Campos do formulário
  const [categoria, setCategoria] = useState<CategoriaOcorrencia>('arvore_caida');
  const [raioMetros, setRaioMetros] = useState<RaioOcorrencia>(100);
  const [titulo, setTitulo] = useState('');
  const [referencia, setReferencia] = useState('');
  const [descricao, setDescricao] = useState('');
  const [erroFormulario, setErroFormulario] = useState('');
  const [salvandoOcorrencia, setSalvandoOcorrencia] = useState(false);

  // Modal do catálogo de regiões administrativas do DF
  const [modalRegioesVisivel, setModalRegioesVisivel] = useState(false);
  const [buscaRegiao, setBuscaRegiao] = useState('');

  const regioesFiltradas = useMemo(
    () => REGIOES.filter((item) => normalizar(item.nome).includes(normalizar(buscaRegiao))),
    [buscaRegiao],
  );

  // 1. Obter localização foreground com expo-location
  useEffect(() => {
    let ativo = true;

    async function iniciarLocalizacao() {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!ativo) return;

        if (status === 'granted') {
          setLocalizacaoPermitida(true);
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (!ativo) return;

          const novaRegiao: Region = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            latitudeDelta: 0.06,
            longitudeDelta: 0.06,
          };
          setRegion(novaRegiao);
          mapRef.current?.animateToRegion(novaRegiao, 1000);
        } else {
          setLocalizacaoPermitida(false);
        }
      } catch {
        // Fallback gracioso para o centro de Brasília
        setLocalizacaoPermitida(false);
      } finally {
        if (ativo) setCarregandoLocalizacao(false);
      }
    }

    iniciarLocalizacao();

    return () => {
      ativo = false;
    };
  }, []);

  // 2. Escutar ocorrências próximas em tempo real via geofire-common
  useEffect(() => {
    const centro: [number, number] = [region.latitude, region.longitude];
    const unsub = ocorrenciasService.escutarProximas(
      centro,
      8000,
      (itens) => {
        setOcorrencias(itens);
      },
      () => {
        // Silencioso em caso de erro transitório de rede
      },
    );

    return () => {
      unsub();
    };
  }, [region.latitude, region.longitude]);

  // 3. Verificar confirmação da ocorrência selecionada
  useEffect(() => {
    let ativo = true;
    if (!ocorrenciaSelecionada) {
      setJaConfirmadaPorMim(false);
      return;
    }

    ocorrenciasService.jaConfirmou(ocorrenciaSelecionada.id).then((confirmou) => {
      if (ativo) setJaConfirmadaPorMim(confirmou);
    });

    return () => {
      ativo = false;
    };
  }, [ocorrenciaSelecionada]);

  // Recentralizar mapa
  const handleRecarregarPosicao = async () => {
    try {
      if (localizacaoPermitida) {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const novaRegiao: Region = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          latitudeDelta: 0.06,
          longitudeDelta: 0.06,
        };
        mapRef.current?.animateToRegion(novaRegiao, 800);
      } else {
        mapRef.current?.animateToRegion(CENTRO_BRASILIA, 800);
      }
    } catch {
      mapRef.current?.animateToRegion(CENTRO_BRASILIA, 800);
    }
  };

  // Ativar modo marcação
  const handleAtivarMarcacao = () => {
    if (!auth.currentUser) {
      router.push('/(auth)/login');
      return;
    }
    setOcorrenciaSelecionada(null);
    setModoMarcacao(true);
    setRascunho(null);
  };

  // Cancelar marcação
  const handleCancelarMarcacao = () => {
    setModoMarcacao(false);
    setRascunho(null);
    setModalFormularioVisivel(false);
  };

  // Toque no mapa
  const handleToqueMapa = (coordenada: { latitude: number; longitude: number }) => {
    if (modoMarcacao) {
      setRascunho({
        latitude: coordenada.latitude,
        longitude: coordenada.longitude,
        raioMetros,
      });
    } else {
      setOcorrenciaSelecionada(null);
    }
  };

  // Abrir modal do formulário
  const handleAbrirFormulario = () => {
    if (!rascunho) return;
    setErroFormulario('');
    setModalFormularioVisivel(true);
  };

  // Salvar ocorrência
  const handleSalvarOcorrencia = async () => {
    if (!rascunho) return;
    setErroFormulario('');
    setSalvandoOcorrencia(true);

    try {
      await ocorrenciasService.criar({
        titulo,
        descricao,
        referencia,
        categoria,
        latitude: rascunho.latitude,
        longitude: rascunho.longitude,
        raioMetros,
      });

      // Limpar formulário e modo marcação
      setTitulo('');
      setReferencia('');
      setDescricao('');
      setModalFormularioVisivel(false);
      setModoMarcacao(false);
      setRascunho(null);

      // Atualizar lista
      const atualizadas = await ocorrenciasService.buscarProximas(
        [region.latitude, region.longitude],
        8000,
      );
      setOcorrencias(atualizadas);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErroFormulario(err.message);
      } else {
        setErroFormulario('Não foi possível registrar a ocorrência. Tente novamente.');
      }
    } finally {
      setSalvandoOcorrencia(false);
    }
  };

  // Confirmar ocorrência selecionada
  const handleConfirmarOcorrencia = async () => {
    if (!ocorrenciaSelecionada || !auth.currentUser) {
      if (!auth.currentUser) router.push('/(auth)/login');
      return;
    }

    setProcessandoAcao(true);
    try {
      await ocorrenciasService.confirmar(ocorrenciaSelecionada.id);
      setJaConfirmadaPorMim(true);
      setOcorrenciaSelecionada((prev) =>
        prev ? { ...prev, confirmacoes: prev.confirmacoes + 1 } : null,
      );
      setOcorrencias((prev) =>
        prev.map((item) =>
          item.id === ocorrenciaSelecionada.id
            ? { ...item, confirmacoes: item.confirmacoes + 1 }
            : item,
        ),
      );
    } catch (err: unknown) {
      // Já confirmou ou erro
    } finally {
      setProcessandoAcao(false);
    }
  };

  // Resolver ocorrência pelo autor
  const handleResolverOcorrencia = async () => {
    if (!ocorrenciaSelecionada || !auth.currentUser) return;
    setProcessandoAcao(true);
    try {
      await ocorrenciasService.resolver(ocorrenciaSelecionada.id);
      setOcorrencias((prev) => prev.filter((item) => item.id !== ocorrenciaSelecionada.id));
      setOcorrenciaSelecionada(null);
    } catch {
      // Tratamento de erro
    } finally {
      setProcessandoAcao(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* 1. Mapa em tela cheia */}
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
        initialRegion={CENTRO_BRASILIA}
        onRegionChangeComplete={(r) => setRegion(r)}
        onPress={(e) => handleToqueMapa(e.nativeEvent.coordinate)}
        showsUserLocation={localizacaoPermitida}
        showsMyLocationButton={false}
        showsCompass={false}
        toolbarEnabled={false}
      >
        {/* Círculo do rascunho de nova marcação */}
        {modoMarcacao && rascunho ? (
          <>
            <Circle
              center={{ latitude: rascunho.latitude, longitude: rascunho.longitude }}
              radius={rascunho.raioMetros}
              fillColor="rgba(227, 97, 146, 0.28)"
              strokeColor={colors.pink}
              strokeWidth={2}
            />
            <Marker
              coordinate={{ latitude: rascunho.latitude, longitude: rascunho.longitude }}
              draggable
              onDragEnd={(e) => {
                const novaCoord = e.nativeEvent.coordinate;
                setRascunho((prev) => (prev ? { ...prev, ...novaCoord } : null));
              }}
            >
              <View style={styles.draftMarkerPin}>
                <Icon name="location" size={32} color={colors.pink} />
              </View>
            </Marker>
          </>
        ) : null}

        {/* Círculo da ocorrência selecionada */}
        {ocorrenciaSelecionada ? (
          <Circle
            center={{
              latitude: ocorrenciaSelecionada.latitude,
              longitude: ocorrenciaSelecionada.longitude,
            }}
            radius={ocorrenciaSelecionada.raioMetros}
            fillColor="rgba(141, 40, 87, 0.2)"
            strokeColor={colors.brand}
            strokeWidth={2}
          />
        ) : null}

        {/* Marcadores das ocorrências */}
        {ocorrencias.map((item) => {
          const infoCat = obterInfoCategoria(item.categoria);
          const isSelected = ocorrenciaSelecionada?.id === item.id;

          return (
            <Marker
              key={item.id}
              coordinate={{ latitude: item.latitude, longitude: item.longitude }}
              onPress={(e) => {
                e.stopPropagation();
                if (!modoMarcacao) {
                  setOcorrenciaSelecionada(item);
                }
              }}
            >
              <View
                style={[
                  styles.markerContainer,
                  { backgroundColor: infoCat.cor },
                  isSelected && styles.markerContainerSelected,
                ]}
              >
                <Icon name={infoCat.icone} size={18} color="#FFFFFF" />
              </View>
              <View style={[styles.markerArrow, { borderTopColor: infoCat.cor }]} />
            </Marker>
          );
        })}
      </MapView>

      {/* 2. Barra Superior Flutuante */}
      <View style={[styles.topBar, { top: insets.top + 10 }]}>
        {modoMarcacao ? (
          <View style={styles.bannerModoMarcacao}>
            <View style={styles.bannerModoMarcacaoContent}>
              <Icon name="navigate-circle-outline" size={22} color="#FFFFFF" />
              <Text style={styles.bannerModoMarcacaoTexto}>
                Toque no mapa para marcar a região
              </Text>
            </View>
            <Pressable
              onPress={handleCancelarMarcacao}
              accessibilityRole="button"
              accessibilityLabel="Cancelar marcação"
              style={styles.bannerCancelarBotao}
            >
              <Text style={styles.bannerCancelarTexto}>Cancelar</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.searchHeaderCard}>
            <Pressable
              onPress={() => setModalRegioesVisivel(true)}
              style={styles.searchButton}
              accessibilityRole="button"
              accessibilityLabel="Pesquisar regiões do DF"
            >
              <Icon name="search-outline" size={20} color={colors.muted} />
              <Text style={styles.searchButtonPlaceholder}>Pesquisar regiões do DF...</Text>
            </Pressable>
            <Pressable
              onPress={() => setModalRegioesVisivel(true)}
              style={styles.regionsCatalogButton}
              accessibilityRole="button"
              accessibilityLabel="Ver catálogo de regiões"
            >
              <Icon name="map-outline" size={22} color={colors.brand} />
            </Pressable>
          </View>
        )}
      </View>

      {/* 3. Botões de Ação Flutuantes (Direita) */}
      <View style={[styles.floatingActionGroup, { bottom: insets.bottom + 88 }]}>
        <Pressable
          onPress={handleRecarregarPosicao}
          accessibilityRole="button"
          accessibilityLabel="Centralizar na minha localização"
          style={styles.floatingButtonSecondary}
        >
          {carregandoLocalizacao ? (
            <ActivityIndicator size="small" color={colors.brand} />
          ) : (
            <Icon
              name={localizacaoPermitida ? 'locate' : 'navigate-outline'}
              size={22}
              color={colors.brand}
            />
          )}
        </Pressable>

        {!modoMarcacao ? (
          <Pressable
            onPress={handleAtivarMarcacao}
            accessibilityRole="button"
            accessibilityLabel="Registrar nova ocorrência"
            style={styles.floatingButtonPrimary}
          >
            <Icon name="add" size={30} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>

      {/* 4. Card de Ação pós-toque no Modo Marcação */}
      {modoMarcacao && rascunho ? (
        <View style={[styles.bottomCardContainer, { bottom: insets.bottom + 88 }]}>
          <View style={[ui.card, styles.draftConfirmationCard]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.draftConfirmationTitle}>Região selecionada</Text>
              <Text style={ui.muted}>
                Toque em continuar para preencher os dados da ocorrência.
              </Text>
            </View>
            <Button
              title="Continuar"
              icon="arrow-forward"
              onPress={handleAbrirFormulario}
            />
          </View>
        </View>
      ) : null}

      {/* 5. Card de Detalhes da Ocorrência Selecionada */}
      {ocorrenciaSelecionada && !modoMarcacao ? (
        <View style={[styles.bottomCardContainer, { bottom: insets.bottom + 88 }]}>
          <View style={[ui.card, styles.detailsCard]}>
            {/* Header do Card com Categoria e Fechar */}
            <View style={ui.between}>
              <View style={styles.categoryBadgeRow}>
                {(() => {
                  const cat = obterInfoCategoria(ocorrenciaSelecionada.categoria);
                  return (
                    <View
                      style={[
                        styles.categoryPill,
                        { backgroundColor: cat.corFundo, borderColor: cat.cor },
                      ]}
                    >
                      <Icon name={cat.icone} size={15} color={cat.cor} />
                      <Text style={[styles.categoryPillText, { color: cat.cor }]}>
                        {cat.rotulo}
                      </Text>
                    </View>
                  );
                })()}

                <View
                  style={[
                    styles.statusPill,
                    ocorrenciaSelecionada.status === 'resolvida'
                      ? styles.statusPillResolvida
                      : styles.statusPillAtiva,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      ocorrenciaSelecionada.status === 'resolvida'
                        ? styles.statusPillTextResolvida
                        : styles.statusPillTextAtiva,
                    ]}
                  >
                    {ocorrenciaSelecionada.status === 'resolvida' ? 'Resolvida' : 'Ativa'}
                  </Text>
                </View>
              </View>

              <IconButton
                name="close"
                label="Fechar detalhes da ocorrência"
                onPress={() => setOcorrenciaSelecionada(null)}
              />
            </View>

            {/* Título e Ponto de Referência */}
            <View style={{ gap: 4 }}>
              <Text style={styles.detailsTitle}>{ocorrenciaSelecionada.titulo}</Text>
              {ocorrenciaSelecionada.referencia ? (
                <View style={styles.referenceRow}>
                  <Icon name="location-outline" size={15} color={colors.muted} />
                  <Text style={styles.referenceText}>{ocorrenciaSelecionada.referencia}</Text>
                </View>
              ) : null}
            </View>

            {/* Descrição */}
            {ocorrenciaSelecionada.descricao ? (
              <Text style={ui.body}>{ocorrenciaSelecionada.descricao}</Text>
            ) : null}

            {/* Metadados: Raio, Tempo e Confirmações */}
            <View style={styles.metaRow}>
              <View style={styles.metaItem}>
                <Icon name="radio-outline" size={15} color={colors.muted} />
                <Text style={ui.caption}>Raio: {ocorrenciaSelecionada.raioMetros}m</Text>
              </View>
              <View style={styles.metaItem}>
                <Icon name="time-outline" size={15} color={colors.muted} />
                <Text style={ui.caption}>{tempoRelativo(ocorrenciaSelecionada.criadoEm)}</Text>
              </View>
              <View style={styles.metaItem}>
                <Icon name="checkmark-done-outline" size={15} color={colors.brand} />
                <Text style={[ui.caption, { color: colors.brand, fontWeight: '700' }]}>
                  {ocorrenciaSelecionada.confirmacoes} confirmações
                </Text>
              </View>
            </View>

            {/* Ações: Confirmar ou Resolver */}
            <View style={styles.actionButtonsRow}>
              {auth.currentUser?.uid === ocorrenciaSelecionada.autorId ? (
                ocorrenciaSelecionada.status === 'ativa' ? (
                  <Button
                    title="Marcar como resolvida"
                    icon="checkmark-circle-outline"
                    variant="secondary"
                    busy={processandoAcao}
                    onPress={handleResolverOcorrencia}
                  />
                ) : null
              ) : (
                <Button
                  title={jaConfirmadaPorMim ? 'Confirmada por você' : 'Confirmar ocorrência'}
                  icon="thumbs-up-outline"
                  variant={jaConfirmadaPorMim ? 'secondary' : 'primary'}
                  disabled={jaConfirmadaPorMim || ocorrenciaSelecionada.status !== 'ativa'}
                  busy={processandoAcao}
                  onPress={handleConfirmarOcorrencia}
                />
              )}
            </View>
          </View>
        </View>
      ) : null}

      {/* 6. Modal do Formulário de Registro de Ocorrência (Slide) */}
      <Modal
        visible={modalFormularioVisivel}
        animationType="slide"
        onRequestClose={() => setModalFormularioVisivel(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: colors.background }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={[styles.modalHeader, { paddingTop: insets.top + 12 }]}>
            <View style={{ flex: 1 }}>
              <Text style={ui.heading}>Registrar Ocorrência</Text>
              <Text style={ui.muted}>Informe os detalhes para a comunidade</Text>
            </View>
            <IconButton
              name="close"
              label="Fechar formulário"
              onPress={() => setModalFormularioVisivel(false)}
            />
          </View>

          <ScrollView
            contentContainerStyle={[styles.formContent, { paddingBottom: insets.bottom + 40 }]}
            keyboardShouldPersistTaps="handled"
          >
            {/* Chips de Categoria */}
            <View style={ui.section}>
              <Text style={styles.sectionLabel}>Categoria da ocorrência *</Text>
              <View style={styles.categoryChipsGrid}>
                {LISTA_CATEGORIAS_OCORRENCIA.map((cat) => {
                  const isSelected = categoria === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setCategoria(cat.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`Categoria ${cat.rotulo}`}
                      style={[
                        styles.categorySelectChip,
                        isSelected && {
                          backgroundColor: cat.corFundo,
                          borderColor: cat.cor,
                          borderWidth: 2,
                        },
                      ]}
                    >
                      <Icon
                        name={cat.icone}
                        size={18}
                        color={isSelected ? cat.cor : colors.muted}
                      />
                      <Text
                        style={[
                          styles.categorySelectChipText,
                          isSelected && { color: cat.cor, fontWeight: '700' },
                        ]}
                      >
                        {cat.rotulo}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Chips de Raio */}
            <View style={ui.section}>
              <Text style={styles.sectionLabel}>Raio aproximado de alcance *</Text>
              <View style={styles.radiusChipsRow}>
                {RAIOS_DISPONIVEIS.map((r) => {
                  const isSelected = raioMetros === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => {
                        setRaioMetros(r);
                        if (rascunho) setRascunho({ ...rascunho, raioMetros: r });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Raio de ${r} metros`}
                      style={[
                        styles.radiusChip,
                        isSelected && styles.radiusChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.radiusChipText,
                          isSelected && styles.radiusChipTextSelected,
                        ]}
                      >
                        {r} m
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Título */}
            <View style={ui.section}>
              <View style={ui.between}>
                <Text style={styles.sectionLabel}>Título *</Text>
                <Text style={ui.caption}>{titulo.length}/80</Text>
              </View>
              <Field
                value={titulo}
                onChangeText={setTitulo}
                placeholder="Ex.: Árvore caída na 310 Norte"
                maxLength={80}
              />
            </View>

            {/* Ponto de Referência */}
            <View style={ui.section}>
              <View style={ui.between}>
                <Text style={styles.sectionLabel}>Ponto de referência</Text>
                <Text style={ui.caption}>{referencia.length}/80</Text>
              </View>
              <Field
                value={referencia}
                onChangeText={setReferencia}
                placeholder="Ex.: Próximo à comercial da 310 Norte"
                maxLength={80}
              />
            </View>

            {/* Descrição */}
            <View style={ui.section}>
              <View style={ui.between}>
                <Text style={styles.sectionLabel}>Descrição complementar</Text>
                <Text style={ui.caption}>{descricao.length}/280</Text>
              </View>
              <Field
                value={descricao}
                onChangeText={setDescricao}
                placeholder="Detalhes adicionais sobre a situação..."
                multiline
                maxLength={280}
              />
            </View>

            {/* Aviso de Erro */}
            {erroFormulario ? (
              <View style={styles.formErrorBox}>
                <Icon name="alert-circle-outline" size={20} color={colors.danger} />
                <Text style={styles.formErrorText}>{erroFormulario}</Text>
              </View>
            ) : null}

            {/* Botões de Ação */}
            <View style={{ gap: 10, marginTop: 14 }}>
              <Button
                title="Publicar no Mapa"
                icon="checkmark"
                busy={salvandoOcorrencia}
                onPress={handleSalvarOcorrencia}
              />
              <Button
                title="Ajustar posição no mapa"
                variant="ghost"
                disabled={salvandoOcorrencia}
                onPress={() => setModalFormularioVisivel(false)}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* 7. Modal do Catálogo de Regiões Administrativas do DF */}
      <Modal
        visible={modalRegioesVisivel}
        animationType="slide"
        onRequestClose={() => setModalRegioesVisivel(false)}
      >
        <View style={[styles.modalHeader, { paddingTop: insets.top + 12 }]}>
          <View style={{ flex: 1 }}>
            <Text style={ui.heading}>Regiões do DF</Text>
            <Text style={ui.muted}>Explore conversas e temas por região</Text>
          </View>
          <IconButton
            name="close"
            label="Fechar catálogo de regiões"
            onPress={() => setModalRegioesVisivel(false)}
          />
        </View>

        <FlatList
          data={regioesFiltradas}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[ui.content, { paddingBottom: insets.bottom + 30 }]}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          ListHeaderComponent={
            <View style={{ marginBottom: 14 }}>
              <Field
                value={buscaRegiao}
                onChangeText={setBuscaRegiao}
                placeholder="Buscar por nome da região..."
              />
            </View>
          }
          ListEmptyComponent={
            <Empty
              icon="search-outline"
              title="Nenhuma região encontrada"
              text="Verifique o nome digitado e tente novamente."
            />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                setModalRegioesVisivel(false);
                router.push({ pathname: '/regiao/[id]', params: { id: item.id } });
              }}
              accessibilityRole="button"
              accessibilityLabel={`Explorar ${item.nome}`}
              style={[ui.card, ui.row, { paddingVertical: 18 }]}
            >
              <View style={styles.regionIconBadge}>
                <Icon name="location-outline" size={26} color={colors.brand} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[ui.heading, { fontSize: 17 }]}>{item.nome}</Text>
                <Text style={ui.muted}>{item.subtitulo}</Text>
              </View>
              <Icon name="chevron-forward" size={17} color={colors.muted} />
            </Pressable>
          )}
        />
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    position: 'absolute',
    left: 18,
    right: 18,
    zIndex: 10,
  },
  searchHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#321027',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  searchButtonPlaceholder: {
    fontSize: 14,
    color: colors.muted,
  },
  regionsCatalogButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#321027',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  bannerModoMarcacao: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.brandDark,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  bannerModoMarcacaoContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  bannerModoMarcacaoTexto: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
    flex: 1,
  },
  bannerCancelarBotao: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  bannerCancelarTexto: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  floatingActionGroup: {
    position: 'absolute',
    right: 20,
    gap: 12,
    alignItems: 'center',
    zIndex: 10,
  },
  floatingButtonSecondary: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#321027',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
  floatingButtonPrimary: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.brandDark,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 7,
  },
  markerContainer: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  markerContainerSelected: {
    borderColor: '#FFD54F',
    borderWidth: 3,
    transform: [{ scale: 1.15 }],
  },
  markerArrow: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    alignSelf: 'center',
    marginTop: -1,
  },
  draftMarkerPin: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },
  bottomCardContainer: {
    position: 'absolute',
    left: 18,
    right: 18,
    zIndex: 10,
  },
  draftConfirmationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    shadowColor: '#321027',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 8,
  },
  draftConfirmationTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  detailsCard: {
    backgroundColor: colors.surface,
    gap: 12,
    shadowColor: '#321027',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 10,
  },
  categoryBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    flex: 1,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusPillAtiva: {
    backgroundColor: '#E8F5E9',
  },
  statusPillResolvida: {
    backgroundColor: '#ECEFF1',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  statusPillTextAtiva: {
    color: '#2E7D32',
  },
  statusPillTextResolvida: {
    color: '#546E7A',
  },
  detailsTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  referenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  referenceText: {
    fontSize: 13,
    color: colors.muted,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionButtonsRow: {
    marginTop: 4,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  formContent: {
    padding: 22,
    gap: 20,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  categoryChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categorySelectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  categorySelectChipText: {
    fontSize: 13,
    color: colors.text,
    fontWeight: '500',
  },
  radiusChipsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  radiusChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  radiusChipSelected: {
    backgroundColor: colors.brand,
    borderColor: colors.brand,
  },
  radiusChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  radiusChipTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  formErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFEBEE',
    padding: 12,
    borderRadius: 12,
  },
  formErrorText: {
    color: colors.danger,
    fontSize: 13,
    flex: 1,
  },
  regionIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
