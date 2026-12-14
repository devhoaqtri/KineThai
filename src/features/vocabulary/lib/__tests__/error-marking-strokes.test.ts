import { expect, it } from "vitest";
import { errorStrokePath } from "../error-marking-strokes";

it("scales a wave to the target without splitting it into separate segments", () => {
  const wave = errorStrokePath("wave", 200, 45);
  expect(wave).toMatch(/^M 4 40.5 Q 20 33 36 40.5/);
  expect(wave).toMatch(/T 196 40.5$/);
  expect(wave.match(/M/g)).toHaveLength(1);
});

it("closes the oval even around a narrow word", () => {
  const oval = errorStrokePath("circle", 24, 48);
  expect(oval).toMatch(/^M 12 3.2 /);
  expect(oval).toMatch(/12 3.2 Z$/);
  expect(oval.match(/M/g)).toHaveLength(1);
});
