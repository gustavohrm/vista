import { commonmark } from "@milkdown/preset-commonmark";
import { gfm } from "@milkdown/preset-gfm";

import { calloutSyntax } from "./callout-syntax";
import { mathSyntax } from "./math-syntax";
import type { MilkdownPlugin } from "./milkdown-plugin";
import { textEscapes } from "./text-escapes";
import { toggleSyntax } from "./toggle-syntax";

/** The schema, parser, and serializer of a note's rich view, without its views. */
export const markdownSyntax: MilkdownPlugin[] = [
  commonmark,
  gfm,
  calloutSyntax,
  toggleSyntax,
  mathSyntax,
  textEscapes,
].flat();
