import type { AceTicket } from "@t3tools/contracts";

export function ticketReference(ticket: Pick<AceTicket, "productKey" | "number">) {
  return `${ticket.productKey}-T-${ticket.number}`;
}

export function readableValue(value: string) {
  return value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./u, (letter) => letter.toUpperCase());
}
