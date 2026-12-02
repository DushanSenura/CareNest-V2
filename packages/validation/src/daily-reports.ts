/**
 * The Daily Resident Report. Each category's fields are described once here; the API validates
 * with the description and the web app draws its forms from it.
 */
import { z } from 'zod';
import { morningActivity, morningProblems } from './morning.js';
import { paginationQuerySchema } from './pagination.js';

export const DAILY_CATEGORIES = [
  'BASIC',
  'MORNING',
  'VITALS',
  'PERSONAL_CARE',
  'NUTRITION',
  'HYDRATION',
  'ELIMINATION',
  'MEDICATION',
  'MOBILITY',
  'SKIN',
  'WELLBEING',
  'SLEEP',
  'SYMPTOMS',
  'SAFETY',
  'HANDOVER',
] as const;
export type DailyCategoryKey = (typeof DAILY_CATEGORIES)[number];
export const DAILY_SHIFTS = ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT'] as const;
export type DailyShiftKey = (typeof DAILY_SHIFTS)[number];
export const DAILY_MARKS = ['DECLINED', 'NOT_APPLICABLE', 'REQUIRES_REVIEW'] as const;

/** Which kind of contributor may add to a category. */
export type Contributor = 'care' | 'nursing' | 'medical';

export interface DailyField {
  name: string;
  label: string;
  type: 'choice' | 'multi' | 'number' | 'text' | 'time' | 'yesno';
  options?: [value: string, label: string][];
  required?: boolean;
  min?: number;
  max?: number;
  hint?: string;
  /** Only nursing and medical contributors may fill this in. */
  professional?: boolean;
}

export interface DailyCategoryInfo {
  key: DailyCategoryKey;
  title: string;
  contributors: Contributor[];
  /** Shown only to contributors and to readers of clinical detail. */
  clinical: boolean;
  fields: DailyField[];
  guidance?: string;
}

const sentence = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
const options = (...values: string[]): [string, string][] =>
  values.map((value) => [value, sentence(value)]);

const ALL: Contributor[] = ['care', 'nursing', 'medical'];
const CARE: Contributor[] = ['care', 'nursing'];
const assistance = options(
  'INDEPENDENT',
  'SUPERVISED',
  'PARTIAL',
  'FULL',
  'DECLINED',
  'UNABLE',
  'NOT_APPLICABLE',
);
const moods = options(
  'HAPPY',
  'CONTENT',
  'NEUTRAL',
  'ANXIOUS',
  'SAD',
  'AGITATED',
  'WITHDRAWN',
  'UNABLE_TO_ASSESS',
);

/** Personal care is saved as an ordinary daily care record, under these headings. */
export const PERSONAL_CARE_ACTIVITIES = [
  { value: 'BATHING', label: 'Bathing or showering', care: 'BATHING_GROOMING' },
  { value: 'FACE_HANDS', label: 'Face and hand washing', care: 'HYGIENE' },
  { value: 'ORAL', label: 'Oral and dental hygiene', care: 'HYGIENE' },
  { value: 'DENTURES', label: 'Denture cleaning', care: 'HYGIENE' },
  { value: 'HAIR', label: 'Hair grooming', care: 'BATHING_GROOMING' },
  { value: 'CLOTHING', label: 'Clothing change', care: 'BATHING_GROOMING' },
  { value: 'TOILETING', label: 'Toileting assistance', care: 'TOILETING' },
  { value: 'CONTINENCE', label: 'Continence care', care: 'TOILETING' },
  { value: 'SKIN_CARE', label: 'Skin moisturising', care: 'HYGIENE' },
  { value: 'COMFORT', label: 'Appearance and comfort', care: 'HYGIENE' },
  { value: 'NIGHTWEAR', label: 'Nightwear preparation', care: 'BATHING_GROOMING' },
  { value: 'BEDTIME', label: 'Bedtime preparation', care: 'HYGIENE' },
] as const;

const choices = (...pairs: [string, string][]) => pairs;
const meals = choices(
  ['ALL', 'All'],
  ['MOST', 'Most'],
  ['HALF', 'Half'],
  ['LITTLE', 'A little'],
  ['NONE', 'None'],
);
const help = choices(
  ['INDEPENDENT', 'Independent'],
  ['SOME', 'Some assistance'],
  ['FULL', 'Full assistance'],
);

export const DAILY_CATEGORY_INFO: readonly DailyCategoryInfo[] = [
  {
    // The one-page report filled in on Daily care.
    key: 'BASIC',
    title: 'Basic daily report',
    contributors: ALL,
    clinical: false,
    fields: [
      {
        name: 'wellbeing',
        label: 'General wellbeing',
        type: 'choice',
        options: choices(
          ['WELL', 'Well'],
          ['OKAY', 'Okay'],
          ['UNWELL', 'Unwell'],
          ['NOT_OBSERVED', 'Not observed'],
        ),
      },
      {
        name: 'washing',
        label: 'Showering and dressing',
        type: 'choice',
        options: [...help, ['DECLINED', 'Declined']],
      },
      { name: 'breakfast', label: 'Breakfast eaten', type: 'choice', options: meals },
      { name: 'lunch', label: 'Lunch eaten', type: 'choice', options: meals },
      { name: 'dinner', label: 'Dinner eaten', type: 'choice', options: meals },
      { name: 'fluidMl', label: 'Fluids taken (ml)', type: 'number', min: 0, max: 6000 },
      { name: 'toileting', label: 'Toileting', type: 'choice', options: help },
      {
        name: 'bowel',
        label: 'Bowels',
        type: 'choice',
        options: choices(
          ['OPENED', 'Opened'],
          ['NOT_OPENED', 'Not opened'],
          ['NOT_OBSERVED', 'Not observed'],
        ),
      },
      {
        name: 'mobility',
        label: 'Mobility',
        type: 'choice',
        options: [...help, ['IN_BED', 'Stayed in bed']],
      },
      {
        name: 'sleep',
        label: 'Last night’s sleep',
        type: 'choice',
        options: choices(
          ['GOOD', 'Good'],
          ['BROKEN', 'Broken'],
          ['POOR', 'Poor'],
          ['NOT_OBSERVED', 'Not observed'],
        ),
      },
      {
        name: 'behaviour',
        label: 'Behaviour and mood',
        type: 'choice',
        options: choices(
          ['SETTLED', 'Settled'],
          ['UNSETTLED', 'Unsettled'],
          ['DISTRESSED', 'Distressed'],
          ['NOT_OBSERVED', 'Not observed'],
        ),
      },
    ],
  },
  {
    // Filled in on Daily care. Its fields depend on the activity: see `fieldsOf`.
    key: 'MORNING',
    title: 'Morning session',
    contributors: ALL,
    clinical: false,
    fields: [],
  },
  {
    key: 'VITALS',
    title: 'Vital signs and physical health',
    contributors: ['nursing', 'medical'],
    clinical: true,
    guidance: 'Record measurements under Vital signs; add how and in what state they were taken.',
    fields: [
      {
        name: 'consciousness',
        label: 'Level of consciousness',
        type: 'choice',
        options: options('ALERT', 'RESPONDS_TO_VOICE', 'RESPONDS_TO_PAIN', 'UNRESPONSIVE'),
        required: true,
      },
      {
        name: 'position',
        label: 'Position',
        type: 'choice',
        options: options('LYING', 'SITTING', 'STANDING'),
      },
      { name: 'method', label: 'Method or device', type: 'text', max: 120 },
      { name: 'swellingLocation', label: 'Swelling: where', type: 'text', max: 120 },
      {
        name: 'swellingSeverity',
        label: 'Swelling: how much',
        type: 'choice',
        options: options('NONE', 'MILD', 'MODERATE', 'SEVERE'),
      },
    ],
  },
  {
    key: 'PERSONAL_CARE',
    title: 'Personal care and hygiene',
    contributors: CARE,
    clinical: false,
    fields: [
      {
        name: 'activity',
        label: 'Activity',
        type: 'choice',
        options: PERSONAL_CARE_ACTIVITIES.map((a) => [a.value, a.label]),
        required: true,
      },
      {
        name: 'assistance',
        label: 'Assistance',
        type: 'choice',
        options: assistance,
        required: true,
      },
    ],
  },
  {
    key: 'NUTRITION',
    title: 'Nutrition and meals',
    contributors: CARE,
    clinical: false,
    fields: [
      {
        name: 'meal',
        label: 'Meal',
        type: 'choice',
        options: options(
          'BREAKFAST',
          'MORNING_SNACK',
          'LUNCH',
          'AFTERNOON_SNACK',
          'DINNER',
          'EVENING_SNACK',
          'NIGHT_SNACK',
          'ADDITIONAL',
        ),
        required: true,
      },
      { name: 'food', label: 'Food served', type: 'text', max: 200 },
      {
        name: 'intake',
        label: 'Amount eaten',
        type: 'choice',
        options: [
          ['100', 'Entire meal (100%)'],
          ['75', 'Most of it (75%)'],
          ['50', 'Half (50%)'],
          ['25', 'Small portion (25%)'],
          ['0', 'Nothing (0%)'],
          ['REFUSED', 'Meal refused'],
        ],
        required: true,
      },
      {
        name: 'appetite',
        label: 'Appetite',
        type: 'choice',
        options: options('NORMAL', 'REDUCED', 'INCREASED', 'ABSENT', 'NOT_ASSESSED'),
      },
      {
        name: 'assistance',
        label: 'Feeding assistance',
        type: 'choice',
        options: options('INDEPENDENT', 'PARTIAL', 'FULL'),
      },
      { name: 'dietFollowed', label: 'Dietary requirements met', type: 'yesno' },
      { name: 'swallowingDifficulty', label: 'Difficulty swallowing', type: 'yesno' },
      { name: 'coughingOrChoking', label: 'Coughing or choking', type: 'yesno' },
      { name: 'supplement', label: 'Supplement', type: 'text', max: 120 },
      {
        name: 'mealSize',
        label: 'Meal size',
        type: 'choice',
        options: options('SMALL', 'MEDIUM', 'LARGE'),
      },
      {
        name: 'mealHelp',
        label: 'Help at the meal',
        type: 'multi',
        options: [
          ['INDEPENDENT', 'Independent'],
          ['PROMPTED', 'Prompted to eat'],
          ['TO_DINING_ROOM', 'Assisted to dining room'],
          ['POSITIONED', 'Positioned at table'],
          ['FOOD_CUT', 'Food cut into smaller pieces'],
          ['SUPERVISED', 'Supervised'],
          ['SOME_FEEDING', 'Some feeding assistance'],
          ['FULL_FEEDING', 'Full feeding assistance'],
          ['TO_ROOM', 'Meal delivered to room'],
          ['DECLINED', 'Declined assistance'],
        ],
      },
      {
        name: 'location',
        label: 'Where eaten',
        type: 'choice',
        options: [
          ['DINING_ROOM', 'Dining room'],
          ['ROOM', 'Resident’s room'],
          ['COMMON_AREA', 'Common area'],
          ['OTHER', 'Other'],
        ],
      },
      {
        name: 'equipment',
        label: 'Eating equipment',
        type: 'multi',
        options: [
          ['PLATE_GUARD', 'Plate guard'],
          ['TWO_HANDLED_MUG', 'Double-handled mug'],
          ['SPOUTED_LID', 'Spouted lid'],
          ['NON_SLIP_MAT', 'Non-slip mat'],
          ['ADAPTED_SPOON', 'Adapted spoons'],
          ['OTHER', 'Other approved equipment'],
          ['NONE', 'None required'],
        ],
      },
      {
        name: 'dietCheck',
        label: 'Dietary requirements followed',
        type: 'choice',
        options: [
          ['YES', 'Yes'],
          ['CONCERN', 'Concern identified'],
          ['NOT_ASSESSED', 'Not assessed'],
        ],
      },
      { name: 'refusalReason', label: 'Why the meal was refused', type: 'text', max: 300 },
    ],
  },
  {
    key: 'HYDRATION',
    title: 'Hydration',
    contributors: CARE,
    clinical: false,
    fields: [
      {
        name: 'fluid',
        label: 'Drink',
        type: 'choice',
        options: options('WATER', 'TEA', 'COFFEE', 'JUICE', 'MILK', 'SOUP', 'SUPPLEMENT', 'OTHER'),
        required: true,
      },
      {
        name: 'consumedMl',
        label: 'Amount taken (ml)',
        type: 'number',
        required: true,
        min: 0,
        max: 3000,
      },
      { name: 'offeredMl', label: 'Amount offered (ml)', type: 'number', min: 0, max: 3000 },
      {
        name: 'assistance',
        label: 'Assistance',
        type: 'choice',
        options: options('INDEPENDENT', 'PARTIAL', 'FULL'),
      },
      { name: 'refused', label: 'Refused', type: 'yesno' },
      {
        name: 'signs',
        label: 'Signs noticed',
        type: 'multi',
        options: options('THIRST', 'DRY_MOUTH', 'LOW_URINE_OUTPUT', 'VOMITING', 'DIARRHOEA'),
      },
    ],
  },
  {
    key: 'ELIMINATION',
    title: 'Toileting and elimination',
    contributors: CARE,
    clinical: true,
    guidance: 'Describe what was seen. Compare with what is usual for this person.',
    fields: [
      {
        name: 'kind',
        label: 'Kind',
        type: 'choice',
        options: options('URINE', 'BOWEL', 'BOTH'),
        required: true,
      },
      {
        name: 'bowelStatus',
        label: 'Bowel chart',
        type: 'choice',
        options: [
          ['BO', 'BO · bowels opened'],
          ['BNO', 'BNO · not opened in the period watched'],
          ['NOT_OBSERVED', 'Not observed'],
          ['UNKNOWN', 'Unknown'],
        ],
      },
      {
        name: 'urineColour',
        label: 'Urine colour',
        type: 'choice',
        options: options('PALE', 'YELLOW', 'AMBER', 'DARK', 'RED_OR_PINK', 'OTHER'),
      },
      {
        name: 'urineClarity',
        label: 'Urine clarity',
        type: 'choice',
        options: options('CLEAR', 'CLOUDY', 'SEDIMENT'),
      },
      { name: 'urineMl', label: 'Urine output (ml)', type: 'number', min: 0, max: 5000 },
      {
        name: 'bristol',
        label: 'Bristol stool type',
        type: 'choice',
        options: [
          ['1', '1 · Separate hard lumps'],
          ['2', '2 · Lumpy sausage'],
          ['3', '3 · Sausage with cracks'],
          ['4', '4 · Smooth and soft'],
          ['5', '5 · Soft blobs'],
          ['6', '6 · Mushy'],
          ['7', '7 · Watery'],
        ],
      },
      {
        name: 'incontinence',
        label: 'Incontinence',
        type: 'multi',
        options: options('URINARY', 'BOWEL'),
      },
      {
        name: 'assistance',
        label: 'Assistance',
        type: 'choice',
        options: assistance,
      },
      { name: 'catheterCare', label: 'Catheter care given', type: 'yesno' },
      { name: 'stomaCare', label: 'Stoma care given', type: 'yesno' },
      { name: 'symptoms', label: 'Associated symptoms', type: 'text', max: 300 },
    ],
  },
  {
    key: 'MEDICATION',
    title: 'Medication observations',
    contributors: ALL,
    clinical: true,
    guidance:
      'Doses are recorded only in the medication record. Add what you noticed; this changes no prescription or administration.',
    fields: [
      {
        name: 'kind',
        label: 'Observation',
        type: 'choice',
        options: options('SIDE_EFFECT', 'RESPONSE', 'AS_NEEDED_EFFECT', 'CONCERN'),
        required: true,
      },
      { name: 'medicine', label: 'Medicine concerned', type: 'text', max: 160 },
      { name: 'description', label: 'What you saw', type: 'text', required: true, max: 500 },
    ],
  },
  {
    key: 'MOBILITY',
    title: 'Mobility and exercise',
    contributors: ALL,
    clinical: false,
    guidance: 'A fall or near fall must also be reported as an incident.',
    fields: [
      {
        name: 'activity',
        label: 'Activity',
        type: 'choice',
        options: options(
          'WALKING',
          'BED_CHAIR_TRANSFER',
          'WHEELCHAIR_TRANSFER',
          'EXERCISE',
          'REPOSITIONING',
          'GENERAL',
        ),
        required: true,
      },
      {
        name: 'ability',
        label: 'Ability',
        type: 'choice',
        options: options(
          'INDEPENDENT',
          'SUPERVISED',
          'ASSISTED',
          'FULLY_DEPENDENT',
          'UNABLE',
          'NOT_ASSESSED',
        ),
        required: true,
      },
      {
        name: 'aid',
        label: 'Mobility aid',
        type: 'choice',
        options: options('NONE', 'WALKING_STICK', 'WALKING_FRAME', 'WHEELCHAIR', 'OTHER'),
      },
      { name: 'minutes', label: 'Minutes', type: 'number', min: 0, max: 600 },
      {
        name: 'position',
        label: 'Position after repositioning',
        type: 'choice',
        options: options('LEFT_SIDE', 'RIGHT_SIDE', 'BACK', 'SITTING', 'OTHER'),
      },
      {
        name: 'concerns',
        label: 'Concerns',
        type: 'multi',
        options: options('FALL', 'NEAR_FALL', 'WEAKNESS', 'BALANCE', 'CHANGE_FROM_USUAL'),
      },
    ],
  },
  {
    key: 'SKIN',
    title: 'Skin and wounds',
    contributors: ALL,
    clinical: true,
    guidance: 'Wound classification and treatment are decided by a nurse or doctor.',
    fields: [
      {
        name: 'findings',
        label: 'Seen',
        type: 'multi',
        required: true,
        options: options(
          'INTACT',
          'DRY',
          'BRUISE',
          'REDNESS_OR_DISCOLOURATION',
          'SKIN_TEAR',
          'PRESSURE_INJURY',
          'WOUND',
          'SWELLING',
          'POSSIBLE_INFECTION',
        ),
      },
      {
        name: 'location',
        label: 'Body location',
        type: 'choice',
        required: true,
        options: options(
          'WHOLE_BODY',
          'HEAD',
          'NECK',
          'SHOULDER',
          'ARM',
          'ELBOW',
          'HAND',
          'CHEST',
          'ABDOMEN',
          'UPPER_BACK',
          'LOWER_BACK',
          'SACRUM',
          'BUTTOCK',
          'HIP',
          'THIGH',
          'KNEE',
          'LOWER_LEG',
          'ANKLE',
          'HEEL',
          'FOOT',
        ),
      },
      {
        name: 'side',
        label: 'Side',
        type: 'choice',
        options: options('LEFT', 'RIGHT', 'BOTH', 'MIDDLE'),
      },
      {
        name: 'change',
        label: 'Compared with before',
        type: 'choice',
        options: options('NEW', 'IMPROVING', 'UNCHANGED', 'WORSE'),
      },
      { name: 'description', label: 'Description', type: 'text', required: true, max: 500 },
      { name: 'dressingChanged', label: 'Dressing changed', type: 'yesno' },
      { name: 'pressureRelief', label: 'Pressure relief in place', type: 'yesno' },
      {
        name: 'classification',
        label: 'Wound classification',
        type: 'text',
        max: 160,
        professional: true,
      },
    ],
  },
  {
    key: 'WELLBEING',
    title: 'Mental and emotional wellbeing',
    contributors: ALL,
    clinical: true,
    guidance: 'Sudden confusion or a sudden change in behaviour needs prompt escalation.',
    fields: [
      {
        name: 'reportedMood',
        label: 'Mood the resident describes',
        type: 'choice',
        options: moods,
      },
      { name: 'observedMood', label: 'Mood staff observe', type: 'choice', options: moods },
      {
        name: 'orientation',
        label: 'Orientation',
        type: 'choice',
        options: options('ORIENTED', 'PARTLY_ORIENTED', 'DISORIENTED', 'NOT_ASSESSED'),
      },
      {
        name: 'noticed',
        label: 'Noticed',
        type: 'multi',
        options: options(
          'CONFUSION',
          'MEMORY_CHANGE',
          'ANXIETY',
          'AGITATION',
          'LONELINESS',
          'WITHDRAWAL',
          'COMMUNICATION_CHANGE',
          'BEHAVIOUR_CHANGE',
        ),
      },
      {
        name: 'engagement',
        label: 'Social engagement',
        type: 'choice',
        options: options('ACTIVE', 'SOME', 'NONE'),
      },
      { name: 'support', label: 'Support given', type: 'text', max: 500 },
      { name: 'suddenChange', label: 'Sudden change from usual', type: 'yesno' },
    ],
  },
  {
    key: 'SLEEP',
    title: 'Sleep and rest',
    contributors: CARE,
    clinical: false,
    guidance:
      'Record a sleep on the day it ends; one that began the evening before counts only here. Do not wake someone to complete this.',
    fields: [
      {
        name: 'kind',
        label: 'Kind',
        type: 'choice',
        options: options('NIGHT_SLEEP', 'DAYTIME_NAP'),
        required: true,
      },
      { name: 'from', label: 'Fell asleep', type: 'time', required: true },
      { name: 'to', label: 'Woke', type: 'time', required: true },
      {
        name: 'quality',
        label: 'Quality',
        type: 'choice',
        options: options('VERY_GOOD', 'GOOD', 'FAIR', 'POOR', 'VERY_POOR', 'UNKNOWN'),
      },
      { name: 'awakenings', label: 'Times awake', type: 'number', min: 0, max: 50 },
      { name: 'reason', label: 'Why awake', type: 'text', max: 300 },
      {
        name: 'concerns',
        label: 'Concerns',
        type: 'multi',
        options: options(
          'RESTLESSNESS',
          'NIGHT_TOILETING',
          'BREATHING_CONCERN',
          'UNUSUAL_SLEEPINESS',
        ),
      },
    ],
  },
  {
    key: 'SYMPTOMS',
    title: 'Symptoms and observations',
    contributors: ALL,
    clinical: true,
    guidance:
      'Urgent findings: act and escalate now, following the emergency plan. This report is not an emergency system.',
    fields: [
      {
        name: 'noneReported',
        label: 'No symptoms reported (choose only after asking and looking)',
        type: 'yesno',
      },
      {
        name: 'symptoms',
        label: 'Symptoms',
        type: 'multi',
        options: options(
          'FEVER',
          'PAIN',
          'COUGH',
          'SHORTNESS_OF_BREATH',
          'CHEST_PAIN',
          'HEADACHE',
          'DIZZINESS',
          'NAUSEA',
          'VOMITING',
          'DIARRHOEA',
          'CONSTIPATION',
          'ABDOMINAL_PAIN',
          'FATIGUE',
          'REDUCED_APPETITE',
          'UNUSUAL_WEAKNESS',
          'NEW_CONFUSION',
          'SWELLING',
          'DIFFICULTY_SWALLOWING',
          'URINARY_DISCOMFORT',
          'OTHER',
        ),
      },
      {
        name: 'reportedBy',
        label: 'Reported by',
        type: 'choice',
        options: options('RESIDENT', 'STAFF'),
      },
      {
        name: 'severity',
        label: 'Severity',
        type: 'choice',
        options: options('MILD', 'MODERATE', 'SEVERE'),
      },
      { name: 'onset', label: 'Began at', type: 'time' },
      { name: 'duration', label: 'How long', type: 'text', max: 80 },
      { name: 'changeFromUsual', label: 'Change from usual', type: 'text', max: 300 },
      { name: 'action', label: 'Action taken', type: 'text', max: 500 },
      { name: 'notified', label: 'Who was told', type: 'text', max: 160 },
      { name: 'escalated', label: 'Escalated', type: 'yesno' },
    ],
  },
  {
    key: 'SAFETY',
    title: 'Safety and surroundings',
    contributors: CARE,
    clinical: false,
    guidance: 'Report broken equipment or a room fault as a maintenance request as well.',
    fields: [
      {
        name: 'item',
        label: 'Checked',
        type: 'choice',
        required: true,
        options: options(
          'BED_SAFETY',
          'CALL_BELL',
          'ROOM_CLEANLINESS',
          'BATHROOM',
          'CLEAR_PATHWAYS',
          'MOBILITY_EQUIPMENT',
          'LIGHTING',
          'BELONGINGS_IN_REACH',
          'HEARING_AID',
          'GLASSES',
          'FALL_PREVENTION',
          'ROOM_TEMPERATURE',
        ),
      },
      {
        name: 'status',
        label: 'Result',
        type: 'choice',
        required: true,
        options: options(
          'SATISFACTORY',
          'REQUIRES_ATTENTION',
          'UNSAFE',
          'NOT_CHECKED',
          'NOT_APPLICABLE',
        ),
      },
      { name: 'concern', label: 'Concern', type: 'text', max: 300 },
      { name: 'action', label: 'Corrective action', type: 'text', max: 300 },
    ],
  },
  {
    key: 'HANDOVER',
    title: 'Handover notes',
    contributors: ALL,
    clinical: false,
    fields: [
      {
        name: 'message',
        label: 'For the next shift',
        type: 'text',
        required: true,
        max: 1000,
      },
    ],
  },
];

export const categoryInfo = (key: DailyCategoryKey) =>
  DAILY_CATEGORY_INFO.find((item) => item.key === key)!;

const time = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, for example 08:30');

export function fieldSchema(field: DailyField): z.ZodType {
  const values = (field.options?.map(([value]) => value) ?? []) as [string, ...string[]];
  const base =
    field.type === 'choice'
      ? z.enum(values, 'Choose one')
      : field.type === 'multi'
        ? z.array(z.enum(values)).max(values.length)
        : field.type === 'number'
          ? z
              .number('Enter a number')
              .int()
              .min(field.min ?? 0)
              .max(field.max ?? 100_000)
          : field.type === 'yesno'
            ? z.boolean()
            : field.type === 'time'
              ? time
              : z
                  .string()
                  .trim()
                  .min(1, 'Required')
                  .max(field.max ?? 500);
  if (field.required) return field.type === 'multi' ? (base as z.ZodArray).min(1, 'Choose') : base;
  return base.optional();
}

const objectOf = (fields: DailyField[]) =>
  Object.fromEntries(fields.map((field) => [field.name, fieldSchema(field)]));

const dataSchemas = new Map(
  DAILY_CATEGORY_INFO.map((category) => [category.key, z.strictObject(objectOf(category.fields))]),
);

/** The fields of an observation. A morning activity has its own. */
export const fieldsOf = (category: string, data: Record<string, unknown>): DailyField[] =>
  category === 'MORNING'
    ? (morningActivity(data.activity)?.fields ?? [])
    : (DAILY_CATEGORY_INFO.find((item) => item.key === category)?.fields ?? []);

function schemaOf(category: DailyCategoryKey, data: Record<string, unknown>) {
  if (category !== 'MORNING') return dataSchemas.get(category)!;
  const activity = morningActivity(data.activity);
  return z.strictObject({
    activity: z.enum([activity?.key ?? ''], 'Unknown activity'),
    ...objectOf(activity?.fields ?? []),
  });
}

export const dailyEntrySchema = z
  .strictObject({
    category: z.enum(DAILY_CATEGORIES),
    /** The facility's clock time on the report's day. */
    time,
    data: z.record(z.string(), z.unknown()),
    note: z.string().trim().max(2000).nullish(),
    followUp: z.string().trim().max(1000).nullish(),
    /** Filling this in asks a nurse or doctor to look. */
    reviewReason: z.string().trim().max(500).nullish(),
    /** An earlier entry of your own that this one replaces. */
    correctsId: z.uuid().nullish(),
  })
  .superRefine((entry, context) => {
    const fail = (path: string, message: string) =>
      context.addIssue({ code: 'custom', path: ['data', path], message });
    const result = schemaOf(entry.category, entry.data).safeParse(entry.data);
    if (!result.success) {
      for (const issue of result.error.issues) {
        fail(String(issue.path[0] ?? ''), issue.message);
      }
      return;
    }
    const data = entry.data as Record<string, unknown>;
    if (entry.category === 'BASIC' && Object.keys(data).length === 0 && !entry.note) {
      fail('note', 'Fill in at least one item');
    }
    if (entry.category === 'SYMPTOMS') {
      const listed = (data.symptoms as string[] | undefined)?.length ?? 0;
      if (data.noneReported === true ? listed > 0 : listed === 0) {
        fail('symptoms', 'Choose symptoms, or state that none were reported, not both');
      }
    }
    if (entry.category === 'MORNING') {
      for (const [field, message] of morningProblems(data)) fail(field, message);
    }
    if (entry.category === 'ELIMINATION' && data.kind !== 'URINE') {
      const status = data.bowelStatus;
      if (!data.bristol && (!status || status === 'BO')) fail('bristol', 'Choose the stool type');
      if (data.bristol && status && status !== 'BO') {
        fail('bristol', 'A stool type is given only when the bowels opened');
      }
    }
    if (entry.category === 'NUTRITION' && data.dietCheck === 'CONCERN' && !entry.note) {
      fail('dietCheck', 'Describe the concern in the note');
    }
    if (entry.category === 'SLEEP' && data.from === data.to) {
      fail('to', 'Waking differs from falling asleep');
    }
    if (entry.category === 'WELLBEING' && !data.reportedMood && !data.observedMood) {
      fail('observedMood', 'Record a mood');
    }
  });

/** What has been typed so far. It need not be complete or valid to be kept. */
export const dailyDraftSchema = z.strictObject({
  time: z.string().max(5),
  data: z
    .record(
      z.string().max(40),
      z.union([z.string().max(2000), z.number(), z.boolean(), z.array(z.string().max(60)).max(40)]),
    )
    .refine((value) => Object.keys(value).length <= 40, 'Too many fields'),
  note: z.string().max(2000),
  followUp: z.string().max(1000),
  reviewReason: z.string().max(500),
  correctsId: z.uuid().nullable(),
});
export type DailyDraftInput = z.output<typeof dailyDraftSchema>;

/** The Morning Session's unrecorded answers, by activity. */
export const morningDraftSchema = z.strictObject({
  forms: z
    .record(z.string().max(40), dailyDraftSchema)
    .refine((value) => Object.keys(value).length <= 100, 'Too many forms'),
});
export type MorningDraftInput = z.output<typeof morningDraftSchema>;

export const dailyMarkSchema = z.strictObject({
  checkKey: z.string().min(1).max(80),
  status: z.enum(DAILY_MARKS),
  reason: z.string().trim().min(1, 'Say why').max(500),
});

export const createDailyReportSchema = z.strictObject({ residentId: z.uuid('Choose one') });

/** Reports across days: those saved when their day ended, or drafts still being written. */
export const reportListQuerySchema = paginationQuerySchema.extend({
  kind: z.enum(['SAVED', 'DRAFT']),
  from: z.iso.date('Enter a date').optional(),
  to: z.iso.date('Enter a date').optional(),
  facilityId: z.uuid().optional(),
  branchId: z.uuid().optional(),
  show: z.enum(['ALL', 'REVIEW', 'AMENDED']).default('ALL'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const dailyBoardQuerySchema = paginationQuerySchema.extend({
  date: z.iso.date('Enter a date').optional(),
  facilityId: z.uuid().optional(),
  branchId: z.uuid().optional(),
  buildingId: z.uuid().optional(),
  floorId: z.uuid().optional(),
  /** `MISSING` and `INCOMPLETE` are indicators, not report states. */
  show: z
    .enum(['ALL', 'MISSING', 'DRAFT', 'FINALIZED', 'AMENDED', 'INCOMPLETE', 'REVIEW'])
    .default('ALL'),
});

export const dailyStatisticsQuerySchema = z.strictObject({
  to: z.iso.date().optional(),
  days: z.coerce.number().int().min(1).max(31).default(7),
});

export const dailyReviewSchema = z.strictObject({
  status: z.enum(['REVIEW_REQUIRED', 'REVIEWED']),
  note: z.string().trim().max(1000),
  version: z.number().int().min(1),
});

export const dailyScheduleSchema = z.strictObject({
  category: z.enum(DAILY_CATEGORIES),
  title: z.string().trim().min(1, 'Required').max(160),
  time,
  weekdays: z.array(z.number().int().min(1).max(7)).min(1, 'Choose the days').max(7),
});

export const dailyAmendmentSchema = z
  .strictObject({
    reason: z.string().trim().min(10, 'Explain the correction').max(1000),
    /** Corrected or added observations. */
    entries: z.array(dailyEntrySchema).max(20).default([]),
    /** Categories to take again from the records they are drawn from. */
    refresh: z.array(z.enum(DAILY_CATEGORIES)).max(13).default([]),
    requestId: z.uuid().nullish(),
    version: z.number().int().min(1),
  })
  .refine((v) => v.entries.length + v.refresh.length > 0, {
    path: ['entries'],
    message: 'Say what changes',
  });

export const correctionRequestSchema = z.strictObject({
  category: z.enum(DAILY_CATEGORIES),
  reason: z.string().trim().min(1, 'Required').max(1000),
  correction: z.string().trim().min(1, 'Required').max(2000),
});
export const correctionRejectionSchema = z.strictObject({
  resolution: z.string().trim().min(1, 'Required').max(1000),
});
export const correctionQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['OPEN', 'APPROVED', 'REJECTED']).optional(),
});

export const accessGrantSchema = z.strictObject({
  organizationId: z.uuid('Choose an organization'),
  residentReference: z.string().trim().min(1, 'Required').max(40),
  reason: z.string().trim().min(20, 'Justify the access').max(1000),
});
export const accessDecisionGrantSchema = z.strictObject({
  decision: z.enum(['APPROVED', 'DENIED']),
});

export type DailyEntryInput = z.output<typeof dailyEntrySchema>;
export type DailyMarkInput = z.output<typeof dailyMarkSchema>;
export type CreateDailyReportInput = z.output<typeof createDailyReportSchema>;
export type DailyBoardQuery = z.output<typeof dailyBoardQuerySchema>;
export type ReportListQuery = z.output<typeof reportListQuerySchema>;
export type DailyStatisticsQuery = z.output<typeof dailyStatisticsQuerySchema>;
export type DailyReviewInput = z.output<typeof dailyReviewSchema>;
export type DailyScheduleInput = z.output<typeof dailyScheduleSchema>;
export type DailyAmendmentInput = z.output<typeof dailyAmendmentSchema>;
export type CorrectionRequestInput = z.output<typeof correctionRequestSchema>;
export type CorrectionRejectionInput = z.output<typeof correctionRejectionSchema>;
export type CorrectionQuery = z.output<typeof correctionQuerySchema>;
export type AccessGrantInput = z.output<typeof accessGrantSchema>;
export type AccessGrantDecisionInput = z.output<typeof accessDecisionGrantSchema>;

/** An observation in words, for histories, summaries and exports. */
export function describeDailyData(category: string, data: Record<string, unknown>): string {
  const parts: string[] = [];
  if (category === 'MORNING') parts.push(morningActivity(data.activity)?.title ?? 'Activity');
  for (const field of fieldsOf(category, data)) {
    const value = data[field.name];
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && value.length === 0) continue;
    const label = (item: unknown) =>
      field.options?.find(([option]) => option === item)?.[1] ?? String(item);
    if (field.name === 'noneReported') {
      if (value === true) parts.push('No symptoms reported');
      continue;
    }
    const shown =
      field.type === 'yesno'
        ? value
          ? 'Yes'
          : 'No'
        : Array.isArray(value)
          ? value.map(label).join(', ')
          : label(value);
    parts.push(`${field.label}: ${shown}`);
  }
  return parts.join(' · ');
}
