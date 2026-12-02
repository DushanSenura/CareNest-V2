/**
 * The Interim Support Plan, as on the paper form in use. Choices keep the form's own wording.
 * What a resident needs is written once here and shown with every day's care.
 */
import { z } from 'zod';
import type { DailyCategoryKey } from './daily-reports.js';

export const SUPPORT_PLAN_LEVELS = [
  ['NOT_ASSESSED', 'Not assessed'],
  ['INDEPENDENT', 'Independent'],
  ['SOME', 'Some assistance'],
  ['FULL', 'Full assistance'],
  ['NOT_APPLICABLE', 'Not applicable'],
] as const;
export type SupportPlanLevel = (typeof SUPPORT_PLAN_LEVELS)[number][0];

export interface SupportSection {
  key: string;
  group: string;
  title: string;
  /** The form's tick boxes. */
  options: [value: string, label: string][];
  /** Whether an assistance level is asked. */
  level: boolean;
  /** A line to write on beside a tick box. */
  detail?: string;
  /** Only a nurse or doctor changes it, and signs it off. */
  clinical?: boolean;
  /** Daily report sections that show these instructions. */
  daily: DailyCategoryKey[];
}

export const SUPPORT_SECTIONS: readonly SupportSection[] = [
  {
    key: 'showering',
    group: 'Activities of daily living',
    title: 'Showering / dressing',
    options: [],
    level: true,
    daily: ['PERSONAL_CARE'],
  },
  {
    key: 'oral',
    group: 'Activities of daily living',
    title: 'Oral care',
    options: [
      ['NATURAL_TEETH', 'Natural teeth'],
      ['DENTURES', 'Dentures'],
      ['PARTIAL_DENTURES', 'Partial dentures'],
      ['NO_NATURAL_TEETH', 'No natural teeth'],
      ['OTHER', 'Other requirement'],
    ],
    level: true,
    detail: 'Other requirement',
    daily: ['PERSONAL_CARE'],
  },
  {
    key: 'skin-eye',
    group: 'Activities of daily living',
    title: 'Skin care / eye care',
    options: [
      ['EMOLLIENTS', 'Apply emollients / creams'],
      ['WOUND', 'Wound management (refer to wound chart)'],
      ['EYE', 'Eye care (refer to treatment chart in file)'],
    ],
    level: true,
    clinical: true,
    daily: ['SKIN', 'PERSONAL_CARE'],
  },
  {
    key: 'medications',
    group: 'Activities of daily living',
    title: 'Medications',
    options: [
      ['WEBSTER_PACK', 'Webster pack, administered by staff'],
      ['OTHER_PACKAGING', 'Other medication packaging'],
      ['OXYGEN', 'Oxygen / nebulizers'],
      ['SELF', 'Self medicates'],
    ],
    level: true,
    detail: 'Packaging or other requirement',
    clinical: true,
    daily: ['MEDICATION'],
  },
  {
    key: 'communication',
    group: 'Activities of daily living',
    title: 'Communication / sensory',
    options: [
      ['GLASSES', 'Glasses'],
      ['HEARING_AID', 'Hearing aid'],
      ['EFFECTIVE', 'Communicates effectively'],
      ['TIME', 'Requires time / effort to communicate'],
      ['AIDS', 'Requires translation / aids to communicate'],
    ],
    level: true,
    detail: 'Language or aids used',
    daily: ['WELLBEING'],
  },
  {
    key: 'toileting',
    group: 'Activities of daily living',
    title: 'Toileting / continence',
    options: [
      ['PADS', 'Pads'],
      ['KYLIE', 'Kylie'],
      ['CATHETER', 'Catheter'],
      ['STOMA', 'Stoma'],
      ['OTHER', 'Other equipment'],
    ],
    level: true,
    detail: 'Other equipment',
    daily: ['ELIMINATION', 'PERSONAL_CARE'],
  },
  {
    key: 'transfers',
    group: 'Mobility',
    title: 'Transfers',
    options: [],
    level: true,
    daily: ['MOBILITY'],
  },
  {
    key: 'ambulation',
    group: 'Mobility',
    title: 'Ambulation',
    options: [],
    level: true,
    daily: ['MOBILITY'],
  },
  {
    key: 'mobility-aids',
    group: 'Mobility',
    title: 'Mobility aids',
    options: [
      ['FRAME', 'Frame'],
      ['STICK', 'Stick'],
      ['WHEELCHAIR', 'Wheelchair'],
      ['OTHER', 'Other equipment'],
    ],
    level: false,
    detail: 'Other equipment',
    daily: ['MOBILITY'],
  },
  {
    key: 'diet',
    group: 'Meals and fluids',
    title: 'Diet',
    options: [
      ['NORMAL', 'Normal'],
      ['DIABETIC', 'Diabetic'],
      ['VITAMISED', 'Vitamised'],
      ['OTHER', 'Other'],
    ],
    level: false,
    detail: 'Other diet',
    clinical: true,
    daily: ['NUTRITION'],
  },
  {
    key: 'fluids',
    group: 'Meals and fluids',
    title: 'Fluids',
    options: [
      ['RESTRICTION', 'Fluid restriction'],
      ['FREE', 'Free fluids'],
    ],
    level: false,
    detail: 'Preferences',
    clinical: true,
    daily: ['HYDRATION'],
  },
  {
    key: 'meal-assistance',
    group: 'Meals and fluids',
    title: 'Assistance at meal times',
    options: [
      ['PROMPT', 'Prompt for meals'],
      ['DINING_ROOM', 'Direct to dining room / position at table'],
      ['CUT_FEED', 'Cut food / assist with feeding'],
      ['SUPERVISE', 'Supervise / monitor'],
      ['ROOM', 'Meal to room'],
    ],
    level: true,
    daily: ['NUTRITION'],
  },
  {
    key: 'other-needs',
    group: 'Other needs',
    title: 'Other needs',
    options: [
      ['PROSTHESIS', 'Prosthesis / brace / splint'],
      ['HAIRDRESSER', 'Hairdresser'],
      ['PHYSIOTHERAPY', 'Physiotherapy'],
      ['PODIATRIST', 'Podiatrist'],
      ['RELIGIOUS', 'Religious services'],
      ['OTHER', 'Other'],
    ],
    level: false,
    detail: 'Other service',
    daily: ['SAFETY'],
  },
  {
    key: 'wandering',
    group: 'Behaviour support',
    title: 'Wandering',
    options: [['WANDERING', 'Wandering observed']],
    level: false,
    daily: ['WELLBEING'],
  },
  {
    key: 'expressions',
    group: 'Behaviour support',
    title: 'Physical, emotional and verbal behaviour',
    options: [
      ['PHYSICAL', 'Physical'],
      ['EMOTIONAL', 'Emotional'],
      ['VERBAL', 'Verbal'],
    ],
    level: false,
    daily: ['WELLBEING'],
  },
  {
    key: 'aggression',
    group: 'Behaviour support',
    title: 'Aggression and other support',
    options: [
      ['AGGRESSION', 'Aggression'],
      ['OTHER', 'Other'],
    ],
    level: false,
    detail: 'Other need',
    daily: ['WELLBEING'],
  },
];

export const supportSection = (key: string) => SUPPORT_SECTIONS.find((item) => item.key === key);

const levels = SUPPORT_PLAN_LEVELS.map(([value]) => value) as [
  SupportPlanLevel,
  ...SupportPlanLevel[],
];

export const supportAnswerSchema = z.strictObject({
  options: z.array(z.string().max(40)).max(10),
  level: z.enum(levels),
  detail: z.string().trim().max(300),
  /** "Service to be provided": the individual instructions. */
  service: z.string().trim().max(1000),
});
export type SupportAnswer = z.output<typeof supportAnswerSchema>;
export type SupportAnswers = Record<string, SupportAnswer>;

export const emptyAnswer = (): SupportAnswer => ({
  options: [],
  level: 'NOT_ASSESSED',
  detail: '',
  service: '',
});

/** Whether anything was said about a section. */
export const isAnswered = (answer: SupportAnswer | undefined) =>
  !!answer &&
  (answer.options.length > 0 ||
    answer.level !== 'NOT_ASSESSED' ||
    answer.detail !== '' ||
    answer.service !== '');

const answers = z.record(z.string().max(40), supportAnswerSchema).superRefine((value, context) => {
  for (const [key, answer] of Object.entries(value)) {
    const section = supportSection(key);
    const allowed = section?.options.map(([option]) => option) ?? [];
    if (!section || answer.options.some((option) => !allowed.includes(option))) {
      context.addIssue({ code: 'custom', path: [key], message: 'Unknown choice' });
    }
  }
});

const day = z.iso.date('Enter a date');

export const supportPlanSchema = z.strictObject({
  doctor: z.string().trim().max(160),
  diagnosis: z.string().trim().max(500),
  reviewOn: day,
  sections: answers,
  /** The draft's version being replaced; zero for a new draft. */
  version: z.number().int().min(0),
});
export type SupportPlanInput = z.output<typeof supportPlanSchema>;

export const supportActionSchema = z.strictObject({ version: z.number().int().min(1) });
export type SupportActionInput = z.output<typeof supportActionSchema>;

export const supportApprovalSchema = z.strictObject({
  version: z.number().int().min(1),
  effectiveFrom: day,
});
export type SupportApprovalInput = z.output<typeof supportApprovalSchema>;
