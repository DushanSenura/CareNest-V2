/**
 * Resident registration: the thirteen steps, described once. The schemas, the form, the review page
 * and the printed summary are all generated from this description.
 */
import { z } from 'zod';

export type RegistrationFieldType =
  | 'text'
  | 'textarea'
  | 'date'
  | 'time'
  | 'number'
  | 'tel'
  | 'email'
  | 'select'
  | 'checkbox'
  /** Chosen from what the server offers for this registration. */
  | 'bed'
  | 'staff'
  | 'document';

export interface RegistrationField {
  name: string;
  label: string;
  type: RegistrationFieldType;
  options?: readonly string[];
  /** Offered while typing; any other value is accepted. */
  suggestions?: readonly string[];
  max: number;
  /** Needed before the registration can be submitted. */
  required?: boolean;
  hint?: string;
  wide?: boolean;
}

export interface RegistrationList {
  name: string;
  label: string;
  /** One entry, as in "Add family member". */
  item: string;
  fields: RegistrationField[];
}

export interface RegistrationSection {
  title: string;
  description?: string;
  fields?: RegistrationField[];
  list?: RegistrationList;
}

export interface RegistrationStep {
  key: RegistrationStepKey;
  title: string;
  description: string;
  sections: RegistrationSection[];
}

export const REGISTRATION_STEP_KEYS = [
  'personal',
  'family',
  'admission',
  'medical',
  'medication',
  'physical',
  'mental',
  'nutrition',
  'accommodation',
  'care',
  'financial',
  'consent',
] as const;
export type RegistrationStepKey = (typeof REGISTRATION_STEP_KEYS)[number];

type Extra = Partial<Omit<RegistrationField, 'name' | 'label' | 'type'>>;
const field =
  (type: RegistrationFieldType, max: number) =>
  (name: string, label: string, extra: Extra = {}): RegistrationField => ({
    name,
    label,
    type,
    max,
    ...extra,
  });
const text = field('text', 160);
const area = (name: string, label: string, extra: Extra = {}) =>
  field('textarea', 1000)(name, label, { wide: true, ...extra });
const date = field('date', 10);
const time = field('time', 5);
const number = field('number', 12);
const phone = field('tel', 32);
const email = field('email', 254);
const check = field('checkbox', 5);
const select = (name: string, label: string, options: readonly string[], extra: Extra = {}) =>
  field('select', 60)(name, label, { options, ...extra });
const document = (name: string, label: string) => field('document', 36)(name, label);

/** Where a piece of medical information came from. Registration never verifies it clinically. */
export const INFORMATION_SOURCES = [
  'RESIDENT_REPORTED',
  'GUARDIAN_REPORTED',
  'FROM_MEDICAL_DOCUMENT',
  'UNKNOWN',
] as const;
export const ASSISTANCE_LEVELS = [
  'INDEPENDENT',
  'REQUIRES_SUPERVISION',
  'PARTIAL_ASSISTANCE',
  'FULL_ASSISTANCE',
  'UNABLE_TO_PERFORM',
  'NOT_ASSESSED',
] as const;
export const RELATIONSHIPS = [
  'SPOUSE',
  'SON',
  'DAUGHTER',
  'BROTHER',
  'SISTER',
  'GRANDCHILD',
  'RELATIVE',
  'FRIEND',
  'AUTHORIZED_REPRESENTATIVE',
  'LEGAL_GUARDIAN',
  'OTHER',
] as const;
export const MEDICAL_CONDITIONS = [
  'Diabetes',
  'Hypertension',
  'Heart disease',
  'Stroke history',
  'Dementia',
  'Alzheimer’s disease',
  'Parkinson’s disease',
  'Arthritis',
  'Asthma',
  'Chronic respiratory disease',
  'Chronic kidney disease',
  'Osteoporosis',
  'Visual impairment',
  'Hearing impairment',
  'Depression',
  'Anxiety',
  'Epilepsy',
  'Cancer history',
] as const;
export const REPORT_CATEGORIES = [
  'GENERAL_MEDICAL',
  'HOSPITAL_DISCHARGE_SUMMARY',
  'DOCTOR_CONSULTATION',
  'LABORATORY',
  'BLOOD_TEST',
  'URINE_TEST',
  'ECG',
  'X_RAY',
  'ULTRASOUND',
  'MRI',
  'CT_SCAN',
  'PHYSIOTHERAPY_ASSESSMENT',
  'PSYCHIATRIC_ASSESSMENT',
  'COGNITIVE_ASSESSMENT',
  'VACCINATION_RECORD',
  'PRESCRIPTION',
  'MEDICATION_LIST',
  'ALLERGY_REPORT',
  'SPECIALIST_REPORT',
  'OTHER',
] as const;
export const REGISTRATION_CONSENTS = [
  'CARE',
  'MEDICAL_TREATMENT',
  'INFORMATION_SHARING',
  'DATA_PROCESSING',
  'PHOTOGRAPHY',
  'HEALTH_DEVICES',
  'TELEMEDICINE',
] as const;
export const REGISTRATION_CARE_ROLES = [
  'PRIMARY_CAREGIVER',
  'CAREGIVER',
  'NURSE',
  'DOCTOR',
  'CARE_MANAGER',
  'THERAPIST',
] as const;

const person = [
  text('name', 'Full name', { required: true }),
  select('relationship', 'Relationship to resident', RELATIONSHIPS, { required: true }),
  phone('phone', 'Phone number'),
  phone('alternativePhone', 'Alternative number'),
  email('email', 'Email address'),
  area('address', 'Residential address', { max: 300 }),
];

const adl = [
  ['bathing', 'Bathing'],
  ['dressing', 'Dressing'],
  ['grooming', 'Grooming'],
  ['eating', 'Eating'],
  ['drinking', 'Drinking'],
  ['toileting', 'Toileting'],
  ['continence', 'Continence care'],
  ['walking', 'Walking'],
  ['bedTransfers', 'Bed transfers'],
  ['chairTransfers', 'Chair transfers'],
  ['hygiene', 'Personal hygiene'],
].map(([name, label]) => select(name!, label!, ASSISTANCE_LEVELS));

export const REGISTRATION_STEPS: RegistrationStep[] = [
  {
    key: 'personal',
    title: 'Personal Details',
    description: 'Identity, contact details and background.',
    sections: [
      {
        title: 'Identity',
        fields: [
          select('title', 'Title', ['MR', 'MRS', 'MS', 'MISS', 'DR', 'REV', 'OTHER']),
          text('firstName', 'First name', { max: 80, required: true }),
          text('middleName', 'Middle name', { max: 80 }),
          text('lastName', 'Last name', { max: 80, required: true }),
          text('fullLegalName', 'Full legal name', { max: 240 }),
          text('preferredName', 'Preferred name', { max: 80 }),
          text('nameWithInitials', 'Name with initials'),
          date('dateOfBirth', 'Date of birth', { required: true }),
          select('gender', 'Sex relevant to care', ['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED']),
          text('genderIdentity', 'Gender identity (optional)', { max: 80 }),
          text('nationality', 'Nationality', { max: 80 }),
          text('nationalId', 'National identity card number', { max: 64 }),
          text('passportNumber', 'Passport number', { max: 64 }),
          text('otherIdentification', 'Other identification'),
        ],
      },
      {
        title: 'Contact',
        fields: [
          phone('phone', 'Mobile number'),
          phone('telephone', 'Telephone number'),
          email('email', 'Email address'),
          text('addressLine1', 'Address line 1'),
          text('addressLine2', 'Address line 2'),
          text('city', 'City', { max: 80 }),
          text('district', 'District', { max: 80 }),
          text('province', 'Province', { max: 80 }),
          text('postalCode', 'Postal code', { max: 20 }),
          text('country', 'Country', { max: 80 }),
        ],
      },
      {
        title: 'Background and preferences',
        description: 'Religious, cultural and gender details are optional.',
        fields: [
          select('maritalStatus', 'Marital status', [
            'SINGLE',
            'MARRIED',
            'WIDOWED',
            'DIVORCED',
            'SEPARATED',
            'UNDISCLOSED',
          ]),
          text('previousOccupation', 'Previous occupation'),
          select('employmentStatus', 'Employment status', [
            'RETIRED',
            'EMPLOYED',
            'UNEMPLOYED',
            'OTHER',
          ]),
          text('preferredLanguage', 'Preferred language', { max: 40 }),
          text('otherLanguages', 'Additional spoken languages'),
          text('religion', 'Religion (optional)', { max: 80 }),
          area('culturalPreferences', 'Cultural preferences and religious practices'),
          area('interests', 'Interests and hobbies'),
          area('routine', 'Daily routine preferences'),
          area('personalCarePreferences', 'Personal care preferences'),
          area('communicationPreferences', 'Communication preferences'),
          area('importantInformation', 'Important personal information'),
        ],
      },
    ],
  },
  {
    key: 'family',
    title: 'Guardian & Family Details',
    description:
      'Representatives, family and emergency contacts. Being family does not by itself give anyone authority to make decisions.',
    sections: [
      {
        title: 'Guardians and representatives',
        description: 'The first entry is the primary guardian or representative.',
        list: {
          name: 'guardians',
          label: 'Guardians',
          item: 'guardian',
          fields: [
            ...person,
            text('identification', 'National ID or passport', { max: 64 }),
            date('dateOfBirth', 'Date of birth (if required)'),
            text('occupation', 'Occupation (optional)'),
            select('preferredContactMethod', 'Preferred contact method', [
              'PHONE',
              'EMAIL',
              'MESSAGE',
              'POST',
              'IN_PERSON',
            ]),
            text('preferredLanguage', 'Preferred language', { max: 40 }),
            text('availability', 'Availability'),
            check('wantsLogin', 'Create a family login (needs an email address)'),
            check('isEmergency', 'Is an emergency contact'),
            number('priority', 'Emergency priority (1 is first)'),
            check('financialResponsibility', 'Has financial responsibility'),
            select('authorityType', 'Legal decision-making authority', [
              'NONE',
              'LEGAL_GUARDIAN',
              'POWER_OF_ATTORNEY',
              'COURT_ORDER',
              'HEALTHCARE_PROXY',
              'OTHER',
            ]),
            select('authorityStatus', 'Authority verification', [
              'NOT_VERIFIED',
              'DOCUMENT_SUPPLIED',
              'NOT_APPLICABLE',
            ]),
            text('authorityScope', 'Scope of the authority', { max: 160, wide: true }),
            document('authorityDocumentId', 'Supporting legal document'),
            area('notes', 'Additional notes'),
          ],
        },
      },
      {
        title: 'Family members',
        list: {
          name: 'members',
          label: 'Family members',
          item: 'family member',
          fields: [
            ...person,
            text('informationScope', 'Information that may be shared'),
            text('communicationPermissions', 'Communication permissions'),
            text('visitingPermissions', 'Visiting permissions'),
            check('wantsLogin', 'Create a family login (needs an email address)'),
            check('isEmergency', 'Is an emergency contact'),
            number('priority', 'Emergency priority (1 is first)'),
            area('notes', 'Additional notes'),
          ],
        },
      },
      {
        title: 'Other emergency contacts',
        description:
          'For a guardian or family member, tick “Is an emergency contact” above instead of entering them again.',
        list: {
          name: 'emergencyContacts',
          label: 'Emergency contacts',
          item: 'emergency contact',
          fields: [
            ...person,
            number('priority', 'Priority (1 is first)'),
            text('availability', 'Availability'),
            text('notificationPreferences', 'Notification preferences'),
            area('notes', 'Additional instructions'),
          ],
        },
      },
      {
        title: 'Financial guarantor',
        description: 'Paying for care gives no authority over healthcare decisions.',
        fields: [
          check('guarantorIsPrimaryGuardian', 'Same as the primary guardian'),
          text('guarantorName', 'Guarantor name'),
          text('guarantorRelationship', 'Relationship to resident', { max: 60 }),
          text('guarantorContact', 'Contact information'),
          area('guarantorAddress', 'Billing address', { max: 300 }),
          area('guarantorResponsibility', 'Financial responsibility and payment agreement'),
          select('guarantorAcknowledgement', 'Acknowledgement', [
            'PENDING',
            'ACKNOWLEDGED',
            'SIGNED_ON_PAPER',
          ]),
          document('guarantorDocumentId', 'Supporting document'),
        ],
      },
    ],
  },
  {
    key: 'admission',
    title: 'Admission Details',
    description: 'How and why the resident is being admitted.',
    sections: [
      {
        title: 'Admission',
        fields: [
          select(
            'admissionType',
            'Admission type',
            [
              'PERMANENT_RESIDENCE',
              'TEMPORARY_RESIDENCE',
              'RESPITE_CARE',
              'REHABILITATION_STAY',
              'ASSISTED_LIVING',
              'NURSING_CARE',
              'PALLIATIVE_CARE',
              'OTHER',
            ],
            { required: true },
          ),
          date('requestedStartOn', 'Expected admission date', { required: true }),
          time('admissionTime', 'Admission time'),
          select('priority', 'Priority', ['ROUTINE', 'PRIORITY', 'URGENT']),
          select('referralSource', 'Referral source', [
            'SELF_REFERRAL',
            'FAMILY_REFERRAL',
            'HOSPITAL',
            'DOCTOR',
            'SOCIAL_SERVICES',
            'CARE_FACILITY',
            'OTHER',
          ]),
          text('previousResidence', 'Previous residence'),
          text('previousFacility', 'Previous care facility'),
          text('referringHospital', 'Referring hospital'),
          text('referringDoctor', 'Referring doctor'),
          text('expectedStay', 'Expected length of stay', { max: 80 }),
          date('expectedDischargeOn', 'Expected discharge date'),
          area('reason', 'Reason for admission'),
          area('notes', 'Admission notes'),
        ],
      },
    ],
  },
  {
    key: 'medical',
    title: 'Medical History & Reports',
    description:
      'Information as supplied. It is not a diagnosis and is not clinically verified by being recorded here.',
    sections: [
      {
        title: 'Conditions',
        fields: [
          select(
            'conditionStatus',
            'Medical conditions',
            ['CONDITIONS_LISTED', 'NO_KNOWN_CONDITIONS', 'HISTORY_UNKNOWN'],
            { required: true },
          ),
        ],
      },
      {
        title: 'Condition list',
        list: {
          name: 'conditions',
          label: 'Conditions',
          item: 'condition',
          fields: [
            text('name', 'Condition', { suggestions: MEDICAL_CONDITIONS, required: true }),
            select('source', 'Source of information', INFORMATION_SOURCES, { required: true }),
            select('status', 'Current status', ['ACTIVE', 'MANAGED', 'RESOLVED', 'UNKNOWN']),
            date('diagnosedOn', 'Date diagnosed, if known'),
            text('clinician', 'Treating clinician'),
            text('treatment', 'Current treatment'),
            document('documentId', 'Source document'),
            area('notes', 'Notes'),
          ],
        },
      },
      {
        title: 'General history',
        fields: [
          area('symptoms', 'Current reported symptoms'),
          area('diagnoses', 'Previous diagnoses'),
          area('surgeries', 'Surgeries and hospitalizations'),
          area('injuries', 'Significant injuries and chronic illnesses'),
          area('infectious', 'Relevant infectious disease history'),
          area('disabilities', 'Disabilities and medical devices'),
          area('treatments', 'Previous and ongoing treatments'),
          area('familyHistory', 'Relevant family medical history'),
          area('observations', 'General observations'),
        ],
      },
      {
        title: 'Admission observations (unverified)',
        description: 'Formal vital signs are recorded by clinical staff on the resident record.',
        fields: [
          date('measuredOn', 'Measured on'),
          time('measuredAt', 'Measured at'),
          text('measuredBy', 'Measured by'),
          number('systolic', 'Systolic pressure (mmHg)'),
          number('diastolic', 'Diastolic pressure (mmHg)'),
          number('heartRate', 'Heart rate (bpm)'),
          number('temperature', 'Temperature (°C)'),
          number('respiratoryRate', 'Respiratory rate (per minute)'),
          number('oxygenSaturation', 'Oxygen saturation (%)'),
          number('bloodGlucose', 'Blood glucose (mmol/L)'),
          number('heightCm', 'Height (cm)'),
          number('weightKg', 'Weight (kg)'),
          number('pain', 'Pain (0 to 10)'),
          area('condition', 'General condition, alertness and responsiveness'),
        ],
      },
      {
        title: 'Medical reports',
        description: 'Upload files below, then describe each report.',
        list: {
          name: 'reports',
          label: 'Medical reports',
          item: 'medical report',
          fields: [
            text('title', 'Report title', { required: true }),
            select('category', 'Report category', REPORT_CATEGORIES),
            date('reportedOn', 'Report date'),
            text('issuer', 'Issuing hospital or clinic'),
            text('doctor', 'Issuing doctor'),
            text('reference', 'Medical reference number', { max: 80 }),
            text('condition', 'Related condition'),
            document('documentId', 'Attachment'),
            area('summary', 'Summary and findings'),
            area('followUp', 'Follow-up requirements'),
          ],
        },
      },
    ],
  },
  {
    key: 'medication',
    title: 'Medication & Allergies',
    description:
      'An unverified history. No prescription or administration schedule is created from it.',
    sections: [
      {
        title: 'Existing medication',
        list: {
          name: 'medications',
          label: 'Medications',
          item: 'medication',
          fields: [
            text('name', 'Medication name', { required: true }),
            text('genericName', 'Generic name'),
            text('strength', 'Strength', { max: 80 }),
            text('dosage', 'Dosage as supplied'),
            text('route', 'Route', { max: 80 }),
            text('frequency', 'Frequency', { max: 80 }),
            text('times', 'Scheduled times', { max: 80 }),
            date('startsOn', 'Start date'),
            date('endsOn', 'End date'),
            text('prescriber', 'Prescribing doctor'),
            text('reason', 'Reason'),
            document('documentId', 'Original prescription'),
            area('instructions', 'Special instructions'),
          ],
        },
      },
      {
        title: 'Allergies',
        fields: [
          select(
            'allergyStatus',
            'Allergy information',
            ['ALLERGIES_LISTED', 'NO_KNOWN_ALLERGIES', 'ALLERGY_UNKNOWN'],
            { required: true },
          ),
        ],
      },
      {
        title: 'Allergy list',
        list: {
          name: 'allergies',
          label: 'Allergies',
          item: 'allergy',
          fields: [
            text('substance', 'Allergen', { required: true }),
            select(
              'category',
              'Category',
              ['MEDICATION', 'FOOD', 'ENVIRONMENT', 'LATEX', 'OTHER'],
              { required: true },
            ),
            select('severity', 'Reported severity', [
              'MILD',
              'MODERATE',
              'SEVERE',
              'LIFE_THREATENING',
              'UNKNOWN',
            ]),
            text('reaction', 'Reaction'),
            date('identifiedOn', 'Date identified'),
            select('source', 'Source of information', INFORMATION_SOURCES),
            area('incidents', 'Previous incidents'),
            area('emergencyInstructions', 'Emergency instructions as supplied'),
          ],
        },
      },
    ],
  },
  {
    key: 'physical',
    title: 'Physical & Functional Assessment',
    description: 'Initial observations. No risk score is calculated.',
    sections: [
      {
        title: 'Mobility',
        fields: [
          select('mobility', 'Mobility', [
            'INDEPENDENT',
            'SUPERVISED',
            'PARTIAL_ASSISTANCE',
            'FULL_ASSISTANCE',
            'WHEELCHAIR_DEPENDENT',
            'BEDBOUND',
            'OTHER',
            'NOT_ASSESSED',
          ]),
          text('walkingAids', 'Walking aids and wheelchair'),
          area('mobilityNeeds', 'Mobility needs shown to care staff'),
          area('balance', 'Walking, balance, standing and transfers'),
          area('falls', 'Fall history'),
          area('rehabilitation', 'Physiotherapy and rehabilitation'),
        ],
      },
      { title: 'Activities of daily living', fields: adl },
      {
        title: 'Other physical needs',
        fields: [
          area('senses', 'Vision, hearing and speech'),
          area('skin', 'Skin condition, wounds and pressure injury concerns'),
          area('continence', 'Catheter, stoma and incontinence'),
          area('equipment', 'Oxygen therapy, equipment and repositioning'),
          area('otherNeeds', 'Other physical support'),
        ],
      },
    ],
  },
  {
    key: 'mental',
    title: 'Mental & Emotional Assessment',
    description: 'Observations only. They are not a diagnosis and do not determine capacity.',
    sections: [
      {
        title: 'Wellbeing',
        fields: [
          area('orientation', 'Orientation and memory observations'),
          area('understanding', 'Understanding and decision-making support'),
          area('diagnoses', 'Existing cognitive or mental health diagnoses, as supplied'),
          area('wellbeing', 'Emotional wellbeing, anxiety and agitation'),
          area('behaviour', 'Social interaction, behaviour and sleep'),
          area('triggers', 'Personal triggers'),
          area('comfort', 'Comfort strategies and emotional support'),
          area('support', 'Existing psychological support and reports'),
        ],
      },
      {
        title: 'Communication',
        fields: [
          text('language', 'Preferred language', { max: 40 }),
          check('hearingAid', 'Uses a hearing aid'),
          check('glasses', 'Wears glasses'),
          check('signLanguage', 'Needs sign language'),
          check('interpreter', 'Needs an interpreter'),
          area('aids', 'Communication aids, speech support and techniques'),
        ],
      },
    ],
  },
  {
    key: 'nutrition',
    title: 'Nutrition & Dietary Requirements',
    description:
      'Clinical diets and fluid restrictions need verification by authorized healthcare staff.',
    sections: [
      {
        title: 'Diet',
        fields: [
          select('dietCategory', 'Diet category', [
            'REGULAR',
            'VEGETARIAN',
            'VEGAN',
            'HALAL',
            'PRESCRIBED_THERAPEUTIC',
            'TEXTURE_MODIFIED',
            'OTHER',
          ]),
          select('feedingAssistance', 'Feeding assistance', ASSISTANCE_LEVELS),
          area('dietaryRequirements', 'Dietary requirements shown to care and kitchen staff'),
          area('preferred', 'Preferred foods'),
          area('disliked', 'Disliked foods'),
          area('restrictions', 'Restrictions, including religious ones'),
          area('prescribedDiet', 'Existing prescribed diet and meal texture'),
          area('swallowing', 'Swallowing, appetite and weight concerns'),
          area('supplements', 'Supplements and special meals'),
          number('fluidTargetMl', 'Prescribed daily fluid target (ml)'),
          text('fluidRestriction', 'Fluid restriction'),
        ],
      },
    ],
  },
  {
    key: 'accommodation',
    title: 'Accommodation',
    description:
      'A preference does not occupy a bed. The bed is allocated when admission is completed.',
    sections: [
      {
        title: 'Room and bed',
        fields: [
          field('bed', 36)('bedId', 'Preferred bed', { wide: true }),
          select('allocation', 'Allocation', ['DEFERRED', 'ALLOCATE_ON_ADMISSION']),
          area('accessibility', 'Accessibility requirements'),
          area('specialRequirements', 'Room preference and special requirements'),
        ],
      },
    ],
  },
  {
    key: 'care',
    title: 'Initial Care Requirements',
    description: 'What the care team needs to know from the first day.',
    sections: [
      {
        title: 'Care needs',
        fields: [
          area('careRequirements', 'Care summary shown on Daily care and daily reports', {
            max: 1500,
          }),
          area('personalCare', 'Personal care, hygiene and toileting'),
          area('nutritionSupport', 'Nutrition and hydration support'),
          area('clinicalMonitoring', 'Medication support, monitoring and wound care'),
          area('therapy', 'Physiotherapy, emotional and dementia support'),
          area('night', 'Sleeping arrangements and night-time assistance'),
          area('safety', 'Safety concerns and special equipment'),
          area('preferences', 'Resident preferences and further instructions'),
        ],
      },
    ],
  },
  {
    key: 'financial',
    title: 'Financial & Billing Details',
    description:
      'Pending arrangements for Finance. No charge, invoice or payment is created from them.',
    sections: [
      {
        title: 'Billing arrangement',
        fields: [
          text('payerName', 'Financially responsible person'),
          text('billingContact', 'Billing contact'),
          area('billingAddress', 'Billing address', { max: 300 }),
          text('billingPlan', 'Billing plan requested'),
          select('frequency', 'Payment frequency', ['MONTHLY', 'WEEKLY', 'DAILY', 'CUSTOM']),
          select('paymentMethod', 'Preferred payment method', [
            'BANK_TRANSFER',
            'CASH',
            'CARD',
            'CHEQUE',
            'OTHER',
          ]),
          text('currency', 'Currency', { max: 3 }),
          number('accommodationRate', 'Accommodation rate'),
          number('admissionFee', 'Admission fee'),
          number('monthlyFee', 'Monthly residence fee'),
          number('deposit', 'Security deposit'),
          number('careCharges', 'Care service charges'),
          number('additionalCharges', 'Additional charges'),
          number('discount', 'Approved discount'),
          area('financialArrangement', 'Financial notes'),
        ],
      },
    ],
  },
  {
    key: 'consent',
    title: 'Documents & Consent',
    description:
      'Upload what applies, and record each consent that was actually given or declined. A typed name is not a verified signature.',
    sections: [
      {
        title: 'Consents',
        list: {
          name: 'consents',
          label: 'Consents',
          item: 'consent',
          fields: [
            select('type', 'Consent for', REGISTRATION_CONSENTS, { required: true }),
            select('decision', 'Decision', ['PENDING', 'GRANTED', 'REFUSED'], { required: true }),
            text('givenBy', 'Given by'),
            text('relationship', 'Relationship to resident', { max: 60 }),
            text('authority', 'Verified authority, if acting for the resident'),
            date('effectiveOn', 'Consent date'),
            date('reviewOn', 'Expiry or review date'),
            document('documentId', 'Consent document'),
            area('notes', 'Restrictions and notes', { max: 600 }),
          ],
        },
      },
      {
        title: 'Document checklist',
        description: 'Only the documents that apply to this admission need to be listed.',
        list: {
          name: 'documents',
          label: 'Document checklist',
          item: 'document entry',
          fields: [
            text('title', 'Document', {
              required: true,
              suggestions: [
                'National Identity Card',
                'Passport',
                'Birth certificate',
                'Proof of address',
                'Guardian identification',
                'Proof of relationship',
                'Legal guardianship documents',
                'Admission application',
                'Admission agreement',
                'Residence agreement',
                'Care agreement',
                'Financial agreement',
                'Terms and facility policies',
              ],
            }),
            select(
              'status',
              'Status',
              ['NOT_PROVIDED', 'UPLOADED', 'PENDING_VERIFICATION', 'NOT_APPLICABLE'],
              { required: true },
            ),
            document('documentId', 'Attachment'),
            text('issuer', 'Issuing authority'),
            text('number', 'Document number', { max: 80 }),
            date('issuedOn', 'Issue date'),
            date('expiresOn', 'Expiry date'),
            area('notes', 'Notes'),
          ],
        },
      },
    ],
  },
];

export const registrationStep = (key: RegistrationStepKey) =>
  REGISTRATION_STEPS.find((step) => step.key === key)!;

export type RegistrationValue = string | boolean;
export type RegistrationEntry = Record<string, RegistrationValue>;
export type RegistrationStepData = Record<string, RegistrationValue | RegistrationEntry[]>;
export type RegistrationData = Partial<Record<RegistrationStepKey, RegistrationStepData>>;

export const MAX_REGISTRATION_ENTRIES = 30;

const NUMBER_LIMITS: Record<string, [number, number]> = {
  priority: [1, 99],
  systolic: [40, 300],
  diastolic: [20, 200],
  heartRate: [20, 250],
  temperature: [30, 45],
  respiratoryRate: [4, 80],
  oxygenSaturation: [50, 100],
  bloodGlucose: [1, 50],
  heightCm: [50, 250],
  weightKg: [20, 350],
  pain: [0, 10],
  fluidTargetMl: [100, 10_000],
};

const today = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

/** One stored value. An empty text means "not recorded" and is always accepted in a draft. */
function valueSchema(item: RegistrationField): z.ZodType {
  if (item.type === 'checkbox') return z.boolean();
  const base = z.string().trim().max(item.max, `At most ${item.max} characters`);
  const accept = (test: (value: string) => boolean, message: string) =>
    base.refine((value) => !value || test(value), message);
  switch (item.type) {
    case 'select':
      return accept((value) => item.options!.includes(value), 'Choose from the list');
    case 'date':
      return accept(
        (value) =>
          z.iso.date().safeParse(value).success &&
          value >= '1900-01-01' &&
          (item.name !== 'dateOfBirth' || value < today()),
        item.name === 'dateOfBirth' ? 'Enter a past date' : 'Enter a date',
      );
    case 'time':
      return accept((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value), 'Use 24-hour time');
    case 'number': {
      const [min, max] = NUMBER_LIMITS[item.name] ?? [0, 1_000_000_000];
      return accept(
        (value) => /^\d+(\.\d{1,2})?$/.test(value) && +value >= min && +value <= max,
        `Enter a number from ${min} to ${max}`,
      );
    }
    case 'email':
      return accept((value) => z.email().safeParse(value).success, 'Enter an email address');
    case 'bed':
    case 'staff':
    case 'document':
      return accept((value) => z.uuid().safeParse(value).success, 'Choose from the list');
    default:
      return base;
  }
}

const objectOf = (fields: RegistrationField[]) =>
  Object.fromEntries(fields.map((item) => [item.name, valueSchema(item).optional()]));

function stepSchema(step: RegistrationStep) {
  const shape: Record<string, z.ZodType> = {};
  for (const { fields, list } of step.sections) {
    Object.assign(shape, objectOf(fields ?? []));
    if (list) {
      shape[list.name] = z
        .array(z.strictObject(objectOf(list.fields)))
        .max(MAX_REGISTRATION_ENTRIES)
        .optional();
    }
  }
  return z.strictObject(shape);
}

export const registrationStepSchemas = Object.fromEntries(
  REGISTRATION_STEPS.map((step) => [step.key, stepSchema(step)]),
) as unknown as Record<RegistrationStepKey, z.ZodType<RegistrationStepData>>;

export const createRegistrationSchema = z.strictObject({
  facilityId: z.uuid('Choose a facility'),
  branchId: z.union([z.literal('').transform(() => null), z.uuid()]).nullish(),
  firstName: z.string().trim().min(1, 'Required').max(80),
  lastName: z.string().trim().min(1, 'Required').max(80),
});

export const saveRegistrationStepSchema = z.strictObject({
  version: z.number().int().min(1),
  /** Checked against the step's own schema by the server. */
  data: z.record(z.string(), z.unknown()),
});

export const duplicateReviewSchema = z.strictObject({
  version: z.number().int().min(1),
  note: z.string().trim().min(5, 'Say why this is a different person').max(600),
});

export interface RegistrationGap {
  step: RegistrationStepKey;
  message: string;
}

const entries = (data: RegistrationData, step: RegistrationStepKey, name: string) =>
  (data[step]?.[name] as RegistrationEntry[] | undefined) ?? [];

/** What still has to be filled in before the registration may be submitted for review. */
export function registrationGaps(data: RegistrationData): RegistrationGap[] {
  const gaps: RegistrationGap[] = [];
  for (const step of REGISTRATION_STEPS) {
    const values = data[step.key] ?? {};
    const need = (message: string) => gaps.push({ step: step.key, message });
    for (const { fields, list } of step.sections) {
      for (const item of fields ?? []) {
        if (item.required && !values[item.name]) need(item.label);
      }
      if (!list) continue;
      entries(data, step.key, list.name).forEach((entry, index) => {
        for (const item of list.fields) {
          if (item.required && !entry[item.name]) {
            need(`${item.label} of ${list.item} ${index + 1}`);
          }
        }
      });
    }
  }
  const people = (['guardians', 'members', 'emergencyContacts'] as const).flatMap((name) =>
    entries(data, 'family', name),
  );
  if (!people.some((item) => item.name && (item.phone || item.email))) {
    gaps.push({ step: 'family', message: 'A contact person with a phone number or email' });
  }
  const listed = (step: 'medical' | 'medication', status: string, name: string, label: string) => {
    const values = data[step] ?? {};
    const count = entries(data, step, name).length;
    const stated = values[status] as string | undefined;
    if (stated?.endsWith('_LISTED') && !count)
      gaps.push({ step, message: `At least one ${label}` });
    if (stated && !stated.endsWith('_LISTED') && count) {
      gaps.push({ step, message: `The ${label} list contradicts the answer above it` });
    }
  };
  listed('medical', 'conditionStatus', 'conditions', 'condition');
  listed('medication', 'allergyStatus', 'allergies', 'allergy');
  const admission = data.admission ?? {};
  const arrives = admission.requestedStartOn as string | undefined;
  const leaves = admission.expectedDischargeOn as string | undefined;
  if (arrives && leaves && leaves < arrives) {
    gaps.push({
      step: 'admission',
      message: 'An expected discharge date on or after the admission date',
    });
  }
  if (
    entries(data, 'consent', 'documents').some(
      (item) => item.issuedOn && item.expiresOn && String(item.expiresOn) < String(item.issuedOn),
    )
  ) {
    gaps.push({ step: 'consent', message: 'Document expiry dates on or after their issue dates' });
  }
  if (
    entries(data, 'consent', 'consents').some(
      (item) =>
        item.decision &&
        item.decision !== 'PENDING' &&
        item.effectiveOn &&
        String(item.effectiveOn) > today(),
    )
  ) {
    gaps.push({ step: 'consent', message: 'Consent dates that are not in the future' });
  }
  for (const consent of entries(data, 'consent', 'consents')) {
    if (consent.decision && consent.decision !== 'PENDING') {
      if (!consent.givenBy || !consent.effectiveOn) {
        gaps.push({ step: 'consent', message: 'Who gave each consent decision, and when' });
        break;
      }
    }
  }
  return gaps;
}

/** Things worth chasing that do not stop submission. */
export function registrationWarnings(data: RegistrationData): RegistrationGap[] {
  const warnings: RegistrationGap[] = [];
  const care = entries(data, 'consent', 'consents').find((item) => item.type === 'CARE');
  if (care?.decision !== 'GRANTED') {
    warnings.push({ step: 'consent', message: 'Consent to care is needed before admission' });
  }
  for (const item of entries(data, 'consent', 'documents')) {
    if (item.status === 'NOT_PROVIDED' || item.status === 'PENDING_VERIFICATION') {
      warnings.push({ step: 'consent', message: `Pending document: ${item.title || 'untitled'}` });
    }
  }
  return warnings;
}

export function bodyMassIndex(heightCm: unknown, weightKg: unknown): number | null {
  const height = Number(heightCm) / 100;
  const weight = Number(weightKg);
  return height > 0 && weight > 0 ? Math.round((weight / height ** 2) * 10) / 10 : null;
}

export type CreateRegistrationInput = z.infer<typeof createRegistrationSchema>;
export type SaveRegistrationStepInput = z.infer<typeof saveRegistrationStepSchema>;
export type DuplicateReviewInput = z.infer<typeof duplicateReviewSchema>;

const plainWords = (value: string) =>
  value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');

export const registrationOptionLabel = (value: string) =>
  ({ X_RAY: 'X-ray', ECG: 'ECG', MRI: 'MRI', CT_SCAN: 'CT scan' })[value] ?? plainWords(value);

/** A stored value as people read it. `names` resolves beds, staff and documents. */
export function describeRegistrationValue(
  item: RegistrationField,
  value: RegistrationValue | undefined,
  names: Record<string, string> = {},
): string {
  if (value === undefined || value === '' || value === false) return '';
  if (value === true) return 'Yes';
  if (item.type === 'select') return registrationOptionLabel(value);
  if (item.type === 'bed' || item.type === 'staff' || item.type === 'document') {
    return names[value] ?? 'No longer available';
  }
  return value;
}
