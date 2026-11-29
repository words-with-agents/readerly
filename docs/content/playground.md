---
title: Playground
description: Edit the environment and flags of a command and see which reader readerly picks and what that reader gets.
icon: i-lucide-play
layout: playground
render: app/playground/render.ts
examples:
  - id: acme
    label: acme check
    description: readerly's example command, with three findings and a question about two safe fixes.
    dir: playground/acme
    open: run.sh
seo.title: readerly playground
# The playground renders in the browser only, so its prerendered page has no text for search engines.
seo.index: false
---

Each `acme check` line of `run.sh` runs readerly's example command. Variables before it, and `export` lines above it, set its environment, and `| cat` takes the terminal away, as in a shell. `findings.json` holds what the command reports.

The Output tab shows, for each line, the reader readerly picked and why, the format, and what the command printed. It runs in your browser with readerly's own code.
