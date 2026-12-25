/** Monitoring charts: measures recorded for one resident over a period. */

export interface ChartPoint {
  /** The calendar day, in the facility. */
  date: string;
  /** The moment of a single reading; null for a figure summed or averaged over a day. */
  at: string | null;
  /** Null when nothing was recorded: a gap, never a zero. */
  value: number | null;
  /** The second figure of a pair, such as diastolic pressure. */
  second: number | null;
  /** The reading was outside approved limits. */
  flagged: boolean;
}

export interface ChartSeries {
  key: string;
  title: string;
  unit: string;
  group: 'Vital signs' | 'Food and fluids' | 'Elimination';
  /** A reading each, or one figure a day. */
  kind: 'line' | 'bar';
  /** Names of the figures: one, or two for a pair. */
  labels: string[];
  /** The aim for each day, such as the fluid target. */
  target: number | null;
  points: ChartPoint[];
  /** How the figure is worked out, when that is not obvious. */
  note: string | null;
}

export interface ChartsView {
  residentId: string;
  from: string;
  to: string;
  days: number;
  timezone: string;
  today: string;
  /** The moments the period begins and ends in the facility's timezone. */
  startsAt: string;
  endsAt: string;
  resident: { name: string; reference: string; room: string | null };
  series: ChartSeries[];
}
