import type { Renderer } from "../types.ts";

/** The `text` format. */
export const textRenderer: Renderer = {
  render() {
    throw new Error("The text renderer is not implemented yet.");
  },
};
