import type { ITicket, Modality } from "c2-desafiox";
import type { ApiJson } from "./apiJson";

type TicketJson = ApiJson<ITicket>;

/**
 * Card do mercado. `inNegotiation` não existe no ticket: a API calcula
 * a partir de transferência `REQUESTED` ou `PROCESSING`.
 * Com negociação aberta a API pode omitir `marketValue`; se o valor vier, o card mostra.
 */
export interface IMarketTicketCard {
  _id: TicketJson["_id"];
  code: TicketJson["code"];
  saleAuthorized: TicketJson["saleAuthorized"];
  statusInGamming: string;
  points: number;
  marketValue?: { value: number };
  inNegotiation: boolean;
  /** Apelido de quem propôs, quando há transferência REQUESTED ou PROCESSING. */
  proposerNickName: string | null;
  /** Instante em que a negociação aberta é cancelada. */
  negotiationExpiresAt: string | null;
  /** Percentual mockado. A API ainda não envia a chance de vencer. */
  winProbability?: number;
  accountId: string;
  account: { nickName: string };
  challenge: {
    name: string;
    slug: string;
    descriptionLong: string;
    budgetAccumulated: number;
    currentRoundIndex: number | null;
    roundEndIndex: number | null;
    championship: {
      name: string;
      modality: Modality | "";
    };
  };
}

export const MARKET_TICKET_POPULATE =
  "account,challenge.championship,challenge.currentRound,challenge.roundEnd,ticketTransfers.accountDestination";

export const MARKET_TICKET_SELECT = [
  "code",
  "points",
  "saleAuthorized",
  "statusInGamming",
  "marketValue.value",
  "account._id",
  "account.nickName",
  "challenge._id",
  "challenge.name",
  "challenge.slug",
  "challenge.budgetAccumulated",
  "challenge.currentRound._id",
  "challenge.currentRound.globalRoundIndex",
  "challenge.roundEnd._id",
  "challenge.roundEnd.globalRoundIndex",
  "challenge.championship._id",
  "challenge.championship.name",
  "challenge.championship.modality",
  "ticketTransfers._id",
  "ticketTransfers.accountOrigin.nickName",
  "ticketTransfers.accountDestination.nickName",
  "ticketTransfers.createdAtDateTime",
].join(",");

export type MarketTicketAction = "buy" | "propose" | "own" | "negotiating" | "dropped";

export function marketTicketAction(ticket: IMarketTicketCard, accountId: string | null): MarketTicketAction {
  if (ticket.statusInGamming === "DROPPED") return "dropped";
  if (ticket.inNegotiation) return "negotiating";
  if (accountId && ticket.accountId && ticket.accountId === accountId) return "own";
  return ticket.saleAuthorized ? "buy" : "propose";
}
