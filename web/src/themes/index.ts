import { cartoon } from "./cartoon";
import { horror } from "./horror";
import type { Theme, ThemeId } from "./types";

export const THEMES: Record<ThemeId, Theme> = { horror, cartoon };
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const DEFAULT_THEME: ThemeId = "horror";
export type { Theme, ThemeId } from "./types";
