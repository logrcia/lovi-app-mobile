import type { Appointment } from '../../types';
import { supabase } from '../db/client';
import type { DbAppointment, DbVaccine } from '../db/session';
import { APPOINTMENT_TYPE_DB } from '../labels';

export interface VaccineDraft {
  petId: string;
  name: string;
  /** `YYYY-MM-DD` of the dose applied, or null if it was not applied yet. */
  appliedOn: string | null;
  /** `YYYY-MM-DD` of the next dose, or null if there is none. */
  nextDueOn: string | null;
  notes?: string;
}

export interface AppointmentDraft {
  petId: string;
  title: string;
  type: Appointment['type'];
  /** `YYYY-MM-DD` */
  date: string;
  /** `HH:mm` */
  time: string;
  location?: string;
}

function readableError(message: string): string {
  const normalized = message.toLowerCase();

  if (normalized.includes('row-level security') || normalized.includes('permission denied')) {
    return 'Solo el dueño de la mascota puede cambiar su calendario.';
  }
  if (normalized.includes('vaccines_name_check') || normalized.includes('appointments_title_check')) {
    return 'Falta el nombre.';
  }
  if (normalized.includes('network') || normalized.includes('fetch')) {
    return 'No hay conexión. Revisá internet y probá de nuevo.';
  }

  return message;
}

/** Built from local components so "16:00" means 16:00 where the owner is, not UTC. */
export function startsAtIso(date: string, time: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

const vaccineRow = (draft: VaccineDraft) => ({
  pet_id: draft.petId,
  name: draft.name.trim(),
  applied_at: draft.appliedOn,
  next_due_at: draft.nextDueOn,
  notes: draft.notes?.trim() || null,
});

const appointmentRow = (draft: AppointmentDraft) => ({
  pet_id: draft.petId,
  title: draft.title.trim(),
  type: APPOINTMENT_TYPE_DB[draft.type],
  starts_at: startsAtIso(draft.date, draft.time),
  location: draft.location?.trim() || null,
});

/** Returns the saved row, so the calendar can show it without waiting for a full reload. */
export async function createVaccine(draft: VaccineDraft): Promise<DbVaccine> {
  const { data, error } = await supabase
    .from('vaccines')
    .insert(vaccineRow(draft))
    .select('*')
    .single();
  if (error) throw new Error(readableError(error.message));
  return data;
}

export async function updateVaccine(id: string, draft: VaccineDraft): Promise<DbVaccine> {
  const { data, error } = await supabase
    .from('vaccines')
    .update(vaccineRow(draft))
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(readableError(error.message));
  return data;
}

export async function deleteVaccine(id: string): Promise<void> {
  const { error } = await supabase.from('vaccines').delete().eq('id', id);
  if (error) throw new Error(readableError(error.message));
}

export async function createAppointment(draft: AppointmentDraft): Promise<DbAppointment> {
  const { data, error } = await supabase
    .from('appointments')
    .insert(appointmentRow(draft))
    .select('*')
    .single();
  if (error) throw new Error(readableError(error.message));
  return data;
}

export async function updateAppointment(id: string, draft: AppointmentDraft): Promise<DbAppointment> {
  const { data, error } = await supabase
    .from('appointments')
    .update(appointmentRow(draft))
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(readableError(error.message));
  return data;
}

export async function deleteAppointment(id: string): Promise<void> {
  const { error } = await supabase.from('appointments').delete().eq('id', id);
  if (error) throw new Error(readableError(error.message));
}
