import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';

import { todayInBuenosAires } from '../lib/ads/campaignMetrics';
import { normalizePickedImage } from '../lib/media/normalizeImage';
import type {
  Campaign,
  CampaignDraft,
  CampaignImageSource,
  CampaignStatus,
} from '../lib/repositories/campaigns';
import { alpha, COLORS, FONTS, INK_WASH, RADIUS, SHADOWS } from '../theme';
import { AppModal } from './AppModal';

interface CampaignFormModalProps {
  isOpen: boolean;
  /** Edits this campaign when present; creates one otherwise. */
  campaign: Campaign | null;
  businessName: string;
  onClose: () => void;
  onSave: (draft: CampaignDraft, image: CampaignImageSource | null) => Promise<void>;
}

const TITLE_MAX = 80;
const BODY_MAX = 280;
const RADIUS_PRESETS = [1, 3, 5, 10, 25];

const isIsoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

/** Accepts "12,50" and "12.50". */
const parseAmount = (value: string) => Number(value.trim().replace(',', '.'));

const formatAmount = (value: number) => String(value).replace('.', ',');

interface FieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  keyboardType?: 'default' | 'decimal-pad' | 'numbers-and-punctuation';
  hint?: string;
}

const Field: React.FC<FieldProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  required = false,
  multiline = false,
  maxLength,
  keyboardType = 'default',
  hint,
}) => {
  const [focused, setFocused] = React.useState(false);

  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>
          {label}
          {required ? ' *' : ''}
        </Text>
        {maxLength ? (
          <Text style={styles.counter}>
            {value.length}/{maxLength}
          </Text>
        ) : null}
      </View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={INK_WASH.faint}
        selectionColor={COLORS.fucsia}
        multiline={multiline}
        maxLength={maxLength}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === 'default' ? 'sentences' : 'none'}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, multiline && styles.inputMultiline, focused && styles.inputFocused]}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
};

/**
 * Alta y edición de una campaña. A new campaign can be saved as a draft or turned on right away;
 * editing keeps its current state (it changes from the panel's buttons).
 */
export const CampaignFormModal: React.FC<CampaignFormModalProps> = ({
  isOpen,
  campaign,
  businessName,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [startsOn, setStartsOn] = React.useState('');
  const [endsOn, setEndsOn] = React.useState('');
  const [budget, setBudget] = React.useState('');
  const [radius, setRadius] = React.useState('5');
  const [image, setImage] = React.useState<CampaignImageSource | null>(null);
  const [saving, setSaving] = React.useState<CampaignStatus | 'edit' | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    setTitle(campaign?.title ?? '');
    setBody(campaign?.body ?? '');
    setStartsOn(campaign?.startsOn ?? todayInBuenosAires());
    setEndsOn(campaign?.endsOn ?? '');
    setBudget(campaign ? formatAmount(campaign.budgetUsd) : '');
    setRadius(campaign ? formatAmount(campaign.radiusKm) : '5');
    setImage(null);
    setSaving(null);
    setErrorMessage(null);
  }, [isOpen, campaign]);

  const isEditing = campaign !== null;

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage('Necesitamos permiso para acceder a tus fotos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsEditing: true,
      aspect: [16, 9],
    });
    if (result.canceled || !result.assets[0]) return;
    try {
      const asset = result.assets[0];
      setImage(await normalizePickedImage({ uri: asset.uri, mimeType: asset.mimeType ?? null }));
    } catch (unknownError) {
      setErrorMessage(unknownError instanceof Error ? unknownError.message : 'Probá con otra imagen.');
    }
  };

  /** Returns the draft, or shows what is wrong and returns null. */
  const validate = (status: CampaignStatus): CampaignDraft | null => {
    if (!title.trim()) {
      setErrorMessage('La campaña necesita un título.');
      return null;
    }
    if (!isIsoDate(startsOn) || !isIsoDate(endsOn)) {
      setErrorMessage('Escribí las fechas como año-mes-día, por ejemplo 2026-12-31.');
      return null;
    }
    if (endsOn < startsOn) {
      setErrorMessage('La fecha de fin no puede ser anterior a la de inicio.');
      return null;
    }
    if (status === 'active' && endsOn < todayInBuenosAires()) {
      setErrorMessage('Esa campaña ya terminó por fecha. Cambiá la fecha de fin para activarla.');
      return null;
    }
    const budgetUsd = parseAmount(budget);
    if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
      setErrorMessage('El presupuesto tiene que ser un número mayor a 0, por ejemplo 20 o 12,50.');
      return null;
    }
    const radiusKm = parseAmount(radius);
    if (!Number.isFinite(radiusKm) || radiusKm < 0.5 || radiusKm > 100) {
      setErrorMessage('El radio tiene que estar entre 0,5 y 100 km.');
      return null;
    }

    return {
      title: title.trim(),
      body: body.trim(),
      startsOn,
      endsOn,
      budgetUsd: Math.round(budgetUsd * 100) / 100,
      radiusKm: Math.round(radiusKm * 10) / 10,
      status,
    };
  };

  const submit = async (status: CampaignStatus, mode: CampaignStatus | 'edit') => {
    if (saving) return;
    setErrorMessage(null);
    const draft = validate(status);
    if (!draft) return;

    setSaving(mode);
    try {
      await onSave(draft, image);
      onClose();
    } catch (unknownError) {
      setErrorMessage(
        unknownError instanceof Error ? unknownError.message : 'No pudimos guardar la campaña.'
      );
    } finally {
      setSaving(null);
    }
  };

  const preview = image ? { uri: image.uri } : campaign?.imageUrl ? { uri: campaign.imageUrl } : null;

  return (
    <AppModal
      visible={isOpen}
      onClose={onClose}
      eyebrow={businessName}
      title={isEditing ? 'Editar campaña' : 'Nueva campaña'}
      description="Se muestra como «Patrocinado» en el inicio de quienes están dentro del radio, mientras esté activa, en fecha y con presupuesto."
      accent={COLORS.butter}
      footer={
        isEditing ? (
          <>
            <Pressable
              onPress={() => campaign && void submit(campaign.status, 'edit')}
              disabled={saving !== null}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              {saving ? (
                <ActivityIndicator color={COLORS.parchment} />
              ) : (
                <Text style={styles.primaryLabel}>Guardar cambios</Text>
              )}
            </Pressable>
            <Pressable onPress={onClose} style={styles.secondary} accessibilityRole="button">
              <Text style={styles.secondaryLabel}>Cancelar</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              onPress={() => void submit('active', 'active')}
              disabled={saving !== null}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              {saving === 'active' ? (
                <ActivityIndicator color={COLORS.parchment} />
              ) : (
                <Text style={styles.primaryLabel}>Publicar campaña</Text>
              )}
            </Pressable>
            <Pressable
              onPress={() => void submit('draft', 'draft')}
              disabled={saving !== null}
              style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              {saving === 'draft' ? (
                <ActivityIndicator color={COLORS.ink} />
              ) : (
                <Text style={styles.secondaryLabel}>Guardar como borrador</Text>
              )}
            </Pressable>
          </>
        )
      }
    >
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={16} color={COLORS.fucsia} />
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      <Field
        label="Título"
        required
        value={title}
        onChangeText={setTitle}
        maxLength={TITLE_MAX}
        placeholder="Ej. Vacunación antirrábica sin turno"
      />

      <Field
        label="Texto"
        value={body}
        onChangeText={setBody}
        maxLength={BODY_MAX}
        multiline
        placeholder="Qué ofrecés, hasta cuándo, cómo aprovecharlo"
      />

      <View style={styles.field}>
        <Text style={styles.label}>Imagen</Text>
        {preview ? (
          <Image source={preview} style={styles.imagePreview} resizeMode="cover" />
        ) : null}
        <Pressable
          onPress={() => void pickImage()}
          style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Ionicons name="images-outline" size={13} color={COLORS.ink} />
          <Text style={styles.pillLabel}>{preview ? 'Cambiar imagen' : 'Elegir imagen (opcional)'}</Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        <View style={styles.rowItem}>
          <Field
            label="Desde"
            required
            value={startsOn}
            onChangeText={setStartsOn}
            keyboardType="numbers-and-punctuation"
            placeholder="2026-12-09"
          />
        </View>
        <View style={styles.rowItem}>
          <Field
            label="Hasta"
            required
            value={endsOn}
            onChangeText={setEndsOn}
            keyboardType="numbers-and-punctuation"
            placeholder="2026-12-31"
          />
        </View>
      </View>
      <Text style={styles.hint}>Año-mes-día. Las dos fechas están incluidas, en hora de Argentina.</Text>

      <Field
        label="Presupuesto total (US$)"
        required
        value={budget}
        onChangeText={setBudget}
        keyboardType="decimal-pad"
        placeholder="Ej. 20"
        hint="Cuando el costo estimado llega a este monto, la campaña deja de mostrarse."
      />

      <View style={styles.field}>
        <Text style={styles.label}>Radio *</Text>
        <View style={styles.chipRow}>
          {RADIUS_PRESETS.map((preset) => {
            const active = parseAmount(radius) === preset;
            return (
              <Pressable
                key={preset}
                onPress={() => setRadius(String(preset))}
                style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{preset} km</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={radius}
          onChangeText={setRadius}
          keyboardType="decimal-pad"
          selectionColor={COLORS.fucsia}
          style={[styles.input, styles.radiusInput]}
          accessibilityLabel="Radio en kilómetros"
        />
        <Text style={styles.hint}>Kilómetros alrededor de tu comercio, entre 0,5 y 100.</Text>
      </View>
    </AppModal>
  );
};

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  field: { gap: 4 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
  counter: { fontFamily: FONTS.sans, fontSize: 10, color: INK_WASH.faint },
  input: {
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
  inputMultiline: { minHeight: 72, textAlignVertical: 'top' },
  inputFocused: { borderColor: alpha(COLORS.fucsia, 0.4) },
  radiusInput: { width: 90 },
  hint: { fontFamily: FONTS.sans, fontSize: 10, lineHeight: 14, color: INK_WASH.faint },
  row: { flexDirection: 'row', gap: 10 },
  rowItem: { flex: 1 },
  imagePreview: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.cream,
  },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cream,
  },
  pillLabel: { fontFamily: FONTS.sans, fontSize: 11, fontWeight: '600', color: COLORS.ink },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cream,
  },
  chipActive: { backgroundColor: COLORS.ink, ...SHADOWS.card },
  chipLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  chipLabelActive: { color: COLORS.parchment },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: alpha(COLORS.fucsia, 0.1),
    borderWidth: 1,
    borderColor: alpha(COLORS.fucsia, 0.2),
  },
  errorText: { flex: 1, fontFamily: FONTS.sans, fontSize: 12, lineHeight: 17, color: COLORS.fucsia },
  primary: {
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dock,
    ...SHADOWS.darkGlow,
  },
  primaryLabel: { fontFamily: FONTS.sans, fontSize: 13, fontWeight: '700', color: COLORS.parchment },
  secondary: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  secondaryLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
});
