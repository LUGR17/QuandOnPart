import { listDates } from '../domain/dates';
import { validateGroupInput } from '../domain/scoring';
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
import { createId } from './device';
import type { QuandOnPartRepository } from './repository';

const STORAGE_KEY = 'quandonpart.localDatabase.v1';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface LocalDatabase {
  groups: Group[];
  memberships: Membership[];
}

function now(): string {
  return new Date().toISOString();
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function makeParticipant(firstName: string): Participant {
  const timestamp = now();
  return {
    id: createId('participant'),
    firstName: firstName.trim(),
    availability: {},
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function availabilityPattern(
  dates: string[],
  sureRange: [number, number],
  probableIndexes: number[] = [],
  maybeIndexes: number[] = [],
  unlikelyIndexes: number[] = [],
): Participant['availability'] {
  const availability: Participant['availability'] = {};
  dates.forEach((date, index) => {
    if (index >= sureRange[0] && index <= sureRange[1]) availability[date] = 'sure';
    else if (probableIndexes.includes(index)) availability[date] = 'probable';
    else if (maybeIndexes.includes(index)) availability[date] = 'maybe';
    else if (unlikelyIndexes.includes(index)) availability[date] = 'unlikely';
    else availability[date] = 'impossible';
  });
  return availability;
}

function seedDatabase(): LocalDatabase {
  const startDate = '2026-08-01';
  const endDate = '2026-08-14';
  const dates = listDates(startDate, endDate);
  const timestamp = now();
  const people: Array<[string, Participant['availability']]> = [
    ['Lucas', availabilityPattern(dates, [3, 9], [2, 10], [1, 11], [0, 12])],
    ['Emma', availabilityPattern(dates, [4, 10], [3], [2, 11], [1, 12])],
    ['Noah', availabilityPattern(dates, [3, 8], [9, 10], [2], [1, 11])],
    ['Léa', availabilityPattern(dates, [5, 11], [4], [3, 12], [2, 13])],
    ['Hugo', availabilityPattern(dates, [2, 7], [8, 9], [10])],
    ['Chloé', availabilityPattern(dates, [4, 9], [3, 10], [11])],
  ];

  return {
    groups: [
      {
        id: 'group_exemple',
        code: 'EXEMPLE',
        title: 'Vacances entre amis — exemple',
        startDate,
        endDate,
        minDays: 4,
        maxDays: 7,
        participants: people.map(([firstName, availability], index) => ({
          id: createId('participant'),
          firstName,
          availability,
          isCreator: index === 0,
          createdAt: timestamp,
          updatedAt: timestamp,
        })),
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    memberships: [],
  };
}

function seededDatabase(): LocalDatabase {
  const database = seedDatabase();
  database.groups.forEach(normalizeGroup);
  return database;
}

function oldestParticipant(group: Group): Participant | undefined {
  return [...group.participants].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt),
  )[0];
}

/**
 * Rétrocompatibilité locale : les groupes stockés avant le rôle créateur
 * n'ont pas creatorParticipantId. Le participant le plus ancien (à égalité,
 * le premier de la liste, donc l'ordre d'ajout) devient créateur.
 */
function normalizeGroup(group: Group): Group {
  const flagged = group.participants.find((participant) => participant.isCreator);
  const creator =
    group.participants.find((participant) => participant.id === group.creatorParticipantId) ??
    flagged ??
    oldestParticipant(group);
  group.creatorParticipantId = creator?.id;
  for (const participant of group.participants) {
    participant.isCreator = participant.id === group.creatorParticipantId;
  }
  return group;
}

export class LocalRepository implements QuandOnPartRepository {
  readonly mode = 'local' as const;

  private read(): LocalDatabase {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = seededDatabase();
        this.write(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw) as LocalDatabase;
      if (!Array.isArray(parsed.groups) || !Array.isArray(parsed.memberships)) {
        throw new Error('Base locale invalide');
      }
      parsed.groups.forEach(normalizeGroup);
      return parsed;
    } catch {
      const seeded = seededDatabase();
      this.write(seeded);
      return seeded;
    }
  }

  private write(database: LocalDatabase): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(database));
  }

  private findGroup(database: LocalDatabase, code: string): Group | undefined {
    const normalized = normalizeCode(code);
    return database.groups.find((group) => group.code === normalized);
  }

  private requireGroup(database: LocalDatabase, code: string): Group {
    const group = this.findGroup(database, code);
    if (!group) throw new Error('Aucun groupe ne correspond à ce code.');
    return group;
  }

  private touchMembership(
    database: LocalDatabase,
    group: Group,
    participantId: string,
    action: string,
  ): Membership {
    const timestamp = now();
    let membership = database.memberships.find(
      (item) => item.groupId === group.id && item.participantId === participantId,
    );
    if (!membership) {
      membership = {
        groupId: group.id,
        groupCode: group.code,
        participantId,
        firstSeenAt: timestamp,
        lastSeenAt: timestamp,
        lastAction: action,
      };
      database.memberships.push(membership);
    } else {
      membership.groupCode = group.code;
      membership.lastSeenAt = timestamp;
      membership.lastAction = action;
    }
    return membership;
  }

  private summary(database: LocalDatabase, membership: Membership): GroupSummary {
    const group = database.groups.find((item) => item.id === membership.groupId);
    if (!group) throw new Error('Groupe introuvable.');
    const membershipClone = clone(membership);
    membershipClone.isCreator = membership.participantId === group.creatorParticipantId;
    return {
      group: clone(group),
      membership: membershipClone,
      participant: clone(group.participants.find((item) => item.id === membership.participantId)),
    };
  }

  private generateCode(database: LocalDatabase): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      const code = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
      if (!database.groups.some((group) => group.code === code)) return code;
    }
    throw new Error('Impossible de générer un code de groupe unique.');
  }

  private membershipOf(database: LocalDatabase, group: Group): Membership | undefined {
    return database.memberships.find((item) => item.groupId === group.id);
  }

  private requireCreator(database: LocalDatabase, group: Group, action: string): Membership {
    const membership = this.membershipOf(database, group);
    if (!membership) {
      throw new Error('Rejoins d’abord ce groupe avec ton prénom pour le modifier.');
    }
    if (membership.participantId !== group.creatorParticipantId) {
      throw new Error(`Seul le créateur du groupe peut ${action}.`);
    }
    return membership;
  }

  async listMyGroups(): Promise<GroupSummary[]> {
    const database = this.read();
    return database.memberships
      .filter((membership) =>
        database.groups.some((group) => group.id === membership.groupId),
      )
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
      .map((membership) => this.summary(database, membership));
  }

  async createGroup(input: CreateGroupInput): Promise<GroupSummary> {
    const errors = validateGroupInput(input);
    if (errors.length) throw new Error(errors.join(' '));

    const database = this.read();
    const timestamp = now();
    const creator = makeParticipant(input.creatorFirstName?.trim() || 'Moi');
    creator.isCreator = true;
    const group: Group = {
      id: createId('group'),
      code: this.generateCode(database),
      title: input.title.trim(),
      startDate: input.startDate,
      endDate: input.endDate,
      minDays: input.minDays,
      maxDays: input.maxDays,
      participants: [creator],
      creatorParticipantId: creator.id,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    database.groups.push(group);
    const membership = this.touchMembership(database, group, creator.id, 'create_group');
    this.write(database);
    return this.summary(database, membership);
  }

  async getGroupByCode(code: string): Promise<Group | undefined> {
    const group = this.findGroup(this.read(), code);
    return group ? clone(group) : undefined;
  }

  async getMembership(code: string): Promise<Membership | undefined> {
    const database = this.read();
    const group = this.findGroup(database, code);
    if (!group) return undefined;
    const membership = database.memberships.find((item) => item.groupId === group.id);
    if (!membership) return undefined;
    const result = clone(membership);
    result.isCreator = membership.participantId === group.creatorParticipantId;
    return result;
  }

  async joinGroup(input: JoinGroupInput): Promise<GroupSummary> {
    const database = this.read();
    const group = this.requireGroup(database, input.code);

    const existingMembership = database.memberships.find((item) => item.groupId === group.id);
    if (existingMembership && !input.participantId && !input.firstName) {
      this.touchMembership(database, group, existingMembership.participantId, 'open_group');
      this.write(database);
      return this.summary(database, existingMembership);
    }

    let participant = input.participantId
      ? group.participants.find((item) => item.id === input.participantId)
      : undefined;

    if (!participant && input.firstName?.trim()) {
      participant = makeParticipant(input.firstName);
      group.participants.push(participant);
      group.updatedAt = now();
    }

    if (!participant) {
      throw new Error('Choisis ton prénom dans la liste ou ajoute-le au groupe.');
    }

    // Un appareil ne conserve qu'une appartenance principale par groupe.
    database.memberships = database.memberships.filter((item) => item.groupId !== group.id);
    const membership = this.touchMembership(database, group, participant.id, 'join_group');
    this.write(database);
    return this.summary(database, membership);
  }

  async addParticipant(code: string, firstName: string, linkDevice: boolean): Promise<Group> {
    if (!firstName.trim()) throw new Error('Le prénom est obligatoire.');
    const database = this.read();
    const group = this.requireGroup(database, code);
    const participant = makeParticipant(firstName);
    group.participants.push(participant);
    group.updatedAt = now();

    if (linkDevice) {
      database.memberships = database.memberships.filter((item) => item.groupId !== group.id);
      this.touchMembership(database, group, participant.id, 'add_participant');
    }
    this.write(database);
    return clone(group);
  }

  async saveAvailability(
    code: string,
    participantId: string,
    availability: Partial<Record<string, AvailabilityLevel>>,
  ): Promise<Group> {
    const database = this.read();
    const group = this.requireGroup(database, code);
    const participant = group.participants.find((item) => item.id === participantId);
    if (!participant) throw new Error('Participant introuvable.');

    const validDates = new Set(listDates(group.startDate, group.endDate));
    participant.availability = Object.fromEntries(
      Object.entries(availability).filter(([date, level]) => validDates.has(date) && Boolean(level)),
    ) as Participant['availability'];
    participant.updatedAt = now();
    group.updatedAt = participant.updatedAt;

    const membership = database.memberships.find(
      (item) => item.groupId === group.id && item.participantId === participantId,
    );
    if (membership) this.touchMembership(database, group, participantId, 'save_availability');

    this.write(database);
    return clone(group);
  }

  async renameParticipant(code: string, participantId: string, firstName: string): Promise<Group> {
    if (!firstName.trim()) throw new Error('Le prénom est obligatoire.');
    const database = this.read();
    const group = this.requireGroup(database, code);
    const participant = group.participants.find((item) => item.id === participantId);
    if (!participant) throw new Error('Participant introuvable.');
    participant.firstName = firstName.trim();
    participant.updatedAt = now();
    group.updatedAt = participant.updatedAt;
    this.write(database);
    return clone(group);
  }

  async deleteParticipant(code: string, participantId: string): Promise<Group> {
    const database = this.read();
    const group = this.requireGroup(database, code);
    const membership = this.membershipOf(database, group);
    if (!membership) {
      throw new Error('Rejoins d’abord ce groupe avec ton prénom pour le modifier.');
    }
    if (membership.participantId === participantId) {
      throw new Error('Pour te retirer toi-même, utilise « Quitter le groupe ».');
    }
    this.requireCreator(database, group, 'retirer un autre participant');
    if (!group.participants.some((item) => item.id === participantId)) {
      throw new Error('Participant introuvable.');
    }
    group.participants = group.participants.filter((item) => item.id !== participantId);
    group.updatedAt = now();
    database.memberships = database.memberships.filter(
      (item) => !(item.groupId === group.id && item.participantId === participantId),
    );
    normalizeGroup(group);
    this.write(database);
    return clone(group);
  }

  async updateGroup(code: string, input: UpdateGroupInput): Promise<Group> {
    const errors = validateGroupInput(input);
    if (errors.length) throw new Error(errors.join(' '));
    const database = this.read();
    const group = this.requireGroup(database, code);
    const membership = this.requireCreator(database, group, 'modifier le groupe');

    group.title = input.title.trim();
    group.startDate = input.startDate;
    group.endDate = input.endDate;
    group.minDays = input.minDays;
    group.maxDays = input.maxDays;
    // Fenêtre réduite : on nettoie les disponibilités hors fenêtre.
    for (const participant of group.participants) {
      participant.availability = Object.fromEntries(
        Object.entries(participant.availability).filter(
          ([date]) => date >= input.startDate && date <= input.endDate,
        ),
      ) as Participant['availability'];
    }
    group.updatedAt = now();
    this.touchMembership(database, group, membership.participantId, 'update_group');
    normalizeGroup(group);
    this.write(database);
    return clone(group);
  }

  async leaveGroup(code: string): Promise<LeaveGroupResult> {
    const database = this.read();
    const group = this.requireGroup(database, code);
    const membership = this.membershipOf(database, group);
    if (!membership) {
      throw new Error('Rejoins d’abord ce groupe avec ton prénom pour le modifier.');
    }
    const remaining = [...group.participants]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .filter((item) => item.id !== membership.participantId);

    if (!remaining.length) {
      database.groups = database.groups.filter((item) => item.id !== group.id);
      database.memberships = database.memberships.filter((item) => item.groupId !== group.id);
      this.write(database);
      return { groupDeleted: true, creatorTransferred: false };
    }

    let creatorTransferred = false;
    let newCreator: Participant | undefined;
    if (group.creatorParticipantId === membership.participantId) {
      newCreator = remaining[0];
      group.creatorParticipantId = newCreator.id;
      creatorTransferred = true;
    }
    group.participants = group.participants.filter(
      (item) => item.id !== membership.participantId,
    );
    group.updatedAt = now();
    database.memberships = database.memberships.filter(
      (item) => !(item.groupId === group.id && item.participantId === membership.participantId),
    );
    normalizeGroup(group);
    this.write(database);
    return {
      groupDeleted: false,
      creatorTransferred,
      newCreatorFirstName: newCreator?.firstName,
      group: clone(group),
    };
  }

  async deleteGroup(code: string): Promise<void> {
    const database = this.read();
    const group = this.requireGroup(database, code);
    this.requireCreator(database, group, 'supprimer le groupe');
    database.groups = database.groups.filter((item) => item.id !== group.id);
    database.memberships = database.memberships.filter((item) => item.groupId !== group.id);
    this.write(database);
  }
}
