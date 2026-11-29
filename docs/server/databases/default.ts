import { defineDatabase } from 'vite-hub/database'

// ViteHub Docs adds its comments tables to this Database. Their migrations live in ./default/migrations, so a deploy
// applies them with the site.
export default defineDatabase({ schema: {} })
