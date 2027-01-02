import type { commonmark } from "@milkdown/preset-commonmark";

/** A Milkdown plugin. Its type lives in `@milkdown/ctx`, which this package doesn't depend on directly. */
export type MilkdownPlugin = (typeof commonmark)[number];
