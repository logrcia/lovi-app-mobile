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
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { BusinessFormModal } from '../components/BusinessFormModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { Sticker } from '../components/Sticker';
import { showMessage } from '../lib/feedback';
import { osmPointUrl } from '../lib/geo/businessLocation';
import { BUSINESS_CATEGORY_LABEL, BUSINESS_STATUS_LABEL } from '../lib/labels';
import {
  createBusiness,
  deleteBusiness,
  listManageableBusinesses,
  setBusinessStatus,
  updateBusiness,
  type Business,
  type BusinessDraft,
  type BusinessStatus,
  type LogoSource,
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

interface BusinessesScreenProps {
  profileId: string;
  /** Ad admins also review everyone else's businesses here. */
  isAdmin: boolean;
  onBack: () => void;
}

const STATUS_STYLE: Record<BusinessStatus, { background: string; color: string }> = {
  pending: { background: alpha(COLORS.orange, 0.25), color: COLORS.ink },
  approved: { background: alpha(COLORS.navy, 0.12), color: COLORS.navy },
  paused: { background: INK_WASH.wash, color: INK_WASH.medium },
};

/**
 * ABM de comercios: alta, edición, pausa y baja de los tuyos, y para los admins la revisión de
 * los de todos. Approved businesses appear as "Patrocinado" in the feed of people nearby.
 */
export const BusinessesScreen: React.FC<BusinessesScreenProps> = ({ profileId, isAdmin, onBack }) => {
  const [items, setItems] = useState<Business[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Business | null>(null);
  const [toDelete, setToDelete] = useState<Business | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await listManageableBusinesses());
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

  const mine = (items ?? []).filter((business) => business.ownerId === profileId);
  // Without admin rights, other owners' rows are only the public approved ones: not ours to show.
  const others = isAdmin ? (items ?? []).filter((business) => business.ownerId !== profileId) : [];
  const othersSorted = [...others].sort(
    (a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')
  );

  const save = async (draft: BusinessDraft, logo: LogoSource | null) => {
    if (editing) {
      await updateBusiness(editing.id, draft, logo);
    } else {
      await createBusiness(draft, logo);
    }
    await load();
  };

  const changeStatus = async (business: Business, status: BusinessStatus) => {
    setBusyId(business.id);
    try {
      await setBusinessStatus(business.id, status);
      await load();
    } catch (unknownError) {
      showMessage(
        'No pudimos cambiar el estado',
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
      await deleteBusiness(toDelete.id);
      setToDelete(null);
      await load();
    } catch (unknownError) {
      setToDelete(null);
      showMessage(
        'No pudimos eliminar el comercio',
        unknownError instanceof Error ? unknownError.message : 'Probá de nuevo.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const renderCard = (business: Business, asAdmin: boolean) => {
    const status = STATUS_STYLE[business.status];
    const busy = busyId === business.id;
    const isOwner = business.ownerId === profileId;

    // What the owner may do is what the database allows: pause an approved business, resume a
    // paused one that was approved and not changed since. Admins may approve anything.
    const canApprove = isAdmin && business.status !== 'approved';
    const canPause = business.status === 'approved' && (isOwner || isAdmin);
    const canResume =
      !isAdmin && isOwner && business.status === 'paused' && business.wasApproved;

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
          <View style={styles.cardText}>
            <Text style={styles.cardName} numberOfLines={2}>
              {business.name}
            </Text>
            <Text style={styles.cardMeta} numberOfLines={2}>
              {BUSINESS_CATEGORY_LABEL[business.category]} · {business.address}
            </Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: status.background }]}>
            <Text style={[styles.statusLabel, { color: status.color }]}>
              {BUSINESS_STATUS_LABEL[business.status]}
            </Text>
          </View>
        </View>

        {business.status === 'pending' && !asAdmin ? (
          <Text style={styles.note}>
            Pendiente: un administrador lo tiene que aprobar para que puedas crear campañas.
          </Text>
        ) : null}
        {business.status === 'paused' && isOwner && !business.wasApproved && !isAdmin ? (
          <Text style={styles.note}>Lo pausó un administrador.</Text>
        ) : null}

        <View style={styles.actions}>
          {busy ? <ActivityIndicator size="small" color={COLORS.ink} /> : null}

          {canApprove ? (
            <ActionButton
              icon="checkmark"
              label="Aprobar"
              strong
              disabled={busy}
              onPress={() => void changeStatus(business, 'approved')}
            />
          ) : null}
          {canResume ? (
            <ActionButton
              icon="play"
              label="Reanudar"
              strong
              disabled={busy}
              onPress={() => void changeStatus(business, 'approved')}
            />
          ) : null}
          {canPause ? (
            <ActionButton
              icon="pause"
              label="Pausar"
              disabled={busy}
              onPress={() => void changeStatus(business, 'paused')}
            />
          ) : null}
          {isOwner || isAdmin ? (
            <ActionButton
              icon="create-outline"
              label="Editar"
              disabled={busy}
              onPress={() => {
                setEditing(business);
                setFormOpen(true);
              }}
            />
          ) : null}
          <ActionButton
            icon="map-outline"
            label="Mapa"
            onPress={() => {
              void Linking.openURL(osmPointUrl(business.latitude, business.longitude)).catch(
                () => undefined
              );
            }}
          />
          {isOwner || isAdmin ? (
            <ActionButton
              icon="trash-outline"
              label="Eliminar"
              danger
              disabled={busy}
              onPress={() => setToDelete(business)}
            />
          ) : null}
        </View>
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
        <Text style={styles.title}>Comercios</Text>
      </View>

      {items === null && !error ? (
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
          <View style={styles.intro}>
            <Sticker variant="butter" rotation="none">
              patrocinado
            </Sticker>
            <Text style={styles.introCopy}>
              Pedí el alta de tu veterinaria, pet shop o peluquería. Queda pendiente hasta que un
              administrador la apruebe; después vas a tener el Panel de comercio en tu perfil para
              crear campañas que aparecen en el inicio de quienes están cerca.
            </Text>
            <Pressable
              onPress={() => {
                setEditing(null);
                setFormOpen(true);
              }}
              style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Ionicons name="add" size={16} color={COLORS.butter} />
              <Text style={styles.addLabel}>Pedir alta de comercio</Text>
            </Pressable>
          </View>

          {error && !items ? (
            <View style={styles.card}>
              <Text style={styles.cardName}>No pudimos cargar los comercios</Text>
              <Text style={styles.cardMeta}>{error}</Text>
              <Pressable onPress={() => void refresh()} accessibilityRole="button">
                <Text style={styles.link}>Reintentar</Text>
              </Pressable>
            </View>
          ) : null}

          {items ? (
            <>
              <Text style={styles.sectionLabel}>Mis comercios</Text>
              {mine.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.cardMeta}>Todavía no sumaste ningún comercio.</Text>
                </View>
              ) : (
                mine.map((business) => renderCard(business, false))
              )}

              {isAdmin ? (
                <>
                  <Text style={styles.sectionLabel}>Para revisar (admin)</Text>
                  {othersSorted.length === 0 ? (
                    <View style={styles.card}>
                      <Text style={styles.cardMeta}>No hay comercios de otras personas.</Text>
                    </View>
                  ) : (
                    othersSorted.map((business) => renderCard(business, true))
                  )}
                </>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}

      <BusinessFormModal
        isOpen={formOpen}
        business={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={save}
      />

      <ConfirmModal
        visible={toDelete !== null}
        title="¿Eliminar este comercio?"
        description={
          toDelete
            ? `«${toDelete.name}» deja de aparecer en el feed. Las vistas y clics que ya tuvo se conservan en el panel.`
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
  intro: { gap: 8, alignItems: 'flex-start' },
  introCopy: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    lineHeight: 18,
    color: alpha(COLORS.ink, 0.75),
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.ink,
  },
  addLabel: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.butter,
  },
  sectionLabel: {
    marginTop: 8,
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
  card: { ...CARD_SURFACE, padding: 14, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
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
  cardText: { flex: 1, gap: 2 },
  cardName: {
    fontFamily: FONTS.serif,
    fontSize: 17,
    lineHeight: 22,
    color: COLORS.ink,
  },
  cardMeta: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    color: INK_WASH.soft,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  statusLabel: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  note: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 16,
    color: INK_WASH.medium,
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
  actionLabel: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.ink,
  },
  actionLabelStrong: { color: COLORS.parchment },
  actionLabelDanger: { color: COLORS.fucsia },
  link: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.fucsia,
  },
});
