import { useEffect, useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ChevronDown,
  Globe2,
  ListChecks,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AuthorLessonFilter } from "./author-lesson-filters";
import { AuthorDifficultyStrip, AuthorLessonTopics } from "./AuthorLessonTopics";
import "./author-placement-preview.css";
import { previewTeacher } from "./preview-teacher";

export { default as AuthorLessonFeed } from "./AuthorLessonFeed";
export { default as QuickReview } from "./QuickReview";

export default function AuthorPlacementPreview({
  onOpenChange,
  activeFilter,
  onSelectFeed,
  reviewing,
  onQuickReview,
  returnLabel = "Regular feed",
}: {
  onOpenChange: (open: boolean) => void;
  activeFilter: AuthorLessonFilter | null;
  onSelectFeed: (filter: AuthorLessonFilter | null) => void;
  reviewing?: boolean;
  onQuickReview?: () => void;
  returnLabel?: string;
}) {
  const { name, organization, avatarUrl, handle, initials } = previewTeacher;
  const [level, setLevel] = useState<AuthorLessonFilter["level"]>(activeFilter?.level ?? "All");
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const changeOpen = (value: boolean) => {
    if (value && activeFilter) setLevel(activeFilter.level);
    setOpen(value);
    onOpenChange(value);
  };
  const selectFeed = (filter: AuthorLessonFilter | null) => {
    onSelectFeed(filter);
    changeOpen(false);
  };

  useEffect(() => () => onOpenChange(false), [onOpenChange]);

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <div className="vocab-author-preview">
        <Link
          className="vocab-author-profile-link"
          to="/teacher/$handle"
          params={{ handle }}
          search={{ teacherLevel: activeFilter?.level }}
          aria-label={`Open ${name}'s profile`}
          title="Teacher profile"
        >
          <Avatar className="vocab-author-preview-avatar" aria-hidden="true">
            <AvatarImage src={avatarUrl} alt="" />
            <AvatarFallback className="vocab-author-preview-initials">{initials}</AvatarFallback>
          </Avatar>
        </Link>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="vocab-author-lessons-trigger"
            aria-label={[name, organization, "Lessons"].filter(Boolean).join(", ")}
            title="View lessons"
          >
            <span className="vocab-author-preview-copy">
              <span className="vocab-author-preview-name">{name}</span>
              {organization && (
                <span className="vocab-author-preview-org" data-vocab-toolbar-caption>
                  {organization}
                </span>
              )}
            </span>
            <ChevronDown className="vocab-author-preview-caret" aria-hidden="true" size={12} />
          </button>
        </PopoverTrigger>
      </div>
      <PopoverContent
        className="vocab-author-library"
        aria-labelledby={titleId}
        align="start"
        side="bottom"
        sideOffset={8}
        collisionPadding={12}
      >
        <AuthorDifficultyStrip level={level} onLevelChange={setLevel} focusCurrent />
        <div className="vocab-author-library-heading">
          <h2 id={titleId}>Lesson topics</h2>
        </div>
        <AuthorLessonTopics
          level={level}
          renderTopic={(filter, count, label) => (
            <button
              type="button"
              className="vocab-author-lesson"
              disabled={count === 0}
              aria-current={
                activeFilter?.topic === filter.topic && activeFilter.level === filter.level
                  ? "true"
                  : undefined
              }
              onClick={() => selectFeed(filter)}
            >
              {label}
            </button>
          )}
        />
        {onQuickReview && <button
          className="vocab-author-return"
          type="button"
          aria-current={reviewing ? "true" : undefined}
          onClick={() => {
            onQuickReview();
            changeOpen(false);
          }}
        >
          <ListChecks size={15} aria-hidden="true" /> Quick Review
        </button>}
        {(activeFilter || reviewing) && (
          <button className="vocab-author-return" type="button" onClick={() => selectFeed(null)}>
            <Globe2 size={15} aria-hidden="true" /> {returnLabel}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
