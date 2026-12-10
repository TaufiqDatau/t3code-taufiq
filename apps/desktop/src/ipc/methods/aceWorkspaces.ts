import {
  AceAssigneesRequestSchema,
  AceAssigneesSchema,
  AceConnectionStatusSchema,
  AceKeyMutationSchema,
  AceProjectsRequestSchema,
  AceProjectsSchema,
  AceTicketPageRequestSchema,
  AceTicketPageSchema,
  AceTicketDetailRequestSchema,
  AceTicketDetailsSchema,
  AceWorkspaceListSchema,
  type AceConnectionFailure,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as DesktopAceWorkspaces from "../../app/DesktopAceWorkspaces.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

const failureResult = (reason: AceConnectionFailure["reason"]) =>
  Effect.succeed({ state: "error", reason } satisfies AceConnectionFailure);
const successResult = { state: "success" } as const;

export const getConnectionStatus = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.GET_ACE_CONNECTION_STATUS_CHANNEL,
  payload: Schema.Void,
  result: AceConnectionStatusSchema,
  handler: () =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.getConnectionStatus.pipe(Effect.catch(failureResult)),
    ),
});

export const saveKey = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.SAVE_ACE_KEY_CHANNEL,
  payload: Schema.RedactedFromValue(Schema.String),
  result: AceKeyMutationSchema,
  handler: (key) =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.saveKey(key).pipe(Effect.as(successResult), Effect.catch(failureResult)),
    ),
});

export const removeKey = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.REMOVE_ACE_KEY_CHANNEL,
  payload: Schema.Void,
  result: AceKeyMutationSchema,
  handler: () =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.removeKey.pipe(Effect.as(successResult), Effect.catch(failureResult)),
    ),
});

export const listWorkspaces = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.LIST_ACE_WORKSPACES_CHANNEL,
  payload: Schema.Void,
  result: AceWorkspaceListSchema,
  handler: () =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.listWorkspaces.pipe(Effect.catch(failureResult)),
    ),
});

export const listProjects = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.LIST_ACE_PROJECTS_CHANNEL,
  payload: AceProjectsRequestSchema,
  result: AceProjectsSchema,
  handler: ({ workspaceId }) =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.listProjects(workspaceId).pipe(Effect.catch(failureResult)),
    ),
});

export const listTickets = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.LIST_ACE_TICKETS_CHANNEL,
  payload: AceTicketPageRequestSchema,
  result: AceTicketPageSchema,
  handler: (request) =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.listTickets(request).pipe(Effect.catch(failureResult)),
    ),
});

export const listAssignees = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.LIST_ACE_ASSIGNEES_CHANNEL,
  payload: AceAssigneesRequestSchema,
  result: AceAssigneesSchema,
  handler: ({ workspaceId }) =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.listAssignees(workspaceId).pipe(Effect.catch(failureResult)),
    ),
});

export const getTicketDetails = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.GET_ACE_TICKET_DETAILS_CHANNEL,
  payload: AceTicketDetailRequestSchema,
  result: AceTicketDetailsSchema,
  handler: (request) =>
    DesktopAceWorkspaces.DesktopAceWorkspaces.use((service) =>
      service.getTicketDetails(request).pipe(Effect.catch(failureResult)),
    ),
});
