/** Views and clicks of one business on one day. */
export interface DayCounts {
  impressions: number;
  clicks: number;
}

export interface Prices {
  /** USD per 1000 views. */
  cpmUsd: number;
  /** USD per click. */
  cpcUsd: number;
}

export interface Metrics {
  impressions: number;
  clicks: number;
  /** Clicks / views, 0–1; `null` with no views yet. */
  ctr: number | null;
  /** Estimated cost in USD with today's prices from ad_settings. */
  costUsd: number;
}

/** Estimated cost: views / 1000 × CPM + clicks × CPC. */
export function metricsFor(impressions: number, clicks: number, prices: Prices): Metrics {
  return {
    impressions,
    clicks,
    ctr: impressions > 0 ? clicks / impressions : null,
    costUsd: (impressions / 1000) * prices.cpmUsd + clicks * prices.cpcUsd,
  };
}

export function totalsFor(days: DayCounts[], prices: Prices): Metrics {
  const impressions = days.reduce((sum, day) => sum + day.impressions, 0);
  const clicks = days.reduce((sum, day) => sum + day.clicks, 0);
  return metricsFor(impressions, clicks, prices);
}

/** "US$ 12,50". Written by hand so it renders the same on every engine. */
export const formatUsd = (value: number) => `US$ ${value.toFixed(2).replace('.', ',')}`;

export const formatCtr = (ctr: number | null) =>
  ctr === null ? '—' : `${(ctr * 100).toFixed(1).replace('.', ',')} %`;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "2026-12-09" → "9 dic". */
export function formatDay(isoDay: string): string {
  const [, month, day] = isoDay.split('-').map(Number);
  return `${day} ${MONTHS[month - 1] ?? ''}`.trim();
}
