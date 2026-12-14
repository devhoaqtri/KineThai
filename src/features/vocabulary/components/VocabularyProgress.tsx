import type { ReactNode } from "react";

export function VocabularyProgress({
  pageKeys,
  page,
  label,
  complete = false,
  children,
}: {
  pageKeys: readonly string[];
  page: number;
  label: string;
  complete?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="vocab-progress" role="group" aria-label={label}>
      {pageKeys.map((key, index) => (
        <span key={key} data-complete={complete || index < page}>
          {!complete && index === page && children}
        </span>
      ))}
    </div>
  );
}
