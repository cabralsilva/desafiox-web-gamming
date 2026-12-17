"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BuyTicketsDialog } from "@/components/buy-tickets-dialog";
import { ChallengeCard } from "@/components/challenge-card";
import { type FilterGroupItem } from "@/components/filter-tags";
import { ResourceList } from "@/components/resource-list";
import { RulesDialog } from "@/components/rules-dialog";
import { useSession } from "@/components/session-provider";
import { buildPaging } from "@/lib/paging";
import {
  CHALLENGE_PAGE_LIMIT,
  CHALLENGE_SORT_FIELDS,
  challengeHref,
  type ChallengeListQuery,
} from "@/lib/queries/challengeList";
import { loadChallengePage } from "@/lib/queries/publicChallenges";
import type { IPage } from "@/types/paging";
import type { IPublicChallengeCard } from "@/types/publicChallenge";

const STATUS_TAGS = [
  { value: "OPEN_TO_BUY_TICKETS", label: "Não iniciado" },
  { value: "RUNNING", label: "Em andamento" },
  { value: "FINISHED", label: "Finalizado" },
] as const;

const TICKET_TAGS = [
  { value: "active" as const, label: "Ativos" },
  { value: "eliminated" as const, label: "Eliminados" },
];

export function ChallengeHome({ query }: { query: ChallengeListQuery }) {
  const { ready, signedIn } = useSession();
  const [page, setPage] = useState<IPage<IPublicChallengeCard> | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [failure, setFailure] = useState<string | null>(null);
  const [rules, setRules] = useState<IPublicChallengeCard | null>(null);
  const [buying, setBuying] = useState<IPublicChallengeCard | null>(null);
  const hasFilter = Boolean(query.q || query.status || (signedIn && query.tickets));
  const { q, status, tickets, orderBy, orderSense, page: pageNumber } = query;
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setPhase("loading");
    setFailure(null);
    void loadChallengePage(queryRef.current, signedIn)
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
  }, [ready, signedIn, q, status, tickets, orderBy, orderSense, pageNumber]);

  const items = phase === "ready" && page ? page.items : [];
  const paging = page?.paging ?? buildPaging(0, query.page, CHALLENGE_PAGE_LIMIT);

  return (
    <>
      <ResourceList
        items={items}
        paging={phase === "ready" ? paging : buildPaging(0, 1, CHALLENGE_PAGE_LIMIT)}
        getKey={(challenge) => challenge._id}
        renderCard={(challenge) => (
          <ChallengeCard
            challenge={challenge}
            signedIn={signedIn}
            onReadRules={() => setRules(challenge)}
            onBuy={() => setBuying(challenge)}
          />
        )}
        sortFields={CHALLENGE_SORT_FIELDS}
        groups={filterGroups(query, signedIn)}
        query={query}
        hrefFor={(patch) => challengeHref(query, patch)}
        searchLabel="Buscar desafio"
        searchPlaceholder="Digite o nome do desafio, campeonato e etc para iniciar a busca"
        loading={phase === "loading"}
        empty={
          <div className="mt-8 rounded-lg border border-border bg-card p-6">
            <p className="text-sm text-muted-foreground">
              {phase === "error" ? failure : "Nenhum desafio encontrado."}
            </p>
            {phase === "ready" && hasFilter ? (
              <Link href="/" className="mt-4 inline-flex h-11 items-center text-sm font-semibold text-primary">
                Limpar filtros
              </Link>
            ) : null}
          </div>
        }
      />
      {rules ? (
        <RulesDialog title={`Regras · ${rules.name}`} html={rules.descriptionLong} onClose={() => setRules(null)} />
      ) : null}
      <BuyTicketsDialog
        challenge={buying}
        open={buying != null}
        onOpenChange={(next) => {
          if (!next) setBuying(null);
        }}
      />
    </>
  );
}

function loadError(cause: unknown) {
  if (cause instanceof TypeError) return "Não foi possível carregar os desafios.";
  if (cause instanceof Error && cause.message && !cause.message.includes("NEXT_PUBLIC_API_URL")) return cause.message;
  return "Não foi possível carregar os desafios.";
}

function filterGroups(query: ChallengeListQuery, signedIn: boolean): FilterGroupItem[] {
  const groups: FilterGroupItem[] = [
    {
      label: "Status",
      tags: STATUS_TAGS.map((tag) => ({
        id: tag.value,
        label: tag.label,
        pressed: query.status === tag.value,
        href: challengeHref(query, {
          status: query.status === tag.value ? null : tag.value,
          page: 1,
        }),
      })),
    },
  ];
  if (signedIn) {
    groups.push({
      label: "Meus tickets",
      tags: TICKET_TAGS.map((tag) => ({
        id: tag.value,
        label: tag.label,
        pressed: query.tickets === tag.value,
        href: challengeHref(query, {
          tickets: query.tickets === tag.value ? null : tag.value,
          page: 1,
        }),
      })),
    });
  }
  return groups;
}

