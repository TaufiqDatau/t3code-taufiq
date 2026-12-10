import { Link } from "@tanstack/react-router";
import type { AceTicketDetailRequest } from "@t3tools/contracts";
import { ArrowLeftIcon, ArrowUpRightIcon } from "lucide-react";
import { T, useGT, useLocale } from "gt-react";

import { useEnvironmentQuery } from "~/state/query";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { useAceConnectionMessages } from "./AceKeyForm";
import { aceTicketDetailsQuery } from "./aceConnection";
import { readableValue, ticketReference } from "./aceTicketLabels";

function DateValue({
  value,
  dateOnly = false,
}: {
  readonly value: string;
  readonly dateOnly?: boolean;
}) {
  const locale = useLocale();
  const date = new Date(dateOnly ? value.slice(0, 10) : value);
  if (!Number.isFinite(date.getTime())) return null;
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        ...(dateOnly ? { timeZone: "UTC" } : {}),
      }).format(date)}
    </time>
  );
}

export function AceTicketDetails({
  request,
  version,
}: {
  readonly request: AceTicketDetailRequest;
  readonly version: number;
}) {
  const gt = useGT();
  const messages = useAceConnectionMessages();
  const details = useEnvironmentQuery(aceTicketDetailsQuery({ ...request, version }));
  const data = details.data?.state === "connected" ? details.data : null;
  const failure =
    details.data?.state === "error" ? details.data.reason : details.error ? "unavailable" : null;
  const ticket = data?.ticket;
  const project = data?.project;
  const reference =
    ticket && project
      ? ticketReference({ productKey: project.key, number: ticket.number })
      : request.reference;

  return (
    <div className="scrollbar-gutter-both min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-5xl px-4 py-5 sm:px-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <Button render={<Link to="/ace-workspaces" search={{}} />} variant="outline" size="sm">
            <ArrowLeftIcon aria-hidden />
            <T>Back to tickets</T>
          </Button>
          {data && project && (
            <Button
              render={
                <a
                  href={
                    new URL(
                      `board/${encodeURIComponent(project.key)}/tasks/${encodeURIComponent(reference)}`,
                      data.webUrl,
                    ).href
                  }
                  target="_blank"
                  rel="noreferrer"
                />
              }
              size="sm"
              variant="outline"
            >
              <ArrowUpRightIcon aria-hidden />
              <T>Open in ACE</T>
            </Button>
          )}
        </div>
        {failure ? (
          <div role="alert" className="space-y-2 rounded-xl border border-border bg-card p-5">
            <h1 className="text-lg font-semibold">
              <T>Couldn’t open ticket</T>
            </h1>
            <p className="text-sm text-muted-foreground">
              {failure === "forbidden"
                ? gt`Only members of this project can open its tickets in T3 Code.`
                : messages[failure]}
            </p>
            <Button size="sm" variant="outline" onClick={details.refresh}>
              <T>Try again</T>
            </Button>
          </div>
        ) : ticket && project && data ? (
          <>
            <div className="mb-6 space-y-2">
              <p className="text-sm text-muted-foreground">
                <span className="font-mono">{reference}</span> · {project.name}
              </p>
              <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
                {ticket.title}
              </h1>
            </div>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
              <div className="min-w-0 space-y-5">
                <section className="space-y-3 rounded-xl border border-border bg-card p-5">
                  <h2 className="text-sm font-semibold">
                    <T>Description</T>
                  </h2>
                  {ticket.description?.trim() ? (
                    <ChatMarkdown text={ticket.description} cwd={undefined} className="text-sm" />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      <T>No description</T>
                    </p>
                  )}
                </section>
                <section className="space-y-4 rounded-xl border border-border bg-card p-5">
                  <h2 className="text-sm font-semibold">
                    <T>Comments</T>
                  </h2>
                  {data.comments === null ? (
                    <p className="text-sm text-muted-foreground">
                      <T>Comments couldn’t load. Open the ticket in ACE to read the discussion.</T>
                    </p>
                  ) : data.comments.length ? (
                    <ul className="space-y-4">
                      {data.comments.map((comment) => (
                        <li key={comment.id} className="space-y-2 border-t border-border pt-4">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground">
                              {comment.author.name}
                            </span>
                            <DateValue value={comment.createdAt} />
                          </div>
                          <ChatMarkdown text={comment.body} cwd={undefined} className="text-sm" />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      <T>No comments</T>
                    </p>
                  )}
                </section>
              </div>
              <section className="h-fit space-y-4 rounded-xl border border-border bg-card p-5">
                <h2 className="text-sm font-semibold">
                  <T>Ticket details</T>
                </h2>
                <dl className="space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      <T>Status</T>
                    </dt>
                    <dd>{readableValue(ticket.status)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      <T>Assignees</T>
                    </dt>
                    <dd className="wrap-anywhere">
                      {ticket.assignees.length
                        ? ticket.assignees.map(({ name }) => name).join(", ")
                        : gt`Unassigned`}
                    </dd>
                  </div>
                  {ticket.type && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Type</T>
                      </dt>
                      <dd>{readableValue(ticket.type)}</dd>
                    </div>
                  )}
                  {ticket.priority && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Priority</T>
                      </dt>
                      <dd>{readableValue(ticket.priority)}</dd>
                    </div>
                  )}
                  {ticket.sprintName && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Sprint</T>
                      </dt>
                      <dd>{ticket.sprintName}</dd>
                    </div>
                  )}
                  {ticket.dueDate && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Due date</T>
                      </dt>
                      <dd>
                        <DateValue value={ticket.dueDate} dateOnly />
                      </dd>
                    </div>
                  )}
                  {ticket.creator && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Created by</T>
                      </dt>
                      <dd className="wrap-anywhere">{ticket.creator.name}</dd>
                    </div>
                  )}
                  {ticket.createdAt && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Created</T>
                      </dt>
                      <dd>
                        <DateValue value={ticket.createdAt} />
                      </dd>
                    </div>
                  )}
                  {ticket.updatedAt && (
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <T>Updated</T>
                      </dt>
                      <dd>
                        <DateValue value={ticket.updatedAt} />
                      </dd>
                    </div>
                  )}
                </dl>
              </section>
            </div>
          </>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            <T>Loading ticket details…</T>
          </p>
        )}
      </div>
    </div>
  );
}
