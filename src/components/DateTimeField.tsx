import React from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

import {
  formatDateLabel,
  fromIsoDate,
  fromIsoTime,
  toIsoDate,
  toIsoTime,
} from '../lib/dates';
import { alpha, COLORS, FONTS, INK_WASH, RADIUS } from '../theme';

interface DateTimeFieldProps {
  label: string;
  mode: 'date' | 'time';
  /** `YYYY-MM-DD` for dates, `HH:mm` for times; empty when nothing is picked yet. */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
  /** `YYYY-MM-DD`. Dates before it cannot be picked. */
  minimumDate?: string;
  /** `YYYY-MM-DD`. Dates after it cannot be picked. */
  maximumDate?: string;
  /** Shows a small "Quitar" link, for optional dates. */
  clearable?: boolean;
  hasError?: boolean;
}

/**
 * A date or time picker that works everywhere: the native picker on Android and iOS
 * (@react-native-community/datetimepicker) and the browser's own `<input type="date|time">`
 * on web, where that library has no implementation.
 */
export const DateTimeField: React.FC<DateTimeFieldProps> = ({
  label,
  mode,
  value,
  onChange,
  required = false,
  placeholder,
  minimumDate,
  maximumDate,
  clearable = false,
  hasError = false,
}) => {
  const [iosOpen, setIosOpen] = React.useState(false);
  const [iosDraft, setIosDraft] = React.useState<Date>(new Date());

  const current = value
    ? mode === 'date'
      ? fromIsoDate(value)
      : fromIsoTime(value)
    : mode === 'date' && minimumDate
      ? fromIsoDate(minimumDate)
      : new Date();
  const toValue = (date: Date) => (mode === 'date' ? toIsoDate(date) : toIsoTime(date));
  const display = value ? (mode === 'date' ? formatDateLabel(value) : `${value} hs`) : '';
  const fallback = placeholder ?? (mode === 'date' ? 'Elegir fecha' : 'Elegir hora');
  const icon = mode === 'date' ? 'calendar-outline' : 'time-outline';

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode,
        is24Hour: true,
        minimumDate: mode === 'date' && minimumDate ? fromIsoDate(minimumDate) : undefined,
        maximumDate: mode === 'date' && maximumDate ? fromIsoDate(maximumDate) : undefined,
        onValueChange: (_event, date) => onChange(toValue(date)),
      });
      return;
    }
    setIosDraft(current);
    setIosOpen(true);
  };

  const header = (
    <View style={styles.labelRow}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      {clearable && value ? (
        <Pressable onPress={() => onChange('')} hitSlop={8} accessibilityRole="button">
          <Text style={styles.clear}>Quitar</Text>
        </Pressable>
      ) : null}
    </View>
  );

  if (Platform.OS === 'web') {
    // react-native-web renders plain DOM elements, so the browser's own picker does the work.
    return (
      <View style={styles.field}>
        {header}
        <View style={[styles.box, hasError && styles.boxError]}>
          <Ionicons name={icon} size={15} color={COLORS.orange} />
          {React.createElement('input', {
            type: mode,
            value,
            min: mode === 'date' ? minimumDate : undefined,
            max: mode === 'date' ? maximumDate : undefined,
            'aria-label': label,
            onChange: (event: { target: { value: string } }) => onChange(event.target.value),
            style: {
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontFamily: FONTS.sans,
              fontSize: 13,
              color: COLORS.ink,
              minWidth: 0,
            },
          })}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.field}>
      {header}
      <Pressable
        onPress={open}
        style={({ pressed }) => [styles.box, hasError && styles.boxError, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${display || fallback}`}
      >
        <Ionicons name={icon} size={15} color={COLORS.orange} />
        <Text style={[styles.value, !value && styles.placeholder]}>{display || fallback}</Text>
      </Pressable>

      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
          <View style={styles.backdrop}>
            <View style={styles.sheet}>
              <DateTimePicker
                value={iosDraft}
                mode={mode}
                display={mode === 'date' ? 'inline' : 'spinner'}
                locale="es-AR"
                minimumDate={mode === 'date' && minimumDate ? fromIsoDate(minimumDate) : undefined}
                maximumDate={mode === 'date' && maximumDate ? fromIsoDate(maximumDate) : undefined}
                onValueChange={(_event, date) => setIosDraft(date)}
                accentColor={COLORS.fucsia}
                themeVariant="light"
              />
              <View style={styles.sheetActions}>
                <Pressable onPress={() => setIosOpen(false)} style={styles.sheetButton} accessibilityRole="button">
                  <Text style={styles.sheetCancel}>Cancelar</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    onChange(toValue(iosDraft));
                    setIosOpen(false);
                  }}
                  style={[styles.sheetButton, styles.sheetDone]}
                  accessibilityRole="button"
                >
                  <Text style={styles.sheetDoneLabel}>Listo</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  field: { gap: 4, flex: 1 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
  clear: { fontFamily: FONTS.sans, fontSize: 11, fontWeight: '600', color: COLORS.fucsia },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 42,
    backgroundColor: COLORS.cream,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: INK_WASH.hairline,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  boxError: { borderColor: alpha(COLORS.fucsia, 0.6) },
  pressed: { opacity: 0.7 },
  value: { flex: 1, fontFamily: FONTS.sans, fontSize: 13, color: COLORS.ink },
  placeholder: { color: INK_WASH.faint },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: alpha(COLORS.ink, 0.4),
  },
  sheet: {
    backgroundColor: COLORS.parchment,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 8,
  },
  sheetActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  sheetButton: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: RADIUS.pill },
  sheetDone: { backgroundColor: COLORS.fucsia },
  sheetCancel: { fontFamily: FONTS.sans, fontSize: 13, fontWeight: '600', color: INK_WASH.medium },
  sheetDoneLabel: { fontFamily: FONTS.sans, fontSize: 13, fontWeight: '700', color: COLORS.parchment },
});
