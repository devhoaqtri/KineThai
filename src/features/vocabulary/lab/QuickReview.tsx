import { useContext, useEffect, useState } from "react";
import { motion, useAnimationFrame } from "framer-motion";
import { Check, Shuffle, X } from "lucide-react";
import {
  EntranceClockContext,
  useEntranceClock,
  usePausableEntrance,
} from "@/features/post-player/hooks/usePausableEntrance";
import { MarkedText } from "../components/MarkedText";
import { usePageAttention } from "../hooks/usePageAttention";
import { DeckLocaleContext } from "../lib/deck-locale";
import { loadDemoDeck } from "../lib/demo-deck";
import { loadHistory } from "../lib/history";
import { loadRecallMarks, saveRecallMarks, type RecallChoice } from "../lib/recall-marks";
import { loadRecallWords } from "../lib/recall-words";
import { makeQuickReviewRound, QUICK_REVIEW_SIZE, type QuickReviewWord } from "./quick-review-round";
import "./quick-review.css";

const LEAD = 0.12;
const STAGGER = 0.15;
const DELAY = (index: number) => LEAD + index * STAGGER;
const LABELS = { yes: "Remembered", no: "Forgot" };

type Playback = { autoplay: boolean; suspended: boolean; reducedMotion: boolean };

export default function QuickReview({ autoplay, suspended, reducedMotion }: Playback) {
  const locale = useContext(DeckLocaleContext);
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<{ round: number; words: QuickReviewWord[] }>();
  const attended = usePageAttention();

  useEffect(() => {
    let cancelled = false;
    const history = loadHistory();
    const copies = loadRecallWords();
    const viewed = makeQuickReviewRound(history, copies);
    const show = (words: QuickReviewWord[]) => {
      if (!cancelled) setResult({ round, words });
    };
    if (viewed.length === QUICK_REVIEW_SIZE) {
      show(viewed);
    } else {
      void loadDemoDeck(locale)
        .then((deck) => {
          const samples = deck?.words
            .filter(({ kind }) => !kind || kind === "word")
            .map(({ id, word, meaningVi, defVi }) => ({ id, word, meaning: meaningVi || defVi }));
          show(makeQuickReviewRound(history, copies, samples));
        })
        .catch(() => show(viewed));
    }
    return () => {
      cancelled = true;
    };
  }, [locale, round]);

  return (
    <section
      className="vocab-quick-review"
      aria-label="Quick Review"
      inert={suspended}
      aria-busy={result?.round !== round}
    >
      {result?.round === round ? (
        <ReviewRound
          key={round}
          words={result.words}
          lang={locale}
          reduced={reducedMotion}
          paused={!autoplay || suspended || !attended}
          onNewRound={() => setRound((value) => value + 1)}
        />
      ) : (
        <div className="vocab-quick-review-inner">
          <h1>Quick Review</h1>
          <p role="status">Loading words...</p>
        </div>
      )}
    </section>
  );
}

function ReviewRound({
  words,
  lang,
  reduced,
  paused,
  onNewRound,
}: {
  words: QuickReviewWord[];
  lang: string;
  reduced: boolean;
  paused: boolean;
  onNewRound: () => void;
}) {
  const clock = useEntranceClock(paused, "quick-review");
  const [entered, setEntered] = useState(0);
  const [answers, setAnswers] = useState<Partial<Record<string, RecallChoice>>>({});
  const count = words.filter(({ id }) => answers[id]).length;
  const shown = reduced ? words.length : entered;

  useAnimationFrame(() => {
    if (reduced || clock.paused || entered === words.length) return;
    const next = Math.min(words.length, Math.max(0, Math.floor((clock.getPlayed() - LEAD) / STAGGER) + 1));
    if (next > entered) setEntered(next);
  });

  const answer = ({ id, fromHistory }: QuickReviewWord, choice: RecallChoice) => {
    const next = answers[id] === choice ? undefined : choice;
    setAnswers({ ...answers, [id]: next });
    if (!fromHistory || !loadHistory()[id]?.length) return;
    const stored = loadRecallMarks();
    if (next) stored[id] = next;
    else delete stored[id];
    saveRecallMarks(stored);
  };

  return (
    <div className="vocab-quick-review-inner">
      <header className="vocab-quick-review-head">
        <div>
          <h1>Quick Review</h1>
          <p role="status">{count} / {words.length} reviewed</p>
        </div>
        <button
          type="button"
          className="vocab-quick-review-shuffle"
          aria-label="New round"
          title="New round"
          onClick={onNewRound}
        >
          <Shuffle size={19} aria-hidden="true" />
        </button>
      </header>
      {words.length === 0 ? (
        <p role="status">No words available for this round.</p>
      ) : (
        <div className="vocab-quick-review-scroll">
          <EntranceClockContext.Provider value={clock}>
            <ol className="vocab-quick-review-list">
              {words.map((word, index) => (
                <ReviewRow
                  key={word.id}
                  word={word}
                  index={index}
                  lang={lang}
                  ready={index < shown}
                  reduced={reduced}
                  mark={answers[word.id]}
                  onAnswer={(choice) => answer(word, choice)}
                />
              ))}
            </ol>
          </EntranceClockContext.Provider>
        </div>
      )}
    </div>
  );
}

function ReviewRow({
  word,
  index,
  lang,
  mark,
  ready,
  reduced,
  onAnswer,
}: {
  word: QuickReviewWord;
  index: number;
  lang: string;
  mark?: RecallChoice;
  ready: boolean;
  reduced: boolean;
  onAnswer: (choice: RecallChoice) => void;
}) {
  const animate = usePausableEntrance(
    { opacity: 1, y: 0 },
    { duration: 0.38, delay: DELAY(index), ease: [0.2, 0.75, 0.3, 1] },
    !reduced,
  );

  return (
    <motion.li
      className="vocab-quick-review-row"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={reduced ? { opacity: 1, y: 0 } : animate}
      inert={!ready}
      data-ready={ready ? "true" : undefined}
      data-mark={mark}
    >
      <span className="vocab-quick-review-index" aria-hidden="true">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="vocab-quick-review-copy">
        <span className="vocab-quick-review-word" lang={lang}>{word.word}</span>
        <span className="vocab-quick-review-meaning" lang="vi" aria-hidden={!mark}>
          {mark ? <MarkedText text={word.meaning} /> : <i />}
        </span>
      </div>
      <div className="vocab-recall-answers" role="group" aria-label={word.word}>
        {(["no", "yes"] as const).map((choice) => {
          const Icon = choice === "yes" ? Check : X;
          return (
            <button
              type="button"
              key={choice}
              data-kind={choice}
              data-on={mark === choice || undefined}
              aria-pressed={mark === choice}
              aria-label={`${LABELS[choice]}: ${word.word}`}
              title={LABELS[choice]}
              onClick={() => onAnswer(choice)}
            >
              <Icon size={18} strokeWidth={2.5} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </motion.li>
  );
}
