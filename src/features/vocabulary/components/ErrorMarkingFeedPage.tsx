import { useState, type ComponentProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "framer-motion";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { getErrorMarkingFeed } from "../api/error-marking.functions";
import { useDailyGoal } from "../hooks/useDailyGoal";
import { useStreak } from "../hooks/useStreak";
import { useViewHistory } from "../hooks/useViewHistory";
import { ERROR_FOCUSES, ERROR_FOCUS_LABELS } from "../lib/content-types/error-marking-schema";
import { DeckLocaleContext } from "../lib/deck-locale";
import type { ErrorFeedFilters } from "../lib/error-marking-feed";
import { rememberRecallWord } from "../lib/recall-words";
import { CEFR_LEVELS } from "../lib/schema";
import { VocabularyCard } from "./VocabularyCard";
import "../vocabulary.css";
import "./error-marking-feed.css";

function pageQuery(filters: ErrorFeedFilters, offset: number) {
  return {
    queryKey: ["error-marking-feed", filters.focus ?? "", filters.level ?? "", offset],
    queryFn: () => getErrorMarkingFeed({ data: { ...filters, offset } }),
    staleTime: 60_000,
  };
}

function PracticeCard(props: ComponentProps<typeof VocabularyCard>) {
  const present = useIsPresent();
  return (
    <motion.div
      className="error-feed-card"
      initial={props.reducedMotion ? false : { y: "12%", opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={
        props.reducedMotion
          ? { opacity: 0, transition: { duration: 0 } }
          : { y: "-10%", opacity: 0 }
      }
      transition={{ duration: props.reducedMotion ? 0 : 0.24, ease: "easeOut" }}
    >
      <VocabularyCard {...props} active={present} current={present} />
    </motion.div>
  );
}

export function ErrorMarkingFeedPage({
  filters,
  onFilters,
}: {
  filters: ErrorFeedFilters;
  onFilters: (value: ErrorFeedFilters) => void;
}) {
  const scope = `${filters.focus ?? ""}:${filters.level ?? ""}`;
  const [cursor, setCursor] = useState({ scope, offset: 0, index: 0, position: 0 });
  const at = cursor.scope === scope ? cursor : { scope, offset: 0, index: 0, position: 0 };
  const [playing, setPlaying] = useState(true);
  const reducedMotion = !!useReducedMotion();
  const { record } = useViewHistory();
  const streak = useStreak();
  const daily = useDailyGoal();
  const page = useQuery(pageQuery(filters, at.offset));
  const nextOffset = page.data?.nextOffset ?? at.offset;
  const next = useQuery({
    ...pageQuery(filters, nextOffset),
    enabled: !!page.data?.total && nextOffset !== at.offset,
  });
  const word = page.data?.entries[at.index] ?? page.data?.entries[0];
  const hasMoreHere = at.index + 1 < (page.data?.entries.length ?? 0);
  const canAdvance = hasMoreHere || nextOffset === at.offset || !!next.data?.entries.length;
  const levels = page.data
    ? ((filters.focus ? page.data.levelsByFocus[filters.focus] : page.data.levels) ?? [])
    : CEFR_LEVELS;
  const advance = () => {
    if (!word || !canAdvance) return;
    setCursor({
      scope,
      offset: hasMoreHere ? at.offset : nextOffset,
      index: hasMoreHere ? at.index + 1 : 0,
      position: at.position + 1,
    });
  };
  const changeFilters = (value: ErrorFeedFilters) => {
    const nextScope = `${value.focus ?? ""}:${value.level ?? ""}`;
    if (nextScope === scope) return;
    setCursor({ scope: nextScope, offset: 0, index: 0, position: 0 });
    onFilters(value);
  };

  return (
    <DeckLocaleContext.Provider value="en">
      <main className="vocabulary-shell error-feed">
        <header className="error-feed-bar">
          <div className="error-feed-heading">
            <Link to="/feed" className="vocab-icon-button" aria-label="Quay lại từ vựng">
              <ArrowLeft size={18} />
            </Link>
            <h1>Sửa lỗi tiếng Anh</h1>
          </div>
          <div className="error-feed-filters">
            <label>
              Nhóm kỹ năng
              <select
                value={filters.focus ?? ""}
                onChange={(event) => {
                  const focus = ERROR_FOCUSES.find((value) => value === event.target.value);
                  const compatible =
                    !focus ||
                    !page.data ||
                    !filters.level ||
                    page.data.levelsByFocus[focus]?.includes(filters.level);
                  changeFilters({ focus, level: compatible ? filters.level : undefined });
                }}
              >
                <option value="">Tất cả</option>
                {ERROR_FOCUSES.map((focus) => (
                  <option key={focus} value={focus}>
                    {ERROR_FOCUS_LABELS[focus]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Trình độ
              <select
                value={filters.level ?? ""}
                onChange={(event) =>
                  changeFilters({
                    ...filters,
                    level: CEFR_LEVELS.find((level) => level === event.target.value),
                  })
                }
              >
                <option value="">Mọi trình độ</option>
                {filters.level && !levels.includes(filters.level) && (
                  <option value={filters.level}>{filters.level}</option>
                )}
                {levels.map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </select>
            </label>
          </div>
        </header>
        <section className="error-feed-stage" aria-label="Thẻ sửa lỗi">
          {word ? (
            <AnimatePresence initial={false}>
              <PracticeCard
                key={`${scope}:${at.position}:${word.id}`}
                entry={{
                  occurrenceId: `practice:${scope}:${at.position}:${word.id}`,
                  position: at.position,
                  cycle: Math.floor(at.position / (page.data?.total || 1)),
                  word,
                }}
                presentation={{ theme: "mix", style: "mix", autoplay: playing, pace: "normal" }}
                active
                reducedMotion={reducedMotion}
                manualPages
                matching={page.data?.total ?? 0}
                canAdvance={canAdvance}
                onAdvance={advance}
                onToggleAutoplay={() => setPlaying((value) => !value)}
                onViewed={() => {
                  record(word.id);
                  rememberRecallWord(word);
                  streak.finish(word.id);
                  daily.finish(word.id);
                }}
              />
            </AnimatePresence>
          ) : (
            <div className="error-feed-state" role="status">
              {page.isPending
                ? "Đang tải…"
                : page.isError
                  ? "Không tải được thẻ."
                  : "Không có thẻ phù hợp."}
              {page.isError && (
                <button
                  type="button"
                  className="vocab-icon-button"
                  aria-label="Thử tải lại"
                  onClick={() => void page.refetch()}
                >
                  <RotateCcw size={18} />
                </button>
              )}
            </div>
          )}
          {word && !canAdvance && next.isError && (
            <button
              type="button"
              className="vocab-icon-button error-feed-retry"
              aria-label="Thử tải thẻ tiếp theo"
              onClick={() => void next.refetch()}
            >
              <RotateCcw size={18} />
            </button>
          )}
        </section>
      </main>
    </DeckLocaleContext.Provider>
  );
}
