import { MOCK_PROFILES } from "@/features/demo/seed/profiles";

const sample = MOCK_PROFILES.find(({ username }) => username === "nova_rae");

export const previewTeacher = {
  handle: "nova-rae",
  name: sample?.display_name ?? "Nova Rae",
  initials: "NR",
  avatarUrl: sample?.avatar_url ?? undefined,
  organization: "Kinetic Language Studio",
  language: "English",
  location: "Ho Chi Minh City, Vietnam",
  bio: "I teach practical English for everyday conversations, study, and work. My lessons start with a phrase you can actually use, then give you a quick way to practise it.",
  website: "https://example.com",
  email: "nova.rae@example.com",
  achievements: [
    {
      year: "2026",
      title: "Everyday English series",
      detail: "A set of short lessons on real conversations, from making plans to disagreeing tactfully.",
    },
    {
      year: "2025",
      title: "Conversation practice workshops",
      detail: "Designed speaking exercises for learners moving from textbook English to everyday use.",
    },
    {
      year: "2024",
      title: "Teacher resources contributor",
      detail: "Created short grammar and vocabulary activities for the studio's lesson library.",
    },
  ],
};
