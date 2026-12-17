import { describe, expect, it } from "vitest";
import { createApiClient } from "@/lib/api";
import { readPhoneVerified, transferProposalBody } from "@/lib/ticket-transfer";
import { marketTicketCatalog } from "@/mocks/market";
import { marketTicketAction } from "@/types/marketTicket";
import {
  loadMarketPage,
  MARKET_PAGE_LIMIT,
  marketTicketSearchPath,
  parseMarketQuery,
  readMarketPage,
  readMarketTicket,
  type MarketListQuery,
} from "@/lib/queries/marketTickets";
import { MARKET_TICKET_POPULATE, MARKET_TICKET_SELECT } from "@/types/marketTicket";

const query: MarketListQuery = {
  q: "BX-1042",
  page: 2,
  orderBy: "points",
  orderSense: "asc",
  view: "grid",
  availability: "sale",
  owner: "me",
  ticketId: null,
};

describe("consulta de tickets do mercado", () => {
  it("usa a rota pública sem dono e sem token na query", () => {
    const path = marketTicketSearchPath(false, { accountId: "conta-1", owner: "me" });
    const params = new URL(`http://api.test${path}`).searchParams;
    expect(path.startsWith("/public/ticket?")).toBe(true);
    expect(params.get("populate")).toBe(MARKET_TICKET_POPULATE);
    expect(params.get("select")).toBe(MARKET_TICKET_SELECT);
    expect(params.get("searchText")).toBe("");
    expect(params.get("searchTextFields")).toBe("code,account.nickName,challenge.name,challenge.championship.name");
    expect(params.get("orderBy")).toBe("_id");
    expect(params.get("orderSense")).toBe("desc");
    expect(params.get("page")).toBe("1");
    expect(params.get("limit")).toBe(String(MARKET_PAGE_LIMIT));
    expect(params.get("saleAuthorized")).toBeNull();
    expect(params.get("account._id")).toBeNull();
    expect(params.get("account")).toBeNull();
    expect(params.get("token")).toBeNull();
    expect(path.includes(" ")).toBe(false);
    expect(path.includes("%20")).toBe(false);
    for (const field of [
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
    ]) {
      expect(params.get("select")).toContain(field);
    }
  });

  it("filtra venda, proposta e o dono da sessão", () => {
    const filters = {
      searchText: query.q,
      page: query.page,
      orderBy: query.orderBy,
      orderSense: query.orderSense,
      availability: query.availability,
      owner: query.owner,
    };
    const sale = new URL(`http://api.test${marketTicketSearchPath(true, { ...filters, accountId: "conta-1" })}`).searchParams;
    const proposal = new URL(
      `http://api.test${marketTicketSearchPath(true, { ...filters, availability: "proposal", owner: null })}`,
    ).searchParams;
    const guest = new URL(`http://api.test${marketTicketSearchPath(false, filters)}`).searchParams;
    expect(sale.get("searchText")).toBe("BX-1042");
    expect(sale.get("saleAuthorized")).toBe("true");
    expect(sale.get("account._id")).toBe("conta-1");
    expect(proposal.get("saleAuthorized")).toBe("false");
    expect(proposal.get("account._id")).toBeNull();
    expect(guest.get("saleAuthorized")).toBe("true");
    expect(guest.get("account._id")).toBeNull();
    expect(guest.get("orderBy")).toBe("points");
    expect(guest.get("orderSense")).toBe("asc");
    expect(guest.get("page")).toBe("2");
  });

  it("pede a rota da sessão com o token só no header", async () => {
    let authorization: string | null = null;
    let requested = "";
    const request = createApiClient({
      baseUrl: "http://api.test",
      getToken: () => "jwt-valido",
      onUnauthorized: () => undefined,
      fetchFn: async (url, init) => {
        requested = String(url);
        authorization = new Headers(init?.headers).get("authorization");
        return new Response(
          JSON.stringify({
            items: [
              {
                _id: "t9",
                code: "BX-9",
                saleAuthorized: true,
                points: 1,
                account: { _id: "conta-1", nickName: "maria_dx" },
                challenge: { name: "Copa", championship: { name: "Libertadores", modality: "SOCCER" } },
              },
            ],
            paging: { total: 1, page: 2, limit: 20, totalPages: 1, startIndex: 1, endIndex: 1 },
          }),
          { status: 200 },
        );
      },
    });
    const page = await loadMarketPage(query, true, "conta-1", request);
    const params = new URL(requested).searchParams;
    expect(authorization).toBe("Bearer jwt-valido");
    expect(requested.startsWith("http://api.test/ticket?")).toBe(true);
    expect(requested.includes("jwt-valido")).toBe(false);
    expect(params.get("saleAuthorized")).toBe("true");
    expect(params.get("account._id")).toBe("conta-1");
    expect(params.get("searchText")).toBe("BX-1042");
    expect(params.get("searchTextFields")).toBe("code,account.nickName,challenge.name,challenge.championship.name");
    expect(page.items.map((item) => item._id)).toEqual(["t9"]);
  });
});

describe("lista do mercado", () => {
  it("lê o card com rodada atual, última, prêmio e valor", () => {
    const ticket = readMarketTicket({
      _id: "t1",
      code: "BX-9",
      saleAuthorized: true,
      points: 14,
      marketValue: { value: 80 },
      account: { _id: "acc-1", nickName: "maria_dx" },
      challenge: {
        name: "Copa",
        descriptionLong: "<p>Regras</p>",
        budgetAccumulated: 1000,
        currentRound: { globalRoundIndex: 4 },
        roundEnd: { globalRoundIndex: 13 },
        championship: { name: "Libertadores", modality: "SOCCER" },
      },
    });
    expect(ticket).toMatchObject({
      code: "BX-9",
      points: 14,
      accountId: "acc-1",
      marketValue: { value: 80 },
      challenge: {
        name: "Copa",
        currentRoundIndex: 4,
        roundEndIndex: 13,
        budgetAccumulated: 1000,
        championship: { name: "Libertadores", modality: "SOCCER" },
      },
    });
    expect(readMarketPage({
      items: [ticket],
      paging: { total: 1, page: 1, limit: 20, totalPages: 1, startIndex: 1, endIndex: 1 },
    })?.items).toHaveLength(1);
  });

  it("mantém o valor na negociação e impede comprar o próprio ticket", () => {
    const negotiating = marketTicketCatalog.find((item) => item.code === "BX-3307");
    const own = marketTicketCatalog[0];
    expect(negotiating?.marketValue).toEqual({ value: 125 });
    expect(negotiating?.proposerNickName).toBe("lia_dx");
    expect(negotiating ? marketTicketAction(negotiating, null) : null).toBe("negotiating");
    const fromTransfer = readMarketTicket({
      _id: "t2",
      code: "BX-2",
      saleAuthorized: false,
      points: 3,
      marketValue: { value: 40 },
      account: { _id: "acc-2", nickName: "pedro_dx" },
      challenge: { name: "Copa", budgetAccumulated: 10, championship: { name: "Libertadores", modality: "SOCCER" } },
      ticketTransfers: [
        { status: "REQUESTED", createdAtDateTime: "2026-11-21T12:00:00.000Z", accountDestination: { nickName: "@lia_dx" } },
        { status: "PROCESSING", paymentDueAt: "2026-11-22T18:00:00.000Z", accountDestination: { nickName: "caio_dx" } },
        { status: "COMPLETED", accountDestination: { nickName: "bia_dx" } },
      ],
    });
    expect(fromTransfer?.inNegotiation).toBe(true);
    expect(fromTransfer?.marketValue).toEqual({ value: 40 });
    expect(fromTransfer?.proposerNickName).toBe("caio_dx");
    expect(fromTransfer?.negotiationExpiresAt).toBe("2026-11-22T18:00:00.000Z");
    const requestedOnly = readMarketTicket({
      _id: "t3",
      code: "BX-3",
      saleAuthorized: false,
      points: 1,
      account: { _id: "acc-3", nickName: "ana_dx" },
      challenge: { name: "Copa", budgetAccumulated: 10, championship: { name: "Libertadores", modality: "SOCCER" } },
      ticketTransfers: [
        { status: "REQUESTED", createdAtDateTime: "2026-11-21T12:00:00.000Z", accountDestination: { nickName: "lia_dx" } },
      ],
    });
    expect(requestedOnly?.negotiationExpiresAt).toBe("2026-11-22T12:00:00.000Z");
    const dropped = readMarketTicket({
      _id: "t4",
      code: "BX-4",
      saleAuthorized: true,
      statusInGamming: "DROPPED",
      points: 2,
      marketValue: { value: 10 },
      account: { _id: "acc-4", nickName: "lia_dx" },
      challenge: { name: "Copa", budgetAccumulated: 10, championship: { name: "Libertadores", modality: "SOCCER" } },
    });
    expect(dropped?.statusInGamming).toBe("DROPPED");
    expect(dropped ? marketTicketAction(dropped, null) : null).toBe("dropped");
    expect(marketTicketAction(own, own.accountId)).toBe("own");
    expect(marketTicketAction(own, "outra-conta")).toBe("buy");
    expect(marketTicketAction(marketTicketCatalog[1], null)).toBe("propose");
  });

  it("ignora os filtros removidos na URL", () => {
    expect(parseMarketQuery({ availability: "sale", owner: "me", ticket: "abc" })).toMatchObject({
      availability: "sale",
      owner: "me",
      ticketId: "abc",
    });
    expect(parseMarketQuery({ availability: "negotiation", owner: "others" })).toMatchObject({
      availability: null,
      owner: null,
    });
    expect(parseMarketQuery({ owner: "eu" }).owner).toBeNull();
  });
});

describe("confirmação da proposta", () => {
  it("envia saldo ou checkout e lê o WhatsApp verificado", () => {
    expect(transferProposalBody("2026-11-19T00:00:00.000Z")).toEqual({
      acceptTermsOfChallenge: {
        accepted: true,
        acceptedAtDateTime: "2026-11-19T00:00:00.000Z",
        acceptedAppVersion: "web-1.0.0",
      },
    });
    expect(transferProposalBody("2026-11-19T00:00:00.000Z", "credits").paymentMethod).toBe("WALLET");
    expect(transferProposalBody("2026-11-19T00:00:00.000Z", "checkout").paymentMethod).toBe("CHECKOUT");
    expect(readPhoneVerified({ phoneVerified: false })).toBe(false);
    expect(readPhoneVerified({ data: { phoneVerified: true } })).toBe(true);
    expect(readPhoneVerified({})).toBeNull();
  });
});
