import { createFileRoute, lazyRouteComponent, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { getSiteLocale } from "@/features/vocabulary/api/site-locale.functions";
import { authorLevelSearch, authorTopicSearch } from "@/features/vocabulary/lab/author-lesson-filters";
import { sitePageHead } from "@/features/vocabulary/lib/target-language";

export const Route = createFileRoute("/feed/beta")({
  ssr: "data-only",
  validateSearch: z.object({ teacherTopic: authorTopicSearch, teacherLevel: authorLevelSearch }),
  loader: async () => {
    const locale = await getSiteLocale();
    if (locale !== "en") throw notFound();
    return { locale };
  },
  head: ({ loaderData }) => ({
    meta: [
      ...sitePageHead(loaderData?.locale, "Xem thử bài học").meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: lazyRouteComponent(
    () => import("@/features/vocabulary/lab/AuthorFeedPreviewPage"),
    "AuthorFeedPreviewPage",
  ),
});
