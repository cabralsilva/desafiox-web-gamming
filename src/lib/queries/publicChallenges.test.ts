import { describe, expect, it } from "vitest";
import { createApiClient } from "@/lib/api";
import { challengeSearchPath, loadChallengePage, readChallengePage } from "@/lib/queries/publicChallenges";
import type { ChallengeListQuery } from "@/lib/queries/challengeList";
import { PUBLIC_CHALLENGE_SELECT, SESSION_CHALLENGE_SELECT } from "@/types/publicChallenge";

const query: ChallengeListQuery = {
  q: "copa",
  status: "RUNNING",
  tickets: "active",
  page: 2,
  orderBy: "championship.name",
  orderSense: "asc",
  view: "grid",
};

describe("consulta de desafios", () => {
  it("usa a rota pública sem tickets e sem token na query", () => {
    const path = challengeSearchPath(false, {
      searchText: "",
      orderBy: "_id",
      orderSense: "desc",
      page: 1,
      limit: 12,
    });
    const params = new URL(`http://api.test${path}`).searchParams;
    expect(path.startsWith("/public/challenge?")).toBe(true);
    expect(params.get("populate")).toBe("championship");
    expect(params.get("select")).toBe(PUBLIC_CHALLENGE_SELECT);
    expect(params.get("select")).not.toContain("tickets.");
    expect(params.get("searchText")).toBe("");
    expect(params.get("orderBy")).toBe("_id");
    expect(params.get("orderSense")).toBe("desc");
    expect(params.get("statusIn")).toBeNull();
    expect(params.get("tickets.statusInGamming")).toBeNull();
    expect(params.get("tickets.statusInGammingIn")).toBeNull();
    expect(params.get("token")).toBeNull();
  });

  it("filtra meus tickets na rota autenticada", () => {
    const active = new URL(
      `http://api.test${challengeSearchPath(true, { ticketsStatus: ["SCALLING"] })}`,
    ).searchParams;
    const eliminated = new URL(
      `http://api.test${challengeSearchPath(true, { ticketsStatus: ["DROPPED"] })}`,
    ).searchParams;
    const both = new URL(
      `http://api.test${challengeSearchPath(true, { ticketsStatus: ["SCALLING", "DROPPED"] })}`,
    ).searchParams;
    const guest = new URL(
      `http://api.test${challengeSearchPath(false, { ticketsStatus: ["SCALLING"] })}`,
    ).searchParams;
    expect(active.get("tickets.statusInGammingIn")).toBe("SCALLING");
    expect(active.get("tickets.statusInGamming")).toBeNull();
    expect(eliminated.get("tickets.statusInGammingIn")).toBe("DROPPED");
    expect(both.get("tickets.statusInGammingIn")).toBe("SCALLING,DROPPED");
    expect(guest.get("tickets.statusInGammingIn")).toBeNull();
  });

  it("usa a rota da sessão com tickets, busca, ordem e status", () => {
    const path = challengeSearchPath(true, {
      searchText: query.q,
      orderBy: query.orderBy,
      orderSense: query.orderSense,
      statusIn: ["OPEN_TO_BUY_TICKETS", "RUNNING"],
      page: query.page,
      limit: 12,
    });
    const params = new URL(`http://api.test${path}`).searchParams;
    expect(path.startsWith("/challenge?")).toBe(true);
    expect(params.get("select")).toBe(SESSION_CHALLENGE_SELECT);
    expect(params.get("select")).toContain("tickets._id");
    expect(params.get("select")).toContain("tickets.code");
    expect(params.get("select")).toContain("tickets.statusInGamming");
    expect(params.get("searchText")).toBe("copa");
    expect(params.get("orderBy")).toBe("championship.name");
    expect(params.get("orderSense")).toBe("asc");
    expect(params.get("statusIn")).toBe("OPEN_TO_BUY_TICKETS,RUNNING");
    expect(params.get("page")).toBe("2");
    expect(params.get("token")).toBeNull();
  });

  it("conta ativos e eliminados pelos tickets da sessão", () => {
    const page = readChallengePage(
      {
        items: [
          challenge("1", [
            { _id: "t1", code: "BX-1", statusInGamming: "READY" },
            { _id: "t2", code: "BX-2", statusInGamming: "SCALLING" },
            { _id: "t3", code: "BX-3", statusInGamming: "DROPPED" },
          ]),
        ],
        paging: paging(1),
      },
      true,
    );
    expect(page?.items[0]?.myTickets).toEqual({ active: 2, total: 3 });
    expect(page?.items[0]?._id).toBe("1");
    expect(page?.items[0]?.pricing).toEqual([
      { initDateTime: "2026-01-01T00:00:00.000Z", endDateTime: "2026-02-01T00:00:00.000Z", value: 30 },
    ]);
  });

  it("não cria resumo de tickets na consulta pública", () => {
    const page = readChallengePage({ items: [challenge("2", [])], paging: paging(1) }, false);
    expect(page?.items[0]?.myTickets).toBeUndefined();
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
        return new Response(JSON.stringify({ items: [challenge("9")], paging: paging(1) }), { status: 200 });
      },
    });
    const page = await loadChallengePage(query, true, request);
    const params = new URL(requested).searchParams;
    expect(authorization).toBe("Bearer jwt-valido");
    expect(requested.startsWith("http://api.test/challenge?")).toBe(true);
    expect(requested.includes("jwt-valido")).toBe(false);
    expect(params.get("statusIn")).toBe("RUNNING");
    expect(params.get("tickets.statusInGammingIn")).toBe("SCALLING");
    expect(params.get("tickets.statusInGamming")).toBeNull();
    expect(page.items.map((item) => item._id)).toEqual(["9"]);
  });
});

function challenge(id: string, tickets?: unknown[]) {
  return {
    _id: id,
    name: "Copa",
    slug: "copa",
    status: "RUNNING",
    type: "SURVIVAL",
    visibility: "PUBLIC",
    budgetAccumulated: 10,
    descriptionLong: "<p>Regras</p>",
    pricing: [{ initDateTime: "2026-01-01T00:00:00.000Z", endDateTime: "2026-02-01T00:00:00.000Z", value: 30 }],
    championship: { _id: "camp", name: "Copa do Mundo", modality: "SOCCER" },
    ...(tickets ? { tickets } : {}),
  };
}

function paging(total: number) {
  return { total, page: 1, limit: 12, totalPages: 1, startIndex: 1, endIndex: total };
}
