export function pickHeadlines(
  rows: Array<{ id?: string; title: string; source: string; url?: string | null; time?: number | null }>,
  limit?: number,
): Array<{ id: string; title: string; source: string; url: string | null; time: number | null }>;
