/**
 * Care rounds: the four scheduled rounds of a day and the activities each may hold. The Morning
 * round keeps its own, richer description in `morning.ts`. The API validates with these
 * descriptions and the web app draws the forms from them.
 */
import { z } from 'zod';
import { type DailyField, fieldSchema } from './daily-reports.js';

export const CARE_ROUNDS = [
  ['MORNING', 'Morning', '06:00', '11:59'],
  ['AFTERNOON', 'Afternoon', '12:00', '16:59'],
  ['EVENING', 'Evening', '17:00', '20:59'],
  ['NIGHT', 'Night', '21:00', '05:59'],
] as const;
export type CareRoundKey = (typeof CARE_ROUNDS)[number][0];
export const CARE_ROUND_KEYS = CARE_ROUNDS.map(([key]) => key) as [CareRoundKey, ...CareRoundKey[]];
export const roundTitle = (round: string) =>
  CARE_ROUNDS.find(([key]) => key === round)?.[1] ?? round;

/** Rounds other than the Morning, which has its own working view. */
export type OtherRoundKey = Exclude<CareRoundKey, 'MORNING'>;

export interface RoundPeriod {
  round: CareRoundKey;
  from: string;
  to: string;
}

export const ROUND_STATUSES = [
  ['COMPLETED', 'Completed'],
  ['PARTIALLY_COMPLETED', 'Partially completed'],
  ['DECLINED', 'Declined'],
  ['UNABLE', 'Unable to complete'],
  ['NOT_APPLICABLE', 'Not applicable'],
  ['REQUIRES_REVIEW', 'Requires clinical review'],
] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number][0];
/** The states a scheduled activity can be in before, or without, a record. */
export const ROUND_STATES = [
  'PENDING',
  'OVERDUE',
  'MISSED',
  ...ROUND_STATUSES.map(([key]) => key),
] as const;

export const ROUND_ASSISTANCE = [
  ['INDEPENDENT', 'Independent'],
  ['SUPERVISED', 'Supervised'],
  ['SOME', 'Some assistance'],
  ['FULL', 'Full assistance'],
] as const;
/** What help can truthfully be recorded for something that was done. */
export const assistanceLabel = (value: string | null) =>
  ROUND_ASSISTANCE.find(([key]) => key === value)?.[1] ?? null;

export interface RoundActivity {
  key: string;
  round: OtherRoundKey;
  title: string;
  /** A name the web app maps to a picture. */
  icon: string;
  /** The usual time, HH:MM, when nothing else sets one. */
  time: string;
  /** The Interim Support Plan section whose answers and instruction belong with it. */
  support?: string;
  /** A nurse or doctor records it. */
  clinical?: boolean;
  /** May be recorded several times in one round. */
  repeatable?: boolean;
  /** Fields specific to the activity, after the common ones. */
  fields: DailyField[];
}

type Options = [string, string][];
const sentence = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const options = (...values: string[]): Options => values.map((value) => [value, sentence(value)]);
const choice = (name: string, label: string, list: Options, required = false): DailyField => ({
  name,
  label,
  type: 'choice',
  options: list,
  required,
});
const multi = (name: string, label: string, list: Options): DailyField => ({
  name,
  label,
  type: 'multi',
  options: list,
});
const text = (name: string, label: string, max = 300): DailyField => ({
  name,
  label,
  type: 'text',
  max,
});
const number = (name: string, label: string, max: number): DailyField => ({
  name,
  label,
  type: 'number',
  min: 0,
  max,
});

const EATEN = choice('eaten', 'How much was eaten', [
  ['ALL', 'All or nearly all'],
  ['MOST', 'More than half'],
  ['HALF', 'About half'],
  ['LITTLE', 'Less than half'],
  ['NONE', 'Nothing'],
]);
const FLUID = number('fluidMl', 'Fluids taken (ml)', 2000);
const TOILET: DailyField[] = [
  choice('passed', 'Passed', options('URINE', 'BOWEL', 'BOTH', 'NOTHING', 'NOT_APPLICABLE')),
  choice(
    'continence',
    'Continence',
    options('CONTINENT', 'INCONTINENT', 'PAD_CHANGED', 'NOT_ASSESSED'),
  ),
];
const SKIN: DailyField[] = [
  choice(
    'skin',
    'Skin condition',
    options('INTACT', 'REDNESS', 'BROKEN', 'BRUISING', 'NOT_ASSESSED'),
  ),
  text('where', 'Where'),
];
const MOBILITY: DailyField[] = [
  multi('aids', 'Aids used', [
    ['STICK', 'Walking stick'],
    ['FRAME', 'Walking frame'],
    ['WHEELCHAIR', 'Wheelchair'],
    ['HOIST', 'Hoist'],
    ['NONE', 'None'],
  ]),
  number('minutes', 'Duration (minutes)', 240),
];
const CLINICAL: DailyField[] = [
  text('procedure', 'What was done', 300),
  text('finding', 'What was found', 300),
];
const HANDOVER: DailyField[] = [
  { name: 'message', label: 'For the next round', type: 'text', required: true, max: 1000 },
];

const activity = (
  round: OtherRoundKey,
  key: string,
  title: string,
  icon: string,
  time: string,
  fields: DailyField[] = [],
  extra: Partial<Pick<RoundActivity, 'support' | 'clinical' | 'repeatable'>> = {},
): RoundActivity => ({ key, round, title, icon, time, fields, ...extra });

export const ROUND_ACTIVITIES: readonly RoundActivity[] = [
  // Afternoon
  activity('AFTERNOON', 'LUNCH', 'Lunch', 'utensils', '12:30', [EATEN, FLUID], {
    support: 'meal-assistance',
  }),
  activity('AFTERNOON', 'AFTERNOON_SNACK', 'Afternoon snack and drink', 'coffee', '15:00', [
    EATEN,
    FLUID,
  ]),
  activity('AFTERNOON', 'TOILETING_PM', 'Toileting', 'toilet', '13:30', TOILET, {
    support: 'toileting',
    repeatable: true,
  }),
  activity('AFTERNOON', 'REST', 'Rest', 'bed', '14:00', [
    choice('rested', 'Rest', options('SLEPT', 'RESTED_AWAKE', 'RESTLESS', 'DECLINED')),
    number('minutes', 'Duration (minutes)', 300),
  ]),
  activity('AFTERNOON', 'MOBILITY_PM', 'Mobility', 'footprints', '15:30', MOBILITY, {
    support: 'ambulation',
  }),
  activity('AFTERNOON', 'REHAB', 'Rehabilitation exercises', 'dumbbell', '14:30', [
    text('exercise', 'Exercise', 160),
    number('minutes', 'Duration (minutes)', 240),
    choice('tolerance', 'Tolerance', options('WELL', 'FAIR', 'POORLY', 'STOPPED_EARLY')),
  ]),
  activity('AFTERNOON', 'SOCIAL', 'Social activity', 'users', '16:00', [
    text('activityName', 'Activity', 160),
    choice('participation', 'Participation', options('ENGAGED', 'WATCHED', 'BRIEF', 'DECLINED')),
    choice('mood', 'Mood', options('HAPPY', 'CONTENT', 'NEUTRAL', 'ANXIOUS', 'SAD', 'AGITATED')),
  ]),
  activity(
    'AFTERNOON',
    'CLINICAL_PM',
    'Scheduled clinical care',
    'stethoscope',
    '14:00',
    CLINICAL,
    {
      clinical: true,
    },
  ),
  activity('AFTERNOON', 'HANDOVER_PM', 'Afternoon handover', 'clipboard', '16:45', HANDOVER),
  // Evening
  activity('EVENING', 'DINNER', 'Dinner', 'utensils', '18:00', [EATEN, FLUID], {
    support: 'meal-assistance',
  }),
  activity('EVENING', 'EVENING_CARE', 'Personal care', 'sparkles', '19:30', [], {
    support: 'showering',
  }),
  activity(
    'EVENING',
    'ORAL_PM',
    'Oral care',
    'smile',
    '20:00',
    [choice('done', 'Cleaned', options('TEETH', 'DENTURES', 'MOUTH_ONLY', 'NOT_DONE'))],
    { support: 'oral' },
  ),
  activity('EVENING', 'SKIN_PM', 'Skin care', 'hand', '20:00', SKIN, { support: 'skin-eye' }),
  activity('EVENING', 'NIGHTWEAR', 'Changed into nightwear', 'shirt', '20:15'),
  activity('EVENING', 'TOILETING_EVE', 'Toileting', 'toilet', '20:30', TOILET, {
    support: 'toileting',
    repeatable: true,
  }),
  activity('EVENING', 'BEDTIME', 'Bedtime preparation', 'bed', '20:45', [
    multi('checks', 'Done', [
      ['BED_SAFE', 'Bed height and rails safe'],
      ['CALL_BELL', 'Call bell in reach'],
      ['LIGHTING', 'Lighting set'],
      ['DRINK', 'Drink within reach'],
      ['AIDS_NEAR', 'Aids and glasses within reach'],
    ]),
  ]),
  activity('EVENING', 'CLINICAL_EVE', 'Scheduled clinical care', 'stethoscope', '19:00', CLINICAL, {
    clinical: true,
  }),
  activity('EVENING', 'HANDOVER_EVE', 'Evening handover', 'clipboard', '20:45', HANDOVER),
  // Night
  activity(
    'NIGHT',
    'SLEEP_CHECK',
    'Sleep observation',
    'moon',
    '22:00',
    [
      choice(
        'sleep',
        'Resident',
        options('ASLEEP', 'AWAKE_SETTLED', 'AWAKE_RESTLESS', 'OUT_OF_BED', 'NOT_IN_ROOM'),
        true,
      ),
      choice('breathing', 'Breathing', options('NORMAL', 'LABOURED', 'NOISY', 'NOT_ASSESSED')),
    ],
    { repeatable: true },
  ),
  activity(
    'NIGHT',
    'COMFORT',
    'Comfort',
    'heart',
    '23:00',
    [
      choice(
        'comfort',
        'Comfort',
        options('COMFORTABLE', 'PAIN_REPORTED', 'DISTRESSED', 'NOT_ASSESSED'),
      ),
      text('measure', 'What was done'),
    ],
    { repeatable: true },
  ),
  activity(
    'NIGHT',
    'REPOSITIONING',
    'Repositioning',
    'refresh-cw',
    '00:00',
    [
      choice('position', 'Position', options('LEFT', 'RIGHT', 'BACK', 'SITTING', 'OTHER'), true),
      ...SKIN,
    ],
    { repeatable: true },
  ),
  activity('NIGHT', 'CONTINENCE_NIGHT', 'Continence assistance', 'toilet', '01:00', TOILET, {
    support: 'toileting',
    repeatable: true,
  }),
  activity('NIGHT', 'HYDRATION_NIGHT', 'Drink offered', 'droplets', '03:00', [FLUID], {
    support: 'fluids',
    repeatable: true,
  }),
  activity('NIGHT', 'CLINICAL_NIGHT', 'Scheduled clinical care', 'stethoscope', '02:00', CLINICAL, {
    clinical: true,
    repeatable: true,
  }),
  activity(
    'NIGHT',
    'SAFETY_NIGHT',
    'Safety check',
    'shield',
    '23:30',
    [
      choice('safety', 'Result', options('SATISFACTORY', 'REQUIRES_ATTENTION', 'UNSAFE'), true),
      text('issue', 'Issue and action taken'),
    ],
    { repeatable: true },
  ),
  activity('NIGHT', 'HANDOVER_NIGHT', 'Night handover', 'clipboard', '05:30', HANDOVER),
];

export const roundActivity = (key: unknown) =>
  typeof key === 'string' ? ROUND_ACTIVITIES.find((item) => item.key === key) : undefined;

export const roundActivitiesOf = (round: string) =>
  ROUND_ACTIVITIES.filter((item) => item.round === round);

const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');

/** The common fields of every activity, drawn before its own. */
export const COMMON_FIELDS: DailyField[] = [
  {
    name: 'status',
    label: 'Completion status',
    type: 'choice',
    required: true,
    options: ROUND_STATUSES.map(([key, label]) => [key, label]),
  },
  {
    name: 'assistance',
    label: 'Assistance provided',
    type: 'choice',
    options: ROUND_ASSISTANCE.map(([key, label]) => [key, label]),
  },
  { name: 'service', label: 'Service provided', type: 'text', max: 500 },
];

/** Assistance is stated for what was done, and a reason for what was not. */
const DONE: string[] = ['COMPLETED', 'PARTIALLY_COMPLETED'];

export const roundRecordSchema = z
  .strictObject({
    round: z.enum(CARE_ROUND_KEYS),
    /** The day the round began. Empty is the current round's day. */
    date: z.iso.date('Enter a date').nullish(),
    activity: z.string().trim().min(1).max(48),
    status: z.enum(ROUND_STATUSES.map(([key]) => key) as [RoundStatus, ...RoundStatus[]]),
    assistance: z.enum(ROUND_ASSISTANCE.map(([key]) => key) as [string, ...string[]]).nullish(),
    service: z.string().trim().max(500).nullish(),
    data: z.record(z.string(), z.unknown()),
    note: z.string().trim().max(1000).nullish(),
    /** The facility's clock time it happened. Empty is now. */
    time: time.nullish(),
  })
  .superRefine((value, context) => {
    const fail = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: [path], message });
    const definition = roundActivity(value.activity);
    if (!definition) return fail('activity', 'Unknown activity');
    if (definition.round !== value.round)
      fail('activity', 'That activity belongs to another round');
    const shape = Object.fromEntries(
      definition.fields.map((field) => [field.name, fieldSchema(field)]),
    );
    const result = z.strictObject(shape).safeParse(value.data);
    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: 'custom',
          path: ['data', String(issue.path[0] ?? '')],
          message: issue.message,
        });
      }
    }
    if (value.assistance && !DONE.includes(value.status)) {
      fail('assistance', 'Assistance is recorded only for care that was given');
    }
    if (['DECLINED', 'UNABLE', 'REQUIRES_REVIEW'].includes(value.status) && !value.note) {
      fail('note', 'Say what happened');
    }
  });

export const roundViewQuerySchema = z.strictObject({
  round: z.enum(CARE_ROUND_KEYS).optional(),
  date: z.iso.date('Enter a date').optional(),
});

export const timelineQuerySchema = z.strictObject({
  /** The calendar day. Empty is today in the facility. */
  date: z.iso.date('Enter a date').optional(),
});
export const chartsQuerySchema = z.strictObject({
  /** How many days to chart, ending today. */
  days: z.coerce
    .number()
    .int()
    .refine((value) => [7, 14, 30, 90].includes(value), 'Choose 7, 14, 30 or 90 days')
    .default(14),
});
export type ChartsQuery = z.output<typeof chartsQuerySchema>;

export type TimelineQuery = z.output<typeof timelineQuerySchema>;

export type RoundRecordInput = z.output<typeof roundRecordSchema>;
export type RoundViewQuery = z.output<typeof roundViewQuerySchema>;

/** Which round a clock time falls in, and the day that round began. */
export function roundAt(
  periods: RoundPeriod[],
  date: string,
  clock: string,
  yesterday: string,
): { round: CareRoundKey; date: string } {
  for (const period of periods) {
    const wraps = period.to < period.from;
    if (!wraps && clock >= period.from && clock <= period.to) return { round: period.round, date };
    if (wraps && clock >= period.from) return { round: period.round, date };
    if (wraps && clock <= period.to) return { round: period.round, date: yesterday };
  }
  // Gaps between configured periods belong to the round that comes next.
  const next = [...periods]
    .sort((a, b) => a.from.localeCompare(b.from))
    .find((p) => p.from > clock);
  return { round: (next ?? periods[0]!).round, date };
}
