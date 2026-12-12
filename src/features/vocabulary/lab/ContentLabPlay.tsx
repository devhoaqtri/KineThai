/**
 * /content-lab-play: one kind's lab cards played full screen in the reader's own card, one
 * after another, for /content-lab to frame in a phone-sized iframe. A frame of its own
 * because the card's layout reads the viewport (media queries, landscape tiers): drawn inside
 * a desktop page it would lay out for the desktop.
 *
 * Nothing here records a view, a streak or a reaction: the card is mounted without its
 * history callbacks. A `t` search value lays the lab's tuning override over the kind's tuning
 * file for this frame only. The parent page steers it with postMessage ({ type: "content-lab",
 * cmd: "play" | "pause" | "next" | "prev" }) and hears which card is on screen.
 *
 * Development only (the route answers 404 in a production build).
 *
 * Exports: ContentLabPlay
 * Depends on: VocabularyCard, ./lab-decks, lib/content-types/tuning
 */
import { useEffect, useMemo, useState } from "react";
import { VocabularyCard } from "../components/VocabularyCard";
import { DeckLocaleContext } from "../lib/deck-locale";
import type { FeedEntry, Presentation, ReadingPace } from "../types";
import { errorLabCards, labCards, type ErrorLabFilters, type LabKind } from "./lab-decks";
import { setTuningOverride, type TuningOverride } from "../lib/content-types/tuning";

/** @returns The override the lab sent, or null for none or anything unreadable. */
function parseOverride(raw: string | undefined): TuningOverride | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === "object" ? (value as TuningOverride) : null;
  } catch {
    return null;
  }
}
import "../vocabulary.css";
import "./content-lab.css";

export type LabPlaySearch = ErrorLabFilters & {
  kind: LabKind;
  /** A tuning override from the lab's "Tinh chỉnh" panel, as JSON (lib/content-types/tuning). */
  t?: string;
  card?: string;
  pace?: ReadingPace;
  theme?: string;
  reduced?: boolean;
  loop?: boolean;
  /** Changes on every replay, so the same card starts over. */
  n?: number;
};

export function ContentLabPlay({ search }: { search: LabPlaySearch }) {
  const { kind, focus, level } = search;
  const cards = useMemo(
    () => (kind === "error-marking" ? errorLabCards({ focus, level }) : labCards(kind)),
    [kind, focus, level],
  );
  if (!cards.length)
    return (
      <main className="vocabulary-shell vocab-lab-play" role="status">
        Không có thẻ phù hợp.
      </main>
    );
  return <ContentLabPlayer key={JSON.stringify(search)} search={search} cards={cards} />;
}

function ContentLabPlayer({
  search,
  cards,
}: {
  search: LabPlaySearch;
  cards: ReturnType<typeof labCards>;
}) {
  // The override is laid over the kind's tuning file before anything reads it. The frame
  // reloads for every change, so it never needs clearing.
  useState(() => {
    if (search.kind !== "error-marking") setTuningOverride(search.kind, parseOverride(search.t));
    return null;
  });
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      cards.findIndex((card) => card.id === search.card),
    ),
  );
  const [playing, setPlaying] = useState(true);
  const word = cards[index] ?? cards[0]!;

  useEffect(() => {
    const step = (by: number) => setIndex((at) => (at + by + cards.length) % cards.length);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; cmd?: string } | null;
      if (event.origin !== window.location.origin || data?.type !== "content-lab") return;
      if (data.cmd === "play") setPlaying(true);
      else if (data.cmd === "pause") setPlaying(false);
      else if (data.cmd === "next") step(1);
      else if (data.cmd === "prev") step(-1);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [cards.length]);

  useEffect(() => {
    window.parent?.postMessage(
      { type: "content-lab-card", id: word.id, playing },
      window.location.origin,
    );
  }, [word.id, playing]);

  const entry = useMemo<FeedEntry>(
    () => ({
      occurrenceId: `lab-${word.id}-${search.n ?? 0}`,
      position: index,
      cycle: 0,
      word,
    }),
    [word, index, search.n],
  );
  const presentation = useMemo<Presentation>(
    () => ({
      theme: search.theme ?? "mix",
      style: "mix",
      autoplay: playing,
      advance: !search.loop,
      pace: search.pace ?? "normal",
    }),
    [search.theme, search.loop, search.pace, playing],
  );

  return (
    <DeckLocaleContext.Provider value="en">
      <main className="vocabulary-shell vocab-lab-play">
        <VocabularyCard
          key={entry.occurrenceId}
          entry={entry}
          presentation={presentation}
          // Paused the way the reader's own pause button pauses (autoplay off), not as a
          // card covered by an overlay.
          active
          current
          reducedMotion={!!search.reduced}
          matching={cards.length}
          canAdvance
          onAdvance={() => setIndex((at) => (at + 1) % cards.length)}
          onToggleAutoplay={() => setPlaying((value) => !value)}
        />
      </main>
    </DeckLocaleContext.Provider>
  );
}
