import type { ErrorStroke } from "./content-types/error-marking-schema";

type StrokeCommand =
  | ["M" | "L" | "T", number, number]
  | ["Q", number, number, number, number]
  | ["C", number, number, number, number, number, number]
  | ["Z"];

const STROKES: Record<ErrorStroke, StrokeCommand[]> = {
  double: [
    ["M", 2, 26],
    ["Q", 50, 24, 98, 25],
    ["M", 9, 30],
    ["Q", 50, 28, 92, 29],
  ],
  wave: [
    ["M", 2, 27],
    ["Q", 10, 22, 18, 27],
    ["T", 34, 27],
    ["T", 50, 27],
    ["T", 66, 27],
    ["T", 82, 27],
    ["T", 98, 27],
  ],
  circle: [
    ["M", 50, 2],
    ["C", 76, 0, 99, 5, 99, 15],
    ["C", 99, 24, 78, 29, 51, 29],
    ["C", 23, 30, 1, 25, 1, 16],
    ["C", 1, 7, 22, 2, 50, 2],
    ["Z"],
  ],
  strike: [
    ["M", 0, 17],
    ["Q", 47, 14, 100, 11],
  ],
  caret: [
    ["M", 5, 30],
    ["L", 50, 17],
    ["L", 95, 30],
  ],
  swap: [
    ["M", 17, 1],
    ["C", 33, -9, 66, -9, 83, 1],
    ["L", 71, 1],
    ["M", 83, 1],
    ["L", 79, -5],
    ["M", 83, 29],
    ["C", 67, 39, 34, 39, 17, 29],
    ["L", 29, 29],
    ["M", 17, 29],
    ["L", 21, 35],
  ],
};

/** Draw in final CSS pixels; a stretched viewBox with a non-scaling dash can repeat a gap. */
export function errorStrokePath(stroke: ErrorStroke, width: number, height: number): string {
  return STROKES[stroke]
    .map(([operation, ...points]) =>
      [
        operation,
        ...points.map((value, index) =>
          Number((value * (index % 2 ? height / 30 : width / 100)).toFixed(3)),
        ),
      ].join(" "),
    )
    .join(" ");
}
