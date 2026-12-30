# 0027 What the AI does is said all the time

A Run takes minutes, and for most of them nothing lands on the Timeline. The window said "thinking" for minutes on end, so nobody could tell work from a hang.
Now the foot of the Crew log says what the user's AI does, since when, and what came before. It is there from the first moment of a Run, before there is a Scene,
in every size of window.

**One source.** `agent/telling.ts` (pure) makes the step at hand and the steps that are over from the Run's news. `telling-ui.ts` shows them. The line under the Stage
and the cursor's tag ask there, so the three cannot disagree. The tag is shorter: it leaves the line count to the panel.

**Only what was heard.** A step is what the Agent's program said it does. A page being written shows its count of lines, never a percentage or a time left. A picture it
opened is shown until the thought after it ends. A command shows what the Agent says it is for, when that is in plain words; the command itself, tools and paths are not
shown. The check is KapeCut's own, so the AI's words are not beside it. A thought without words says only that it thinks and for how long.

**Alive or not.** Claude's program sends something every second or two while it thinks. The dot changes when something is heard and at no other time, so a hang has a
still dot. After 15 s of silence from Claude, or 60 s during a command or from ChatGPT, the panel says so with the time. After 3 minutes it says that Stop and Go on are
there. A lost connection and a busy service are said as what they are when the program reports them, or when the computer itself is offline.

**Claude's thoughts in words** (`showThinkingSummaries` in the Run's settings). It is a summary made for people, not the thought itself. Its last paragraph stands under
the step with the AI's name, as plain text, and its first sentence stays with the step. Versions that do not know the setting pass over it. The newest models give the
summary once a thought is over, others while they think.

What it costs: Anthropic's documentation says the price is the same with and without. One short film each way, same model and effort, one run each, so the
difference is what the AI chose to do and proves no saving:

| | without | with |
|---|---|---|
| time | 96.5 s | 56.5 s |
| output tokens (of these thinking) | 11,377 (2,883) | 6,181 (2,126) |
| turns | 11 | 6 |
| list price | $0.392 | $0.225 |
| longest silence | 2.4 s | 3.1 s |

**ChatGPT says less.** Its program tells when it runs a command, has changed a file or says something, and was silent for up to 17.6 s in a run of 40.8 s. With
`model_reasoning_summary=auto` no summary came, so KapeCut does not ask for one. It would show one that came unasked. Nothing about what it may reach changed (ADR 0016, 0024).

**Private.** A thought goes through the same scrubbing as all the Agent says, a whole word at a time, and at most its last 2,000 letters are kept. It is never in the log on the
disk or in the page's storage. The main process drops it when the Run ends; the window has it until it is loaded anew.

**Light.** The words change at most four times a second, once a second while the film plays. A page that is written costs a number, not its text. Screen readers
hear the steps, not every word.

**The log reads as sentences.** Lines the Agent wrote at once about one Scene are one row ("Placed 19 pieces", with their names). In a narrow panel the dot says who and the
words get the room. A save that a step already tells has no row of its own.

Considered: a window of its own (one more place to look); the raw thought (not meant for people); a spinner (it turns just the same when nothing works).
