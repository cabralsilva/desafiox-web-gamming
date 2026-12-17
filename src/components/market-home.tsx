"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type FilterGroupItem } from "@/components/filter-tags";
import { MarketTicketCard } from "@/components/market-ticket-card";
import { ResourceList } from "@/components/resource-list";
import { useSession } from "@/components/session-provider";
import { TicketTransferProposalDialog } from "@/components/ticket-transfer-proposal-dialog";
import { accountIdFromToken } from "@/lib/jwt";
import { buildPaging } from "@/lib/paging";
import {
  loadMarketPage,
  MARKET_PAGE_LIMIT,
  MARKET_SORT_FIELDS,
  marketHref,
  type MarketListQuery,
} from "@/lib/queries/marketTickets";
import { getAuthToken } from "@/lib/session";
import { marketTicketAction, type IMarketTicketCard } from "@/types/marketTicket";
import type { IPage } from "@/types/paging";

const AVAILABILITY_TAGS = [
  { value: "sale" as const, label: "Venda liberada" },
  { value: "proposal" as const, label: "Enviar propostas" },
];

const OWNER_TAGS = [{ value: "me" as const, label: "Eu" }];

export function MarketHome({ query }: { query: MarketListQuery }) {
  const { ready, signedIn } = useSession();
  const accountId = signedIn ? accountIdFromToken(getAuthToken()) : null;
  const [page, setPage] = useState<IPage<IMarketTicketCard> | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [failure, setFailure] = useState<string | null>(null);
  const [negotiatingIds, setNegotiatingIds] = useState<ReadonlySet<string>>(new Set());
  const [offer, setOffer] = useState<IMarketTicketCard | null>(null);
  const hasFilter = Boolean(query.q || query.availability || (signedIn && query.owner));
  const { q, availability, owner, orderBy, orderSense, page: pageNumber } = query;
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setPhase("loading");
    setFailure(null);
    void loadMarketPage(queryRef.current, signedIn, accountId)
      .then((result) => {
        if (cancelled) return;
        setPage(result);
        setPhase("ready");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setPage(null);
        setFailure(loadError(cause));
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [ready, signedIn, accountId, q, availability, owner, orderBy, orderSense, pageNumber]);

  const items = (phase === "ready" && page ? page.items : []).map((item) =>
    negotiatingIds.has(item._id) ? { ...item, inNegotiation: true } : item,
  );

  useEffect(() => {
    if (!query.ticketId || phase !== "ready" || !page) return;
    const ticket = page.items.find((item) => item._id === query.ticketId);
    if (!ticket) return;
    const action = marketTicketAction(ticket, accountId);
    if (action !== "buy" && action !== "propose") return;
    setOffer((current) => (current?._id === ticket._id ? current : ticket));
  }, [accountId, page, phase, query.ticketId]);

  function openOffer(ticket: IMarketTicketCard) {
    const action = marketTicketAction(ticket, accountId);
    if (action !== "buy" && action !== "propose") return;
    const params = new URLSearchParams(window.location.search);
    params.set("ticket", ticket._id);
    const search = params.toString();
    window.history.replaceState(null, "", search ? `/mercado?${search}` : "/mercado");
    setOffer(ticket);
  }

  return (
    <>
      <ResourceList
        items={items}
        paging={phase === "ready" && page ? page.paging : buildPaging(0, 1, MARKET_PAGE_LIMIT)}
        getKey={(ticket) => ticket._id}
        renderCard={(ticket) => (
          <MarketTicketCard
            ticket={ticket}
            accountId={accountId}
            layout={query.view}
            onBuy={() => openOffer(ticket)}
            onPropose={() => openOffer(ticket)}
          />
        )}
        sortFields={MARKET_SORT_FIELDS}
        groups={filterGroups(query, signedIn)}
        query={query}
        hrefFor={(patch) => marketHref(query, patch)}
        searchLabel="Buscar ticket"
        searchPlaceholder="Código do ticket, desafio ou campeonato"
        gridClassName="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4 xl:grid-cols-5"
        loading={phase === "loading"}
        empty={
          <div className="mt-8 rounded-lg border border-border bg-card p-6">
            <p className="text-sm text-muted-foreground">
              {phase === "error" ? failure : "Nenhum ticket encontrado."}
            </p>
            {hasFilter ? (
              <Link href="/mercado" className="mt-4 inline-flex h-11 items-center text-sm font-semibold text-primary">
                Limpar filtros
              </Link>
            ) : null}
          </div>
        }
      />
      {offer ? (
        <TicketTransferProposalDialog
          signedIn={signedIn}
          ticketId={offer._id}
          ticketCode={offer.code}
          ownerNickName={offer.account.nickName}
          points={offer.points}
          marketValue={offer.marketValue?.value ?? null}
          saleAuthorized={offer.saleAuthorized}
          rulesHtml={offer.challenge.descriptionLong}
          onOpenChange={(open) => {
            if (open) return;
            setOffer(null);
            const params = new URLSearchParams(window.location.search);
            if (!params.has("ticket")) return;
            params.delete("ticket");
            const search = params.toString();
            window.history.replaceState(null, "", search ? `/mercado?${search}` : "/mercado");
          }}
          onRecorded={() => {
            const id = offer._id;
            setNegotiatingIds((current) => new Set(current).add(id));
          }}
        />
      ) : null}
    </>
  );
}

function loadError(cause: unknown) {
  if (cause instanceof TypeError) return "Não foi possível carregar os tickets.";
  if (cause instanceof Error && cause.message && !cause.message.includes("NEXT_PUBLIC_API_URL")) return cause.message;
  return "Não foi possível carregar os tickets.";
}

function filterGroups(query: MarketListQuery, signedIn: boolean): FilterGroupItem[] {
  const groups: FilterGroupItem[] = [
    {
      label: "Disponibilidade",
      tags: AVAILABILITY_TAGS.map((tag) => ({
        id: tag.value,
        label: tag.label,
        pressed: query.availability === tag.value,
        href: marketHref(query, {
          availability: query.availability === tag.value ? null : tag.value,
          page: 1,
        }),
      })),
    },
  ];
  if (signedIn) {
    groups.push({
      label: "Dono",
      tags: OWNER_TAGS.map((tag) => ({
        id: tag.value,
        label: tag.label,
        pressed: query.owner === tag.value,
        href: marketHref(query, {
          owner: query.owner === tag.value ? null : tag.value,
          page: 1,
        }),
      })),
    });
  }
  return groups;
}
