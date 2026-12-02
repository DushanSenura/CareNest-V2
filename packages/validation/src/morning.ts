/**
 * The Morning Session of the daily report. Each activity is described once here; the API
 * validates with the description and the web app draws the form from it. Breakfast, drinks,
 * bowel observations, measurements and medicines are not repeated here: they are read from the
 * records that already hold them.
 */
import { z } from 'zod';
import type { DailyField } from './daily-reports.js';

export const MORNING_SECTIONS = [
  ['WAKE', 'Wake-up and morning condition'],
  ['HYGIENE', 'Bathing and personal hygiene'],
  ['ORAL', 'Oral and dental care'],
  ['SKIN_EYE', 'Skin and eye care'],
  ['TOILETING', 'Toileting and continence'],
  ['COMMUNICATION', 'Communication and sensory assistance'],
  ['BREAKFAST', 'Breakfast and nutrition'],
  ['MOBILITY', 'Mobility and exercise'],
  ['MEDICATION', 'Medication and treatment'],
  ['ENVIRONMENT', 'Room and environmental safety'],
  ['HEALTH', 'Scheduled health checks'],
  ['HANDOVER', 'Morning handover notes'],
] as const;
export type MorningSectionKey = (typeof MORNING_SECTIONS)[number][0];

export const MORNING_STATES = [
  'PENDING',
  'OVERDUE',
  'COMPLETED',
  'DECLINED',
  'MISSED',
  'NOT_SCHEDULED',
  'NOT_APPLICABLE',
  'REQUIRES_REVIEW',
] as const;
export type MorningState = (typeof MORNING_STATES)[number];

export interface MorningActivity {
  key: string;
  section: MorningSectionKey;
  title: string;
  fields: DailyField[];
  /** The Interim Support Plan section whose instruction belongs beside the activity. */
  support?: string;
  /** May be recorded several times in one morning. */
  repeatable?: boolean;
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
const multi = (name: string, label: string, list: Options, required = false): DailyField => ({
  name,
  label,
  type: 'multi',
  options: list,
  required,
});
const text = (name: string, label: string, max = 500): DailyField => ({
  name,
  label,
  type: 'text',
  max,
});

export const MORNING_ASSISTANCE: Options = [
  ['INDEPENDENT', 'Independent'],
  ['SUPERVISED', 'Supervised'],
  ['SOME', 'Some assistance'],
  ['FULL', 'Full assistance'],
  ['UNABLE', 'Unable to complete'],
  ['DECLINED', 'Declined'],
  ['NOT_APPLICABLE', 'Not applicable'],
];
/** Assistance with which an activity can truthfully be called completed. */
const GIVEN = ['INDEPENDENT', 'SUPERVISED', 'SOME', 'FULL'];

const STATUS = options(
  'COMPLETED',
  'PENDING',
  'DECLINED',
  'MISSED',
  'NOT_SCHEDULED',
  'NOT_APPLICABLE',
  'REQUIRES_REVIEW',
);

type Extra = Partial<Pick<MorningActivity, 'support' | 'repeatable'>>;

/** A care task: what help was given and where the task stands. */
const care = (
  key: string,
  section: MorningSectionKey,
  title: string,
  extra: Extra & { fields?: DailyField[] } = {},
): MorningActivity => ({
  key,
  section,
  title,
  ...extra,
  fields: [
    choice('status', 'Completion status', STATUS, true),
    choice('assistance', 'Assistance provided', MORNING_ASSISTANCE),
    text('service', 'Service provided'),
    ...(extra.fields ?? []),
  ],
});

const observation = (
  key: string,
  section: MorningSectionKey,
  title: string,
  fields: DailyField[],
  extra: Extra = {},
): MorningActivity => ({ key, section, title, fields, ...extra });

const DEVICE: Options = [
  ['AVAILABLE', 'Available and functioning'],
  ['ASSISTED', 'Assistance provided'],
  ['ATTENTION', 'Requires attention'],
  ['UNAVAILABLE', 'Not available'],
  ['DECLINED', 'Declined'],
  ['NOT_APPLICABLE', 'Not applicable'],
  ['NOT_CHECKED', 'Not checked'],
];
const device = (key: string, title: string, fields: DailyField[] = []) =>
  observation(key, 'COMMUNICATION', title, [choice('device', 'Status', DEVICE, true), ...fields], {
    support: 'communication',
  });

const ISSUE: DailyField[] = [
  text('issue', 'Issue found'),
  text('action', 'Immediate action taken'),
  text('department', 'Responsible department', 120),
  text('notified', 'Staff member told', 160),
  text('maintenanceRef', 'Maintenance request reference', 40),
  text('followUpNeeded', 'Follow-up needed'),
];
const safety = (key: string, title: string) =>
  observation(key, 'ENVIRONMENT', title, [
    choice(
      'safety',
      'Safety status',
      options('SATISFACTORY', 'REQUIRES_ATTENTION', 'UNSAFE', 'NOT_CHECKED', 'NOT_APPLICABLE'),
      true,
    ),
    ...ISSUE,
  ]);
const housekeeping = (key: string, title: string) =>
  observation(key, 'ENVIRONMENT', title, [
    choice(
      'housekeeping',
      'Housekeeping status',
      options('COMPLETED', 'PENDING', 'NOT_REQUIRED', 'NOT_SCHEDULED', 'REQUIRES_ATTENTION'),
      true,
    ),
    ...ISSUE,
  ]);

const EXERCISE: DailyField[] = [
  text('activityName', 'Exercise', 160),
  { name: 'startedAt', label: 'Start time', type: 'time' },
  { name: 'minutes', label: 'Duration (minutes)', type: 'number', min: 0, max: 240 },
  choice(
    'participation',
    'Participation',
    options('COMPLETED', 'PARTIALLY_COMPLETED', 'DECLINED', 'NOT_SCHEDULED', 'UNABLE'),
  ),
];
const AIDS = multi('aids', 'Mobility aids used', [
  ['STICK', 'Walking stick'],
  ['FRAME', 'Walking frame'],
  ['WHEELCHAIR', 'Wheelchair'],
  ['OTHER', 'Other approved equipment'],
  ['NONE', 'Not required'],
]);

export const MORNING_ACTIVITIES: readonly MorningActivity[] = [
  observation('WAKE_UP', 'WAKE', 'Waking and getting up', [
    { name: 'wakeTime', label: 'Wake-up time', type: 'time', required: true },
    choice(
      'sleepQuality',
      'Previous night’s sleep',
      options('VERY_GOOD', 'GOOD', 'FAIR', 'POOR', 'VERY_POOR', 'UNKNOWN'),
      true,
    ),
    choice('difficultyWaking', 'Difficulty waking', options('YES', 'NO', 'NOT_ASSESSED'), true),
    choice(
      'outOfBed',
      'Getting out of bed',
      [
        ['INDEPENDENT', 'Independent'],
        ['SOME', 'Some assistance'],
        ['FULL', 'Full assistance'],
        ['UNABLE', 'Unable to get out of bed'],
        ['DECLINED', 'Declined'],
        ['NOT_APPLICABLE', 'Not applicable'],
      ],
      true,
    ),
    choice(
      'comfort',
      'Morning comfort',
      [
        ['COMFORTABLE', 'Comfortable'],
        ['DISCOMFORT', 'Discomfort reported'],
        ['DISTRESS', 'Distress observed'],
        ['NOT_ASSESSED', 'Not assessed'],
        ['REQUIRES_REVIEW', 'Requires clinical review'],
      ],
      true,
    ),
    text('overnightConcerns', 'Concerns about the night'),
  ]),

  care('BATHING', 'HYGIENE', 'Bathing or showering', { support: 'showering' }),
  care('FACE_WASH', 'HYGIENE', 'Face washing', { support: 'showering' }),
  care('HAND_WASH', 'HYGIENE', 'Hand washing', { support: 'showering' }),
  care('HAIR_WASH', 'HYGIENE', 'Hair washing', { support: 'showering' }),
  care('GROOMING', 'HYGIENE', 'Hair grooming', { support: 'showering' }),
  care('SHAVING', 'HYGIENE', 'Shaving', { support: 'showering' }),
  care('NAIL_CARE', 'HYGIENE', 'Nail care', { support: 'showering' }),
  care('CLOTHING', 'HYGIENE', 'Clothing change', { support: 'showering' }),
  care('CLEAN_CLOTHING', 'HYGIENE', 'Clean clothing provided', { support: 'showering' }),
  care('APPEARANCE', 'HYGIENE', 'Personal appearance and comfort', { support: 'showering' }),

  care('TEETH', 'ORAL', 'Natural teeth cleaning', { support: 'oral' }),
  care('DENTURE_CLEAN', 'ORAL', 'Denture cleaning', { support: 'oral' }),
  care('DENTURE_FIT', 'ORAL', 'Dentures fitted', { support: 'oral' }),
  care('MOUTH_RINSE', 'ORAL', 'Mouth rinsing', { support: 'oral' }),
  observation(
    'ORAL_CHECK',
    'ORAL',
    'Mouth observations',
    [
      multi(
        'mouth',
        'Observed',
        [
          ['NO_CONCERN', 'No new concern observed'],
          ['DISCOMFORT', 'Mouth discomfort'],
          ['BLEEDING', 'Bleeding'],
          ['DRY_MOUTH', 'Dry mouth'],
          ['DENTURE_DISCOMFORT', 'Denture discomfort'],
          ['SORES', 'Mouth sores'],
          ['DIFFICULTY_EATING', 'Difficulty eating'],
          ['OTHER', 'Other concern'],
        ],
        true,
      ),
      text('description', 'Description'),
    ],
    { support: 'oral' },
  ),

  observation(
    'SKIN_INSPECTION',
    'SKIN_EYE',
    'Skin inspection',
    [
      multi(
        'skin',
        'Observed',
        [
          ['NO_CONCERN', 'No new concern observed'],
          ['DRY', 'Dry skin'],
          ['REDNESS', 'Redness or discolouration'],
          ['BRUISING', 'Bruising'],
          ['SKIN_TEAR', 'Skin tear'],
          ['SWELLING', 'Swelling'],
          ['WOUND_CONCERN', 'Existing wound concern'],
          ['OTHER', 'Other observation'],
          ['NOT_ASSESSED', 'Not assessed'],
        ],
        true,
      ),
      text('location', 'Where on the body', 160),
      text('description', 'Description'),
      text('action', 'Action taken'),
      text('notified', 'Staff member told', 160),
      { name: 'clinicalReview', label: 'Needs clinical review', type: 'yesno' },
    ],
    { support: 'skin-eye' },
  ),
  care('SKIN_CLEANING', 'SKIN_EYE', 'Skin cleaning', { support: 'skin-eye' }),
  care('MOISTURISER', 'SKIN_EYE', 'Moisturiser application', { support: 'skin-eye' }),
  care('PRESSURE_RELIEF', 'SKIN_EYE', 'Pressure relief', { support: 'skin-eye' }),
  care('EYE_CARE', 'SKIN_EYE', 'Eye cleaning and eye care', {
    support: 'skin-eye',
    fields: [{ name: 'discomfort', label: 'Eye discomfort observed', type: 'yesno' }],
  }),

  care('TOILETING', 'TOILETING', 'Morning toileting', {
    support: 'toileting',
    repeatable: true,
  }),
  observation(
    'PAD_CHECK',
    'TOILETING',
    'Continence product',
    [
      choice(
        'product',
        'Status',
        [
          ['CHANGED', 'Changed'],
          ['NOT_REQUIRED', 'Checked, change not required'],
          ['DECLINED', 'Declined'],
          ['NOT_APPLICABLE', 'Not applicable'],
          ['ATTENTION', 'Requires attention'],
        ],
        true,
      ),
    ],
    { support: 'toileting', repeatable: true },
  ),
  care('PERSONAL_CLEANING', 'TOILETING', 'Personal cleaning', { support: 'toileting' }),
  care('CONTINENCE_CARE', 'TOILETING', 'Continence care', { support: 'toileting' }),
  care('CATHETER_CARE', 'TOILETING', 'Catheter care', { support: 'toileting' }),
  care('STOMA_CARE', 'TOILETING', 'Stoma care', { support: 'toileting' }),

  device('GLASSES', 'Glasses cleaned and provided', [
    { name: 'cleaned', label: 'Cleaned', type: 'yesno' },
  ]),
  device('HEARING_AID', 'Hearing aid', [{ name: 'fitted', label: 'Fitted', type: 'yesno' }]),
  device('COMMUNICATION_AID', 'Communication aids'),
  device('TRANSLATION', 'Translation assistance'),
  observation(
    'COMMUNICATION',
    'COMMUNICATION',
    'Communication',
    [
      multi(
        'communication',
        'Observed',
        [
          ['EFFECTIVE', 'Communicates effectively'],
          ['TIME', 'Requires additional time'],
          ['ASSISTANCE', 'Requires communication assistance'],
          ['TRANSLATION', 'Requires translation'],
          ['AIDS', 'Uses communication aids'],
          ['CHANGE', 'Change from usual communication'],
        ],
        true,
      ),
      text('support', 'Support given'),
    ],
    { support: 'communication' },
  ),

  care('BED_CHAIR', 'MOBILITY', 'Bed-to-chair transfer', {
    support: 'transfers',
    repeatable: true,
    fields: [AIDS],
  }),
  care('CHAIR_WHEELCHAIR', 'MOBILITY', 'Chair-to-wheelchair transfer', {
    support: 'transfers',
    repeatable: true,
    fields: [AIDS],
  }),
  care('WALKING', 'MOBILITY', 'Walking assistance', {
    support: 'ambulation',
    repeatable: true,
    fields: [AIDS],
  }),
  care('AID_PREPARATION', 'MOBILITY', 'Mobility aid preparation', {
    support: 'mobility-aids',
    fields: [AIDS],
  }),
  care('EXERCISE', 'MOBILITY', 'Morning exercise', {
    support: 'ambulation',
    repeatable: true,
    fields: EXERCISE,
  }),
  care('REPOSITIONING', 'MOBILITY', 'Prescribed repositioning', {
    support: 'transfers',
    repeatable: true,
  }),
  care('OTHER_MOBILITY', 'MOBILITY', 'Other mobility assistance', {
    support: 'transfers',
    repeatable: true,
    fields: [AIDS],
  }),

  housekeeping('BED_MADE', 'Bed made'),
  housekeeping('LINEN', 'Bed linen changed'),
  housekeeping('ROOM_CLEAN', 'Room cleanliness'),
  housekeeping('BATHROOM_CLEAN', 'Bathroom cleanliness'),
  safety('VENTILATION', 'Room ventilation'),
  safety('TEMPERATURE_COMFORT', 'Comfort with room temperature'),
  safety('CALL_BELL_REACH', 'Call bell within reach'),
  safety('CALL_BELL_WORKS', 'Call bell working'),
  safety('PATHWAYS', 'Walking pathways clear'),
  safety('FLOOR', 'Floor free of hazards'),
  safety('BELONGINGS', 'Personal belongings accessible'),
  safety('EQUIPMENT_READY', 'Mobility equipment ready'),
  safety('SAFETY_EQUIPMENT', 'Safety equipment available'),

  observation(
    'HANDOVER',
    'HANDOVER',
    'Morning handover',
    [
      { ...text('summary', 'General morning summary', 1000), required: true },
      text('outstanding', 'Outstanding care'),
      text('declined', 'Declined care'),
      text('concerns', 'Resident concerns'),
      text('changes', 'Changes from usual condition'),
      text('nutrition', 'Nutrition and hydration concerns'),
      text('medication', 'Medication concerns'),
      text('clinical', 'Clinical observations needing attention'),
      text('environment', 'Equipment or room concerns'),
      text('actions', 'Actions already taken'),
      text('notified', 'Staff told', 300),
      text('followUpNeeded', 'Follow-up needed'),
      text('afternoon', 'Instructions for afternoon staff', 1000),
    ],
    { repeatable: true },
  ),
];

export const morningActivity = (key: unknown) =>
  MORNING_ACTIVITIES.find((item) => item.key === key);

/** Measurements a morning check can ask for. Values are recorded under Vital signs. */
export const HEALTH_MEASURES = [
  ['bloodPressure', 'Blood pressure', 'mmHg'],
  ['heartRate', 'Heart rate', '/min'],
  ['temperature', 'Body temperature', '°C'],
  ['respiratoryRate', 'Respiratory rate', '/min'],
  ['oxygenSaturation', 'Oxygen saturation', '%'],
  ['bloodGlucose', 'Fasting blood glucose', 'mmol/L'],
  ['weight', 'Body weight', 'kg'],
  ['pain', 'Pain assessment', '/10'],
  ['mood', 'Mood and wellbeing', ''],
] as const;
export type HealthMeasure = (typeof HEALTH_MEASURES)[number][0];

/** How far from its scheduled time a measurement still answers a check. */
export const HEALTH_WINDOW_MINUTES = 60;

/** What a schedule can be set for: a morning activity or a health check. */
export const MORNING_SCHEDULE_ITEMS: [key: string, label: string][] = [
  ...MORNING_ACTIVITIES.map((item): [string, string] => [item.key, item.title]),
  ...HEALTH_MEASURES.map(([key, label]): [string, string] => [`health:${key}`, label]),
];

const clock = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');

export const morningScheduleSchema = z.strictObject({
  itemKey: z.enum(
    MORNING_SCHEDULE_ITEMS.map(([key]) => key) as [string, ...string[]],
    'Choose one',
  ),
  /** Whether the setting is this resident's own, or the facility's default. */
  scope: z.enum(['RESIDENT', 'FACILITY']),
  /** False removes the activity from the form. */
  enabled: z.boolean(),
  required: z.boolean(),
  time: clock,
  weekdays: z.array(z.number().int().min(1).max(7)).min(1, 'Choose the days').max(7),
  reason: z.string().trim().min(1, 'Required').max(500),
});
export type MorningScheduleInput = z.output<typeof morningScheduleSchema>;

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use year and month');

/** Rules that tie an activity's answers together. Returns field and message pairs. */
export function morningProblems(data: Record<string, unknown>): [field: string, message: string][] {
  const activity = morningActivity(data.activity);
  if (!activity) return [['activity', 'Unknown activity']];
  const problems: [string, string][] = [];
  const has = (name: string) => activity.fields.some((field) => field.name === name);
  if (has('status') && has('assistance') && data.status === 'COMPLETED') {
    if (!GIVEN.includes(String(data.assistance))) {
      problems.push(['assistance', 'Say what help was given for completed care']);
    }
    if (activity.key === 'EXERCISE' && (!data.activityName || !data.minutes)) {
      problems.push([
        data.activityName ? 'minutes' : 'activityName',
        'Give the exercise and how long it lasted',
      ]);
    }
  }
  if (data.safety === 'UNSAFE' || data.safety === 'REQUIRES_ATTENTION') {
    if (!data.issue) problems.push(['issue', 'Describe the issue']);
  }
  const skin = (data.skin as string[] | undefined) ?? [];
  if (skin.some((item) => item !== 'NO_CONCERN' && item !== 'NOT_ASSESSED')) {
    if (!data.location) problems.push(['location', 'Say where on the body']);
    if (!data.description) problems.push(['description', 'Describe what you saw']);
  }
  if (skin.length > 1 && skin.some((i) => i === 'NO_CONCERN' || i === 'NOT_ASSESSED')) {
    problems.push(['skin', 'Choose concerns, or one of “no concern” and “not assessed”']);
  }
  const mouth = (data.mouth as string[] | undefined) ?? [];
  if (mouth.length > 1 && mouth.includes('NO_CONCERN')) {
    problems.push(['mouth', 'Choose concerns, or “no concern”, not both']);
  }
  return problems;
}

/** Where one recorded activity stands. */
export function morningStateOf(data: Record<string, unknown>): MorningState {
  if (data.clinicalReview === true || data.comfort === 'REQUIRES_REVIEW') return 'REQUIRES_REVIEW';
  const status = data.status as MorningState | undefined;
  if (status) return status;
  switch (data.safety ?? data.housekeeping ?? data.device ?? data.product) {
    case 'REQUIRES_ATTENTION':
    case 'ATTENTION':
    case 'UNSAFE':
    case 'UNAVAILABLE':
      return 'REQUIRES_REVIEW';
    case 'NOT_CHECKED':
    case 'PENDING':
      return 'PENDING';
    case 'DECLINED':
      return 'DECLINED';
    case 'NOT_APPLICABLE':
    case 'NOT_REQUIRED':
      return 'NOT_APPLICABLE';
    case 'NOT_SCHEDULED':
      return 'NOT_SCHEDULED';
  }
  const skin = data.skin as string[] | undefined;
  if (skin?.includes('NOT_ASSESSED')) return 'PENDING';
  return 'COMPLETED';
}
