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

import { CampaignFormModal } from '../components/CampaignFormModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { Sticker } from '../components/Sticker';
import {
  formatCtr,
  formatDay,
  formatUsd,
  metricsFor,
  todayInBuenosAires,
  totalsFor,
  type Metrics,
  type Prices,
} from '../lib/ads/campaignMetrics';
import { showMessage } from '../lib/feedback';
import { BUSINESS_CATEGORY_LABEL, BUSINESS_STATUS_LABEL } from '../lib/labels';
import { fetchAdSettings } from '../lib/repositories/ads';
import { listManageableBusinesses, type Business } from '../lib/repositories/businesses';
import {
  createCampaign,
  deleteCampaign,
  fetchCampaignDailyStats,
  listCampaigns,
  setCampaignStatus,
  updateCampaign,
  type Campaign,
  type CampaignDayStats,
  type CampaignDraft,
  type CampaignImageSource,
  type CampaignStatus,
} from '../lib/repositories/campaigns';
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
  campaigns: Campaign[];
  stats: CampaignDayStats[];
  prices: Prices;
}

/** What the owner sees: the stored status plus the dates, which also decide the feed. */
type DisplayState = CampaignStatus | 'scheduled' | 'expired';

const DISPLAY: Record<DisplayState, { label: string; background: string; color: string }> = {
  draft: { label: 'Borrador', background: INK_WASH.wash, color: INK_WASH.medium },
  active: { label: 'Activa', background: alpha(COLORS.fucsia, 0.14), color: COLORS.fucsia },
  scheduled: { label: 'Programada', background: alpha(COLORS.navy, 0.12), color: COLORS.navy },
  paused: { label: 'Pausada', background: alpha(COLORS.orange, 0.25), color: COLORS.ink },
  expired: { label: 'Terminó por fecha', background: INK_WASH.wash, color: INK_WASH.medium },
  ended: { label: 'Terminada', background: INK_WASH.wash, color: INK_WASH.medium },
};

function displayState(campaign: Campaign, today: string): DisplayState {
  if (campaign.status !== 'active') return campaign.status;
  if (campaign.endsOn < today) return 'expired';
  if (campaign.startsOn > today) return 'scheduled';
  return 'active';
}

const formatKm = (km: number) => `${String(km).replace('.', ',')} km`;

/**
 * Panel de comercio: campaigns of the account's approved businesses (create, edit, pause,
 * end, delete) and their stats per day and in total: views, clicks, CTR and estimated cost
 * with the CPM and CPC from ad_settings.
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
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [allBusinesses, campaigns, stats, settings] = await Promise.all([
        listManageableBusinesses(),
        listCampaigns(),
        fetchCampaignDailyStats(),
        fetchAdSettings(),
      ]);
      // Your approved or paused businesses; a superadmin also manages everyone's.
      const businesses = allBusinesses.filter(
        (business) =>
          business.status !== 'pending' && (isSuperadmin || business.ownerId === profileId)
      );
      setData({
        businesses,
        campaigns,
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

  const campaigns = useMemo(
    () => (data && business ? data.campaigns.filter((c) => c.businessId === business.id) : []),
    [data, business]
  );

  const statsByCampaign = useMemo(() => {
    const map = new Map<string, CampaignDayStats[]>();
    for (const row of data?.stats ?? []) {
      const list = map.get(row.campaignId) ?? [];
      list.push(row);
      map.set(row.campaignId, list);
    }
    return map;
  }, [data]);

  const businessTotals: Metrics | null = useMemo(() => {
    if (!data) return null;
    const rows = campaigns.flatMap((campaign) => statsByCampaign.get(campaign.id) ?? []);
    return totalsFor(rows, data.prices);
  }, [campaigns, statsByCampaign, data]);

  const today = todayInBuenosAires();

  const save = async (draft: CampaignDraft, image: CampaignImageSource | null) => {
    if (!business) return;
    if (editing) {
      await updateCampaign(editing, draft, image);
    } else {
      await createCampaign(business.id, draft, image);
    }
    await load();
  };

  const changeStatus = async (campaign: Campaign, status: CampaignStatus) => {
    if (status === 'active' && campaign.endsOn < today) {
      showMessage(
        'Esta campaña ya terminó por fecha',
        'Editala y cambiá la fecha de fin para volver a activarla.'
      );
      return;
    }
    setBusyId(campaign.id);
    try {
      await setCampaignStatus(campaign.id, status);
      await load();
    } catch (unknownError) {
      showMessage(
        'No pudimos cambiar la campaña',
        unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteCampaign(toDelete);
      setToDelete(null);
      await load();
    } catch (unknownError) {
      setToDelete(null);
      showMessage(
        'No pudimos eliminar la campaña',
        unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const renderMetrics = (metrics: Metrics, budgetUsd?: number) => (
    <View style={styles.metrics}>
      <Metric label="Vistas" value={String(metrics.impressions)} />
      <Metric label="Clics" value={String(metrics.clicks)} />
      <Metric label="CTR" value={formatCtr(metrics.ctr)} />
      <Metric
        label={budgetUsd !== undefined ? `Costo de ${formatUsd(budgetUsd)}` : 'Costo'}
        value={formatUsd(metrics.costUsd)}
      />
    </View>
  );

  const renderCampaign = (campaign: Campaign) => {
    if (!data) return null;
    const state = displayState(campaign, today);
    const look = DISPLAY[state];
    const days = statsByCampaign.get(campaign.id) ?? [];
    const totals = totalsFor(days, data.prices);
    const spentRatio = Math.min(1, totals.costUsd / campaign.budgetUsd);
    const budgetReached = totals.costUsd >= campaign.budgetUsd;
    const expanded = expandedId === campaign.id;
    const busy = busyId === campaign.id;

    return (
      <View key={campaign.id} style={styles.card}>
        {campaign.imageUrl ? (
          <Image source={{ uri: campaign.imageUrl }} style={styles.campaignImage} resizeMode="cover" />
        ) : null}

        <View style={styles.cardTop}>
          <Text style={styles.campaignTitle} numberOfLines={2}>
            {campaign.title}
          </Text>
          <View style={[styles.pill, { backgroundColor: look.background }]}>
            <Text style={[styles.pillLabel, { color: look.color }]}>{look.label}</Text>
          </View>
        </View>

        {campaign.body ? <Text style={styles.body}>{campaign.body}</Text> : null}

        <Text style={styles.meta}>
          {formatDay(campaign.startsOn)} → {formatDay(campaign.endsOn)} · radio{' '}
          {formatKm(campaign.radiusKm)}
        </Text>

        {renderMetrics(totals, campaign.budgetUsd)}

        <View style={styles.budgetTrack}>
          <View style={[styles.budgetFill, { width: `${Math.round(spentRatio * 100)}%` }]} />
        </View>
        {budgetReached && state === 'active' ? (
          <Text style={styles.warning}>
            Llegó al presupuesto: ya no se muestra. Subí el presupuesto para seguir.
          </Text>
        ) : null}

        <View style={styles.actions}>
          {busy ? <ActivityIndicator size="small" color={COLORS.ink} /> : null}
          {campaign.status === 'draft' || campaign.status === 'paused' ? (
            <ActionButton
              icon="play"
              label={campaign.status === 'draft' ? 'Publicar' : 'Reanudar'}
              strong
              disabled={busy}
              onPress={() => void changeStatus(campaign, 'active')}
            />
          ) : null}
          {campaign.status === 'active' ? (
            <ActionButton
              icon="pause"
              label="Pausar"
              disabled={busy}
              onPress={() => void changeStatus(campaign, 'paused')}
            />
          ) : null}
          {campaign.status === 'active' || campaign.status === 'paused' ? (
            <ActionButton
              icon="stop"
              label="Terminar"
              disabled={busy}
              onPress={() => void changeStatus(campaign, 'ended')}
            />
          ) : null}
          <ActionButton
            icon={expanded ? 'chevron-up' : 'stats-chart-outline'}
            label={expanded ? 'Ocultar días' : 'Por día'}
            onPress={() => setExpandedId(expanded ? null : campaign.id)}
          />
          <ActionButton
            icon="create-outline"
            label="Editar"
            disabled={busy}
            onPress={() => {
              setEditing(campaign);
              setFormOpen(true);
            }}
          />
          <ActionButton
            icon="trash-outline"
            label="Eliminar"
            danger
            disabled={busy}
            onPress={() => setToDelete(campaign)}
          />
        </View>

        {expanded ? (
          <View style={styles.table}>
            <View style={[styles.tableRow, styles.tableHead]}>
              <Text style={[styles.cell, styles.cellDay, styles.headText]}>Día</Text>
              <Text style={[styles.cell, styles.headText]}>Vistas</Text>
              <Text style={[styles.cell, styles.headText]}>Clics</Text>
              <Text style={[styles.cell, styles.headText]}>CTR</Text>
              <Text style={[styles.cell, styles.cellCost, styles.headText]}>Costo</Text>
            </View>
            {days.length === 0 ? (
              <Text style={styles.meta}>Todavía no tiene vistas.</Text>
            ) : (
              days.map((day) => {
                const metrics = metricsFor(day.impressions, day.clicks, data.prices);
                return (
                  <View key={day.day} style={styles.tableRow}>
                    <Text style={[styles.cell, styles.cellDay]}>{formatDay(day.day)}</Text>
                    <Text style={styles.cell}>{day.impressions}</Text>
                    <Text style={styles.cell}>{day.clicks}</Text>
                    <Text style={styles.cell}>{formatCtr(metrics.ctr)}</Text>
                    <Text style={[styles.cell, styles.cellCost]}>{formatUsd(metrics.costUsd)}</Text>
                  </View>
                );
              })
            )}
          </View>
        ) : null}
      </View>
    );
  };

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
              <Text style={styles.campaignTitle}>No pudimos cargar el panel</Text>
              <Text style={styles.meta}>{error}</Text>
              <Pressable onPress={() => void refresh()} accessibilityRole="button">
                <Text style={styles.link}>Reintentar</Text>
              </Pressable>
            </View>
          ) : null}

          {data && data.businesses.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.campaignTitle}>Todavía no tenés un comercio aprobado</Text>
              <Text style={styles.meta}>
                Cuando un administrador apruebe tu pedido de alta, vas a poder crear campañas acá.
              </Text>
              <Pressable onPress={onOpenBusinesses} accessibilityRole="button">
                <Text style={styles.link}>Ver mis pedidos de alta</Text>
              </Pressable>
            </View>
          ) : null}

          {data && business ? (
            <>
              {data.businesses.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                  {data.businesses.map((candidate) => {
                    const active = candidate.id === business.id;
                    return (
                      <Pressable
                        key={candidate.id}
                        onPress={() => {
                          setSelectedBusinessId(candidate.id);
                          setExpandedId(null);
                        }}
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
                  <Text style={styles.businessName}>{business.name}</Text>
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
                  El comercio está pausado: sus campañas no se muestran hasta reanudarlo.
                </Text>
              ) : null}

              <Sticker variant="butter" rotation="none">
                total del comercio
              </Sticker>
              {businessTotals ? <View style={styles.card}>{renderMetrics(businessTotals)}</View> : null}

              <View style={styles.sectionRow}>
                <Text style={styles.sectionLabel}>Campañas</Text>
                <Pressable
                  onPress={() => {
                    setEditing(null);
                    setFormOpen(true);
                  }}
                  style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Ionicons name="add" size={15} color={COLORS.butter} />
                  <Text style={styles.addLabel}>Nueva campaña</Text>
                </Pressable>
              </View>

              {campaigns.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.meta}>
                    Todavía no creaste campañas. Una campaña activa aparece como «Patrocinado» en el
                    inicio de quienes están dentro de su radio.
                  </Text>
                </View>
              ) : (
                campaigns.map(renderCampaign)
              )}

              <Text style={styles.footnote}>
                Costo estimado con los precios actuales: {formatUsd(data.prices.cpmUsd)} cada 1000
                vistas (CPM) y {formatUsd(data.prices.cpcUsd)} por clic (CPC). Días en hora de
                Argentina.
              </Text>
            </>
          ) : null}
        </ScrollView>
      )}

      <CampaignFormModal
        isOpen={formOpen}
        campaign={editing}
        businessName={business?.name ?? ''}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={save}
      />

      <ConfirmModal
        visible={toDelete !== null}
        title="¿Eliminar esta campaña?"
        description={
          toDelete
            ? `«${toDelete.title}» deja de mostrarse y se borran sus estadísticas de este panel.`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
        pending={deleting}
        onCancel={() => {
          if (!deleting) setToDelete(null);
        }}
        onConfirm={() => void confirmDelete()}
      />
    </View>
  );
};

const Metric: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.metric}>
    <Text style={styles.metricValue}>{value}</Text>
    <Text style={styles.metricLabel}>{label}</Text>
  </View>
);

const ActionButton: React.FC<{
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  strong?: boolean;
  danger?: boolean;
  disabled?: boolean;
}> = ({ icon, label, onPress, strong = false, danger = false, disabled = false }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={({ pressed }) => [
      styles.action,
      strong && styles.actionStrong,
      disabled && styles.actionDisabled,
      pressed && styles.pressed,
    ]}
    accessibilityRole="button"
    accessibilityLabel={label}
  >
    <Ionicons
      name={icon}
      size={13}
      color={strong ? COLORS.parchment : danger ? COLORS.fucsia : COLORS.ink}
    />
    <Text
      style={[
        styles.actionLabel,
        strong && styles.actionLabelStrong,
        danger && styles.actionLabelDanger,
      ]}
    >
      {label}
    </Text>
  </Pressable>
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
  businessName: { fontFamily: FONTS.serif, fontSize: 18, lineHeight: 23, color: COLORS.ink },
  sectionRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.ink,
  },
  addLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '700', color: COLORS.butter },
  card: { ...CARD_SURFACE, padding: 14, gap: 10 },
  campaignImage: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.cream,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  campaignTitle: { flex: 1, fontFamily: FONTS.serif, fontSize: 18, lineHeight: 23, color: COLORS.ink },
  body: { ...TEXT.body },
  meta: { fontFamily: FONTS.sans, fontSize: 11, lineHeight: 16, color: INK_WASH.soft },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADIUS.pill },
  pillLabel: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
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
  budgetTrack: {
    height: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: INK_WASH.wash,
    overflow: 'hidden',
  },
  budgetFill: { height: '100%', backgroundColor: COLORS.butter },
  warning: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: COLORS.fucsia,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cream,
  },
  actionStrong: { backgroundColor: COLORS.fucsia },
  actionDisabled: { opacity: 0.5 },
  actionLabel: { fontFamily: FONTS.sans, fontSize: 11, fontWeight: '600', color: COLORS.ink },
  actionLabelStrong: { color: COLORS.parchment },
  actionLabelDanger: { color: COLORS.fucsia },
  table: { gap: 4, paddingTop: 4, borderTopWidth: 1, borderTopColor: INK_WASH.hairline },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  tableHead: { paddingBottom: 4 },
  headText: { fontWeight: '700', color: INK_WASH.medium },
  cell: { flex: 1, fontFamily: FONTS.sans, fontSize: 11, color: COLORS.ink, textAlign: 'right' },
  cellDay: { textAlign: 'left' },
  cellCost: { flex: 1.4 },
  footnote: { fontFamily: FONTS.sans, fontSize: 10, lineHeight: 15, color: INK_WASH.faint },
  link: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '700', color: COLORS.fucsia },
});
