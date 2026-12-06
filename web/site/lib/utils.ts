// shadcn/ui's class helper. shadcn pairs clsx with tailwind-merge so a
// caller's class can replace a component default; here every caller adds
// only non-conflicting classes (new variants instead of overrides), so the
// merge step (about 8 KB gzipped in the hero island) isn't shipped.
import { clsx, type ClassValue } from "clsx";

export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
