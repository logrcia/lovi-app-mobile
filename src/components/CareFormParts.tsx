import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { alpha, COLORS, FONTS, INK_WASH, RADIUS, SHADOWS } from '../theme';
import type { Pet } from '../types';

/** Shared pieces of the vaccine and appointment forms, so both look and behave the same. */

interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  hasError?: boolean;
}

export const TextField: React.FC<TextFieldProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  required = false,
  multiline = false,
  maxLength,
  hasError = false,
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
        multiline={multiline}
        maxLength={maxLength}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          focused && styles.inputFocused,
          hasError && styles.inputError,
        ]}
      />
    </View>
  );
};

/** Pet chips; hidden when the form is already tied to one pet. */
export const PetPicker: React.FC<{
  pets: Pet[];
  value: string;
  onChange: (petId: string) => void;
  hasError?: boolean;
}> = ({ pets, value, onChange, hasError = false }) => (
  <View style={styles.field}>
    <Text style={styles.label}>Mascota *</Text>
    <View style={[styles.chipRow, hasError && styles.chipRowError]}>
      {pets.map((pet) => {
        const active = pet.id === value;
        return (
          <Pressable
            key={pet.id}
            onPress={() => onChange(pet.id)}
            style={({ pressed }) => [styles.petChip, active && styles.petChipActive, pressed && styles.pressed]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Image source={pet.avatar} style={styles.petAvatar} />
            <Text style={[styles.petName, active && styles.petNameActive]}>{pet.name}</Text>
          </Pressable>
        );
      })}
    </View>
  </View>
);

export const ErrorBanner: React.FC<{ message: string | null }> = ({ message }) =>
  message ? (
    <View style={styles.errorBanner} accessibilityLiveRegion="polite">
      <Ionicons name="alert-circle" size={16} color={COLORS.fucsia} />
      <Text style={styles.errorText}>{message}</Text>
    </View>
  ) : null;

/**
 * Save + cancel, and for an existing entry a two-step delete: the first tap asks, the second
 * one deletes. No second modal stacked on top of the form.
 */
export const FormFooter: React.FC<{
  saveLabel: string;
  saving: boolean;
  deleting: boolean;
  onSave: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  deleteLabel?: string;
}> = ({ saveLabel, saving, deleting, onSave, onCancel, onDelete, deleteLabel = 'Eliminar' }) => {
  const [confirming, setConfirming] = React.useState(false);
  const busy = saving || deleting;

  return (
    <>
      <Pressable
        onPress={onSave}
        disabled={busy}
        style={({ pressed }) => [styles.primary, pressed && styles.pressed, busy && styles.disabled]}
        accessibilityRole="button"
      >
        {saving ? (
          <ActivityIndicator color={COLORS.parchment} />
        ) : (
          <Text style={styles.primaryLabel}>{saveLabel}</Text>
        )}
      </Pressable>
      <View style={styles.secondaryRow}>
        <Pressable onPress={onCancel} disabled={busy} style={styles.secondary} accessibilityRole="button">
          <Text style={styles.secondaryLabel}>Cancelar</Text>
        </Pressable>
        {onDelete ? (
          <Pressable
            onPress={() => (confirming ? onDelete() : setConfirming(true))}
            disabled={busy}
            style={[styles.secondary, confirming && styles.deleteConfirm]}
            accessibilityRole="button"
          >
            {deleting ? (
              <ActivityIndicator color={COLORS.fucsia} />
            ) : (
              <Text style={[styles.deleteLabel, confirming && styles.deleteLabelConfirm]}>
                {confirming ? `Sí, ${deleteLabel.toLowerCase()}` : deleteLabel}
              </Text>
            )}
          </Pressable>
        ) : null}
      </View>
    </>
  );
};

export const formStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  hint: { fontFamily: FONTS.sans, fontSize: 10, lineHeight: 14, color: INK_WASH.faint },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cream,
  },
  chipActive: { backgroundColor: COLORS.ink, ...SHADOWS.card },
  chipLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  chipLabelActive: { color: COLORS.parchment },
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
});

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.6 },
  field: { gap: 4 },
  label: formStyles.label,
  input: {
    backgroundColor: COLORS.cream,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: INK_WASH.hairline,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: FONTS.sans,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.ink,
  },
  inputMultiline: { minHeight: 64, textAlignVertical: 'top' },
  inputFocused: { borderColor: alpha(COLORS.fucsia, 0.4) },
  inputError: { borderColor: alpha(COLORS.fucsia, 0.6) },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, borderRadius: RADIUS.md },
  chipRowError: { borderWidth: 1, borderColor: alpha(COLORS.fucsia, 0.6), padding: 4 },
  petChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cream,
  },
  petChipActive: { backgroundColor: COLORS.ink },
  petAvatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: COLORS.parchment },
  petName: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.strong },
  petNameActive: { color: COLORS.parchment },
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
  secondaryRow: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  secondary: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: RADIUS.pill },
  secondaryLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  deleteConfirm: { backgroundColor: alpha(COLORS.fucsia, 0.12) },
  deleteLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: COLORS.fucsia },
  deleteLabelConfirm: { fontWeight: '700' },
});
