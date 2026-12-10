import { mediaUrl, supabase } from '../db/client';
import type { Database } from '../db/types';
import { formatMemoryStamp } from './loviData';

export type ReportReason = Database['public']['Enums']['report_reason'];
export type ReportTarget = Database['public']['Enums']['report_target'];
export type ModerationAction = 'hide' | 'delete' | 'dismiss';

export const REPORT_REASON_LABEL = {
  spam: 'Spam o publicidad',
  inappropriate: 'Contenido inapropiado',
  harassment: 'Acoso o insultos',
  other: 'Otro motivo',
} satisfies Record<ReportReason, string>;

/** Pending reports about one piece of content, grouped for the superadmin. */
export interface ReportGroup {
  /** Any pending report of the group: moderating it resolves all of them. */
  reportId: string;
  targetType: ReportTarget;
  targetId: string;
  /** What the content said when it was first reported. */
  excerpt: string;
  ownerName: string;
  reasons: { reason: ReportReason; details: string | null; reporterName: string }[];
  firstReportedAt: string;
  /** Whether the content is already hidden (hidden by another path). */
  isHidden: boolean;
}

export interface HiddenItem {
  targetType: ReportTarget;
  id: string;
  excerpt: string;
  ownerName: string;
  ownerAvatarUrl: string | null;
}

function readableError(message: string): string {
  const normalized = message.toLowerCase();

  if (normalized.includes('reports_one_pending_per_reporter')) {
    return 'Ya denunciaste este contenido. Lo está revisando un administrador.';
  }
  if (normalized.includes('cannot report your own content')) {
    return 'No podés denunciar tu propio contenido.';
  }
  if (normalized.includes('does not exist')) {
    return 'Ese contenido ya no está disponible.';
  }
  if (normalized.includes('only a superadmin')) {
    return 'Solo un superadmin puede moderar.';
  }
  if (normalized.includes('already resolved')) {
    return 'Otra persona ya resolvió esta denuncia. Actualizá la lista.';
  }

  return message;
}

/** The reporter, status and excerpt are set by the database, never by the client. */
export async function createReport(
  targetType: ReportTarget,
  targetId: string,
  reason: ReportReason,
  details: string
): Promise<void> {
  const { error } = await supabase.from('reports').insert({
    target_type: targetType,
    memory_id: targetType === 'memory' ? targetId : null,
    comment_id: targetType === 'comment' ? targetId : null,
    reason,
    details: details.trim() || null,
  });
  if (error) throw new Error(readableError(error.message));
}

async function namesFor(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map<string, { name: string; avatarUrl: string | null }>();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, avatar_path')
    .in('id', unique);
  if (error) throw new Error(readableError(error.message));
  return new Map(
    (data ?? []).map((profile) => [
      profile.id,
      { name: profile.name, avatarUrl: mediaUrl(profile.avatar_path ?? null) },
    ])
  );
}

/** Superadmin: pending reports, one group per reported memory or comment, oldest first. */
export async function listPendingReports(): Promise<ReportGroup[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) throw new Error(readableError(error.message));

  const rows = data ?? [];
  const people = await namesFor(
    rows.flatMap((row) => [row.reporter_id, row.content_owner_id ?? ''])
  );

  // Hidden state of the reported content (superadmins can read hidden rows).
  const memoryIds = rows.flatMap((row) => (row.memory_id ? [row.memory_id] : []));
  const commentIds = rows.flatMap((row) => (row.comment_id ? [row.comment_id] : []));
  const hidden = new Set<string>();
  if (memoryIds.length > 0) {
    const { data: memories } = await supabase
      .from('memories')
      .select('id, hidden_at')
      .in('id', memoryIds);
    for (const memory of memories ?? []) if (memory.hidden_at) hidden.add(memory.id);
  }
  if (commentIds.length > 0) {
    const { data: comments } = await supabase
      .from('memory_comments')
      .select('id, hidden_at')
      .in('id', commentIds);
    for (const comment of comments ?? []) if (comment.hidden_at) hidden.add(comment.id);
  }

  const groups = new Map<string, ReportGroup>();
  for (const row of rows) {
    const targetId = row.memory_id ?? row.comment_id;
    if (!targetId) continue;
    const key = `${row.target_type}:${targetId}`;
    const reporterName = people.get(row.reporter_id)?.name ?? 'Cuenta de Lovi';
    const existing = groups.get(key);
    const reason = { reason: row.reason, details: row.details, reporterName };
    if (existing) {
      existing.reasons.push(reason);
      continue;
    }
    groups.set(key, {
      reportId: row.id,
      targetType: row.target_type,
      targetId,
      excerpt: row.content_excerpt ?? '',
      ownerName: (row.content_owner_id && people.get(row.content_owner_id)?.name) || 'Cuenta de Lovi',
      reasons: [reason],
      firstReportedAt: formatMemoryStamp(row.created_at),
      isHidden: hidden.has(targetId),
    });
  }
  return [...groups.values()];
}

export async function moderateReport(reportId: string, action: ModerationAction): Promise<void> {
  const { error } = await supabase.rpc('moderate_report', {
    target_report_id: reportId,
    action,
  });
  if (error) throw new Error(readableError(error.message));
}

/** Superadmin: everything currently hidden, newest first. */
export async function listHiddenContent(): Promise<HiddenItem[]> {
  const [memories, comments] = await Promise.all([
    supabase
      .from('memories')
      .select('id, title, description, hidden_at, pet_id')
      .not('hidden_at', 'is', null)
      .order('hidden_at', { ascending: false }),
    supabase
      .from('memory_comments')
      .select('id, body, hidden_at, author_id')
      .not('hidden_at', 'is', null)
      .order('hidden_at', { ascending: false }),
  ]);
  if (memories.error) throw new Error(readableError(memories.error.message));
  if (comments.error) throw new Error(readableError(comments.error.message));

  const petIds = [...new Set((memories.data ?? []).map((memory) => memory.pet_id))];
  const { data: pets } = petIds.length
    ? await supabase.from('pets').select('id, owner_id').in('id', petIds)
    : { data: [] as { id: string; owner_id: string }[] };
  const ownerByPet = new Map((pets ?? []).map((pet) => [pet.id, pet.owner_id]));

  const people = await namesFor([
    ...(comments.data ?? []).map((comment) => comment.author_id),
    ...[...ownerByPet.values()],
  ]);

  return [
    ...(memories.data ?? []).map((memory) => {
      const owner = people.get(ownerByPet.get(memory.pet_id) ?? '');
      return {
        targetType: 'memory' as const,
        id: memory.id,
        excerpt: [memory.title, memory.description].filter(Boolean).join(' — '),
        ownerName: owner?.name ?? 'Cuenta de Lovi',
        ownerAvatarUrl: owner?.avatarUrl ?? null,
      };
    }),
    ...(comments.data ?? []).map((comment) => {
      const owner = people.get(comment.author_id);
      return {
        targetType: 'comment' as const,
        id: comment.id,
        excerpt: comment.body,
        ownerName: owner?.name ?? 'Cuenta de Lovi',
        ownerAvatarUrl: owner?.avatarUrl ?? null,
      };
    }),
  ];
}

export async function restoreContent(targetType: ReportTarget, targetId: string): Promise<void> {
  const { error } = await supabase.rpc('restore_content', {
    target_type: targetType,
    target_id: targetId,
  });
  if (error) throw new Error(readableError(error.message));
}
