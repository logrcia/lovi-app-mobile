# reminder-emails

Mail diario con los turnos y vacunas que se acercan (vacunas 3 días antes, el resto 1 día
antes). Solo a cuentas con «Recordatorios» y «Recibirlos también por mail» activados en
Mi perfil. Cada turno se manda una sola vez.

## 1. Resend

1. Crear cuenta en https://resend.com (plan Free: 3.000 mails por mes, 100 por día).
2. API Keys → Create API Key (permiso «Sending access»). Copiarla.
3. Sin dominio propio, Resend solo entrega al mail de tu propia cuenta de Resend (sirve para
   probar). Para mandar a cualquier usuario: Domains → Add Domain, cargar los registros DNS
   que indica y usar un remitente de ese dominio en `REMINDERS_FROM_EMAIL`.

## 2. Secrets (Supabase → Edge Functions → Secrets)

| Nombre | Valor |
|---|---|
| `RESEND_API_KEY` | la API key de Resend |
| `REMINDERS_CRON_SECRET` | un texto largo al azar (el mismo va en Vault, paso 4) |
| `REMINDERS_FROM_EMAIL` | opcional, ej. `Lovi <recordatorios@tudominio.com>` |

## 3. Desplegar

Edge Functions → Deploy a new function → «Via Editor», nombre `reminder-emails`, pegar
`index.ts` y desplegar. En Details, desactivar «Enforce JWT verification».
(O con la CLI: `npx supabase functions deploy reminder-emails --no-verify-jwt`.)

## 4. Programarla (SQL Editor)

Activar las extensiones `pg_cron` y `pg_net` (Database → Extensions) y correr, con tus valores:

```sql
select vault.create_secret('https://TU-PROYECTO.supabase.co', 'project_url');
select vault.create_secret('EL_MISMO_TEXTO_QUE_REMINDERS_CRON_SECRET', 'reminders_cron_secret');

-- Todos los días a las 12:00 UTC = 9:00 en Argentina.
select cron.schedule(
  'reminder-emails-daily',
  '0 12 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/reminder-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-reminders-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
```

Se usa un secreto propio y no la service role key: pg_net guarda los encabezados en una tabla
mientras manda el pedido, y así esa tabla nunca contiene la llave que abre toda la base.

Para probar sin esperar: Edge Functions → reminder-emails → Test, con el header
`x-reminders-secret`. Para dejar de mandar: `select cron.unschedule('reminder-emails-daily');`
