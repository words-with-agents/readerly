# Each `acme check` line runs readerly's example command with that environment.
# `| cat` takes the terminal away, as in a shell. Edit a line and the output follows.

acme check
CI=true GITHUB_ACTIONS=true acme check | cat
AI_AGENT=claude-code acme check | cat
acme check --format json | cat
acme check --format jsonl | cat

# Try these too:
# NO_COLOR=1 acme check
# CLAUDECODE=1 acme check --max-chars 200 | cat
# acme check --yes
