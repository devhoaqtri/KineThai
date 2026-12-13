import type { ReactNode } from "react";
import { BookOpen, ChevronRight, Headphones, MessageCircle, Shuffle, TextQuote } from "lucide-react";
import {
  AUTHOR_LEVELS,
  AUTHOR_TOPIC_IDS,
  AUTHOR_TOPICS,
  type AuthorLessonFilter,
} from "./author-lesson-filters";
import { matchingAuthorLessons } from "./author-lessons";
import "./author-lesson-topics.css";

const topicIcons = {
  all: Shuffle,
  grammar: TextQuote,
  vocabulary: BookOpen,
  conversation: MessageCircle,
  listening: Headphones,
};

export function AuthorDifficultyStrip({
  level,
  onLevelChange,
  focusCurrent = false,
}: {
  level: AuthorLessonFilter["level"];
  onLevelChange: (level: AuthorLessonFilter["level"]) => void;
  focusCurrent?: boolean;
}) {
  return (
    <div className="vocab-author-filters" role="group" aria-label="Lesson difficulty">
      {AUTHOR_LEVELS.map((filter) => (
        <button
          type="button"
          key={filter}
          autoFocus={focusCurrent && level === filter}
          aria-pressed={level === filter}
          onClick={() => onLevelChange(filter)}
        >
          {filter}
        </button>
      ))}
    </div>
  );
}

export function AuthorLessonTopics({
  level,
  renderTopic,
}: {
  level: AuthorLessonFilter["level"];
  renderTopic: (filter: AuthorLessonFilter, count: number, label: ReactNode) => ReactNode;
}) {
  return (
    <ul className="vocab-author-lesson-list">
      {AUTHOR_TOPIC_IDS.map((topic) => {
        const filter = { topic, level };
        const count = matchingAuthorLessons(filter).length;
        const Icon = topicIcons[topic];
        return (
          <li key={topic}>
            {renderTopic(filter, count, (
              <>
                <span className="vocab-author-lesson-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
                <strong>{topic === "all" ? "All topics" : AUTHOR_TOPICS[topic]}</strong>
                <span className="vocab-author-lesson-count">
                  {count} {count === 1 ? "lesson" : "lessons"}
                </span>
                <ChevronRight size={14} aria-hidden="true" />
              </>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
