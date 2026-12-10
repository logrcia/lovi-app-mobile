import React from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { alpha, COLORS, FONTS, INK_WASH, RADIUS, SHADOWS } from '../theme';
import type { Pet } from '../types';

/** Pieces of the turno form (pet picker, text fields, error banner and footer). */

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

/** Save + cancel at the bottom of the form. */
export const FormFooter: React.FC<{
  saveLabel: string;
  saving: boolean;
  disabled?: boolean;
  onSave: () => void;
  onCancel: () => void;
}> = ({ saveLabel, saving, disabled = false, onSave, onCancel }) => {
  const busy = saving || disabled;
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
      <Pressable onPress={onCancel} disabled={busy} style={styles.secondary} accessibilityRole="button">
        <Text style={styles.secondaryLabel}>Cancelar</Text>
      </Pressable>
    </>
  );
};

/**
 * "Eliminar" at the top right of the form. Two steps so it cannot happen by accident: the
 * first tap turns it into "¿Eliminar?", the second one deletes.
 */
export const DeleteHeaderButton: React.FC<{
  deleting: boolean;
  disabled?: boolean;
  onDelete: () => void;
  label: string;
}> = ({ deleting, disabled = false, onDelete, label }) => {
  const [confirming, setConfirming] = React.useState(false);

  // An unanswered "¿Eliminar?" goes back to normal after a few seconds.
  React.useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  return (
    <Pressable
      onPress={() => (confirming ? onDelete() : setConfirming(true))}
      disabled={deleting || disabled}
      hitSlop={6}
      style={({ pressed }) => [
        styles.deleteButton,
        confirming && styles.deleteButtonConfirm,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={confirming ? `Confirmar: ${label}` : label}
    >
      {deleting ? (
        <ActivityIndicator size="small" color={confirming ? COLORS.parchment : COLORS.fucsia} />
      ) : (
        <>
          <Ionicons
            name="trash-outline"
            size={15}
            color={confirming ? COLORS.parchment : COLORS.fucsia}
          />
          <Text style={[styles.deleteLabel, confirming && styles.deleteLabelConfirm]}>
            {confirming ? '¿Eliminar?' : 'Eliminar'}
          </Text>
        </>
      )}
    </Pressable>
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
  secondary: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: RADIUS.pill },
  secondaryLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: RADIUS.pill,
    backgroundColor: alpha(COLORS.fucsia, 0.1),
  },
  deleteButtonConfirm: { backgroundColor: COLORS.fucsia },
  deleteLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '700', color: COLORS.fucsia },
  deleteLabelConfirm: { color: COLORS.parchment },
});
