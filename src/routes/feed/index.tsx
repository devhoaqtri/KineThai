import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { VocabularyFeedPage } from "@/features/vocabulary/components/VocabularyFeedPage";
import { getSiteLocale } from "@/features/vocabulary/api/site-locale.functions";
import { sitePageHead } from "@/features/vocabulary/lib/target-language";

export const Route = createFileRoute("/feed/")({
  ssr: "data-only",
  validateSearch: z.object({
    kind: z.enum(["word", "phrasal", "collocation", "mix"]).optional().catch(undefined),
  }),
  loader: async () => ({ locale: await getSiteLocale() }),
  head: ({ loaderData }) => sitePageHead(loaderData?.locale),
  // The visited host picks both the deck and the on-screen title, so the loader's
  // locale rides along into the page instead of the brand defaulting to "anh".
  component: function VocabularyFeedRoute() {
    const { locale } = Route.useLoaderData();
    const { kind } = Route.useSearch();
    return (
      <VocabularyFeedPage
        key={kind ?? "word"}
        locale={locale}
        initialKind={locale === "en" ? kind : undefined}
      />
    );
  },
});
