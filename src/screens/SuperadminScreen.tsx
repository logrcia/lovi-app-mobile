import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { AppModal } from '../components/AppModal';
import { BusinessFormModal } from '../components/BusinessFormModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { supabase } from '../lib/db/client';
import { showMessage } from '../lib/feedback';
import { osmPointUrl } from '../lib/geo/businessLocation';
import {
  formatCtr,
  formatDay,
  formatUsd,
  metricsFor,
  totalsFor,
  type Prices,
} from '../lib/ads/adMetrics';
import { BUSINESS_CATEGORY_LABEL, BUSINESS_STATUS_LABEL } from '../lib/labels';
import { fetchAdSettings } from '../lib/repositories/ads';
import {
  deleteBusiness,
  fetchBusinessDailyStats,
  listManageableBusinesses,
  setBusinessStatus,
  updateBusiness,
  type Business,
  type BusinessDayStats,
  type BusinessDraft,
  type BusinessStatus,
  type LogoSource,
} from '../lib/repositories/businesses';
import {
  listPendingReports,
  moderateReport,
  REPORT_REASON_LABEL,
  type ModerationAction,
  type ReportGroup,
} from '../lib/repositories/reports';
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
import { BUSINESS_STATUS_STYLE } from './BusinessesScreen';

interface SuperadminScreenProps {
  onBack: () => void;
}

type Tab = 'businesses' | 'reports';
type BusinessFilter = BusinessStatus | 'all';

const TABS: { key: Tab; label: string }[] = [
  { key: 'businesses', label: 'Comercios' },
  { key: 'reports', label: 'Denuncias' },
];

const FILTERS: { key: BusinessFilter; label: string }[] = [
  { key: 'pending', label: 'Pendientes' },
  { key: 'approved', label: 'Aprobados' },
  { key: 'paused', label: 'Pausados' },
  { key: 'rejected', label: 'Rechazados' },
  { key: 'all', label: 'Todos' },
];

const TARGET_LABEL = { memory: 'Recuerdo', comment: 'Comentario' } as const;

/** A status change that asks the superadmin for a note the owner will read. */
interface NoteRequest {
  business: Business;
  status: 'rejected' | 'paused';
}

/**
 * Superadmin: every business by status (approve, pause, reject, edit, stats) and community
 * reports (delete the content or keep it). The database checks the role on every action, so
 * this screen being reachable grants nothing by itself.
 */
export const SuperadminScreen: React.FC<SuperadminScreenProps> = ({ onBack }) => {
  const [tab, setTab] = useState<Tab>('businesses');
  const [reports, setReports] = useState<ReportGroup[] | null>(null);
  const [businesses, setBusinesses] = useState<Business[] | null>(null);
  const [stats, setStats] = useState<BusinessDayStats[]>([]);
  const [prices, setPrices] = useState<Prices>({ cpmUsd: 0, cpcUsd: 0 });
  const [statsOpenId, setStatsOpenId] = useState<string | null>(null);
  const [ownerNames, setOwnerNames] = useState<Map<string, string>>(new Map());
  const [filter, setFilter] = useState<BusinessFilter>('pending');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toDeleteContent, setToDeleteContent] = useState<ReportGroup | null>(null);
  const [toDeleteBusiness, setToDeleteBusiness] = useState<Business | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState<Business | null>(null);
  const [noteRequest, setNoteRequest] = useState<NoteRequest | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    try {
      const [pending, allBusinesses, dailyStats, settings] = await Promise.all([
        listPendingReports(),
        listManageableBusinesses(),
        fetchBusinessDailyStats(),
        fetchAdSettings(),
      ]);
      const ownerIds = [...new Set(allBusinesses.map((business) => business.ownerId))];
      const names = new Map<string, string>();
      if (ownerIds.length > 0) {
        const { data } = await supabase.from('profiles').select('id, name').in('id', ownerIds);
        for (const profile of data ?? []) names.set(profile.id, profile.name);
      }
      setReports(pending);
      setBusinesses(allBusinesses);
      setStats(dailyStats);
      setPrices({
        cpmUsd: Number(settings?.cpm_usd ?? 0),
        cpcUsd: Number(settings?.cpc_usd ?? 0),
      });
      setOwnerNames(names);
      setError(null);
    } catch (unknownError) {
      setError(unknownError instanceof Error ? unknownError.message : 'Error desconocido');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  /** Runs one action with a spinner on its card and a reload after it. */
  const run = async (key: string, title: string, action: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await action();
      await load();
    } catch (unknownError) {
      showMessage(title, unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.');
    } finally {
      setBusyKey(null);
    }
  };

  const moderate = (group: ReportGroup, action: ModerationAction) =>
    run(group.reportId, 'No pudimos resolver la denuncia', () =>
      moderateReport(group.reportId, action)
    );

  const confirmDeleteContent = async () => {
    if (!toDeleteContent) return;
    setDeleting(true);
    await run(toDeleteContent.reportId, 'No pudimos borrar el contenido', () =>
      moderateReport(toDeleteContent.reportId, 'delete')
    );
    setDeleting(false);
    setToDeleteContent(null);
  };

  const confirmDeleteBusiness = async () => {
    if (!toDeleteBusiness) return;
    setDeleting(true);
    await run(toDeleteBusiness.id, 'No pudimos eliminar el comercio', () =>
      deleteBusiness(toDeleteBusiness.id)
    );
    setDeleting(false);
    setToDeleteBusiness(null);
  };

  const sendNoteRequest = async () => {
    if (!noteRequest) return;
    const { business, status } = noteRequest;
    setNoteRequest(null);
    await run(business.id, 'No pudimos cambiar el estado', () =>
      setBusinessStatus(business.id, status, note)
    );
  };

  const saveEdit = async (draft: BusinessDraft, logo: LogoSource | null) => {
    if (!editing) return;
    await updateBusiness(editing.id, draft, logo);
    await load();
  };

  const counts = {
    reports: reports?.length ?? 0,
    businesses: businesses?.filter((business) => business.status === 'pending').length ?? 0,
  };

  const filteredBusinesses = (businesses ?? []).filter(
    (business) => filter === 'all' || business.status === filter
  );

  const renderReport = (group: ReportGroup) => {
    const busy = busyKey === group.reportId;
    return (
      <View key={group.reportId} style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.kindPill}>
            <Text style={styles.kindLabel}>{TARGET_LABEL[group.targetType]}</Text>
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            de {group.ownerName} · {group.firstReportedAt}
          </Text>
        </View>

        <Text style={styles.excerpt}>«{group.excerpt || 'Sin texto (foto, video o audio)'}»</Text>

        <View style={styles.reasons}>
          {group.reasons.map((item, index) => (
            <Text key={index} style={styles.reasonLine}>
              <Text style={styles.reasonStrong}>{REPORT_REASON_LABEL[item.reason]}</Text>
              {item.details ? ` — ${item.details}` : ''}
              <Text style={styles.meta}> · {item.reporterName}</Text>
            </Text>
          ))}
        </View>

        <View style={styles.actions}>
          {busy ? <ActivityIndicator size="small" color={COLORS.ink} /> : null}
          <ActionButton
            icon="trash-outline"
            label={group.targetType === 'comment' ? 'Borrar comentario' : 'Borrar recuerdo'}
            danger
            disabled={busy}
            onPress={() => setToDeleteContent(group)}
          />
          <ActionButton
            icon="checkmark"
            label="Mantener"
            disabled={busy}
            onPress={() => void moderate(group, 'keep')}
          />
        </View>
      </View>
    );
  };

  const renderBusiness = (business: Business) => {
    const look = BUSINESS_STATUS_STYLE[business.status];
    const busy = busyKey === business.id;
    const statsOpen = statsOpenId === business.id;
    const days = stats.filter((row) => row.businessId === business.id);
    const totals = totalsFor(days, prices);
    return (
      <View key={business.id} style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.logo}>
            {business.logoUrl ? (
              <Image source={{ uri: business.logoUrl }} style={styles.logoImage} />
            ) : (
              <Ionicons name="paw" size={20} color={COLORS.fucsia} />
            )}
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {business.name}
            </Text>
            <Text style={styles.meta} numberOfLines={2}>
              {BUSINESS_CATEGORY_LABEL[business.category]} · {business.address}
            </Text>
            <Text style={styles.meta}>
              Dueño/a: {ownerNames.get(business.ownerId) ?? 'Cuenta de Lovi'}
            </Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: look.background }]}>
            <Text style={[styles.statusLabel, { color: look.color }]}>
              {BUSINESS_STATUS_LABEL[business.status]}
            </Text>
          </View>
        </View>

        {business.reviewNote && business.status !== 'approved' ? (
          <Text style={styles.meta}>Motivo: {business.reviewNote}</Text>
        ) : null}

        <View style={styles.actions}>
          {busy ? <ActivityIndicator size="small" color={COLORS.ink} /> : null}
          {business.status !== 'approved' ? (
            <ActionButton
              icon="checkmark"
              label="Aprobar"
              strong
              disabled={busy}
              onPress={() =>
                void run(business.id, 'No pudimos aprobarlo', () =>
                  setBusinessStatus(business.id, 'approved')
                )
              }
            />
          ) : null}
          {business.status === 'approved' ? (
            <ActionButton
              icon="pause"
              label="Pausar"
              disabled={busy}
              onPress={() => {
                setNote('');
                setNoteRequest({ business, status: 'paused' });
              }}
            />
          ) : null}
          {business.status !== 'rejected' ? (
            <ActionButton
              icon="close-circle-outline"
              label="Rechazar"
              disabled={busy}
              onPress={() => {
                setNote('');
                setNoteRequest({ business, status: 'rejected' });
              }}
            />
          ) : null}
          <ActionButton
            icon={statsOpen ? 'chevron-up' : 'stats-chart-outline'}
            label="Estadísticas"
            onPress={() => setStatsOpenId(statsOpen ? null : business.id)}
          />
          <ActionButton
            icon="create-outline"
            label="Editar"
            disabled={busy}
            onPress={() => setEditing(business)}
          />
          <ActionButton
            icon="map-outline"
            label="Mapa"
            onPress={() => {
              void Linking.openURL(osmPointUrl(business.latitude, business.longitude)).catch(
                () => undefined
              );
            }}
          />
          <ActionButton
            icon="trash-outline"
            label="Eliminar"
            danger
            disabled={busy}
            onPress={() => setToDeleteBusiness(business)}
          />
        </View>

        {statsOpen ? (
          <View style={styles.stats}>
            <View style={styles.metrics}>
              <Metric label="Vistas" value={String(totals.impressions)} />
              <Metric label="Clics" value={String(totals.clicks)} />
              <Metric label="CTR" value={formatCtr(totals.ctr)} />
              <Metric label="Costo" value={formatUsd(totals.costUsd)} />
            </View>
            {days.length === 0 ? (
              <Text style={styles.meta}>Todavía no tiene vistas.</Text>
            ) : (
              <>
                <View style={[styles.tableRow, styles.tableHead]}>
                  <Text style={[styles.cell, styles.cellDay, styles.headText]}>Día</Text>
                  <Text style={[styles.cell, styles.headText]}>Vistas</Text>
                  <Text style={[styles.cell, styles.headText]}>Clics</Text>
                  <Text style={[styles.cell, styles.headText]}>CTR</Text>
                  <Text style={[styles.cell, styles.cellCost, styles.headText]}>Costo</Text>
                </View>
                {days.map((day) => {
                  const metrics = metricsFor(day.impressions, day.clicks, prices);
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
                })}
              </>
            )}
            <Text style={styles.hint}>
              Costo estimado: {formatUsd(prices.cpmUsd)} cada 1000 vistas y{' '}
              {formatUsd(prices.cpcUsd)} por clic. Días en hora de Argentina.
            </Text>
          </View>
        ) : null}
      </View>
    );
  };

  const loaded = reports !== null && businesses !== null;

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
        <Text style={styles.title}>Superadmin</Text>
      </View>

      <View style={styles.tabs}>
        {TABS.map((item) => {
          const active = item.key === tab;
          const count = counts[item.key];
          return (
            <Pressable
              key={item.key}
              onPress={() => setTab(item.key)}
              style={[styles.tab, active && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {item.label}
                {count > 0 ? ` · ${count}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {!loaded && !error ? (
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
          {error && !loaded ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>No pudimos cargar el panel</Text>
              <Text style={styles.meta}>{error}</Text>
              <Pressable onPress={() => void refresh()} accessibilityRole="button">
                <Text style={styles.link}>Reintentar</Text>
              </Pressable>
            </View>
          ) : null}

          {loaded && tab === 'reports' ? (
            reports.length === 0 ? (
              <EmptyCard text="No hay denuncias pendientes." />
            ) : (
              reports.map(renderReport)
            )
          ) : null}

          {loaded && tab === 'businesses' ? (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filters}
              >
                {FILTERS.map((item) => {
                  const active = item.key === filter;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setFilter(item.key)}
                      style={[styles.chip, active && styles.chipActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {filteredBusinesses.length === 0 ? (
                <EmptyCard text="No hay comercios en este estado." />
              ) : (
                filteredBusinesses.map(renderBusiness)
              )}
            </>
          ) : null}
        </ScrollView>
      )}

      <BusinessFormModal
        isOpen={editing !== null}
        business={editing}
        onClose={() => setEditing(null)}
        onSave={saveEdit}
      />

      <AppModal
        visible={noteRequest !== null}
        onClose={() => setNoteRequest(null)}
        eyebrow="superadmin"
        title={noteRequest?.status === 'rejected' ? 'Rechazar comercio' : 'Pausar comercio'}
        description={`«${noteRequest?.business.name ?? ''}». El motivo lo ve el dueño en Mis comercios.`}
        accent={COLORS.butter}
        footer={
          <>
            <Pressable
              onPress={() => void sendNoteRequest()}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryLabel}>
                {noteRequest?.status === 'rejected' ? 'Rechazar' : 'Pausar'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setNoteRequest(null)}
              style={styles.secondary}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryLabel}>Cancelar</Text>
            </Pressable>
          </>
        }
      >
        <TextInput
          value={note}
          onChangeText={setNote}
          maxLength={300}
          multiline
          placeholder="Motivo (opcional), por ejemplo: falta la dirección completa"
          placeholderTextColor={INK_WASH.faint}
          selectionColor={COLORS.fucsia}
          style={styles.input}
        />
      </AppModal>

      <ConfirmModal
        visible={toDeleteContent !== null}
        title={toDeleteContent?.targetType === 'comment' ? '¿Borrar el comentario?' : '¿Borrar el recuerdo?'}
        description="Se borra para siempre, para todos, y se cierran sus denuncias."
        confirmLabel="Borrar"
        destructive
        pending={deleting}
        onCancel={() => {
          if (!deleting) setToDeleteContent(null);
        }}
        onConfirm={() => void confirmDeleteContent()}
      />

      <ConfirmModal
        visible={toDeleteBusiness !== null}
        title="¿Eliminar este comercio?"
        description={
          toDeleteBusiness
            ? `«${toDeleteBusiness.name}» se borra para siempre. Si solo querés que deje de aparecer, pausalo o rechazalo.`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
        pending={deleting}
        onCancel={() => {
          if (!deleting) setToDeleteBusiness(null);
        }}
        onConfirm={() => void confirmDeleteBusiness()}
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

const EmptyCard: React.FC<{ text: string }> = ({ text }) => (
  <View style={styles.card}>
    <Text style={styles.meta}>{text}</Text>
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
  tabs: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: SCREEN_PADDING,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: INK_WASH.hairline,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.parchment,
  },
  tabActive: { backgroundColor: COLORS.ink },
  tabLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '700', color: INK_WASH.medium },
  tabLabelActive: { color: COLORS.butter },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: {
    paddingHorizontal: SCREEN_PADDING,
    paddingTop: 16,
    paddingBottom: DOCK_CLEARANCE,
    gap: 12,
  },
  filters: { gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.parchment,
  },
  chipActive: { backgroundColor: alpha(COLORS.fucsia, 0.14) },
  chipLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  chipLabelActive: { color: COLORS.fucsia },
  card: { ...CARD_SURFACE, padding: 14, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontFamily: FONTS.serif, fontSize: 17, lineHeight: 22, color: COLORS.ink },
  kindPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    backgroundColor: alpha(COLORS.butter, 0.6),
  },
  kindLabel: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.ink,
  },
  excerpt: { ...TEXT.body },
  meta: { flexShrink: 1, fontFamily: FONTS.sans, fontSize: 11, lineHeight: 16, color: INK_WASH.soft },
  hint: { fontFamily: FONTS.sans, fontSize: 11, lineHeight: 16, color: INK_WASH.soft },
  warning: { fontFamily: FONTS.sans, fontSize: 11, fontWeight: '600', color: COLORS.fucsia },
  reasons: {
    gap: 4,
    padding: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cream,
  },
  reasonLine: { fontFamily: FONTS.sans, fontSize: 12, lineHeight: 17, color: COLORS.ink },
  reasonStrong: { fontWeight: '700' },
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
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADIUS.pill },
  statusLabel: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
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
  stats: {
    gap: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: INK_WASH.hairline,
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
  input: {
    minHeight: 72,
    textAlignVertical: 'top',
    backgroundColor: COLORS.cream,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: INK_WASH.hairline,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: FONTS.sans,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.ink,
  },
  primary: {
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dock,
  },
  primaryLabel: { fontFamily: FONTS.sans, fontSize: 13, fontWeight: '700', color: COLORS.parchment },
  secondary: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  secondaryLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  link: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '700', color: COLORS.fucsia },
});
