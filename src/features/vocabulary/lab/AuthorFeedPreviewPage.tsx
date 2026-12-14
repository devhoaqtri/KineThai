import { getRouteApi } from "@tanstack/react-router";
import { useState } from "react";
import { VocabularyFeedPage } from "../components/VocabularyFeedPage";
import type { StreamCompanion } from "../components/VocabularyStream";
import AuthorLessonFeed, { AuthorLessonCard } from "./AuthorLessonFeed";
import AuthorPlacementPreview from "./AuthorPlacementPreview";
import type { AuthorLessonFilter } from "./author-lesson-filters";
import { shuffleAuthorLessons } from "./author-lessons";

const route = getRouteApi("/feed/beta");

export function AuthorFeedPreviewPage() {
  const { locale } = route.useLoaderData();
  const { teacherTopic, teacherLevel } = route.useSearch();
  const navigate = route.useNavigate();
  const [panelOpen, setPanelOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [companions] = useState<StreamCompanion[]>(() =>
    shuffleAuthorLessons({ topic: "all", level: "All" }).map((lesson) => ({
      id: lesson.id,
      render: (playback) => <AuthorLessonCard lesson={lesson} {...playback} />,
    })),
  );
  const filter: AuthorLessonFilter | null = teacherTopic
    ? { topic: teacherTopic, level: teacherLevel ?? "All" }
    : null;

  return (
    <VocabularyFeedPage
      locale={locale}
      companions={companions}
      authorPreviewOpen={panelOpen}
      authorPreview={
        <AuthorPlacementPreview
          onOpenChange={setPanelOpen}
          activeFilter={filter}
          returnLabel="Mixed feed"
          onSelectFeed={(next) => {
            setRevision((value) => value + 1);
            void navigate({
              search: {
                teacherTopic: next?.topic,
                teacherLevel: next?.level === "All" ? undefined : next?.level,
              },
              resetScroll: false,
            });
          }}
        />
      }
      renderAuthorFeed={
        filter
          ? (playback) => (
              <AuthorLessonFeed
                key={`${filter.topic}:${filter.level}:${revision}`}
                filter={filter}
                {...playback}
              />
            )
          : undefined
      }
    />
  );
}
