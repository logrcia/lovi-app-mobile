import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { isPast, todayIso } from '../lib/dates';
import type { AppointmentDraft } from '../lib/repositories/care';
import { COLORS } from '../theme';
import type { Appointment, Pet } from '../types';
import { AppModal } from './AppModal';
import { ErrorBanner, FormFooter, formStyles, PetPicker, TextField } from './CareFormParts';
import { DateTimeField } from './DateTimeField';

type AppointmentType = Appointment['type'];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TYPE_OPTIONS: ReadonlyArray<{ value: AppointmentType; label: string; icon: IconName }> = [
  { value: 'veterinario', label: 'Consulta', icon: 'medkit' },
  { value: 'peluquería', label: 'Peluquería', icon: 'cut' },
  { value: 'vacunación', label: 'Vacunación', icon: 'medical' },
];

interface AppointmentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The pets the turno can belong to; with one, the picker is not shown. */
  pets: Pet[];
  /** Edits this appointment when present; creates one otherwise. */
  appointment: Appointment | null;
  initialPetId?: string;
  /** Day tapped in the calendar, `YYYY-MM-DD`. */
  initialDate?: string;
  onSave: (draft: AppointmentDraft, appointmentId: string | null) => Promise<void>;
  onDelete: (appointmentId: string) => Promise<void>;
}

type FieldKey = 'pet' | 'title' | 'date' | 'time';

/** Alta y edición de un turno: veterinario, peluquería o vacunación. */
export const AppointmentFormModal: React.FC<AppointmentFormModalProps> = ({
  isOpen,
  onClose,
  pets,
  appointment,
  initialPetId,
  initialDate,
  onSave,
  onDelete,
}) => {
  const [petId, setPetId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [type, setType] = React.useState<AppointmentType>('veterinario');
  const [date, setDate] = React.useState('');
  const [time, setTime] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<{ field: FieldKey | null; message: string } | null>(null);

  // Fill the form once per opening, not on every parent render (that would wipe what is typed).
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    const opening = isOpen && !wasOpen.current;
    wasOpen.current = isOpen;
    if (!opening) return;
    setPetId(appointment?.petId ?? initialPetId ?? (pets.length === 1 ? pets[0].id : ''));
    setTitle(appointment?.title ?? '');
    setType(appointment?.type ?? 'veterinario');
    setDate(appointment?.date ?? (initialDate && initialDate >= todayIso() ? initialDate : ''));
    setTime(appointment?.time ?? '');
    setLocation(appointment?.location ?? '');
    setSaving(false);
    setDeleting(false);
    setError(null);
  }, [isOpen, appointment, initialPetId, initialDate, pets]);

  const fail = (field: FieldKey | null, message: string) => setError({ field, message });

  const submit = async () => {
    if (saving) return;
    if (!petId) return fail('pet', 'Elegí para qué mascota es el turno.');
    if (!title.trim()) return fail('title', 'Escribí un motivo, por ejemplo «Control anual».');
    if (!date) return fail('date', 'Elegí la fecha del turno.');
    if (!time) return fail('time', 'Elegí la hora del turno.');

    // A turno is something coming up. Editing an old one is fine as long as its date and time
    // stay as they were (for example, to fix the place).
    const unchangedMoment = appointment && appointment.date === date && appointment.time === time;
    if (!unchangedMoment && isPast(date, time)) {
      return fail(date < todayIso() ? 'date' : 'time', 'Ese día y horario ya pasaron. Elegí uno futuro.');
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({ petId, title, type, date, time, location }, appointment?.id ?? null);
      onClose();
    } catch (unknownError) {
      fail(null, unknownError instanceof Error ? unknownError.message : 'No pudimos guardar el turno.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!appointment || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(appointment.id);
      onClose();
    } catch (unknownError) {
      fail(null, unknownError instanceof Error ? unknownError.message : 'No pudimos eliminar el turno.');
    } finally {
      setDeleting(false);
    }
  };

  const petName = pets.find((pet) => pet.id === petId)?.name;

  return (
    <AppModal
      visible={isOpen}
      onClose={onClose}
      eyebrow={petName ? `agenda de ${petName}` : 'agenda'}
      title={appointment ? 'Editar turno' : 'Agendar turno'}
      description="Veterinario, peluquería o vacunación: queda en el calendario de la familia."
      accent={COLORS.fucsia}
      footer={
        <FormFooter
          saveLabel={appointment ? 'Guardar cambios' : 'Agendar turno'}
          saving={saving}
          deleting={deleting}
          onSave={() => void submit()}
          onCancel={onClose}
          onDelete={appointment ? () => void remove() : undefined}
          deleteLabel="Eliminar turno"
        />
      }
    >
      <ErrorBanner message={error?.message ?? null} />

      {pets.length > 1 && !appointment ? (
        <PetPicker pets={pets} value={petId} onChange={setPetId} hasError={error?.field === 'pet'} />
      ) : null}

      <View style={formStyles.field}>
        <Text style={formStyles.label}>Tipo *</Text>
        <View style={formStyles.chipRow}>
          {TYPE_OPTIONS.map((option) => {
            const active = option.value === type;
            return (
              <Pressable
                key={option.value}
                onPress={() => setType(option.value)}
                style={[formStyles.chip, active && formStyles.chipActive]}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name={option.icon}
                  size={13}
                  color={active ? COLORS.parchment : COLORS.ink}
                />
                <Text style={[formStyles.chipLabel, active && formStyles.chipLabelActive]}>
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <TextField
        label="Motivo"
        required
        value={title}
        onChangeText={setTitle}
        placeholder="Ej. Control anual, baño y corte"
        maxLength={80}
        hasError={error?.field === 'title'}
      />

      <View style={formStyles.row}>
        <DateTimeField
          label="Fecha"
          mode="date"
          required
          value={date}
          onChange={setDate}
          minimumDate={appointment ? undefined : todayIso()}
          hasError={error?.field === 'date'}
        />
        <DateTimeField
          label="Hora"
          mode="time"
          required
          value={time}
          onChange={setTime}
          hasError={error?.field === 'time'}
        />
      </View>

      <TextField
        label="Lugar"
        value={location}
        onChangeText={setLocation}
        placeholder="Opcional: nombre de la veterinaria o dirección"
        maxLength={120}
      />
    </AppModal>
  );
};
