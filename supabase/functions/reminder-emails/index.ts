// reminder-emails — daily mail with the turnos and vaccinations that are close.
//
// Runs once a day from pg_cron (see the setup steps in the project notes). For every account
// with reminders and mails turned on, it sends one mail through Resend listing what is coming:
// vaccinations within 3 days and every other turno within 1 day. Each turno is mailed once
// (table reminder_emails); a rescheduled turno is mailed again with its new time.
//
// Single file on purpose, so it can be pasted into the Supabase dashboard editor.
//
// Secrets (Edge Functions → Secrets):
//   RESEND_API_KEY          API key from resend.com.
//   REMINDERS_CRON_SECRET   any long random text; the cron job sends it in a header, so nobody
//                           else can trigger mails by calling the URL.
//   REMINDERS_FROM_EMAIL    optional, e.g. "Lovi <recordatorios@tudominio.com>". Defaults to
//                           Resend's test sender, which only delivers to your Resend account.
//
// JWT verification must be OFF for this function (the cron job does not send a user token).

import { createClient } from 'npm:@supabase/supabase-js@2';

interface DueReminder {
  appointment_id: string;
  starts_at: string;
  title: string;
  kind: 'vet' | 'grooming' | 'vaccination';
  location: string | null;
  pet_name: string;
  owner_name: string;
  owner_email: string;
}

const KIND_LABEL: Record<DueReminder['kind'], string> = {
  vet: 'Consulta',
  grooming: 'Peluquería',
  vaccination: 'Vacuna',
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "jue 11 dic, 16:00" in Argentina time, whatever the server's timezone is. */
function formatMoment(iso: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('weekday')} ${get('day')} ${MONTHS[Number(get('month')) - 1]}, ${get('hour')}:${get('minute')}`;
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function buildMail(ownerName: string, items: DueReminder[]) {
  const firstName = ownerName.split(' ')[0] || 'Hola';
  const subject =
    items.length === 1
      ? `Recordatorio: ${KIND_LABEL[items[0].kind].toLowerCase()} de ${items[0].pet_name}`
      : `Recordatorio: ${items.length} turnos de tus mascotas`;

  const rows = items
    .map((item) => {
      const place = item.location ? ` · ${escapeHtml(item.location)}` : '';
      return `<li style="margin:0 0 12px">
        <strong>${escapeHtml(KIND_LABEL[item.kind])} de ${escapeHtml(item.pet_name)}</strong>:
        ${escapeHtml(item.title)}<br>
        <span style="color:#6b6b55">${escapeHtml(formatMoment(item.starts_at))}${place}</span>
      </li>`;
    })
    .join('');

  const html = `<div style="font-family:Arial,sans-serif;background:#FBF6EC;padding:24px;color:#282B0A">
    <p style="font-size:16px">¡Hola, ${escapeHtml(firstName)}!</p>
    <p>Te recordamos lo que viene en la agenda de tus mascotas:</p>
    <ul style="padding-left:18px">${rows}</ul>
    <p style="color:#6b6b55;font-size:12px">Podés desactivar estos mails en Lovi → Mi perfil → Recordatorios.</p>
  </div>`;

  return { subject, html };
}

Deno.serve(async (request) => {
  const expected = Deno.env.get('REMINDERS_CRON_SECRET');
  if (!expected || request.headers.get('x-reminders-secret') !== expected) {
    return new Response('Unauthorized', { status: 401 });
  }

  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    return new Response('Falta el secret RESEND_API_KEY', { status: 500 });
  }
  const from = Deno.env.get('REMINDERS_FROM_EMAIL') ?? 'Lovi <onboarding@resend.dev>';

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } }
  );

  const { data, error } = await admin.rpc('due_reminder_emails');
  if (error) {
    return new Response(`No se pudieron leer los recordatorios: ${error.message}`, { status: 500 });
  }

  // One mail per person, with everything that is close for them.
  const byOwner = new Map<string, DueReminder[]>();
  for (const row of (data ?? []) as DueReminder[]) {
    const list = byOwner.get(row.owner_email) ?? [];
    list.push(row);
    byOwner.set(row.owner_email, list);
  }

  let sent = 0;
  const failures: string[] = [];

  for (const [email, items] of byOwner) {
    const { subject, html } = buildMail(items[0].owner_name, items);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject, html }),
    });

    if (!response.ok) {
      failures.push(`${response.status} ${await response.text()}`);
      continue;
    }

    // Only what was really sent is recorded, so a failed mail is retried the next day.
    const { error: logError } = await admin.from('reminder_emails').insert(
      items.map((item) => ({ appointment_id: item.appointment_id, starts_at: item.starts_at }))
    );
    if (logError) failures.push(`registro: ${logError.message}`);
    sent += 1;
  }

  return Response.json({ mails: sent, failures });
});
