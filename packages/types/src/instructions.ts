/** Care instructions: everything staff must know to help one resident, in one place. */
import type { AllergyWarning } from './clinical.js';

export interface InstructionSection {
  key: string;
  title: string;
  /** The assistance level the plan asks for, in words. */
  level: string | null;
  choices: string[];
  detail: string | null;
  service: string | null;
  /** Written and signed off by a nurse or doctor. */
  clinical: boolean;
}

export interface InstructionActivity {
  id: string;
  title: string;
  category: string;
  priority: string;
  instructions: string | null;
  times: string[];
  weekdays: number[];
}

export interface InstructionSchedule {
  id: string;
  title: string;
  scope: 'RESIDENT' | 'FACILITY';
  rounds: string[];
  time: string | null;
  weekdays: number[];
  required: boolean;
  enabled: boolean;
  reason: string;
}

export interface InstructionsView {
  residentId: string;
  /** The day the instructions apply to: today in the facility. */
  date: string;
  resident: { name: string; reference: string; room: string | null; age: number };
  /** What to know before helping. Fields the caller may not read are null. */
  essentials: {
    allergies: AllergyWarning | null;
    careRequirements: string | null;
    mobilityNeeds: string | null;
    dietaryRequirements: string | null;
  };
  support: {
    number: number;
    effectiveFrom: string;
    groups: { group: string; sections: InstructionSection[] }[];
  } | null;
  diet: {
    texture: string;
    fluids: string;
    dietTypes: string[];
    avoid: string[];
    preferences: string | null;
    instructions: string | null;
    goals: string | null;
    fluidTargetMl: number | null;
    reviewOn: string;
  } | null;
  carePlan: {
    title: string;
    revision: number;
    reviewOn: string;
    instructions: string | null;
    preferences: string | null;
    activities: InstructionActivity[];
  } | null;
  /** The resident's own and the facility's care schedule settings that apply today. */
  schedules: InstructionSchedule[];
  /** What is missing or overdue, so staff know the instructions may be incomplete. */
  gaps: string[];
  /** Whether the caller may read the plans. When not, only the essentials are filled in. */
  plansVisible: boolean;
}
