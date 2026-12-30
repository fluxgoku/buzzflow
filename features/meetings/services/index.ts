import { appConfig } from "@/lib/config";
import { SEED_MEETINGS } from "@/data/mock";
import {
  buildWorkspaceHeaders,
  businessApiClient,
  type ApiPaginatedResponse,
} from "@/services/business-api";
import type { QueryParams } from "@/types";
import type {
  EntityId,
  Meeting,
  MeetingPlatform,
  MeetingStatus,
  MeetingType,
} from "../types";

export interface ApiMeetingDto {
  id: string;
  workspace_id: string;
  customer_id: string | null;
  customer_name: string;
  title: string;
  description: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  location: string;
  platform: MeetingPlatform;
  meeting_type: MeetingType;
  meeting_link: string;
  status: MeetingStatus;
  created_at: string;
  updated_at: string;
}

export type MeetingPayload = Omit<
  Meeting,
  "id" | "createdAt" | "updatedAt" | "workspaceId"
>;

function mapMeetingFromApi(dto: ApiMeetingDto): Meeting {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    customerId: dto.customer_id ?? undefined,
    customer: dto.customer_name,
    title: dto.title,
    description: dto.description,
    date: dto.meeting_date,
    time: dto.start_time,
    endTime: dto.end_time,
    location: dto.location,
    platform: dto.platform,
    meetingType: dto.meeting_type,
    meetingLink: dto.meeting_link,
    status: dto.status,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function mapMeetingToApi(input: MeetingPayload) {
  return {
    customer_id: input.customerId ? String(input.customerId) : null,
    title: input.title,
    description: input.description ?? "",
    meeting_date: input.date,
    start_time: input.time,
    end_time: input.endTime ?? "",
    location: input.location || "Online",
    platform: input.platform,
    meeting_type: input.meetingType ?? "Client Call",
    meeting_link: input.meetingLink ?? "",
    status: input.status,
  };
}

export const meetingsService = {
  async list(workspaceId?: string | null, params?: QueryParams): Promise<Meeting[]> {
    if (appConfig.useMockData) {
      return [...SEED_MEETINGS];
    }
    const res = await businessApiClient.get<ApiPaginatedResponse<ApiMeetingDto>>(
      "/meetings",
      {
        headers: buildWorkspaceHeaders(workspaceId),
        params: { page_size: 200, ...params },
      }
    );
    return res.items.map(mapMeetingFromApi);
  },

  async create(
    workspaceId: string | null | undefined,
    input: MeetingPayload
  ): Promise<Meeting> {
    const dto = await businessApiClient.post<ApiMeetingDto>(
      "/meetings",
      mapMeetingToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapMeetingFromApi(dto);
  },

  async update(
    workspaceId: string | null | undefined,
    id: EntityId,
    input: MeetingPayload
  ): Promise<Meeting> {
    const dto = await businessApiClient.patch<ApiMeetingDto>(
      `/meetings/${id}`,
      mapMeetingToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapMeetingFromApi(dto);
  },

  async remove(workspaceId: string | null | undefined, id: EntityId): Promise<void> {
    await businessApiClient.delete(`/meetings/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },
};
