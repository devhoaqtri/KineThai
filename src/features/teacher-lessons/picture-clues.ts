import { PRELOADED_PHOTOS } from "@/features/create-studio/lib/templates/media";

const clueLabels: Record<string, string> = {
  road: "Mountain range",
  forest: "Lake reflection",
  room: "House at dusk",
  field: "Desert road",
};

export const TEACHER_CLUE_PHOTOS = PRELOADED_PHOTOS.flatMap(({ id, url }) => {
  const label = clueLabels[id];
  return label ? [{ id, label, url }] : [];
});
