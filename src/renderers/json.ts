import type { Renderer } from "../types.ts";

/** The `json` format. */
export const jsonRenderer: Renderer = {
  render() {
    throw new Error("The json renderer is not implemented yet.");
  },
};
