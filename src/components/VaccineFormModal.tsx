import React from 'react';
import { Text, View } from 'react-native';

import { todayIso } from '../lib/dates';
import type { VaccineDraft } from '../lib/repositories/care';
import { COLORS } from '../theme';
import type { Pet, Vaccine } from '../types';
import { AppModal } from './AppModal';
import { ErrorBanner, FormFooter, formStyles, PetPicker, TextField } from './CareFormParts';
import { DateTimeField } from './DateTimeField';

interface VaccineFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The pets the vaccine can belong to; with one, the picker is not shown. */
  pets: Pet[];
  /** Edits this vaccine when present; creates one otherwise. */
  vaccine: Vaccine | null;
  /** Preselected pet for a new vaccine. */
  initialPetId?: string;
  /** Day tapped in the calendar: a past or current day fills "aplicada", a future one "próxima". */
  initialDate?: string;
  onSave: (draft: VaccineDraft, vaccineId: string | null) => Promise<void>;
  onDelete: (vaccineId: string) => Promise<void>;
}

type FieldKey = 'pet' | 'name' | 'dates' | 'applied' | 'next';

/**
 * Alta y edición de una vacuna. A vaccine has the date it was applied, the date of its next
 * dose, or both; the badge ("Al día", "Próxima dosis", "Para repetir") comes from the next one.
 */
export const VaccineFormModal: React.FC<VaccineFormModalProps> = ({
  isOpen,
  onClose,
  pets,
  vaccine,
  initialPetId,
  initialDate,
  onSave,
  onDelete,
}) => {
  const [petId, setPetId] = React.useState('');
  const [name, setName] = React.useState('');
  const [appliedOn, setAppliedOn] = React.useState('');
  const [nextDueOn, setNextDueOn] = React.useState('');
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
    setPetId(vaccine?.petId ?? initialPetId ?? (pets.length === 1 ? pets[0].id : ''));
    setName(vaccine?.name ?? '');
    setAppliedOn(vaccine ? (vaccine.appliedOn ?? '') : initialDate && initialDate <= today ? initialDate : '');
    setNextDueOn(vaccine ? (vaccine.nextDueOn ?? '') : initialDate && initialDate > today ? initialDate : '');
    setNotes(vaccine?.notes ?? '');
    setSaving(false);
    setDeleting(false);
    setError(null);
  }, [isOpen, vaccine, initialPetId, initialDate, pets]);

  const fail = (field: FieldKey | null, message: string) => setError({ field, message });

  const submit = async () => {
    if (saving) return;
    const today = todayIso();
    if (!petId) return fail('pet', 'Elegí para qué mascota es la vacuna.');
    if (!name.trim()) return fail('name', 'Escribí el nombre de la vacuna, por ejemplo «Antirrábica».');
    if (!appliedOn && !nextDueOn) {
      return fail('dates', 'Cargá al menos una fecha: cuándo se aplicó o cuándo toca la próxima dosis.');
    }
    if (appliedOn && appliedOn > today) {
      return fail('applied', 'La fecha de aplicación no puede ser futura. Si todavía no se aplicó, cargala como próxima dosis.');
    }
    if (appliedOn && nextDueOn && nextDueOn <= appliedOn) {
      return fail('next', 'La próxima dosis tiene que ser después de la fecha de aplicación.');
    }

    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          petId,
          name,
          appliedOn: appliedOn || null,
          nextDueOn: nextDueOn || null,
          notes,
        },
        vaccine?.id ?? null
      );
      onClose();
    } catch (unknownError) {
      fail(null, unknownError instanceof Error ? unknownError.message : 'No pudimos guardar la vacuna.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!vaccine || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(vaccine.id);
      onClose();
    } catch (unknownError) {
      fail(null, unknownError instanceof Error ? unknownError.message : 'No pudimos eliminar la vacuna.');
    } finally {
      setDeleting(false);
    }
  };

  const petName = pets.find((pet) => pet.id === petId)?.name;

  return (
    <AppModal
      visible={isOpen}
      onClose={onClose}
      eyebrow={petName ? `salud de ${petName}` : 'salud'}
      title={vaccine ? 'Editar vacuna' : 'Registrar vacuna'}
      description="Cargá cuándo se aplicó, cuándo toca la próxima dosis, o las dos."
      accent={COLORS.orange}
      footer={
        <FormFooter
          saveLabel={vaccine ? 'Guardar cambios' : 'Guardar vacuna'}
          saving={saving}
          deleting={deleting}
          onSave={() => void submit()}
          onCancel={onClose}
          onDelete={vaccine ? () => void remove() : undefined}
          deleteLabel="Eliminar vacuna"
        />
      }
    >
      <ErrorBanner message={error?.message ?? null} />

      {pets.length > 1 && !vaccine ? (
        <PetPicker pets={pets} value={petId} onChange={setPetId} hasError={error?.field === 'pet'} />
      ) : null}

      <TextField
        label="Vacuna"
        required
        value={name}
        onChangeText={setName}
        placeholder="Ej. Antirrábica, Quíntuple, Triple felina"
        maxLength={80}
        hasError={error?.field === 'name'}
      />

      <View style={formStyles.row}>
        <DateTimeField
          label="Se aplicó el"
          mode="date"
          value={appliedOn}
          onChange={setAppliedOn}
          maximumDate={todayIso()}
          clearable
          hasError={error?.field === 'applied' || error?.field === 'dates'}
        />
        <DateTimeField
          label="Próxima dosis"
          mode="date"
          value={nextDueOn}
          onChange={setNextDueOn}
          minimumDate={appliedOn || undefined}
          clearable
          hasError={error?.field === 'next' || error?.field === 'dates'}
        />
      </View>
      <Text style={formStyles.hint}>Las dos son opcionales, pero tiene que haber al menos una.</Text>

      <TextField
        label="Notas"
        value={notes}
        onChangeText={setNotes}
        placeholder="Opcional: lote, veterinaria, reacciones"
        multiline
        maxLength={300}
      />
    </AppModal>
  );
};
