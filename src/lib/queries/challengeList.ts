import { parseListingControls, sortByField, type ListingControls, type SortField } from "@/lib/listing";
import { buildPaging, sliceByPaging } from "@/lib/paging";
import type { IPage } from "@/types/paging";
import type { IPublicChallengeCard } from "@/types/publicChallenge";

export const CHALLENGE_PAGE_LIMIT = 12;

export const CHALLENGE_SORT_FIELDS: SortField[] = [
  { value: "_id", label: "Recentes" },
  { value: "name", label: "Nome" },
  { value: "budgetAccumulated", label: "Prêmio" },
  { value: "championship.name", label: "Campeonato" },
];

const STATUS_FILTERS = ["OPEN_TO_BUY_TICKETS", "RUNNING", "FINISHED"] as const;

export type ChallengeStatusFilter = (typeof STATUS_FILTERS)[number];
export type ChallengeTicketFilter = "active" | "eliminated";

export type ChallengeListQuery = ListingControls & {
  status: ChallengeStatusFilter | null;
  tickets: ChallengeTicketFilter | null;
};

function first(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function parseChallengeQuery(raw: {
  [key: string]: string | string[] | undefined;
}): ChallengeListQuery {
  const statusValue = first(raw.status);
  const ticketsValue = first(raw.tickets);
  return {
    ...parseListingControls(raw, CHALLENGE_SORT_FIELDS),
    status: STATUS_FILTERS.find((status) => status === statusValue) ?? null,
    tickets: ticketsValue === "active" || ticketsValue === "eliminated" ? ticketsValue : null,
  };
}

export function challengeHref(query: ChallengeListQuery, patch: Partial<ChallengeListQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.status) params.set("status", next.status);
  if (next.tickets) params.set("tickets", next.tickets);
  if (next.orderBy && next.orderBy !== CHALLENGE_SORT_FIELDS[0]?.value) params.set("orderBy", next.orderBy);
  if (next.orderSense === "asc") params.set("orderSense", "asc");
  if (next.view === "list") params.set("view", "list");
  if (next.page > 1) params.set("page", String(next.page));
  const search = params.toString();
  return search ? `/?${search}` : "/";
}

export function challengeMatchesTickets(
  item: IPublicChallengeCard,
  tickets: ChallengeTicketFilter | null,
  signedIn: boolean,
): boolean {
  if (!signedIn || !tickets) return true;
  const summary = item.myTickets;
  if (tickets === "active") return (summary?.active ?? 0) > 0;
  return Boolean(summary && summary.total > 0 && summary.active === 0);
}

export function listChallenges(
  items: IPublicChallengeCard[],
  query: ChallengeListQuery & { signedIn: boolean },
): IPage<IPublicChallengeCard> {
  const q = query.q.trim().toLocaleLowerCase("pt-BR");
  const filtered = items.filter((item) => {
    if (item.status === "DRAFT") return false;
    if (query.status && item.status !== query.status) return false;
    if (q && !item.name.toLocaleLowerCase("pt-BR").includes(q)) return false;
    return challengeMatchesTickets(item, query.tickets, query.signedIn);
  });
  const ordered = sortByField(filtered, query.orderBy, query.orderSense);
  const paging = buildPaging(ordered.length, query.page, CHALLENGE_PAGE_LIMIT);
  return { items: sliceByPaging(ordered, paging), paging };
}
