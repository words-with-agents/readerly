import type { Renderer } from "../types.ts";

/** The `jsonl` format. */
export const jsonlRenderer: Renderer = {
  render() {
    throw new Error("The jsonl renderer is not implemented yet.");
  },
};
