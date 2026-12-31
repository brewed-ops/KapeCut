# 0036 The user picks the model and how hard it thinks

**Why.** Each AI has several models, which differ in how good a film they make and how fast they use up a plan. KapeCut started each with its own
one and did not say which.

- **The names come from the programs** (`src/main/models.ts`), never from a list in KapeCut: Claude's answer to `initialize`, Codex's `model/list` and
  `agy models`. So a new model is there the day its maker brings it, and an account sees what its plan has. Asking uses nothing of the plan. An answer is
  kept for ten minutes. A program too old to say has no rows for it, and works as before.
- **A pick is for one account** (`models` in settings.json, by the AI and the added account), as two plans may differ. Claude's is kept by the full name of
  the model: `opus` is another one once a newer one is out.
- **Automatic** is what there was before: the program's own model, `medium` for a film and `low` for a small change with Claude (ADR 0021), the model's own
  and `low` with Codex. An effort the user picked counts for all: the film, a change and the study.
- **Google's** has the effort in the name of the model (`gemini-x-high`) and does not say which one it takes by itself, so there Automatic names none.
- **Codex's `persistent`** is left out: it goes on working by itself, and a Run is to end.
- Main takes only a model and an effort that account has. The page never writes a flag.
- **An API key**'s model is one of those KapeCut names for its service (ADR 0028). Another one is tried with a tiny question, with the key that is kept, before it
  takes the place of the first: the key is not typed again. A service of the user's own has the model typed with the key.
- A Run keeps its pick. What is asked for next takes the new one.
