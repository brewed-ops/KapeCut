# Workflow: from issue to merge

1. One issue per fresh session, test first.
2. Review twice:
   - One pass checks the change against `CODING_STANDARDS.md` and its issue.
   - Another hunts bugs only: it caught float and async-race bugs the first pass missed.
3. Visual change: shoot the built app and look at every PNG before the pull request.
   - `npm run shot -- [projectDir] [out.png]` shoots one state.
   - `npm run shot:states -- [outDir]` shoots the states in `scripts/shot-states.mjs` in one go.
   - `node scripts/shot-brand.mjs [outDir]` shoots Settings > Brand, filled and not, in every theme (build first).
   - Shoot every state the change draws (error, empty, long list), not only the happy path: a clipped badge showed
     only in the narrow shot. A change that draws a new state adds it to `scripts/shot-states.mjs`.
   - A change to how Scenes load, draw or play, or a build handed to somebody: `npm run measure:play -- <a real, heavy film>`, and again with `now`.
4. Open the pull request.
5. Before waiting on CI, `git fetch` and merge `origin/main`: parallel sessions land `main.ts` changes.
6. Merge.
