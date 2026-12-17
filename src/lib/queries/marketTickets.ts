import type { ApiRequestOptions } from "@/lib/api";
import { apiRequest } from "@/lib/api";
import { parseListingControls, type ListingControls, type SortField } from "@/lib/listing";
import { buildPaging, readPaging } from "@/lib/paging";
import { MARKET_TICKET_POPULATE, MARKET_TICKET_SELECT, type IMarketTicketCard } from "@/types/marketTicket";
import type { IPage } from "@/types/paging";

export const MARKET_PAGE_LIMIT = 20;

const MARKET_SEARCH_TEXT_FIELDS = "code,account.nickName,challenge.name,challenge.championship.name";

export const MARKET_SORT_FIELDS: SortField[] = [
  { value: "_id", label: "Recentes" },
  { value: "code", label: "Código" },
  { value: "marketValue.value", label: "Valor" },
  { value: "points", label: "Pontos" },
  { value: "challenge.budgetAccumulated", label: "Prêmio" },
  { value: "challenge.name", label: "Desafio" },
];

const AVAILABILITY = ["sale", "proposal"] as const;
const OWNERS = ["me"] as const;

export type MarketAvailability = (typeof AVAILABILITY)[number];
export type MarketOwnerFilter = (typeof OWNERS)[number];

export type MarketListQuery = ListingControls & {
  availability: MarketAvailability | null;
  owner: MarketOwnerFilter | null;
  ticketId: string | null;
};

function first(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function parseMarketQuery(raw: { [key: string]: string | string[] | undefined }): MarketListQuery {
  const availability = first(raw.availability);
  const owner = first(raw.owner);
  const ticketId = first(raw.ticket).trim();
  return {
    ...parseListingControls(raw, MARKET_SORT_FIELDS),
    availability: AVAILABILITY.find((value) => value === availability) ?? null,
    owner: OWNERS.find((value) => value === owner) ?? null,
    ticketId: ticketId || null,
  };
}

export function marketHref(query: MarketListQuery, patch: Partial<MarketListQuery> = {}) {
  const next = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.availability) params.set("availability", next.availability);
  if (next.owner) params.set("owner", next.owner);
  if (next.orderBy && next.orderBy !== MARKET_SORT_FIELDS[0]?.value) params.set("orderBy", next.orderBy);
  if (next.orderSense === "asc") params.set("orderSense", "asc");
  if (next.view === "list") params.set("view", "list");
  if (next.page > 1) params.set("page", String(next.page));
  const search = params.toString();
  return search ? `/mercado?${search}` : "/mercado";
}

export type MarketSearchInput = {
  page?: number;
  limit?: number;
  orderBy?: string;
  orderSense?: "asc" | "desc";
  searchText?: string;
  availability?: MarketAvailability | null;
  owner?: MarketOwnerFilter | null;
  accountId?: string | null;
};

type MarketRequest = (path: string, options?: ApiRequestOptions) => Promise<Response>;

/**
 * Visitante: GET /public/ticket. Sessão: GET /ticket.
 * O token da sessão vai só no header Authorization.
 */
export function marketTicketSearchPath(signedIn: boolean, input: MarketSearchInput = {}) {
  const params = new URLSearchParams({
    populate: MARKET_TICKET_POPULATE,
    select: MARKET_TICKET_SELECT,
    searchText: input.searchText ?? "",
    searchTextFields: MARKET_SEARCH_TEXT_FIELDS,
    orderBy: input.orderBy ?? "_id",
    orderSense: input.orderSense ?? "desc",
    page: String(input.page ?? 1),
    limit: String(input.limit ?? MARKET_PAGE_LIMIT),
  });
  if (input.availability === "sale") params.set("saleAuthorized", "true");
  if (input.availability === "proposal") params.set("saleAuthorized", "false");
  if (signedIn && input.owner === "me" && input.accountId) params.set("account._id", input.accountId);
  return `${signedIn ? "/ticket" : "/public/ticket"}?${params.toString()}`;
}

export function readMarketTicket(value: unknown): IMarketTicketCard | null {
  const record = asRecord(value);
  if (!record) return null;
  const id = entityId(record._id ?? record.id);
  const code = text(record.code);
  const account = asRecord(record.account);
  const nickName = text(account?.nickName);
  const challenge = asRecord(record.challenge);
  const name = text(challenge?.name);
  if (!id || !code || !nickName || !name) return null;
  const championship = asRecord(challenge?.championship);
  const marketValue = readMarketValue(record.marketValue);
  const negotiation = readNegotiation(record);
  return {
    _id: id,
    code,
    saleAuthorized: record.saleAuthorized === true,
    statusInGamming: text(record.statusInGamming),
    points: finiteNumber(record.points) ?? 0,
    marketValue: marketValue == null ? undefined : { value: marketValue },
    inNegotiation: negotiation.inNegotiation,
    proposerNickName: negotiation.proposerNickName,
    negotiationExpiresAt: negotiation.negotiationExpiresAt,
    accountId: entityId(account?._id ?? account?.id),
    account: { nickName },
    challenge: {
      name,
      slug: text(challenge?.slug),
      descriptionLong: text(challenge?.descriptionLong),
      budgetAccumulated: finiteNumber(challenge?.budgetAccumulated) ?? 0,
      currentRoundIndex: roundIndex(challenge?.currentRound),
      roundEndIndex: roundIndex(challenge?.roundEnd),
      championship: {
        name: text(championship?.name),
        modality: text(championship?.modality) as IMarketTicketCard["challenge"]["championship"]["modality"],
      },
    },
  };
}

export function readMarketPage(payload: unknown): IPage<IMarketTicketCard> | null {
  const record = pageRecord(payload);
  if (!record || !Array.isArray(record.items)) return null;
  const items = record.items.flatMap((item) => {
    const ticket = readMarketTicket(item);
    return ticket ? [ticket] : [];
  });
  const paging = readPaging(record.paging) ?? buildPaging(items.length, 1, MARKET_PAGE_LIMIT);
  return { items, paging };
}

export async function loadMarketPage(
  query: MarketListQuery,
  signedIn: boolean,
  accountId: string | null,
  request: MarketRequest = apiRequest,
): Promise<IPage<IMarketTicketCard>> {
  const response = await request(pathFor(query, signedIn, accountId), { auth: signedIn });
  if (!response.ok) throw new Error(await failureMessage(response));
  const page = readMarketPage(await response.json());
  if (!page) throw new Error("Não foi possível carregar os tickets.");
  return page;
}

function pathFor(query: MarketListQuery, signedIn: boolean, accountId: string | null) {
  return marketTicketSearchPath(signedIn, {
    page: query.page,
    limit: MARKET_PAGE_LIMIT,
    orderBy: query.orderBy,
    orderSense: query.orderSense,
    searchText: query.q,
    availability: query.availability,
    owner: signedIn ? query.owner : null,
    accountId,
  });
}

async function failureMessage(response: Response) {
  const data = (await response.json().catch(() => null)) as { message?: unknown } | null;
  return typeof data?.message === "string" && data.message ? data.message : "Não foi possível carregar os tickets.";
}

function pageRecord(payload: unknown): Record<string, unknown> | null {
  const record = asRecord(payload);
  if (!record) return null;
  if (Array.isArray(record.items)) return record;
  const data = asRecord(record.data);
  if (data && Array.isArray(data.items)) return data;
  return null;
}

const PROPOSAL_DECISION_MS = 24 * 60 * 60 * 1000;

function readNegotiation(record: Record<string, unknown>): { inNegotiation: boolean; proposerNickName: string | null; negotiationExpiresAt: string | null } {
  const flag = record.inNegotiation;
  const detail = asRecord(flag);
  const open = openNegotiation(record.ticketTransfers) ?? openNegotiation(record.transfers);
  const proposerNickName = firstNick(
    detail?.proposerNickName,
    nickOf(detail?.accountDestination),
    nickOf(detail?.proposer),
    record.proposerNickName,
    nickOf(record.proposer),
    open?.nick,
  );
  const negotiationExpiresAt = isoDate(record.negotiationExpiresAt) || isoDate(detail?.expiresAt) || isoDate(detail?.paymentDueAt) || open?.expiresAt || null;
  const inNegotiation = flag === true || detail != null || proposerNickName != null;
  return {
    inNegotiation,
    proposerNickName: inNegotiation ? proposerNickName : null,
    negotiationExpiresAt: inNegotiation ? negotiationExpiresAt : null,
  };
}

function openNegotiation(value: unknown): { nick: string; expiresAt: string | null } | null {
  if (!Array.isArray(value)) return null;
  const open = value.flatMap((item) => {
    const row = asRecord(item);
    if (!row) return [];
    const status = text(row.status);
    if (status !== "REQUESTED" && status !== "PROCESSING") return [];
    const nick = nickOf(row.accountDestination) || nickOf(row.proposer) || text(row.proposerNickName);
    return nick ? [{ status, nick, expiresAt: transferExpiresAt(row, status) }] : [];
  });
  return open.find((item) => item.status === "PROCESSING") ?? open[0] ?? null;
}

function transferExpiresAt(row: Record<string, unknown>, status: string): string | null {
  if (status === "PROCESSING") return isoDate(row.paymentDueAt) || isoDate(row.expiresAt);
  const created = isoDate(row.createdAtDateTime) || isoDate(row.createdAt);
  if (created) return new Date(Date.parse(created) + PROPOSAL_DECISION_MS).toISOString();
  return isoDate(row.paymentDueAt) || isoDate(row.expiresAt);
}

function isoDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  const raw = text(value);
  if (!raw) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function nickOf(value: unknown): string | null {
  return firstNick(asRecord(value)?.nickName);
}

function firstNick(...values: unknown[]): string | null {
  for (const value of values) {
    const nick = text(value).replace(/^@/, "");
    if (nick) return nick;
  }
  return null;
}

function readMarketValue(value: unknown): number | null {
  if (typeof value === "number" || typeof value === "string") return finiteNumber(value);
  const record = asRecord(value);
  if (!record) return null;
  return finiteNumber(record.value);
}

function roundIndex(value: unknown): number | null {
  if (typeof value === "number") return finiteNumber(value);
  const record = asRecord(value);
  if (!record) return null;
  return finiteNumber(record.globalRoundIndex);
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
