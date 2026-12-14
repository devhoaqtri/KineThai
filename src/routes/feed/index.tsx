import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { z } from "zod";
import { VocabularyFeedPage } from "@/features/vocabulary/components/VocabularyFeedPage";
import { resolveRouteLocale } from "@/features/vocabulary/api/site-locale.functions";
import { sitePageHead } from "@/features/vocabulary/lib/target-language";
import {
  authorLevelSearch,
  authorTopicSearch,
  type AuthorLessonFilter,
} from "@/features/vocabulary/lab/author-lesson-filters";

const AuthorPlacementPreview = import.meta.env.DEV
  ? lazy(() => import("@/features/vocabulary/lab/AuthorPlacementPreview"))
  : null;
const AuthorLessonFeed = import.meta.env.DEV
  ? lazy(async () => ({
      default: (await import("@/features/vocabulary/lab/AuthorPlacementPreview")).AuthorLessonFeed,
    }))
  : null;
const QuickReview = import.meta.env.DEV
  ? lazy(async () => ({
      default: (await import("@/features/vocabulary/lab/AuthorPlacementPreview")).QuickReview,
    }))
  : null;

export const Route = createFileRoute("/feed/")({
  ssr: "data-only",
  validateSearch: z.object({
    kind: z.enum(["word", "phrasal", "collocation", "mix"]).optional().catch(undefined),
    authorCorner: import.meta.env.DEV
      ? z.literal("top-left").optional().catch(undefined)
      : z.undefined().catch(undefined),
    teacherTopic: import.meta.env.DEV ? authorTopicSearch : z.undefined().catch(undefined),
    teacherLevel: import.meta.env.DEV ? authorLevelSearch : z.undefined().catch(undefined),
  }),
  loader: async () => ({ locale: await resolveRouteLocale() }),
  head: ({ loaderData }) => sitePageHead(loaderData?.locale),
  // The visited host picks both the deck and the on-screen title, so the loader's
  // locale rides along into the page instead of the brand defaulting to "anh".
  component: function VocabularyFeedRoute() {
    const { locale } = Route.useLoaderData();
    const search = Route.useSearch();
    const navigate = Route.useNavigate();
    const { kind } = search;
    const previewAuthor = search.authorCorner === "top-left";
    const [authorPanelOpen, setAuthorPanelOpen] = useState(false);
    const [reviewing, setReviewing] = useState(false);
    const [revision, setRevision] = useState(0);
    const filter: AuthorLessonFilter | null =
      previewAuthor && search.teacherTopic
        ? { topic: search.teacherTopic, level: search.teacherLevel ?? "All" }
        : null;
    const Review = previewAuthor && !filter && reviewing ? QuickReview : null;
    const Lessons = filter ? AuthorLessonFeed : null;
    const openLessonFeed = (next: AuthorLessonFilter | null) =>
      navigate({
        search: (previous) => ({
          ...previous,
          teacherTopic: next?.topic,
          teacherLevel: next?.level === "All" ? undefined : next?.level,
        }),
        resetScroll: false,
      });
    return (
      <VocabularyFeedPage
        key={kind ?? "word"}
        locale={locale}
        initialKind={locale === "en" ? kind : undefined}
        authorPreviewOpen={previewAuthor && authorPanelOpen}
        renderAuthorFeed={
          Review
            ? (playback) => (
                <Suspense fallback={null}>
                  <Review key={revision} {...playback} />
                </Suspense>
              )
            : Lessons && filter
            ? (playback) => (
                <Suspense fallback={null}>
                  <Lessons
                    key={`${filter.topic}:${filter.level}:${revision}`}
                    filter={filter}
                    {...playback}
                  />
                </Suspense>
              )
            : undefined
        }
        authorPreview={
          AuthorPlacementPreview &&
          previewAuthor && (
            <Suspense fallback={null}>
              <AuthorPlacementPreview
                onOpenChange={setAuthorPanelOpen}
                activeFilter={filter}
                reviewing={!!Review}
                onQuickReview={() => {
                  setReviewing(true);
                  setRevision((value) => value + 1);
                  if (filter) void openLessonFeed(null);
                }}
                onSelectFeed={(next) => {
                  setReviewing(false);
                  setRevision((value) => value + 1);
                  void openLessonFeed(next);
                }}
              />
            </Suspense>
          )
        }
      />
    );
  },
});
