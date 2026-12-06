// Vitest's asymmetric matchers are typed `any`; these wrap them as `unknown`
// so assertions stay type-safe under typescript-eslint's strict rules.
import { expect } from "vitest";

export const anyString = (): unknown => expect.any(String);
export const containing = (text: string): unknown => expect.stringContaining(text);
export const matching = (re: RegExp): unknown => expect.stringMatching(re);
export const like = (shape: object): unknown => expect.objectContaining(shape);
export const anything = (): unknown => expect.anything();

/** URL of a fetch input without relying on Request#toString. */
export const urlOf = (input: string | URL | Request): URL => new URL(input instanceof Request ? input.url : input);
