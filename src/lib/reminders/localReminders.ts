import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import type { Appointment } from '../../types';

/**
 * Reminders scheduled on the phone itself (local notifications, no server involved). They
 * fire even with the app closed. Every sync cancels Lovi's previous reminders and schedules
 * them again from the current turnos, so creating, editing or deleting one is covered by
 * simply syncing after the change.
 *
 * expo-notifications has no web implementation: on web every function here does nothing and
 * reminders live in the bell (and, if turned on, the daily mail).
 */

export const LOCAL_REMINDERS_SUPPORTED = Platform.OS === 'ios' || Platform.OS === 'android';

const SOURCE = 'lovi-reminder';
const CHANNEL_ID = 'recordatorios';
/** iOS keeps at most 64 scheduled notifications per app; the closest ones win. */
const MAX_SCHEDULED = 50;

const HOUR = 60 * 60 * 1000;
/** Same lead times as the bell: vaccinations 3 days before, every other turno 1 day before. */
const leadFor = (appointment: Appointment) =>
  appointment.type === 'vacunación' ? 72 * HOUR : 24 * HOUR;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

let configured = false;

/** Show reminders even while the app is open, and give Android its channel. */
async function configure(): Promise<void> {
  if (configured || !LOCAL_REMINDERS_SUPPORTED) return;
  configured = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  // Android 13+ only shows the permission prompt once a channel exists.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Recordatorios de turnos y vacunas',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
}

export type PermissionResult = 'granted' | 'denied' | 'unsupported';

/** Asks only when the system still allows asking; otherwise reports what it already knows. */
export async function ensureNotificationPermission(): Promise<PermissionResult> {
  if (!LOCAL_REMINDERS_SUPPORTED) return 'unsupported';
  await configure();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return 'granted';
  if (!current.canAskAgain) return 'denied';
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted ? 'granted' : 'denied';
}

/** Whether permission is already granted, without prompting. */
export async function hasNotificationPermission(): Promise<boolean> {
  if (!LOCAL_REMINDERS_SUPPORTED) return false;
  const current = await Notifications.getPermissionsAsync();
  return current.granted;
}

async function cancelLoviReminders(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((request) => request.content.data?.source === SOURCE)
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier))
  );
}

function startOf(appointment: Appointment): Date {
  const [year, month, day] = appointment.date.split('-').map(Number);
  const [hour, minute] = appointment.time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

function contentFor(appointment: Appointment, petName: string, start: Date) {
  const time = `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`;
  const day = `${start.getDate()} ${MONTHS[start.getMonth()]}`;
  const place = appointment.location ? ` · ${appointment.location}` : '';

  if (appointment.type === 'vacunación') {
    return {
      title: `Vacuna de ${petName} en 3 días`,
      body: `${appointment.title}, el ${day} a las ${time}${place}`,
    };
  }
  return {
    title: `Turno de ${petName} mañana`,
    body: `${appointment.title} a las ${time}${place}`,
  };
}

/**
 * Replaces Lovi's scheduled reminders with the ones the given turnos need. Turnos whose
 * reminder moment already passed are skipped: the bell still shows them.
 */
export async function syncLocalReminders(
  appointments: Appointment[],
  petNameById: Map<string, string>
): Promise<void> {
  if (!LOCAL_REMINDERS_SUPPORTED) return;
  await configure();
  await cancelLoviReminders();

  const now = Date.now();
  const due = appointments
    .map((appointment) => {
      const start = startOf(appointment);
      return { appointment, start, fireAt: start.getTime() - leadFor(appointment) };
    })
    .filter(({ fireAt }) => fireAt > now)
    .sort((a, b) => a.fireAt - b.fireAt)
    .slice(0, MAX_SCHEDULED);

  for (const { appointment, start, fireAt } of due) {
    const petName = petNameById.get(appointment.petId) ?? 'tu mascota';
    await Notifications.scheduleNotificationAsync({
      content: {
        ...contentFor(appointment, petName, start),
        data: { source: SOURCE, appointmentId: appointment.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(fireAt),
        channelId: CHANNEL_ID,
      },
    });
  }
}

/** Removes every Lovi reminder from the phone (reminders turned off, or sign-out). */
export async function clearLocalReminders(): Promise<void> {
  if (!LOCAL_REMINDERS_SUPPORTED) return;
  await cancelLoviReminders();
}
