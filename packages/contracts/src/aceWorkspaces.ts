import * as Schema from "effect/Schema";

export const AceWorkspaceSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
});

export const AceTicketSchema = Schema.Struct({
  id: Schema.String,
  productId: Schema.String,
  productKey: Schema.String,
  productName: Schema.String,
  number: Schema.Int,
  title: Schema.String,
  status: Schema.String,
  type: Schema.NullOr(Schema.String),
  priority: Schema.NullOr(Schema.String),
  dueDate: Schema.NullOr(Schema.String),
  sprintName: Schema.NullOr(Schema.String),
  updatedAt: Schema.NullOr(Schema.String),
  assigneeIds: Schema.Array(Schema.String),
});
export type AceTicket = typeof AceTicketSchema.Type;

export const AceConnectionFailureSchema = Schema.Struct({
  state: Schema.Literal("error"),
  reason: Schema.Literals([
    "configuration",
    "needs-key",
    "invalid-key",
    "unauthorized",
    "forbidden",
    "not-found",
    "unavailable",
    "timeout",
    "invalid-response",
    "secure-storage",
    "storage",
  ]),
});
export type AceConnectionFailure = typeof AceConnectionFailureSchema.Type;

export const AceConnectionStatusSchema = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("ready"),
    configured: Schema.Boolean,
    hasSavedKey: Schema.Boolean,
    keyMatchesEndpoint: Schema.Boolean,
  }),
  AceConnectionFailureSchema,
]);
export type AceConnectionStatus = typeof AceConnectionStatusSchema.Type;

export const AceKeyMutationSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literal("success") }),
  AceConnectionFailureSchema,
]);
export type AceKeyMutation = typeof AceKeyMutationSchema.Type;

export const AceWorkspaceListSchema = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("connected"),
    workspaces: Schema.Array(AceWorkspaceSchema),
    webUrl: Schema.String,
  }),
  AceConnectionFailureSchema,
]);
export type AceWorkspaceList = typeof AceWorkspaceListSchema.Type;

const AceWorkspaceId = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu),
);

const AceProjectId = Schema.String.check(Schema.isPattern(/^[a-z0-9_-]{1,128}$/iu));

export const AceProjectSchema = Schema.Struct({
  id: AceProjectId,
  key: Schema.String,
  name: Schema.String,
});
export type AceProject = typeof AceProjectSchema.Type;

export const AceProjectsRequestSchema = Schema.Struct({ workspaceId: AceWorkspaceId });
export const AceProjectsSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literal("connected"), projects: Schema.Array(AceProjectSchema) }),
  AceConnectionFailureSchema,
]);
export type AceProjects = typeof AceProjectsSchema.Type;

export const ACE_DONE_CREATED_WITHIN_DAYS = [7, 30, 90] as const;

const AceTicketPageScope = {
  workspaceId: AceWorkspaceId,
  productId: AceProjectId,
  page: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
};

export const AceTicketPageRequestSchema = Schema.Union([
  Schema.Struct({ ...AceTicketPageScope, status: Schema.Literal("open") }),
  Schema.Struct({
    ...AceTicketPageScope,
    status: Schema.Literal("done"),
    createdWithinDays: Schema.Literals(ACE_DONE_CREATED_WITHIN_DAYS),
  }),
]);
export type AceTicketPageRequest = typeof AceTicketPageRequestSchema.Type;

export const AceTicketPageSchema = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("connected"),
    tickets: Schema.Array(AceTicketSchema),
    total: Schema.Int,
    nextPage: Schema.NullOr(Schema.Int),
  }),
  AceConnectionFailureSchema,
]);
export type AceTicketPage = typeof AceTicketPageSchema.Type;

export const AcePersonSchema = Schema.Struct({ id: Schema.String, name: Schema.String });

export const AceAssigneesRequestSchema = Schema.Struct({ workspaceId: AceWorkspaceId });
export const AceAssigneesSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literal("connected"), users: Schema.Array(AcePersonSchema) }),
  AceConnectionFailureSchema,
]);
export type AceAssignees = typeof AceAssigneesSchema.Type;

export const AceTicketDetailRequestSchema = Schema.Struct({
  productId: AceProjectId,
  reference: Schema.String.check(Schema.isPattern(/^[a-z0-9_-]{1,128}-T-[0-9]{1,12}$/iu)),
});
export type AceTicketDetailRequest = typeof AceTicketDetailRequestSchema.Type;

export const AceTicketDetailSchema = Schema.Struct({
  id: Schema.String,
  productId: Schema.String,
  number: Schema.Int,
  title: Schema.String,
  description: Schema.NullOr(Schema.String),
  status: Schema.String,
  type: Schema.NullOr(Schema.String),
  priority: Schema.NullOr(Schema.String),
  dueDate: Schema.NullOr(Schema.String),
  sprintName: Schema.NullOr(Schema.String),
  createdAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
  updatedAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
  assignees: Schema.Array(AcePersonSchema),
  creator: Schema.optionalKey(Schema.NullOr(AcePersonSchema)),
});

export const AceTicketCommentSchema = Schema.Struct({
  id: Schema.String,
  body: Schema.String,
  createdAt: Schema.String,
  author: AcePersonSchema,
});

export const AceTicketDetailsSchema = Schema.Union([
  Schema.Struct({
    state: Schema.Literal("connected"),
    ticket: AceTicketDetailSchema,
    project: Schema.Struct({ key: Schema.String, name: Schema.String }),
    comments: Schema.NullOr(Schema.Array(AceTicketCommentSchema)),
    webUrl: Schema.String,
  }),
  AceConnectionFailureSchema,
]);
export type AceTicketDetails = typeof AceTicketDetailsSchema.Type;
