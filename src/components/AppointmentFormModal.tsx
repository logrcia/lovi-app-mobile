import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { isPast, todayIso } from '../lib/dates';
import type { AppointmentDraft } from '../lib/repositories/care';
import { COLORS } from '../theme';
import type { Appointment, Pet } from '../types';
import { AppModal } from './AppModal';
import {
  DeleteHeaderButton,
  ErrorBanner,
  FormFooter,
  formStyles,
  PetPicker,
  TextField,
} from './CareFormParts';
import { DateTimeField } from './DateTimeField';

type AppointmentType = Appointment['type'];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const TYPE_OPTIONS: ReadonlyArray<{ value: AppointmentType; label: string; icon: IconName }> = [
  { value: 'veterinario', label: 'Consulta', icon: 'medkit' },
  { value: 'peluquería', label: 'Peluquería', icon: 'cut' },
  { value: 'vacunación', label: 'Vacunación', icon: 'medical' },
];

/** An applied dose without a time is stored at noon, like the vaccines copied over. */
const DEFAULT_DOSE_TIME = '12:00';

interface AppointmentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The pets the turno can belong to; with one, the picker is not shown. */
  pets: Pet[];
  /** Edits this appointment when present; creates one otherwise. */
  appointment: Appointment | null;
  initialPetId?: string;
  /** Day selected in the calendar, `YYYY-MM-DD`. The owner can change it. */
  initialDate?: string;
  /** Type for a new turno, e.g. 'vacunación' from the pet's vaccine record. */
  initialType?: AppointmentType;
  onSave: (draft: AppointmentDraft, appointmentId: string | null) => Promise<void>;
  onDelete: (appointmentId: string) => Promise<void>;
}

type FieldKey =
  | 'pet'
  | 'title'
  | 'date'
  | 'time'
  | 'applied'
  | 'appliedTime'
  | 'next'
  | 'nextTime'
  | 'doses';

/**
 * Alta y edición de un turno. Consulta and peluquería have a date and a time. Vacunación has
 * the dose already applied and the next one instead; each filled date becomes its own
 * vaccination turno, so both show in the calendar and in the pet's vaccine record.
 */
export const AppointmentFormModal: React.FC<AppointmentFormModalProps> = ({
  isOpen,
  onClose,
  pets,
  appointment,
  initialPetId,
  initialDate,
  initialType,
  onSave,
  onDelete,
}) => {
  const [petId, setPetId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [type, setType] = React.useState<AppointmentType>('veterinario');
  const [date, setDate] = React.useState('');
  const [time, setTime] = React.useState('');
  const [appliedOn, setAppliedOn] = React.useState('');
  const [nextDueOn, setNextDueOn] = React.useState('');
  const [appliedTime, setAppliedTime] = React.useState('');
  const [nextTime, setNextTime] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [error, setError] = React.useState<{ field: FieldKey | null; message: string } | null>(null);


  // Fill the form once per opening, not on every parent render (that would wipe what is typed).
  const wasOpen = React.useRef(false);
  React.useEffect(() => {
    const opening = isOpen && !wasOpen.current;
    wasOpen.current = isOpen;
    if (!opening) return;
    const today = todayIso();
    const startDate = appointment?.date ?? initialDate ?? today;
    setPetId(appointment?.petId ?? initialPetId ?? (pets.length === 1 ? pets[0].id : ''));
    setTitle(appointment?.title ?? '');
    setType(appointment?.type ?? initialType ?? 'veterinario');
    setDate(startDate);
    setTime(appointment?.time ?? '');
    // The edited dose, or the day selected in the calendar, seeds the dose it can be: today or
    // before is the applied one, later is the next one. Without either, both start empty.
    const seed = appointment?.date ?? initialDate;
    const seedIsApplied = !!seed && seed <= today;
    setAppliedOn(seedIsApplied ? seed : '');
    setNextDueOn(seed && !seedIsApplied ? seed : '');
    setAppliedTime(appointment && seedIsApplied ? appointment.time : '');
    setNextTime(appointment && seed && !seedIsApplied ? appointment.time : '');
    setLocation(appointment?.location ?? '');
    setNotes(appointment?.notes ?? '');
    setSaving(false);
    setDeleting(false);
    setError(null);
  }, [isOpen, appointment, initialPetId, initialDate, initialType, pets]);

  const fail = (field: FieldKey | null, message: string) => setError({ field, message });
  const isVaccination = type === 'vacunación';

  /**
   * When editing as a vaccination, which of the two doses the existing row is (by its date).
   * It also covers a turno switched to «Vacunación»: the row is updated, not duplicated.
   */
  const editedSlot: 'applied' | 'next' | null =
    appointment && isVaccination ? (appointment.date <= todayIso() ? 'applied' : 'next') : null;

  /** Checks the form and returns the rows to write, or null after showing what is wrong. */
  const buildWrites = (): { draft: AppointmentDraft; id: string | null }[] | null => {
    const today = todayIso();
    if (!petId) {
      fail('pet', 'Elegí para qué mascota es.');
      return null;
    }
    if (!title.trim()) {
      fail(
        'title',
        isVaccination
          ? 'Escribí qué vacuna es, por ejemplo «Antirrábica».'
          : 'Escribí un motivo, por ejemplo «Control anual».'
      );
      return null;
    }

    const base = { petId, title, type, location, notes };

    if (!isVaccination) {
      if (!date) {
        fail('date', 'Elegí la fecha.');
        return null;
      }
      if (!time) {
        fail('time', 'Elegí la hora.');
        return null;
      }
      // Editing an old turno is fine as long as its date and time stay as they were.
      const unchangedMoment = appointment && appointment.date === date && appointment.time === time;
      if (!unchangedMoment && isPast(date, time)) {
        fail(date < today ? 'date' : 'time', 'Ese día y horario ya pasaron. Elegí uno futuro.');
        return null;
      }
      return [{ draft: { ...base, date, time }, id: appointment?.id ?? null }];
    }

    if (!appliedOn && !nextDueOn) {
      fail('doses', 'Cargá al menos una fecha: la dosis aplicada o la próxima.');
      return null;
    }
    if (editedSlot === 'applied' && !appliedOn) {
      fail('applied', 'Esta vacuna tiene una dosis aplicada. Para borrarla, usá «Eliminar».');
      return null;
    }
    if (editedSlot === 'next' && !nextDueOn) {
      fail('next', 'Esta vacuna tiene una próxima dosis. Para borrarla, usá «Eliminar».');
      return null;
    }
    if (appliedOn && appliedOn > today) {
      fail(
        'applied',
        'La dosis aplicada no puede tener fecha futura. Si todavía no se dio, cargala como próxima dosis.'
      );
      return null;
    }
    if (appliedOn && appliedTime && appliedOn === today && !isPast(appliedOn, appliedTime)) {
      fail('appliedTime', 'Esa hora todavía no pasó. Si la dosis es más tarde, cargala como próxima dosis.');
      return null;
    }
    if (nextDueOn && nextDueOn < today) {
      fail('next', 'La próxima dosis tiene que ser de hoy en adelante.');
      return null;
    }
    if (nextDueOn && !nextTime) {
      fail('nextTime', 'Elegí la hora de la próxima dosis.');
      return null;
    }
    if (nextDueOn && nextTime && isPast(nextDueOn, nextTime)) {
      fail('nextTime', 'Ese horario de hoy ya pasó. Elegí uno más tarde.');
      return null;
    }
    if (appliedOn && nextDueOn && nextDueOn <= appliedOn) {
      fail('next', 'La próxima dosis tiene que ser después de la dosis aplicada.');
      return null;
    }

    const writes: { draft: AppointmentDraft; id: string | null }[] = [];
    if (appliedOn) {
      writes.push({
        draft: { ...base, date: appliedOn, time: appliedTime || DEFAULT_DOSE_TIME },
        id: editedSlot === 'applied' && appointment ? appointment.id : null,
      });
    }
    if (nextDueOn) {
      writes.push({
        draft: { ...base, date: nextDueOn, time: nextTime },
        id: editedSlot === 'next' && appointment ? appointment.id : null,
      });
    }
    return writes;
  };

  const submit = async () => {
    if (saving) return;
    const writes = buildWrites();
    if (!writes) return;

    setSaving(true);
    setError(null);
    try {
      for (const write of writes) {
        await onSave(write.draft, write.id);
      }
      onClose();
    } catch (unknownError) {
      fail(null, unknownError instanceof Error ? unknownError.message : 'No pudimos guardar.');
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
      fail(null, unknownError instanceof Error ? unknownError.message : 'No pudimos eliminarlo.');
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
      title={appointment ? (isVaccination ? 'Editar vacuna' : 'Editar turno') : 'Agendar turno'}
      description="Consulta, peluquería o vacunación: queda en el calendario de la familia."
      accent={COLORS.fucsia}
      headerAction={
        appointment ? (
          <DeleteHeaderButton
            deleting={deleting}
            disabled={saving}
            onDelete={() => void remove()}
            label={isVaccination ? 'Eliminar vacuna' : 'Eliminar turno'}
          />
        ) : undefined
      }
      footer={
        <FormFooter
          saveLabel={appointment ? 'Guardar cambios' : isVaccination ? 'Guardar vacuna' : 'Agendar turno'}
          saving={saving}
          disabled={deleting}
          onSave={() => void submit()}
          onCancel={onClose}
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
                onPress={() => {
                  setType(option.value);
                  setError(null);
                }}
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
        label={isVaccination ? 'Vacuna' : 'Motivo'}
        required
        value={title}
        onChangeText={setTitle}
        placeholder={
          isVaccination ? 'Ej. Antirrábica, Quíntuple, Triple felina' : 'Ej. Control anual, baño y corte'
        }
        maxLength={80}
        hasError={error?.field === 'title'}
      />

      {isVaccination ? (
        <>
          <View style={formStyles.row}>
            <DateTimeField
              label="Dosis aplicada"
              mode="date"
              value={appliedOn}
              onChange={(value) => {
                setAppliedOn(value);
                if (!value) setAppliedTime('');
              }}
              maximumDate={todayIso()}
              clearable={editedSlot !== 'applied'}
              hasError={error?.field === 'applied' || error?.field === 'doses'}
            />
            <DateTimeField
              label="Hora"
              mode="time"
              value={appliedTime}
              onChange={setAppliedTime}
              placeholder="Opcional"
              hasError={error?.field === 'appliedTime'}
            />
          </View>
          <View style={formStyles.row}>
            <DateTimeField
              label="Próxima dosis"
              mode="date"
              value={nextDueOn}
              onChange={(value) => {
                setNextDueOn(value);
                if (!value) setNextTime('');
              }}
              minimumDate={todayIso()}
              clearable={editedSlot !== 'next'}
              hasError={error?.field === 'next' || error?.field === 'doses'}
            />
            <DateTimeField
              label="Hora"
              mode="time"
              required={!!nextDueOn}
              value={nextTime}
              onChange={setNextTime}
              hasError={error?.field === 'nextTime'}
            />
          </View>
          <Text style={formStyles.hint}>
            Cargá la dosis aplicada, la próxima o las dos. La hora de la próxima es obligatoria; la
            de la aplicada, si no la sabés, queda a las 12:00.
          </Text>
        </>
      ) : (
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
      )}

      <TextField
        label="Lugar"
        value={location}
        onChangeText={setLocation}
        placeholder="Opcional: nombre de la veterinaria o dirección"
        maxLength={120}
      />

      <TextField
        label="Notas"
        value={notes}
        onChangeText={setNotes}
        placeholder={isVaccination ? 'Opcional: lote, dosis, reacciones' : 'Opcional'}
        multiline
        maxLength={300}
      />
    </AppModal>
  );
};
