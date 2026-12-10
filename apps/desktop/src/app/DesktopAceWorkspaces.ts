import {
  AcePersonSchema,
  AceTicketCommentSchema,
  AceTicketDetailSchema,
  AceProjectSchema,
  AceTicketSchema,
  AceWorkspaceSchema,
  type AceAssignees,
  type AceConnectionFailure,
  type AceProjects,
  type AceConnectionStatus,
  type AceTicketPage,
  type AceTicketPageRequest,
  type AceTicketDetailRequest,
  type AceTicketDetails,
  type AceWorkspaceList,
} from "@t3tools/contracts";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as Config from "effect/Config";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Base64 from "effect/encoding/Base64";
import { FetchHttpClient, HttpClient } from "effect/http";

import * as ElectronSafeStorage from "../electron/ElectronSafeStorage.ts";
import { trimmedString } from "./DesktopConfig.ts";
import * as DesktopEnvironment from "./DesktopEnvironment.ts";

type FailureReason = AceConnectionFailure["reason"];
type AceRoute =
  | "workspaces"
  | "tasks"
  | "tasks/resolve"
  | "comments"
  | "products/mine"
  | `workspaces/${string}/members`
  | `products/${string}`;

export class DesktopAceWorkspaces extends Context.Service<
  DesktopAceWorkspaces,
  {
    readonly getConnectionStatus: Effect.Effect<
      Exclude<AceConnectionStatus, AceConnectionFailure>,
      FailureReason
    >;
    readonly saveKey: (key: Redacted.Redacted<string>) => Effect.Effect<void, FailureReason>;
    readonly removeKey: Effect.Effect<void, FailureReason>;
    readonly listWorkspaces: Effect.Effect<
      Exclude<AceWorkspaceList, AceConnectionFailure>,
      FailureReason
    >;
    readonly listProjects: (
      workspaceId: string,
    ) => Effect.Effect<Exclude<AceProjects, AceConnectionFailure>, FailureReason>;
    readonly listTickets: (
      request: AceTicketPageRequest,
    ) => Effect.Effect<Exclude<AceTicketPage, AceConnectionFailure>, FailureReason>;
    readonly listAssignees: (
      workspaceId: string,
    ) => Effect.Effect<Exclude<AceAssignees, AceConnectionFailure>, FailureReason>;
    readonly getTicketDetails: (
      request: AceTicketDetailRequest,
    ) => Effect.Effect<Exclude<AceTicketDetails, AceConnectionFailure>, FailureReason>;
  }
>()("@t3tools/desktop/app/DesktopAceWorkspaces") {}

const configuredAce = Config.all({
  apiUrl: trimmedString("ACE_API_URL"),
  gatewayKey: Config.option(Config.Redacted("ACE_GATEWAY_API_KEY")),
  webUrl: trimmedString("ACE_WEB_URL"),
});

const CredentialJson = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.Literal(1),
    apiUrl: Schema.String,
    encryptedKey: Schema.String,
  }),
);
const decodeCredential = Schema.decodeUnknownEffect(CredentialJson);
const encodeCredential = Schema.encodeEffect(CredentialJson);
const decodeWorkspaces = Schema.decodeUnknownEffect(
  Schema.Struct({ data: Schema.Array(AceWorkspaceSchema) }),
);
const decodeTickets = Schema.decodeUnknownEffect(
  Schema.Struct({
    data: Schema.Array(
      Schema.Struct({
        ...AceTicketSchema.fields,
        updatedAt: Schema.optionalKey(Schema.NullOr(Schema.String)),
        assigneeIds: Schema.optionalKey(Schema.NullOr(Schema.Array(Schema.String))),
        assigneeId: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
    ),
    total: Schema.Int,
    page: Schema.Int,
    pageSize: Schema.Int,
  }),
);
const decodeProjects = Schema.decodeUnknownEffect(
  Schema.Struct({
    data: Schema.Array(
      Schema.Struct({
        id: AceProjectSchema.fields.id,
        key: Schema.optionalKey(Schema.NullOr(Schema.String)),
        name: Schema.String,
      }),
    ),
  }),
);
const decodeMembers = Schema.decodeUnknownEffect(
  Schema.Struct({
    data: Schema.Array(Schema.Struct({ user: AcePersonSchema })),
  }),
);
const decodeProductAccess = Schema.decodeUnknownEffect(
  Schema.Struct({
    role: Schema.NullOr(Schema.String),
    isAssignedProductManager: Schema.optionalKey(Schema.Boolean),
  }),
);
const decodeProject = Schema.decodeUnknownEffect(
  Schema.Struct({ key: Schema.String, name: Schema.String }),
);
const decodeTicketDetail = Schema.decodeUnknownEffect(AceTicketDetailSchema);
const decodeTicketComments = Schema.decodeUnknownEffect(
  Schema.Struct({ data: Schema.Array(AceTicketCommentSchema) }),
);

const PAGE_SIZE = 100;
const OPEN_STATUSES = "TODO,IN_PROGRESS,IN_REVIEW";
const unavailable = () => "unavailable" as const;
const invalidResponse = () => "invalid-response" as const;
const storageFailure = () => "storage" as const;
const insecureStorage = () => "secure-storage" as const;

function endpointLabel(route: AceRoute) {
  if (route.startsWith("workspaces/")) return "workspaces/:id/members";
  if (route === "products/mine") return route;
  if (route.startsWith("products/"))
    return route.endsWith("/my-access") ? "products/:id/my-access" : "products/:id";
  return route;
}

function endpoint(value: string) {
  const url = URL.parse(value);
  if (
    !url ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    return null;
  }
  url.pathname = url.pathname.replace(/\/+$/u, "") + "/";
  return url;
}

function toAceConfig(config: {
  readonly apiUrl: Option.Option<string>;
  readonly gatewayKey: Option.Option<Redacted.Redacted<string>>;
  readonly webUrl: Option.Option<string>;
}) {
  const base = endpoint(Option.getOrElse(config.apiUrl, () => ""));
  const web = endpoint(Option.getOrElse(config.webUrl, () => "https://ace.dexagroup.com"));
  return base && web ? { base, web, gatewayKey: config.gatewayKey } : null;
}
type AceConfig = NonNullable<ReturnType<typeof toAceConfig>>;

// Apps opened from a desktop menu do not inherit a shell's environment, so ACE settings can also
// live in this file in the state directory. The launch environment still wins per key, and the
// values stay out of process.env so agent and terminal child processes never inherit the gateway key.
export const ACE_ENV_FILE_NAME = "ace.env";

const make = Effect.gen(function* () {
  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  const safeStorage = yield* ElectronSafeStorage.ElectronSafeStorage;
  const http = yield* HttpClient.HttpClient;
  const platform = yield* HostProcess.Platform;
  const mutations = yield* Semaphore.make(1);
  const credentialPath = path.join(environment.stateDir, "ace-credential.json");
  const envFilePath = path.join(environment.stateDir, ACE_ENV_FILE_NAME);

  // Read on every call, so editing the file applies without restarting the app.
  const readConfig = Effect.gen(function* () {
    const contents = yield* fs.readFileString(envFilePath).pipe(
      Effect.catchIf(
        (error) => error._tag === "PlatformError" && error.reason._tag === "NotFound",
        () => Effect.succeed(""),
      ),
      Effect.mapError(() => "configuration" as const),
    );
    const launchEnvironment = yield* ConfigProvider.ConfigProvider;
    const config = yield* configuredAce
      .parse(ConfigProvider.orElse(launchEnvironment, ConfigProvider.fromDotEnvContents(contents)))
      .pipe(Effect.mapError(() => "configuration" as const));
    return toAceConfig(config);
  });

  const requireConfig = readConfig.pipe(
    Effect.filterOrFail(
      (config) => config !== null,
      () => "configuration" as const,
    ),
  );

  const readCredential = fs.readFileString(credentialPath).pipe(
    Effect.flatMap(decodeCredential),
    Effect.catchIf(
      (error) => error._tag === "PlatformError" && error.reason._tag === "NotFound",
      () => Effect.succeed(null),
    ),
    Effect.mapError(storageFailure),
  );

  const requireSecureStorage = Effect.gen(function* () {
    const available = yield* safeStorage.isEncryptionAvailable.pipe(
      Effect.mapError(insecureStorage),
    );
    if (!available) return yield* Effect.fail(insecureStorage());
    if (platform === "linux") {
      const backend = Option.getOrUndefined(yield* safeStorage.selectedStorageBackend);
      if (!backend || backend === "basic_text" || backend === "unknown") {
        return yield* Effect.fail(insecureStorage());
      }
    }
  });

  const loadConnection = Effect.fn("desktop.ace.loadConnection")(function* () {
    const credential = yield* readCredential;
    if (!credential) return yield* Effect.fail("needs-key" as const);
    const config = yield* requireConfig;
    if (credential.apiUrl !== config.base.href) {
      return yield* Effect.fail("needs-key" as const);
    }
    yield* requireSecureStorage;
    const encryptedKey = yield* Effect.fromResult(Base64.decode(credential.encryptedKey)).pipe(
      Effect.mapError(storageFailure),
    );
    const key = yield* safeStorage
      .decryptString(encryptedKey)
      .pipe(Effect.mapError(storageFailure));
    return { config, key: Redacted.make(key) };
  });

  const request = Effect.fn("desktop.ace.request")(
    function* (
      config: AceConfig,
      key: Redacted.Redacted<string>,
      route: AceRoute,
      urlParams?: Record<string, string>,
    ) {
      const gatewayKey = Option.getOrElse(
        config.gatewayKey.pipe(Option.map(Redacted.value)),
        () => "",
      ).trim();
      const headers = {
        Accept: "application/json",
        Authorization: "Bearer " + Redacted.value(key),
        ...(gatewayKey ? { "api-key": gatewayKey } : {}),
      };
      const startedAt = yield* Clock.currentTimeMillis;
      const response = yield* http
        .get(new URL(route, config.base), { headers, ...(urlParams ? { urlParams } : {}) })
        .pipe(Effect.mapError(unavailable));
      if (environment.isDevelopment) {
        yield* Effect.logInfo("ACE HTTP response", {
          endpoint: endpointLabel(route),
          page: urlParams?.page,
          memberProjectsOnly: urlParams?.filterMyProduct === "true",
          statuses: urlParams?.filterStatus,
          status: response.status,
          elapsedMs: (yield* Clock.currentTimeMillis) - startedAt,
        });
      }
      if (response.status === 401) return yield* Effect.fail("unauthorized" as const);
      if (response.status === 403) return yield* Effect.fail("forbidden" as const);
      if (response.status === 404) return yield* Effect.fail("not-found" as const);
      if (response.status < 200 || response.status >= 300) return yield* Effect.fail(unavailable());
      return yield* response.json.pipe(Effect.mapError(invalidResponse));
    },
    Effect.timeoutOrElse({ duration: "15 seconds", orElse: () => Effect.fail("timeout" as const) }),
    Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
    Effect.provideService(HttpClient.TracerDisabledWhen, () => true),
    (effect, _config, _key, route, urlParams) =>
      effect.pipe(
        Effect.tapError((reason) =>
          environment.isDevelopment
            ? Effect.logWarning("ACE HTTP request failed", {
                endpoint: endpointLabel(route),
                page: urlParams?.page,
                reason,
              })
            : Effect.void,
        ),
      ),
  );

  const fetchWorkspaces = (config: AceConfig, key: Redacted.Redacted<string>) =>
    request(config, key, "workspaces", undefined).pipe(
      Effect.flatMap(decodeWorkspaces),
      Effect.catchTags({ SchemaError: () => Effect.fail(invalidResponse()) }),
    );

  return DesktopAceWorkspaces.of({
    getConnectionStatus: Effect.gen(function* () {
      const credential = yield* readCredential;
      const config = yield* readConfig;
      return {
        state: "ready",
        configured: config !== null,
        hasSavedKey: credential !== null,
        keyMatchesEndpoint: config !== null && credential?.apiUrl === config.base.href,
      } as const;
    }),
    saveKey: Effect.fn("desktop.ace.saveKey")(function* (input: Redacted.Redacted<string>) {
      const personalKey = Redacted.value(input).trim();
      if (!/^(?:ace|accel)_live_[A-Za-z0-9_-]{9,128}$/u.test(personalKey)) {
        return yield* Effect.fail("invalid-key" as const);
      }
      const config = yield* requireConfig;
      yield* requireSecureStorage;
      yield* fetchWorkspaces(config, Redacted.make(personalKey));
      const encryptedKey = yield* safeStorage
        .encryptString(personalKey)
        .pipe(Effect.mapError(storageFailure));
      const contents = yield* encodeCredential({
        version: 1,
        apiUrl: config.base.href,
        encryptedKey: Base64.encode(encryptedKey),
      }).pipe(Effect.mapError(storageFailure));
      yield* writeFileStringAtomically({ filePath: credentialPath, contents }).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.mapError(storageFailure),
      );
    }, mutations.withPermit),
    removeKey: mutations.withPermit(
      fs.remove(credentialPath, { force: true }).pipe(Effect.mapError(storageFailure)),
    ),
    listWorkspaces: Effect.gen(function* () {
      const { config, key } = yield* loadConnection();
      const result = yield* fetchWorkspaces(config, key);
      return { state: "connected", workspaces: result.data, webUrl: config.web.href } as const;
    }),
    listAssignees: Effect.fn("desktop.ace.listAssignees")(function* (workspaceId) {
      const { config, key } = yield* loadConnection();
      const result = yield* request(
        config,
        key,
        `workspaces/${workspaceId}/members`,
        undefined,
      ).pipe(
        Effect.flatMap(decodeMembers),
        Effect.catchTags({ SchemaError: () => Effect.fail(invalidResponse()) }),
      );
      return { state: "connected", users: result.data.map((member) => member.user) } as const;
    }),
    listProjects: Effect.fn("desktop.ace.listProjects")(function* (workspaceId) {
      const { config, key } = yield* loadConnection();
      const result = yield* request(config, key, "products/mine", { workspaceId }).pipe(
        Effect.flatMap(decodeProjects),
        Effect.catchTags({ SchemaError: () => Effect.fail(invalidResponse()) }),
      );
      return {
        state: "connected",
        projects: result.data.map((project) => ({
          id: project.id,
          key: project.key?.trim() || project.id.slice(0, 8),
          name: project.name,
        })),
      } as const;
    }),
    getTicketDetails: Effect.fn("desktop.ace.getTicketDetails")(function* ({
      productId,
      reference,
    }: AceTicketDetailRequest) {
      const { config, key } = yield* loadConnection();
      const access = yield* request(config, key, `products/${productId}/my-access`, undefined).pipe(
        Effect.flatMap(decodeProductAccess),
        Effect.catchTags({ SchemaError: () => Effect.fail(invalidResponse()) }),
      );
      if (environment.isDevelopment) {
        yield* Effect.logInfo("ACE product access", {
          role: access.role,
          assignedManager: access.isAssignedProductManager === true,
        });
      }
      // Older ACE releases keep some members only in product_managers (role null, assigned manager).
      if (access.role === null && access.isAssignedProductManager !== true)
        return yield* Effect.fail("forbidden" as const);
      const { project, ticket } = yield* Effect.all(
        {
          project: request(config, key, `products/${productId}`, undefined).pipe(
            Effect.flatMap(decodeProject),
          ),
          ticket: request(config, key, "tasks/resolve", { productId, ref: reference }).pipe(
            Effect.flatMap(decodeTicketDetail),
          ),
        },
        { concurrency: 2 },
      ).pipe(Effect.catchTags({ SchemaError: () => Effect.fail(invalidResponse()) }));
      if (ticket.productId !== productId) return yield* Effect.fail("not-found" as const);
      const comments = yield* request(config, key, "comments", { taskId: ticket.id }).pipe(
        Effect.flatMap(decodeTicketComments),
        Effect.map((result) => result.data),
        Effect.orElseSucceed(() => null),
      );
      return { state: "connected", project, ticket, comments, webUrl: config.web.href } as const;
    }),
    listTickets: Effect.fn("desktop.ace.listTickets")(function* (
      ticketRequest: AceTicketPageRequest,
    ) {
      const { workspaceId, productId, page } = ticketRequest;
      const { config, key } = yield* loadConnection();
      const statusParams =
        ticketRequest.status === "open"
          ? { filterStatus: OPEN_STATUSES, sortBy: "updatedAt" }
          : {
              filterStatus: "DONE",
              // Day-aligned so every page of one load shares the same cutoff.
              filterCreatedFrom: DateTime.formatIso(
                DateTime.subtract(DateTime.startOf(yield* DateTime.now, "day"), {
                  days: ticketRequest.createdWithinDays,
                }),
              ),
              sortBy: "createdAt",
            };
      const result = yield* request(config, key, "tasks", {
        workspaceId,
        allTasks: "true",
        filterMyProduct: "true",
        filterProductId: productId,
        ...statusParams,
        sortDir: "desc",
        page: String(page),
        pageSize: String(PAGE_SIZE),
      }).pipe(
        Effect.flatMap(decodeTickets),
        Effect.catchTags({ SchemaError: () => Effect.fail(invalidResponse()) }),
      );
      const lastPage = page * result.pageSize >= result.total;
      if (
        result.page !== page ||
        result.pageSize < 1 ||
        result.total < 0 ||
        (!lastPage && result.data.length === 0)
      ) {
        return yield* Effect.fail(invalidResponse());
      }
      if (environment.isDevelopment) {
        yield* Effect.logInfo("ACE ticket page received", {
          page,
          tickets: result.data.length,
          total: result.total,
        });
      }
      return {
        state: "connected",
        tickets: result.data.map(({ assigneeId, assigneeIds, updatedAt, ...ticket }) => ({
          ...ticket,
          updatedAt: updatedAt ?? null,
          assigneeIds: assigneeIds?.length ? assigneeIds : assigneeId ? [assigneeId] : [],
        })),
        total: result.total,
        nextPage: lastPage ? null : page + 1,
      } as const;
    }),
  });
});

export const layer = Layer.effect(DesktopAceWorkspaces, make).pipe(
  Layer.provide(FetchHttpClient.layer),
);
