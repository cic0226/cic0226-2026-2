import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Empty, Field, Icon, Page } from '@/components/ui';
import { REGIOES } from '@/data/regions';
import { colors, ui } from '@/theme/theme';
import { normalizar } from '@/utils/validation';

export default function MapaExplorarWeb() {
  const [search, setSearch] = useState('');

  const data = useMemo(
    () => REGIOES.filter((item) => normalizar(item.nome).includes(normalizar(search))),
    [search],
  );

  return (
    <Page title="Explorar" subtitle="Mapa e Regiões do DF">
      <FlatList
        data={data}
        keyExtractor={(item) => item.id}
        contentContainerStyle={ui.content}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.webNoticeCard}>
              <View style={styles.webNoticeIcon}>
                <Icon name="phone-portrait-outline" size={26} color={colors.brand} />
              </View>
              <View style={styles.webNoticeContent}>
                <Text style={styles.webNoticeTitle}>
                  Mapa disponível apenas no aplicativo
                </Text>
                <Text style={styles.webNoticeBody}>
                  O mapa colaborativo com marcação de ocorrências está ativo no app mobile
                  (Android/iOS). Na web, você pode navegar pelo catálogo de regiões abaixo.
                </Text>
              </View>
            </View>

            <Field
              value={search}
              onChangeText={setSearch}
              placeholder="Qual região você quer conhecer?"
            />
            <Text style={ui.muted}>Regiões administrativas do DF:</Text>
          </View>
        }
        ListEmptyComponent={
          <Empty
            icon="search-outline"
            title="Nenhum resultado"
            text="Experimente outro nome de região."
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/regiao/[id]', params: { id: item.id } })}
            accessibilityRole="button"
            accessibilityLabel={`Explorar ${item.nome}`}
            style={[ui.card, ui.row, { paddingVertical: 20 }]}
          >
            <View style={styles.regionIconContainer}>
              <Icon name="location-outline" size={28} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[ui.heading, { fontSize: 18 }]}>{item.nome}</Text>
              <Text style={ui.muted}>{item.subtitulo}</Text>
            </View>
            <Icon name="chevron-forward" size={17} color={colors.muted} />
          </Pressable>
        )}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 16,
    marginBottom: 20,
  },
  webNoticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    backgroundColor: colors.soft,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECCED9',
  },
  webNoticeIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webNoticeContent: {
    flex: 1,
    gap: 4,
  },
  webNoticeTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.brandDark,
  },
  webNoticeBody: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 19,
  },
  regionIconContainer: {
    width: 54,
    height: 58,
    borderRadius: 19,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
