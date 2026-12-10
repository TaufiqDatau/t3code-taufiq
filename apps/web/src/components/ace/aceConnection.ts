import type {
  AceConnectionFailure,
  AceKeyMutation,
  AceTicket,
  AceTicketDetailRequest,
  AceTicketPage,
  AceTicketPageRequest,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { Atom } from "effect/reactivity";

import { appAtomRegistry } from "~/rpc/atomRegistry";

export const aceConnectionVersionAtom = Atom.make(0).pipe(Atom.keepAlive);

export function hasAceConnectionBridge() {
  const bridge = window.desktopBridge;
  return Boolean(bridge?.getAceConnectionStatus && bridge.saveAceKey && bridge.removeAceKey);
}

function readAce<A>(read: () => Promise<A>) {
  return Atom.make(Effect.tryPromise({ try: read, catch: () => "unavailable" as const }));
}

export const aceConnectionStatusQuery = Atom.family((_version: number) =>
  readAce(() => window.desktopBridge!.getAceConnectionStatus!()),
);

export const aceWorkspacesQuery = Atom.family((_version: number) =>
  readAce(() => window.desktopBridge!.listAceWorkspaces!()),
);

export const aceAssigneesQuery = Atom.family(
  ({ workspaceId }: { readonly version: number; readonly workspaceId: string }) =>
    readAce(() => window.desktopBridge!.listAceAssignees!(workspaceId)),
);

export const aceProjectsQuery = Atom.family(
  ({ workspaceId }: { readonly version: number; readonly workspaceId: string }) =>
    readAce(() => window.desktopBridge!.listAceProjects!(workspaceId)),
);

export const aceTicketDetailsQuery = Atom.family(
  ({ productId, reference }: AceTicketDetailRequest & { readonly version: number }) =>
    readAce(() => window.desktopBridge!.getAceTicketDetails!({ productId, reference })),
);

type TicketLoad = {
  readonly tickets: readonly AceTicket[] | null;
  readonly total: number;
  readonly loadingMore: boolean;
  readonly failure: AceConnectionFailure["reason"] | null;
};

export type AceTicketScope = AceTicketPageRequest extends infer Request
  ? Request extends AceTicketPageRequest
    ? Omit<Request, "page">
    : never
  : never;

const fetchTicketPage = (scope: AceTicketScope, page: number) =>
  Effect.tryPromise({
    try: () => window.desktopBridge!.listAceTickets!({ ...scope, page }),
    catch: () => "unavailable" as const,
  }).pipe(
    Effect.catch((reason) => Effect.succeed({ state: "error", reason } satisfies AceTicketPage)),
  );

const ticketPages = (scope: AceTicketScope) =>
  Stream.suspend(() => {
    const tickets = new Map<string, AceTicket>();
    return Stream.unfold<{ page: number | null; total: number }, TicketLoad, never, never>(
      { page: 1, total: 0 },
      ({ page, total }) =>
        Effect.gen(function* () {
          if (page === null) return undefined;
          const result = yield* fetchTicketPage(scope, page);
          if (result.state === "error") {
            const canShowPartial =
              result.reason === "timeout" ||
              result.reason === "unavailable" ||
              result.reason === "invalid-response";
            return [
              {
                tickets: canShowPartial && tickets.size > 0 ? [...tickets.values()] : null,
                total,
                loadingMore: false,
                failure: result.reason,
              } satisfies TicketLoad,
              { page: null, total },
            ] as const;
          }
          for (const ticket of result.tickets) tickets.set(ticket.id, ticket);
          return [
            {
              tickets: [...tickets.values()],
              total: result.total,
              loadingMore: result.nextPage !== null,
              failure: null,
            } satisfies TicketLoad,
            { page: result.nextPage, total: result.total },
          ] as const;
        }),
    );
  });

export const aceTicketsQuery = Atom.family(
  ({ version: _version, ...scope }: AceTicketScope & { readonly version: number }) =>
    Atom.make(ticketPages(scope)),
);

export async function changeAceKey(action: () => Promise<AceKeyMutation>): Promise<AceKeyMutation> {
  const result = await action().catch(() => ({ state: "error", reason: "storage" }) as const);
  if (result.state === "success")
    appAtomRegistry.update(aceConnectionVersionAtom, (version) => version + 1);
  return result;
}
