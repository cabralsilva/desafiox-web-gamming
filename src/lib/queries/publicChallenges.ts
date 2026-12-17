import type { ApiRequestOptions } from "@/lib/api";
import { apiRequest } from "@/lib/api";
import { CHALLENGE_PAGE_LIMIT, type ChallengeListQuery, type ChallengeTicketFilter } from "@/lib/queries/challengeList";
import { buildPaging, readPaging } from "@/lib/paging";
import type { IPage } from "@/types/paging";
import {
  PUBLIC_CHALLENGE_POPULATE,
  PUBLIC_CHALLENGE_SELECT,
  SESSION_CHALLENGE_SELECT,
  type IMyTicketsSummary,
  type IPublicChallengeCard,
} from "@/types/publicChallenge";

export type ChallengeSearchInput = {
  page?: number;
  limit?: number;
  orderBy?: string;
  orderSense?: "asc" | "desc";
  searchText?: string;
  statusIn?: string[];
  ticketsStatus?: string[];
};

type ChallengeRequest = (path: string, options?: ApiRequestOptions) => Promise<Response>;

const ACTIVE_TICKET = new Set(["READY", "SCALLING"]);

/**
 * Visitante: GET /public/challenge. Sessão: GET /challenge.
 * O token da sessão vai só no header Authorization.
 */
export function challengeSearchPath(signedIn: boolean, input: ChallengeSearchInput = {}) {
  const params = new URLSearchParams({
    populate: PUBLIC_CHALLENGE_POPULATE,
    select: signedIn ? SESSION_CHALLENGE_SELECT : PUBLIC_CHALLENGE_SELECT,
    searchText: input.searchText ?? "",
    orderBy: input.orderBy ?? "_id",
    orderSense: input.orderSense ?? "desc",
    page: String(input.page ?? 1),
    limit: String(input.limit ?? CHALLENGE_PAGE_LIMIT),
  });
  if (input.statusIn && input.statusIn.length > 0) params.set("statusIn", input.statusIn.join(","));
  if (signedIn && input.ticketsStatus && input.ticketsStatus.length > 0) {
    params.set("tickets.statusInGammingIn", input.ticketsStatus.join(","));
  }
  return `${signedIn ? "/challenge" : "/public/challenge"}?${params.toString()}`;
}

export function publicChallengePath(input: ChallengeSearchInput = {}) {
  return challengeSearchPath(false, input);
}

export function readChallengeCard(value: unknown, signedIn: boolean): IPublicChallengeCard | null {
  const record = asRecord(value);
  if (!record) return null;
  const id = entityId(record._id ?? record.id);
  const name = text(record.name);
  if (!id || !name) return null;
  const championship = asRecord(record.championship);
  const card: IPublicChallengeCard = {
    _id: id,
    name,
    slug: text(record.slug),
    status: text(record.status) as IPublicChallengeCard["status"],
    type: text(record.type) as IPublicChallengeCard["type"],
    visibility: (text(record.visibility) || "PUBLIC") as IPublicChallengeCard["visibility"],
    budgetAccumulated: finiteNumber(record.budgetAccumulated) ?? 0,
    descriptionShort: text(record.descriptionShort),
    descriptionLong: text(record.descriptionLong),
    pricing: readPricing(record.pricing),
    roundStartIndex: finiteNumber(record.roundStartIndex) ?? 0,
    roundCurrentIndex: finiteNumber(record.roundCurrentIndex) ?? 0,
    roundEndIndex: finiteNumber(record.roundEndIndex) ?? 0,
    roundCurrentStatus: (text(record.roundCurrentStatus) || "SCHEDULED") as IPublicChallengeCard["roundCurrentStatus"],
    championship: {
      name: text(championship?.name),
      modality: text(championship?.modality) as IPublicChallengeCard["championship"]["modality"],
    },
  };
  if (signedIn && "tickets" in record) card.myTickets = summarizeTickets(record.tickets);
  return card;
}

export function readChallengePage(payload: unknown, signedIn: boolean): IPage<IPublicChallengeCard> | null {
  const record = pageRecord(payload);
  if (!record) return null;
  const items = record.items.flatMap((item) => {
    const card = readChallengeCard(item, signedIn);
    return card ? [card] : [];
  });
  const paging = readPaging(record.paging) ?? buildPaging(items.length, 1, CHALLENGE_PAGE_LIMIT);
  return { items, paging };
}

export async function loadChallengePage(
  query: ChallengeListQuery,
  signedIn: boolean,
  request: ChallengeRequest = apiRequest,
): Promise<IPage<IPublicChallengeCard>> {
  const response = await request(pathForQuery(query, signedIn), { auth: signedIn });
  if (!response.ok) throw new Error(await failureMessage(response));
  const page = readChallengePage(await response.json(), signedIn);
  if (!page) throw new Error("Não foi possível carregar os desafios.");
  return page;
}

function pathForQuery(query: ChallengeListQuery, signedIn: boolean) {
  return challengeSearchPath(signedIn, {
    page: query.page,
    limit: CHALLENGE_PAGE_LIMIT,
    orderBy: query.orderBy,
    orderSense: query.orderSense,
    searchText: query.q,
    statusIn: query.status ? [query.status] : [],
    ticketsStatus: ticketStatusParam(query.tickets, signedIn),
  });
}

function ticketStatusParam(tickets: ChallengeTicketFilter | null, signedIn: boolean) {
  if (!signedIn || !tickets) return [];
  return tickets === "active" ? ["SCALLING"] : ["DROPPED"];
}

function summarizeTickets(value: unknown): IMyTicketsSummary {
  const tickets = Array.isArray(value) ? value : value ? [value] : [];
  let active = 0;
  for (const ticket of tickets) {
    const status = text(asRecord(ticket)?.statusInGamming);
    if (ACTIVE_TICKET.has(status)) active += 1;
  }
  return { active, total: tickets.length };
}

function readPricing(value: unknown): IPublicChallengeCard["pricing"] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const window = asRecord(item);
    const price = finiteNumber(window?.value);
    const initDateTime = text(window?.initDateTime);
    const endDateTime = text(window?.endDateTime);
    if (price == null || !initDateTime || !endDateTime) return [];
    return [{ initDateTime, endDateTime, value: price }];
  });
}

async function failureMessage(response: Response) {
  const data = (await response.json().catch(() => null)) as { message?: unknown } | null;
  return typeof data?.message === "string" && data.message ? data.message : "Não foi possível carregar os desafios.";
}

function pageRecord(payload: unknown): { items: unknown[]; paging?: unknown } | null {
  const record = asRecord(payload);
  if (!record) return null;
  if (Array.isArray(record.items)) return { items: record.items, paging: record.paging };
  const data = asRecord(record.data);
  if (data && Array.isArray(data.items)) return { items: data.items, paging: data.paging };
  return null;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function entityId(value: unknown): string {
  if (typeof value === "string") return value.trim();
  const record = asRecord(value);
  if (!record) return "";
  return text(record._id ?? record.id ?? record.$oid);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}
