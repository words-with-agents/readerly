import type { Renderer } from "../types.ts";

/** The `agent` format. */
export const agentRenderer: Renderer = {
  render() {
    throw new Error("The agent renderer is not implemented yet.");
  },
};
