export type AvailabilityLevel = 'sure' | 'probable' | 'maybe' | 'unlikely' | 'impossible';

export const AVAILABILITY_LEVELS: Array<{
  value: AvailabilityLevel;
  label: string;
  shortLabel: string;
}> = [
  { value: 'sure', label: 'Sûr', shortLabel: 'Sûr' },
  { value: 'probable', label: 'Probable', shortLabel: 'Prob.' },
  { value: 'maybe', label: 'Peut-être', shortLabel: 'Peut-être' },
  { value: 'unlikely', label: 'Peu probable', shortLabel: 'Peu prob.' },
  { value: 'impossible', label: 'Impossible', shortLabel: 'Imposs.' },
];

export const LEVEL_SCORES: Record<AvailabilityLevel, number> = {
  sure: 100,
  probable: 75,
  maybe: 50,
  unlikely: 25,
  impossible: 0,
};

export interface Participant {
  id: string;
  firstName: string;
  availability: Partial<Record<string, AvailabilityLevel>>;
  isCreator?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Group {
  id: string;
  code: string;
  title: string;
  startDate: string;
  endDate: string;
  minDays: number;
  maxDays: number;
  participants: Participant[];
  creatorParticipantId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Membership {
  groupId: string;
  groupCode: string;
  participantId: string;
  isCreator?: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  lastAction: string;
}

export interface GroupSummary {
  group: Group;
  membership: Membership;
  participant?: Participant;
}

export interface CreateGroupInput {
  title: string;
  startDate: string;
  endDate: string;
  minDays: number;
  maxDays: number;
  creatorFirstName?: string;
}

export interface UpdateGroupInput {
  title: string;
  startDate: string;
  endDate: string;
  minDays: number;
  maxDays: number;
}

export interface LeaveGroupResult {
  groupDeleted: boolean;
  creatorTransferred: boolean;
  newCreatorFirstName?: string;
  group?: Group;
}

export interface JoinGroupInput {
  code: string;
  participantId?: string;
  firstName?: string;
}

export interface PeriodResult {
  duration: number;
  startDate: string;
  endDate: string;
  dates: string[];
  score: number;
  answeredCells: number;
  totalCells: number;
  participantDetails: Array<{
    participantId: string;
    firstName: string;
    score: number;
    days: Array<{
      date: string;
      level?: AvailabilityLevel;
      score: number;
    }>;
  }>;
}
