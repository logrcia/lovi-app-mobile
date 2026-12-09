import React from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';

import {
  addressFor,
  getDeviceLocation,
  osmPointUrl,
  searchAddress,
  type AddressMatch,
  type PickedLocation,
} from '../lib/geo/businessLocation';
import { BUSINESS_CATEGORY_LABEL } from '../lib/labels';
import { normalizePickedImage } from '../lib/media/normalizeImage';
import type {
  Business,
  BusinessCategory,
  BusinessDraft,
  LogoSource,
} from '../lib/repositories/businesses';
import { alpha, COLORS, FONTS, INK_WASH, RADIUS, SHADOWS } from '../theme';
import { AppModal } from './AppModal';

interface BusinessFormModalProps {
  isOpen: boolean;
  /** Edits this business when present; creates a new one otherwise. */
  business: Business | null;
  onClose: () => void;
  onSave: (draft: BusinessDraft, logo: LogoSource | null) => Promise<void>;
}

const CATEGORIES = Object.keys(BUSINESS_CATEGORY_LABEL) as BusinessCategory[];

/** Accepts "mivete.com.ar" and stores "https://mivete.com.ar", which is what the database checks. */
function normalizeWebsite(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

const formatCoordinate = (value: number) => value.toFixed(5).replace('.', ',');

interface FieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  keyboardType?: 'default' | 'phone-pad' | 'url';
  autoCapitalize?: 'none' | 'sentences' | 'words';
}

const Field: React.FC<FieldProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  required = false,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
}) => {
  const [focused, setFocused] = React.useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={INK_WASH.faint}
        selectionColor={COLORS.fucsia}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && styles.inputFocused]}
      />
    </View>
  );
};

/**
 * Alta y modificación de un comercio. The location is the part that matters for the feed, so
 * it has its own block: use the device's position, or search the typed address, and check the
 * pin on the map before saving.
 */
export const BusinessFormModal: React.FC<BusinessFormModalProps> = ({
  isOpen,
  business,
  onClose,
  onSave,
}) => {
  const [name, setName] = React.useState('');
  const [category, setCategory] = React.useState<BusinessCategory>('vet');
  const [address, setAddress] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [website, setWebsite] = React.useState('');
  const [location, setLocation] = React.useState<PickedLocation | null>(null);
  const [matches, setMatches] = React.useState<AddressMatch[] | null>(null);
  const [locating, setLocating] = React.useState<'device' | 'search' | null>(null);
  const [logo, setLogo] = React.useState<LogoSource | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    setName(business?.name ?? '');
    setCategory(business?.category ?? 'vet');
    setAddress(business?.address ?? '');
    setPhone(business?.phone ?? '');
    setWebsite(business?.website ?? '');
    setLocation(
      business
        ? { latitude: business.latitude, longitude: business.longitude, accuracyMeters: null }
        : null
    );
    setMatches(null);
    setLocating(null);
    setLogo(null);
    setSaving(false);
    setErrorMessage(null);
  }, [isOpen, business]);

  const isEditing = business !== null;
  const canSave = name.trim().length > 0 && address.trim().length > 0 && location !== null && !saving;

  const useDevice = async () => {
    if (locating) return;
    setLocating('device');
    setErrorMessage(null);
    setMatches(null);
    try {
      const fix = await getDeviceLocation();
      setLocation(fix);
      if (!address.trim()) {
        const found = await addressFor(fix);
        if (found) setAddress(found);
      }
    } catch (unknownError) {
      setErrorMessage(
        unknownError instanceof Error ? unknownError.message : 'No pudimos leer tu ubicación.'
      );
    } finally {
      setLocating(null);
    }
  };

  const search = async () => {
    if (locating) return;
    setLocating('search');
    setErrorMessage(null);
    try {
      const results = await searchAddress(address);
      setMatches(results);
      if (results.length === 0) {
        setErrorMessage(
          'No encontramos esa dirección. Probá con calle, número y ciudad, o usá tu ubicación estando en el local.'
        );
      }
    } catch (unknownError) {
      setErrorMessage(
        unknownError instanceof Error ? unknownError.message : 'No pudimos buscar la dirección.'
      );
    } finally {
      setLocating(null);
    }
  };

  const pickLogo = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setErrorMessage('Necesitamos permiso para acceder a tus fotos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (result.canceled || !result.assets[0]) return;
    try {
      const asset = result.assets[0];
      setLogo(await normalizePickedImage({ uri: asset.uri, mimeType: asset.mimeType ?? null }));
    } catch (unknownError) {
      setErrorMessage(unknownError instanceof Error ? unknownError.message : 'Probá con otra imagen.');
    }
  };

  const handleSubmit = async () => {
    if (saving) return;
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage('El nombre del comercio es obligatorio.');
      return;
    }
    if (!address.trim()) {
      setErrorMessage('La dirección es obligatoria.');
      return;
    }
    if (!location) {
      setErrorMessage('Falta ubicarlo en el mapa: usá tu ubicación o buscá la dirección.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          category,
          address: address.trim(),
          phone: phone.trim() || null,
          website: normalizeWebsite(website),
          latitude: location.latitude,
          longitude: location.longitude,
        },
        logo
      );
      onClose();
    } catch (unknownError) {
      setErrorMessage(
        unknownError instanceof Error ? unknownError.message : 'No pudimos guardar el comercio.'
      );
    } finally {
      setSaving(false);
    }
  };

  const logoPreview = logo ? { uri: logo.uri } : business?.logoUrl ? { uri: business.logoUrl } : null;

  return (
    <AppModal
      visible={isOpen}
      onClose={onClose}
      eyebrow="comercios"
      title={isEditing ? 'Editar comercio' : 'Pedir alta de comercio'}
      description={
        isEditing && business?.status !== 'pending'
          ? 'Si cambiás datos, el comercio vuelve a revisión y sus campañas se frenan hasta que lo aprueben.'
          : 'Queda pendiente hasta que un administrador lo apruebe.'
      }
      accent={COLORS.butter}
      footer={
        <>
          <Pressable
            onPress={() => void handleSubmit()}
            disabled={!canSave}
            style={({ pressed }) => [
              styles.primary,
              !canSave && styles.primaryDisabled,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
          >
            {saving ? (
              <ActivityIndicator color={COLORS.parchment} />
            ) : (
              <Text style={styles.primaryLabel}>
                {isEditing ? 'Guardar cambios' : 'Enviar a revisión'}
              </Text>
            )}
          </Pressable>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryLabel}>Cancelar</Text>
          </Pressable>
        </>
      }
    >
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={16} color={COLORS.fucsia} />
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}

      <Field
        label="Nombre"
        required
        value={name}
        onChangeText={setName}
        placeholder="Ej. el nombre que figura en la puerta"
        autoCapitalize="words"
      />

      <View style={styles.field}>
        <Text style={styles.label}>Categoría *</Text>
        <View style={styles.chipRow}>
          {CATEGORIES.map((option) => {
            const active = option === category;
            return (
              <Pressable
                key={option}
                onPress={() => setCategory(option)}
                style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>
                  {BUSINESS_CATEGORY_LABEL[option]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Location */}
      <View style={styles.locationCard}>
        <Field
          label="Dirección"
          required
          value={address}
          onChangeText={(value) => {
            setAddress(value);
            setMatches(null);
          }}
          placeholder="Calle y número, barrio, ciudad"
        />

        <View style={styles.locationButtons}>
          <Pressable
            onPress={() => void search()}
            disabled={locating !== null}
            style={({ pressed }) => [styles.locationButton, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            {locating === 'search' ? (
              <ActivityIndicator size="small" color={COLORS.ink} />
            ) : (
              <Ionicons name="search" size={13} color={COLORS.ink} />
            )}
            <Text style={styles.locationButtonLabel}>Buscar dirección</Text>
          </Pressable>

          <Pressable
            onPress={() => void useDevice()}
            disabled={locating !== null}
            style={({ pressed }) => [styles.locationButton, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            {locating === 'device' ? (
              <ActivityIndicator size="small" color={COLORS.ink} />
            ) : (
              <Ionicons name="locate" size={13} color={COLORS.ink} />
            )}
            <Text style={styles.locationButtonLabel}>Estoy en el local</Text>
          </Pressable>
        </View>

        {matches && matches.length > 0 ? (
          <View style={styles.matches}>
            <Text style={styles.hint}>Elegí la que corresponde:</Text>
            {matches.map((match) => (
              <Pressable
                key={`${match.latitude},${match.longitude}`}
                onPress={() => {
                  setLocation(match);
                  setMatches(null);
                }}
                style={({ pressed }) => [styles.match, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Ionicons name="location-outline" size={14} color={COLORS.fucsia} />
                <Text style={styles.matchLabel} numberOfLines={2}>
                  {match.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {location ? (
          <View style={styles.pinRow}>
            <Ionicons name="pin" size={14} color={COLORS.fucsia} />
            <Text style={styles.pinText}>
              {formatCoordinate(location.latitude)}; {formatCoordinate(location.longitude)}
              {location.accuracyMeters !== null ? ` · ±${location.accuracyMeters} m` : ''}
            </Text>
            <Pressable
              onPress={() => {
                void Linking.openURL(osmPointUrl(location.latitude, location.longitude)).catch(
                  () => undefined
                );
              }}
              accessibilityRole="link"
            >
              <Text style={styles.linkLabel}>Ver en el mapa</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.hint}>Todavía no está ubicado en el mapa.</Text>
        )}

        <Text style={styles.attribution}>Direcciones: © colaboradores de OpenStreetMap</Text>
      </View>

      <Field
        label="Teléfono"
        value={phone}
        onChangeText={setPhone}
        placeholder="Opcional"
        keyboardType="phone-pad"
        autoCapitalize="none"
      />

      <Field
        label="Sitio web"
        value={website}
        onChangeText={setWebsite}
        placeholder="Opcional, ej. mivete.com.ar"
        keyboardType="url"
        autoCapitalize="none"
      />

      <View style={styles.field}>
        <Text style={styles.label}>Logo o foto</Text>
        <View style={styles.logoRow}>
          <View style={styles.logoPreview}>
            {logoPreview ? (
              <Image source={logoPreview} style={styles.logoImage} />
            ) : (
              <Ionicons name="paw" size={22} color={COLORS.fucsia} />
            )}
          </View>
          <Pressable
            onPress={() => void pickLogo()}
            style={({ pressed }) => [styles.locationButton, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Ionicons name="images-outline" size={13} color={COLORS.ink} />
            <Text style={styles.locationButtonLabel}>
              {logoPreview ? 'Cambiar imagen' : 'Elegir imagen'}
            </Text>
          </Pressable>
        </View>
      </View>
    </AppModal>
  );
};

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  field: { gap: 4 },
  label: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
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
  inputFocused: { borderColor: alpha(COLORS.fucsia, 0.4) },
  hint: {
    fontFamily: FONTS.sans,
    fontSize: 10,
    lineHeight: 14,
    color: INK_WASH.faint,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cream,
  },
  chipActive: { backgroundColor: COLORS.ink, ...SHADOWS.card },
  chipLabel: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    fontWeight: '600',
    color: INK_WASH.medium,
  },
  chipLabelActive: { color: COLORS.parchment },
  locationCard: {
    gap: 8,
    padding: 12,
    borderRadius: RADIUS.lg,
    backgroundColor: alpha(COLORS.butter, 0.25),
  },
  locationButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  locationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.parchment,
  },
  locationButtonLabel: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.ink,
  },
  matches: { gap: 4 },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 8,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.parchment,
  },
  matchLabel: {
    flex: 1,
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 15,
    color: COLORS.ink,
  },
  pinRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  pinText: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.ink,
  },
  linkLabel: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.fucsia,
  },
  attribution: {
    fontFamily: FONTS.sans,
    fontSize: 9,
    color: INK_WASH.faint,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoPreview: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: alpha(COLORS.fucsia, 0.08),
  },
  logoImage: { width: '100%', height: '100%' },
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
  errorText: {
    flex: 1,
    fontFamily: FONTS.sans,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.fucsia,
  },
  primary: {
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dock,
    ...SHADOWS.darkGlow,
  },
  primaryDisabled: { opacity: 0.45 },
  primaryLabel: {
    fontFamily: FONTS.sans,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.parchment,
  },
  secondary: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  secondaryLabel: {
    fontFamily: FONTS.sans,
    fontSize: 12,
    fontWeight: '600',
    color: INK_WASH.medium,
  },
});
