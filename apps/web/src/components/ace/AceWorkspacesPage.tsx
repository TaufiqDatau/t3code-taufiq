import {
  ACE_DONE_CREATED_WITHIN_DAYS,
  type AceConnectionFailure,
  type AceTicket,
  type AceTicketDetailRequest,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import { plural, T, useGT } from "gt-react";
import {
  CalendarDaysIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  Clock3Icon,
  Columns3Icon,
  FolderIcon,
  HistoryIcon,
  Layers3Icon,
  RefreshCwIcon,
  SearchIcon,
  UserRoundIcon,
} from "lucide-react";
import { useDeferredValue, useState } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { workspaceAreaProps } from "~/lib/workspaceFocus";
import { useEnvironmentQuery } from "~/state/query";
import { SidebarInset } from "../ui/sidebar";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { AceKeyForm, useAceConnectionMessages } from "./AceKeyForm";
import { AceTicketDetails } from "./AceTicketDetails";
import {
  aceAssigneesQuery,
  aceConnectionVersionAtom,
  aceProjectsQuery,
  aceTicketsQuery,
  aceWorkspacesQuery,
  hasAceConnectionBridge,
} from "./aceConnection";
import { readableValue, ticketReference } from "./aceTicketLabels";

const COLUMNS = [
  {
    status: "TODO",
    icon: CircleDashedIcon,
    color: "text-secondary-label",
    surface: "border-border bg-muted/70",
  },
  {
    status: "IN_PROGRESS",
    icon: Clock3Icon,
    color: "text-info-foreground",
    surface: "border-info/25 bg-info/8 dark:bg-info/12",
  },
  {
    status: "IN_REVIEW",
    icon: CircleDotIcon,
    color: "text-warning-foreground",
    surface: "border-warning/25 bg-warning/8 dark:bg-warning/12",
  },
];
const DONE_COLUMN = {
  status: "DONE",
  icon: CircleCheckIcon,
  color: "text-success-foreground",
  surface: "border-success/25 bg-success/8 dark:bg-success/12",
};
const DONE_HIDDEN = "hidden";
type DoneWindow = (typeof ACE_DONE_CREATED_WITHIN_DAYS)[number];
const ALL_ASSIGNEES = "all";
const UNASSIGNED = "unassigned";
const VISIBLE_TICKETS_PER_COLUMN = 50;

function shortDate(value: string | null, timeZone?: "UTC") {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time)
    ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone }).format(time)
    : null;
}

function TicketCard({ ticket }: { ticket: AceTicket }) {
  const gt = useGT();
  const reference = ticketReference(ticket);
  const dueDate = ticket.dueDate && /^\d{4}-\d{2}-\d{2}/u.exec(ticket.dueDate)?.[0];
  const dueLabel = shortDate(dueDate || null, "UTC");
  const updatedLabel = shortDate(ticket.updatedAt);
  const cardClass = "block rounded-xl border border-border bg-card p-3 text-card-foreground";
  const content = (
    <>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="shrink-0 font-mono tabular-nums">{reference}</span>
        <span className="min-w-0 flex-1 truncate text-right">
          {ticket.type ? readableValue(ticket.type) : null}
        </span>
        <ChevronRightIcon aria-hidden className="size-3.5 shrink-0" />
      </div>
      <p className="mt-2 text-sm leading-5 font-medium wrap-anywhere">{ticket.title}</p>
      <div className="mt-2.5 flex items-center gap-2 text-xs text-muted-foreground">
        {updatedLabel && ticket.updatedAt ? (
          <time
            dateTime={ticket.updatedAt}
            aria-label={gt`Updated ${{ date: updatedLabel }}`}
            className="flex min-w-0 flex-1 items-center gap-1"
          >
            <HistoryIcon aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{updatedLabel}</span>
          </time>
        ) : (
          <span className="flex-1" />
        )}
        {dueLabel && dueDate ? (
          <time
            dateTime={dueDate}
            aria-label={gt`Due ${{ date: dueLabel }}`}
            className="flex shrink-0 items-center gap-1"
          >
            <CalendarDaysIcon aria-hidden className="size-3.5" />
            {dueLabel}
          </time>
        ) : null}
      </div>
      {ticket.priority || ticket.sprintName ? (
        <div className="mt-2 flex items-center gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
          {ticket.priority && <span className="shrink-0">{readableValue(ticket.priority)}</span>}
          {ticket.sprintName && (
            <span className="min-w-0 flex-1 truncate text-right">{ticket.sprintName}</span>
          )}
        </div>
      ) : null}
    </>
  );

  return (
    <Link
      to="/ace-workspaces"
      search={{ productId: ticket.productId, reference }}
      preload={false}
      aria-label={gt`Open ${{ reference }}, ${{ title: ticket.title }}`}
      className={cn(
        cardClass,
        "transition-colors hover:border-ring/50 hover:bg-accent/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
      )}
    >
      {content}
    </Link>
  );
}

function TicketColumn({
  label,
  column: { icon: Icon, color, surface },
  tickets,
  loading = false,
}: {
  label: string;
  column: (typeof COLUMNS)[number];
  tickets: readonly AceTicket[];
  loading?: boolean;
}) {
  const [limit, setLimit] = useState(VISIBLE_TICKETS_PER_COLUMN);
  return (
    <section aria-label={label} className={cn("min-w-0 rounded-xl border px-2.5 pb-2.5", surface)}>
      <header className={cn("flex h-11 items-center gap-2 px-1.5", color)}>
        <Icon aria-hidden className="size-4 shrink-0" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</h2>
        <span className="shrink-0 text-xs tabular-nums">{tickets.length}</span>
      </header>
      {tickets.length ? (
        <ul className="space-y-2">
          {tickets.slice(0, limit).map((ticket) => (
            <li key={ticket.id}>
              <TicketCard ticket={ticket} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
          {loading ? <T>Loading tickets…</T> : <T>No tickets</T>}
        </p>
      )}
      {tickets.length > limit && (
        <div className="flex justify-center pt-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLimit(limit + VISIBLE_TICKETS_PER_COLUMN)}
          >
            <T>Show more tickets</T>
          </Button>
        </div>
      )}
    </section>
  );
}

function BoardSkeleton() {
  return (
    <div aria-hidden className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      {COLUMNS.map(({ status, color, surface }) => (
        <div key={status} className={cn("space-y-3 rounded-xl border p-3", surface)}>
          <div className={cn("my-2 h-3 w-24 rounded bg-current opacity-15", color)} />
          <div className="h-24 rounded-xl border border-border bg-card" />
          <div className="h-24 rounded-xl border border-border bg-card" />
        </div>
      ))}
    </div>
  );
}

function ConnectionError({
  reason,
  retry,
}: {
  reason: AceConnectionFailure["reason"];
  retry: () => void;
}) {
  const messages = useAceConnectionMessages();
  return (
    <div role="alert" className="rounded-xl border border-border bg-card p-5">
      <p className="text-sm font-semibold">
        <T>Couldn’t load ACE data</T>
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{messages[reason]}</p>
      <Button className="mt-3" size="sm" variant="outline" onClick={retry}>
        <T>Try again</T>
      </Button>
    </div>
  );
}

export function AceWorkspacesPage({ detail }: { readonly detail: AceTicketDetailRequest | null }) {
  const gt = useGT();
  const version = useAtomValue(aceConnectionVersionAtom);
  return (
    <SidebarInset
      {...workspaceAreaProps("ace-workspaces", 1, gt`ACE workspaces`)}
      className="h-dvh min-h-0 overflow-hidden"
    >
      <WorkspacePageHeader
        electron={isElectron}
        className="border-b border-ace-accent/20 bg-ace-accent/20 text-ace-accent"
      >
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Columns3Icon aria-hidden className="size-4 shrink-0" />
          <T>ACE workspaces</T>
        </span>
      </WorkspacePageHeader>
      <AceBoard key={version} version={version} detail={detail} />
    </SidebarInset>
  );
}

function AceBoard({
  version,
  detail,
}: {
  readonly version: number;
  readonly detail: AceTicketDetailRequest | null;
}) {
  const gt = useGT();
  const available = hasAceConnectionBridge();
  const {
    data: account,
    isPending: loadingWorkspaces,
    refresh: refreshWorkspaces,
    error: workspaceError,
  } = useEnvironmentQuery(available ? aceWorkspacesQuery(version) : null);
  const [workspaceId, setWorkspaceId] = useState("");
  const [productId, setProductId] = useState<string | null>(null);
  const [assigneeId, setAssigneeId] = useState(ALL_ASSIGNEES);
  const [doneWindow, setDoneWindow] = useState<DoneWindow | null>(null);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim().toLowerCase());
  const workspaces = account?.state === "connected" ? account.workspaces : [];
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId) ?? workspaces[0];
  const {
    data: projectList,
    isPending: loadingProjects,
    refresh: refreshProjects,
    error: projectsError,
  } = useEnvironmentQuery(
    workspace ? aceProjectsQuery({ version, workspaceId: workspace.id }) : null,
  );
  const projects =
    projectList?.state === "connected"
      ? projectList.projects.toSorted((left, right) => left.name.localeCompare(right.name))
      : [];
  const project = projects.find((candidate) => candidate.id === productId) ?? null;
  const scope = workspace && project ? { workspaceId: workspace.id, productId: project.id } : null;
  const {
    data: openLoad,
    isPending: loadingOpen,
    refresh: refreshOpen,
    error: openError,
  } = useEnvironmentQuery(scope ? aceTicketsQuery({ version, ...scope, status: "open" }) : null);
  const {
    data: doneLoad,
    isPending: loadingDone,
    refresh: refreshDone,
    error: doneError,
  } = useEnvironmentQuery(
    scope && doneWindow
      ? aceTicketsQuery({ version, ...scope, status: "done", createdWithinDays: doneWindow })
      : null,
  );
  const assignees = useEnvironmentQuery(
    workspace ? aceAssigneesQuery({ version, workspaceId: workspace.id }) : null,
  );
  const openTickets = openLoad?.tickets ?? null;
  const doneTickets = doneWindow ? (doneLoad?.tickets ?? []) : [];
  const tickets = openTickets && [...openTickets, ...doneTickets];
  const doneLoading = doneWindow !== null && (loadingDone || doneLoad?.loadingMore === true);
  const loading =
    available && (loadingWorkspaces || loadingProjects || (project !== null && loadingOpen));
  const loadingMore = openLoad?.loadingMore === true || doneLoading;
  const namesById = new Map(
    assignees.data?.state === "connected"
      ? assignees.data.users.map(({ id, name }) => [id, name])
      : [],
  );
  const assigneeOptions = Array.from(new Set(tickets?.flatMap((ticket) => ticket.assigneeIds)))
    .map((value) => ({
      value,
      label: namesById.get(value) || gt`Unknown assignee ${{ id: value.slice(0, 8) }}`,
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
  const assigneeItems = [
    { value: ALL_ASSIGNEES, label: gt`All assignees` },
    { value: UNASSIGNED, label: gt`Unassigned` },
    ...assigneeOptions,
  ];
  const selectedTickets =
    tickets?.filter(
      (ticket) =>
        (assigneeId === ALL_ASSIGNEES ||
          (assigneeId === UNASSIGNED
            ? ticket.assigneeIds.length === 0
            : ticket.assigneeIds.includes(assigneeId))) &&
        (!query || `${ticketReference(ticket)} ${ticket.title}`.toLowerCase().includes(query)),
    ) ?? [];
  const grouped = new Map<string, AceTicket[]>();
  for (const ticket of selectedTickets) {
    const column = grouped.get(ticket.status);
    if (column) column.push(ticket);
    else grouped.set(ticket.status, [ticket]);
  }
  const columns = doneWindow ? [...COLUMNS, DONE_COLUMN] : COLUMNS;
  const labels: Record<string, string> = {
    TODO: gt`To do`,
    IN_PROGRESS: gt`In progress`,
    IN_REVIEW: gt`In review`,
    DONE: gt`Done`,
  };
  const doneItems = [
    { value: DONE_HIDDEN, label: gt`Done hidden` },
    ...ACE_DONE_CREATED_WITHIN_DAYS.map((days) => ({
      value: String(days),
      label: gt`Done created in the last ${{ days }} days`,
    })),
  ];
  const count = selectedTickets.length;
  const onRefresh = () => {
    refreshWorkspaces();
    if (workspace) {
      refreshProjects();
      assignees.refresh();
    }
    if (project) refreshOpen();
    if (project && doneWindow) refreshDone();
  };
  const failure =
    account?.state === "error"
      ? account.reason
      : projectList?.state === "error"
        ? projectList.reason
        : (openLoad?.failure ??
          (doneWindow ? doneLoad?.failure : null) ??
          (workspaceError || projectsError || openError || (doneWindow && doneError)
            ? "unavailable"
            : null));
  const needsKey = failure === "needs-key" || failure === "unauthorized";
  const partial = tickets !== null && (loadingMore || failure !== null);
  const total = (openLoad?.total ?? 0) + (doneWindow ? (doneLoad?.total ?? 0) : 0);

  if (detail && available) {
    return <AceTicketDetails request={detail} version={version} />;
  }

  return (
    <>
      <div className="shrink-0 border-b border-ace-accent/10 bg-ace-accent/5 pt-5 pb-4 ps-(--workspace-gutter-start) pe-(--workspace-gutter-end)">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl leading-tight font-semibold tracking-tight">
              <T>Tickets</T>
            </h1>
            {tickets && (
              <p aria-live="polite" className="mt-1 text-xs text-muted-foreground">
                {partial
                  ? gt`Loaded ${{ loaded: tickets.length }} of ${{ total }} tickets`
                  : gt`${{ count }} ${plural({ count }, { one: "ticket", other: "tickets" })}`}
              </p>
            )}
          </div>
          {available && !needsKey && (
            <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
              <RefreshCwIcon aria-hidden />
              <T>Refresh</T>
            </Button>
          )}
        </div>
        {workspace && !needsKey && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Select
              items={workspaces.map(({ id, name }) => ({
                value: id,
                label: name,
              }))}
              value={workspace.id}
              onValueChange={(next) => {
                if (next === null) return;
                setWorkspaceId(next);
                setProductId(null);
                setAssigneeId(ALL_ASSIGNEES);
              }}
            >
              <SelectTrigger aria-label={gt`ACE workspace`} size="lg" className="w-auto max-w-full">
                <Layers3Icon aria-hidden className="text-ace-accent" />
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {workspaces.map(({ id, name }) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Select
              value={project?.id ?? null}
              disabled={projects.length === 0}
              items={projects.map(({ id, name }) => ({ value: id, label: name }))}
              onValueChange={(next) => {
                setProductId(next);
                setAssigneeId(ALL_ASSIGNEES);
              }}
            >
              <SelectTrigger aria-label={gt`Project`} size="lg" className="w-auto max-w-full">
                <FolderIcon aria-hidden className="text-ace-accent" />
                <SelectValue placeholder={gt`Choose a project`} />
              </SelectTrigger>
              <SelectPopup>
                {projects.map(({ id, name }) => (
                  <SelectItem key={id} value={id}>
                    {name}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Select
              value={assigneeId}
              items={assigneeItems}
              disabled={!tickets}
              onValueChange={(next) => setAssigneeId(next ?? ALL_ASSIGNEES)}
            >
              <SelectTrigger
                aria-label={gt`Filter by assignee`}
                size="lg"
                className="w-auto max-w-full"
              >
                <UserRoundIcon aria-hidden />
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {assigneeItems.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Select
              value={doneWindow ? String(doneWindow) : DONE_HIDDEN}
              items={doneItems}
              disabled={!tickets}
              onValueChange={(next) =>
                setDoneWindow(
                  ACE_DONE_CREATED_WITHIN_DAYS.find((days) => String(days) === next) ?? null,
                )
              }
            >
              <SelectTrigger aria-label={gt`Done tickets`} size="lg" className="w-auto max-w-full">
                <CircleCheckIcon
                  aria-hidden
                  className={doneWindow ? "text-success-foreground" : undefined}
                />
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {doneItems.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <InputGroup className="min-w-40 flex-1 sm:ml-auto sm:max-w-64">
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label={gt`Search tickets`}
                placeholder={gt`Search tickets`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </InputGroup>
          </div>
        )}
      </div>
      <div
        className="min-h-0 flex-1 overflow-auto py-4 ps-(--workspace-gutter-start) pe-(--workspace-gutter-end)"
        role="region"
        aria-label={gt`Ticket board`}
        aria-busy={loading || loadingMore || undefined}
      >
        {!available ? (
          <p className="text-sm text-muted-foreground">
            <T>Open ACE workspaces in the desktop app.</T>
          </p>
        ) : needsKey ? (
          <section className="max-w-lg space-y-4 rounded-xl border border-border bg-card p-5">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                {failure === "unauthorized" ? <T>Replace your ACE API key</T> : <T>Connect ACE</T>}
              </h2>
              <p className="text-sm text-muted-foreground">
                {failure === "unauthorized" ? (
                  <T>
                    ACE rejected the saved credentials. Enter a new personal API key or verify the
                    gateway configuration.
                  </T>
                ) : (
                  <T>
                    Create a personal API key in ACE settings and save it on this device to load
                    your tickets.
                  </T>
                )}
              </p>
            </div>
            <AceKeyForm mode={failure === "unauthorized" ? "replace" : "connect"} />
          </section>
        ) : failure && !tickets ? (
          <ConnectionError reason={failure} retry={onRefresh} />
        ) : account?.state === "connected" && !workspace ? (
          <p className="text-sm text-muted-foreground">
            <T>This ACE account has no accessible workspaces.</T>
          </p>
        ) : projectList?.state === "connected" && !project ? (
          <p className="text-sm text-muted-foreground">
            {projects.length ? (
              <T>Choose a project to see its tickets.</T>
            ) : (
              <T>You aren’t a member of any project in this workspace.</T>
            )}
          </p>
        ) : tickets ? (
          <>
            {failure && (
              <div className="mb-3">
                <ConnectionError reason={failure} retry={onRefresh} />
              </div>
            )}
            {selectedTickets.length === 0 && (
              <p className="mb-3 text-sm text-muted-foreground">
                {tickets.length ? (
                  loadingMore ? (
                    <T>No matching tickets loaded yet.</T>
                  ) : (
                    <T>No tickets match the current filters.</T>
                  )
                ) : doneWindow ? (
                  <T>
                    This project has no open tickets and no done tickets created in that period.
                  </T>
                ) : (
                  <T>This project has no open tickets.</T>
                )}
              </p>
            )}
            <div className="grid min-h-full auto-cols-[minmax(11.5rem,1fr)] grid-flow-col gap-3">
              {columns.map((column) => (
                <TicketColumn
                  key={`${workspace?.id}:${project?.id}:${column.status}:${doneWindow}`}
                  label={labels[column.status] ?? column.status}
                  column={column}
                  tickets={grouped.get(column.status) ?? []}
                  loading={column.status === DONE_COLUMN.status && doneLoading}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <p role="status" className="mb-3 text-sm text-muted-foreground">
              {project ? (
                <T>Waiting for the first page of ACE tickets…</T>
              ) : (
                <T>Loading your projects…</T>
              )}
            </p>
            <BoardSkeleton />
          </>
        )}
      </div>
    </>
  );
}
