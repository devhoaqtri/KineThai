import { z } from "zod";
import { CEFR_LEVELS } from "../lib/schema";

export const AUTHOR_TOPIC_IDS = ["all", "grammar", "vocabulary", "conversation", "listening"] as const;
export const AUTHOR_LEVELS = ["All", ...CEFR_LEVELS] as const;
export const authorTopicSearch = z.enum(AUTHOR_TOPIC_IDS).optional().catch(undefined);
export const authorLevelSearch = z.enum(AUTHOR_LEVELS).optional().catch(undefined);

export type AuthorTopic = Exclude<(typeof AUTHOR_TOPIC_IDS)[number], "all">;
export type AuthorLessonLevel = (typeof CEFR_LEVELS)[number];
export type AuthorLessonFilter = {
  topic: (typeof AUTHOR_TOPIC_IDS)[number];
  level: (typeof AUTHOR_LEVELS)[number];
};

export const AUTHOR_TOPICS: Record<AuthorTopic, string> = {
  grammar: "Grammar",
  vocabulary: "Vocabulary",
  conversation: "Conversation",
  listening: "Listening",
};
