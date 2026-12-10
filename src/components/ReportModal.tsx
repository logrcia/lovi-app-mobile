import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { showMessage } from '../lib/feedback';
import {
  createReport,
  REPORT_REASON_LABEL,
  type ReportReason,
  type ReportTarget,
} from '../lib/repositories/reports';
import { alpha, COLORS, FONTS, INK_WASH, RADIUS, SHADOWS } from '../theme';
import { AppModal } from './AppModal';

interface ReportModalProps {
  /** What is being reported; `null` closes the modal. */
  target: { type: ReportTarget; id: string } | null;
  onClose: () => void;
}

const REASONS = Object.keys(REPORT_REASON_LABEL) as ReportReason[];
const DETAILS_MAX = 500;

/** «Denunciar»: pick a reason, optionally explain, and send it to the superadmins. */
export const ReportModal: React.FC<ReportModalProps> = ({ target, onClose }) => {
  const [reason, setReason] = React.useState<ReportReason | null>(null);
  const [details, setDetails] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!target) return;
    setReason(null);
    setDetails('');
    setSending(false);
    setErrorMessage(null);
  }, [target]);

  const send = async () => {
    if (!target || sending) return;
    if (!reason) {
      setErrorMessage('Elegí un motivo.');
      return;
    }
    setSending(true);
    setErrorMessage(null);
    try {
      await createReport(target.type, target.id, reason, details);
      onClose();
      showMessage(
        'Gracias por avisar',
        'Un administrador va a revisar la denuncia. La persona denunciada no sabe quién la hizo.'
      );
    } catch (unknownError) {
      setErrorMessage(
        unknownError instanceof Error ? unknownError.message : 'No pudimos enviar la denuncia.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <AppModal
      visible={target !== null}
      onClose={onClose}
      eyebrow="moderación"
      title={target?.type === 'comment' ? 'Denunciar comentario' : 'Denunciar recuerdo'}
      description="Contanos qué pasa. Un administrador lo revisa y decide si lo borra o lo mantiene."
      accent={COLORS.butter}
      footer={
        <>
          <Pressable
            onPress={() => void send()}
            disabled={sending}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            {sending ? (
              <ActivityIndicator color={COLORS.parchment} />
            ) : (
              <Text style={styles.primaryLabel}>Enviar denuncia</Text>
            )}
          </Pressable>
          <Pressable onPress={onClose} style={styles.secondary} accessibilityRole="button">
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

      <View style={styles.field}>
        <Text style={styles.label}>Motivo *</Text>
        <View style={styles.reasons}>
          {REASONS.map((option) => {
            const active = option === reason;
            return (
              <Pressable
                key={option}
                onPress={() => setReason(option)}
                style={({ pressed }) => [styles.reason, active && styles.reasonActive, pressed && styles.pressed]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={16}
                  color={active ? COLORS.fucsia : INK_WASH.medium}
                />
                <Text style={styles.reasonLabel}>{REPORT_REASON_LABEL[option]}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Detalle (opcional)</Text>
        <TextInput
          value={details}
          onChangeText={setDetails}
          maxLength={DETAILS_MAX}
          multiline
          placeholder="Lo que quieras que sepa quien revisa"
          placeholderTextColor={INK_WASH.faint}
          selectionColor={COLORS.fucsia}
          style={styles.input}
        />
      </View>
    </AppModal>
  );
};

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  field: { gap: 6 },
  label: {
    fontFamily: FONTS.sans,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: alpha(COLORS.ink, 0.7),
  },
  reasons: { gap: 6 },
  reason: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.cream,
  },
  reasonActive: { backgroundColor: alpha(COLORS.fucsia, 0.08) },
  reasonLabel: { fontFamily: FONTS.sans, fontSize: 13, color: COLORS.ink },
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: RADIUS.md,
    backgroundColor: alpha(COLORS.fucsia, 0.1),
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
  secondary: { alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  secondaryLabel: { fontFamily: FONTS.sans, fontSize: 12, fontWeight: '600', color: INK_WASH.medium },
});
