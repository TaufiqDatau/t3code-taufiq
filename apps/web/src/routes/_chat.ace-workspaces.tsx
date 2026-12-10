import { createFileRoute } from "@tanstack/react-router";
import { AceTicketDetailRequestSchema, type AceTicketDetailRequest } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { AceWorkspacesPage } from "../components/ace/AceWorkspacesPage";

const isTicketDetailRequest = Schema.is(AceTicketDetailRequestSchema);

export const Route = createFileRoute("/_chat/ace-workspaces")({
  validateSearch: (search): Partial<AceTicketDetailRequest> =>
    isTicketDetailRequest(search)
      ? { productId: search.productId, reference: search.reference }
      : {},
  component: AceWorkspacesRoute,
});

function AceWorkspacesRoute() {
  const { productId, reference } = Route.useSearch();
  return <AceWorkspacesPage detail={productId && reference ? { productId, reference } : null} />;
}
