import type {
  AvailabilityLevel,
  CreateGroupInput,
  Group,
  GroupSummary,
  JoinGroupInput,
  LeaveGroupResult,
  Membership,
  UpdateGroupInput,
} from '../domain/types';
import type { QuandOnPartRepository } from './repository';

interface ApiErrorBody {
  error?: string;
}

export class HttpRepository implements QuandOnPartRepository {
  readonly mode = 'remote' as const;

  constructor(
    private readonly baseUrl: string,
    private readonly deviceToken: string,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Token': this.deviceToken,
        ...(init.headers ?? {}),
      },
    });

    if (response.status === 204) return undefined as T;
    const body = (await response.json().catch(() => ({}))) as ApiErrorBody & T;
    if (!response.ok) {
      throw new Error(body.error || `Erreur serveur (${response.status}).`);
    }
    return body;
  }

  listMyGroups(): Promise<GroupSummary[]> {
    return this.request('/api/my-groups');
  }

  createGroup(input: CreateGroupInput): Promise<GroupSummary> {
    return this.request('/api/groups', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  async getGroupByCode(code: string): Promise<Group | undefined> {
    try {
      return await this.request(`/api/groups/${encodeURIComponent(code.trim().toUpperCase())}`);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Aucun groupe')) return undefined;
      throw error;
    }
  }

  async getMembership(code: string): Promise<Membership | undefined> {
    const summaries = await this.listMyGroups();
    return summaries.find(
      (summary) => summary.group.code === code.trim().toUpperCase(),
    )?.membership;
  }

  joinGroup(input: JoinGroupInput): Promise<GroupSummary> {
    return this.request(`/api/groups/${encodeURIComponent(input.code.trim().toUpperCase())}/join`, {
      method: 'POST',
      body: JSON.stringify({
        participantId: input.participantId,
        firstName: input.firstName,
      }),
    });
  }

  addParticipant(code: string, firstName: string, linkDevice: boolean): Promise<Group> {
    return this.request(`/api/groups/${encodeURIComponent(code)}/participants`, {
      method: 'POST',
      body: JSON.stringify({ firstName, linkDevice }),
    });
  }

  saveAvailability(
    code: string,
    participantId: string,
    availability: Partial<Record<string, AvailabilityLevel>>,
  ): Promise<Group> {
    return this.request(
      `/api/groups/${encodeURIComponent(code)}/participants/${encodeURIComponent(participantId)}/availability`,
      {
        method: 'PUT',
        body: JSON.stringify({ availability }),
      },
    );
  }

  renameParticipant(code: string, participantId: string, firstName: string): Promise<Group> {
    return this.request(
      `/api/groups/${encodeURIComponent(code)}/participants/${encodeURIComponent(participantId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ firstName }),
      },
    );
  }

  deleteParticipant(code: string, participantId: string): Promise<Group> {
    return this.request(
      `/api/groups/${encodeURIComponent(code)}/participants/${encodeURIComponent(participantId)}`,
      { method: 'DELETE' },
    );
  }

  updateGroup(code: string, input: UpdateGroupInput): Promise<Group> {
    return this.request(`/api/groups/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  }

  leaveGroup(code: string): Promise<LeaveGroupResult> {
    return this.request(`/api/groups/${encodeURIComponent(code)}/leave`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  async deleteGroup(code: string): Promise<void> {
    await this.request(`/api/groups/${encodeURIComponent(code)}`, { method: 'DELETE' });
  }
}
