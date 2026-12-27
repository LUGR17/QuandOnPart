import type {
  AvailabilityLevel,
  CreateGroupInput,
  Group,
  GroupSummary,
  JoinGroupInput,
  LeaveGroupResult,
  Membership,
  Participant,
  UpdateGroupInput,
} from '../domain/types';

export interface QuandOnPartRepository {
  readonly mode: 'local' | 'remote';
  listMyGroups(): Promise<GroupSummary[]>;
  createGroup(input: CreateGroupInput): Promise<GroupSummary>;
  getGroupByCode(code: string): Promise<Group | undefined>;
  getMembership(code: string): Promise<Membership | undefined>;
  joinGroup(input: JoinGroupInput): Promise<GroupSummary>;
  addParticipant(code: string, firstName: string, linkDevice: boolean): Promise<Group>;
  saveAvailability(
    code: string,
    participantId: string,
    availability: Partial<Record<string, AvailabilityLevel>>,
  ): Promise<Group>;
  renameParticipant(code: string, participantId: string, firstName: string): Promise<Group>;
  deleteParticipant(code: string, participantId: string): Promise<Group>;
  updateGroup(code: string, input: UpdateGroupInput): Promise<Group>;
  leaveGroup(code: string): Promise<LeaveGroupResult>;
  deleteGroup(code: string): Promise<void>;
}

export type { Group, GroupSummary, LeaveGroupResult, Membership, Participant, UpdateGroupInput };
