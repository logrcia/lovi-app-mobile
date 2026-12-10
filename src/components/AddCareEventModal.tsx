import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { formatDateLabel } from '../lib/dates';
import { alpha, COLORS, FONTS, INK_WASH, RADIUS, SHADOWS } from '../theme';
import type { Pet } from '../types';
import { AppModal } from './AppModal';
import { ErrorBanner, PetPicker } from './CareFormParts';

export type CareEventKind = 'vacuna' | 'turno';

interface AddCareEventModalProps {
  visible: boolean;
  pets: Pet[];
  /** `YYYY-MM-DD` when opened from a day of the calendar. */
  date?: string;
  onClose: () => void;
  onContinue: (kind: CareEventKind, petId: string) => void;
}

const KINDS: { kind: CareEventKind; title: string; copy: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: string }[] = [
  {
    kind: 'turno',
    title: 'Turno',
    copy: 'Veterinario, peluquería o vacunación agendada',
    icon: 'calendar',
    color: COLORS.fucsia,
  },
  {
    kind: 'vacuna',
    title: 'Vacuna',
    copy: 'Una dosis aplicada o la próxima que toca',
    icon: 'medical',
    color: COLORS.orange,
  },
];

/** First step of "Agregar evento": what kind and for which pet. The form comes next. */
export const AddCareEventModal: React.FC<AddCareEventModalProps> = ({
  visible,
  pets,
  date,
  onClose,
  onContinue,
}) => {
  const [kind, setKind] = React.useState<CareEventKind | null>(null);
  const [petId, setPetId] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  const wasVisible = React.useRef(false);
  React.useEffect(() => {
    const opening = visible && !wasVisible.current;
    wasVisible.current = visible;
    if (!opening) return;
    setKind(null);
    setPetId(pets.length === 1 ? pets[0].id : '');
    setError(null);
  }, [visible, pets]);

  const next = () => {
    if (!kind) return setError('Elegí si es un turno o una vacuna.');
    if (!petId) return setError('Elegí para qué mascota es.');
    onContinue(kind, petId);
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      eyebrow="calendario"
      title="Agregar evento"
      description={date ? `Para el ${formatDateLabel(date)}.` : '¿Qué querés agendar?'}
      accent={COLORS.butter}
      footer={
        <>
          <Pressable
            onPress={next}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryLabel}>Continuar</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.secondary} accessibilityRole="button">
            <Text style={styles.secondaryLabel}>Cancelar</Text>
          </Pressable>
        </>
      }
    >
      <ErrorBanner message={error} />

      <View style={styles.kinds}>
        {KINDS.map((option) => {
          const active = option.kind === kind;
          return (
            <Pressable
              key={option.kind}
              onPress={() => {
                setKind(option.kind);
                setError(null);
              }}
              style={({ pressed }) => [
                styles.kind,
                active && { borderColor: option.color, backgroundColor: alpha(option.color, 0.08) },
                pressed && styles.pressed,
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <View style={[styles.kindIcon, { backgroundColor: alpha(option.color, 0.15) }]}>
                <Ionicons name={option.icon} size={20} color={option.color} />
              </View>
              <View style={styles.kindText}>
                <Text style={styles.kindTitle}>{option.title}</Text>
                <Text style={styles.kindCopy}>{option.copy}</Text>
              </View>
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={18}
                color={active ? option.color : INK_WASH.faint}
              />
            </Pressable>
          );
        })}
      </View>

      {pets.length > 1 ? (
        <PetPicker
          pets={pets}
          value={petId}
          onChange={(id) => {
            setPetId(id);
            setError(null);
          }}
        />
      ) : null}
    </AppModal>
  );
};

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  kinds: { gap: 8 },
  kind: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: RADIUS.lg,
    borderWidth: 1.5,
    borderColor: INK_WASH.hairline,
    backgroundColor: COLORS.cream,
  },
  kindIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindText: { flex: 1, gap: 2 },
  kindTitle: { fontFamily: FONTS.serif, fontSize: 18, lineHeight: 22, color: COLORS.ink },
  kindCopy: { fontFamily: FONTS.sans, fontSize: 11, lineHeight: 15, color: INK_WASH.soft },
  primary: {
    paddingVertical: 14,
    borderRadius: RADIUS.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dock,
    ...SHADOWS.darkGlow,
  },
  primaryLabel: { fontFamily: FONTS.sans, fontSize: 13, fontWeight: '700', color: COLORS.parchment },
  secondary: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  secondaryLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
});
