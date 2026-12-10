import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Sticker } from '../components/Sticker';
import {
  formatCtr,
  formatDay,
  formatUsd,
  metricsFor,
  totalsFor,
  type Metrics,
  type Prices,
} from '../lib/ads/adMetrics';
import { BUSINESS_CATEGORY_LABEL, BUSINESS_STATUS_LABEL } from '../lib/labels';
import { fetchAdSettings } from '../lib/repositories/ads';
import {
  fetchBusinessDailyStats,
  listManageableBusinesses,
  type Business,
  type BusinessDayStats,
} from '../lib/repositories/businesses';
import {
  alpha,
  CARD_SURFACE,
  COLORS,
  DOCK_CLEARANCE,
  FONTS,
  INK_WASH,
  RADIUS,
  SCREEN_PADDING,
  TEXT,
} from '../theme';

interface BusinessPanelScreenProps {
  profileId: string;
  isSuperadmin: boolean;
  onBack: () => void;
  /** Business data (address, logo, status) lives in the businesses screen. */
  onOpenBusinesses: () => void;
}

interface PanelData {
  businesses: Business[];
  stats: BusinessDayStats[];
  prices: Prices;
}

/**
 * Panel de comercio: how the account's approved businesses are doing as "Patrocinado" in the
 * feed. Views, clicks, CTR and estimated cost with the CPM and CPC from ad_settings, per day
 * and in total.
 */
export const BusinessPanelScreen: React.FC<BusinessPanelScreenProps> = ({
  profileId,
  isSuperadmin,
  onBack,
  onOpenBusinesses,
}) => {
  const [data, setData] = useState<PanelData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedBusinessId, setSelectedBusinessId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [allBusinesses, stats, settings] = await Promise.all([
        listManageableBusinesses(),
        fetchBusinessDailyStats(),
        fetchAdSettings(),
      ]);
      // Your approved or paused businesses; a superadmin also sees everyone's.
      const businesses = allBusinesses.filter(
        (business) =>
          (business.status === 'approved' || business.status === 'paused') &&
          (isSuperadmin || business.ownerId === profileId)
      );
      setData({
        businesses,
        stats,
        prices: {
          cpmUsd: Number(settings?.cpm_usd ?? 0),
          cpcUsd: Number(settings?.cpc_usd ?? 0),
        },
      });
      setError(null);
    } catch (unknownError) {
      setError(unknownError instanceof Error ? unknownError.message : 'Error desconocido');
    }
  }, [isSuperadmin, profileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const business =
    data?.businesses.find((candidate) => candidate.id === selectedBusinessId) ??
    data?.businesses[0] ??
    null;

  const days = useMemo(
    () => (data && business ? data.stats.filter((row) => row.businessId === business.id) : []),
    [data, business]
  );

  const totals: Metrics | null = data ? totalsFor(days, data.prices) : null;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          hitSlop={6}
        >
          <Ionicons name="arrow-back" size={20} color={COLORS.ink} />
        </Pressable>
        <Text style={styles.title}>Panel de comercio</Text>
      </View>

      {!data && !error ? (
        <View style={styles.centered}>
          <ActivityIndicator color={COLORS.ink} />
        </View>
      ) : (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}
        >
          {error && !data ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>No pudimos cargar el panel</Text>
              <Text style={styles.meta}>{error}</Text>
              <Pressable onPress={() => void refresh()} accessibilityRole="button">
                <Text style={styles.link}>Reintentar</Text>
              </Pressable>
            </View>
          ) : null}

          {data && data.businesses.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Todavía no tenés un comercio aprobado</Text>
              <Text style={styles.meta}>
                Cuando un administrador apruebe tu pedido de alta, vas a ver acá sus estadísticas.
              </Text>
              <Pressable onPress={onOpenBusinesses} accessibilityRole="button">
                <Text style={styles.link}>Ver mis pedidos de alta</Text>
              </Pressable>
            </View>
          ) : null}

          {data && business && totals ? (
            <>
              {data.businesses.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chips}
                >
                  {data.businesses.map((candidate) => {
                    const active = candidate.id === business.id;
                    return (
                      <Pressable
                        key={candidate.id}
                        onPress={() => setSelectedBusinessId(candidate.id)}
                        style={[styles.chip, active && styles.chipActive]}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                          {candidate.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.businessCard}>
                <View style={styles.logo}>
                  {business.logoUrl ? (
                    <Image source={{ uri: business.logoUrl }} style={styles.logoImage} />
                  ) : (
                    <Ionicons name="paw" size={20} color={COLORS.fucsia} />
                  )}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>{business.name}</Text>
                  <Text style={styles.meta}>
                    {BUSINESS_CATEGORY_LABEL[business.category]} ·{' '}
                    {BUSINESS_STATUS_LABEL[business.status]}
                  </Text>
                </View>
                <Pressable onPress={onOpenBusinesses} accessibilityRole="button" hitSlop={6}>
                  <Text style={styles.link}>Datos</Text>
                </Pressable>
              </View>

              {business.status === 'paused' ? (
                <Text style={styles.warning}>
                  El comercio está pausado: no aparece en el feed hasta reanudarlo.
                </Text>
              ) : null}

              <Sticker variant="butter" rotation="none">
                total
              </Sticker>
              <View style={styles.card}>
                <View style={styles.metrics}>
                  <Metric label="Vistas" value={String(totals.impressions)} />
                  <Metric label="Clics" value={String(totals.clicks)} />
                  <Metric label="CTR" value={formatCtr(totals.ctr)} />
                  <Metric label="Costo" value={formatUsd(totals.costUsd)} />
                </View>
              </View>

              <Text style={styles.sectionLabel}>Por día</Text>
              <View style={styles.card}>
                <View style={[styles.tableRow, styles.tableHead]}>
                  <Text style={[styles.cell, styles.cellDay, styles.headText]}>Día</Text>
                  <Text style={[styles.cell, styles.headText]}>Vistas</Text>
                  <Text style={[styles.cell, styles.headText]}>Clics</Text>
                  <Text style={[styles.cell, styles.headText]}>CTR</Text>
                  <Text style={[styles.cell, styles.cellCost, styles.headText]}>Costo</Text>
                </View>
                {days.length === 0 ? (
                  <Text style={styles.meta}>
                    Todavía no tiene vistas. Aparece en el inicio de quienes están cerca, después de
                    cada tanda de recuerdos.
                  </Text>
                ) : (
                  days.map((day) => {
                    const metrics = metricsFor(day.impressions, day.clicks, data.prices);
                    return (
                      <View key={day.day} style={styles.tableRow}>
                        <Text style={[styles.cell, styles.cellDay]}>{formatDay(day.day)}</Text>
                        <Text style={styles.cell}>{day.impressions}</Text>
                        <Text style={styles.cell}>{day.clicks}</Text>
                        <Text style={styles.cell}>{formatCtr(metrics.ctr)}</Text>
                        <Text style={[styles.cell, styles.cellCost]}>
                          {formatUsd(metrics.costUsd)}
                        </Text>
                      </View>
                    );
                  })
                )}
              </View>

              <Text style={styles.footnote}>
                Costo estimado con los precios actuales: {formatUsd(data.prices.cpmUsd)} cada 1000
                vistas (CPM) y {formatUsd(data.prices.cpcUsd)} por clic (CPC). Días en hora de
                Argentina.
              </Text>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
};

const Metric: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.metric}>
    <Text style={styles.metricValue}>{value}</Text>
    <Text style={styles.metricLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.cream },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: INK_WASH.hairline,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.parchment,
  },
  title: { ...TEXT.display, fontSize: 26, lineHeight: 32 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 16,
    paddingBottom: DOCK_CLEARANCE,
    gap: 12,
  },
  chips: { gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.parchment,
  },
  chipActive: { backgroundColor: COLORS.ink },
  chipLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  chipLabelActive: { color: COLORS.parchment },
  businessCard: {
    ...CARD_SURFACE,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(COLORS.fucsia, 0.08),
  },
  logoImage: { width: '100%', height: '100%' },
  card: { ...CARD_SURFACE, padding: 14, gap: 10 },
  cardTitle: { fontFamily: FONTS.serif, fontSize: 18, lineHeight: 23, color: COLORS.ink },
  meta: { fontFamily: FONTS.sans, fontSize: 11, lineHeight: 16, color: INK_WASH.soft },
  sectionLabel: {
    marginTop: 6,
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
  warning: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: COLORS.fucsia,
  },
  metrics: { flexDirection: 'row', gap: 6 },
  metric: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cream,
    gap: 2,
  },
  metricValue: { fontFamily: FONTS.serif, fontSize: 16, lineHeight: 20, color: COLORS.ink },
  metricLabel: { fontFamily: FONTS.sans, fontSize: 9, lineHeight: 12, color: INK_WASH.soft },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  tableHead: { paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: INK_WASH.hairline },
  headText: { fontWeight: '700', color: INK_WASH.medium },
  cell: { flex: 1, fontFamily: FONTS.sans, fontSize: 11, color: COLORS.ink, textAlign: 'right' },
  cellDay: { textAlign: 'left' },
  cellCost: { flex: 1.4 },
  footnote: { fontFamily: FONTS.sans, fontSize: 10, lineHeight: 15, color: INK_WASH.faint },
  link: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '700', color: COLORS.fucsia },
});
