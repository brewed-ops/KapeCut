# 0042 When one AI is used up, the next one goes on

A plan that runs out in the middle of a film stopped the work until the user came back and pressed a button. With a list the user makes, the next AI finishes the film while they are away.
It adds to ADR 0016, where only a press changes the AI. **Off until turned on**: without it everything is as it was.

**The list** is in Settings, under "When your AI is used up" (`next` in `settings.json`, `src/main/next-ai.ts`). An entry is an AI, always with the account of it that is in use. The order is read when one runs out,
so a change counts at once, also in a Run at work.

- **One of each maker.** KapeCut never goes from one account to another of the same maker by itself (ADR 0035). A plan and an API key for the same maker's models are the same maker too (`makerOf` in
  `services.ts`, by address and by the name of the model), also through OpenRouter. In doubt it is the same maker. The list does not take the second one, main refuses it, and a Run passes over an AI whose maker
  worked in it already. Another model of the same key can make two entries one maker later: turning the list off or taking one out always works, turning it on does not until one is out. The Run keeps the accounts it began with, but what the user asks for during it goes to the AI and the account
  picked when it was asked, if that account is not used up. The other account stays one press away.
- **An API key is in it only when the user puts it there**, with a line that each use costs money. That yes is for the service and the address it was given for: another one takes it out of the list, and an entry
  that names no address asks again.
- What an AI can read beyond the film, that it sees no pictures, and that nobody can go on after it, is said before it is added.

**Going on** is what "Go on" does: the next AI is started on the same files, with the brief, the finished Scenes, the hand edits and the asks that wait. Each AI has the model picked for it. The user's pick stays as it was.
Each change of AI gets a new temp folder, as Google's program would run a `hooks.json` another one left there.

**It never goes round.** An AI that is used up is not started again in that Run. One that is signed out, not installed or does not answer is passed over and named. With nobody left the Run ends, says which are used up,
and offers to finish by hand. One that took over and only then turns out to be signed out is passed over and named too, if it changed nothing yet. After a change the Run ends there, and so it does when the AI
the user picked is signed out: that one is theirs to sign in.

**Who took over, and when**, is under the picture and in the Log.

## Only a clear answer moves on

`sure` is set only where the maker's own words at the end of the program or in the answer of the service say "used up". A sign-in that ended, a crash, a lost connection, Stop, a full server or "too many requests"
never moves on, and nor does what stands in the error output. Unclear ends the Run as before. The words change, so read them again before each release. Read on 2027-01-01:

| AI | Known for sure | From |
|---|---|---|
| Claude | Session, weekly and model limits, spend limit, usage limit, "Credit balance is too low", a group's budget. Not "temporarily limiting", "Request rejected (429)" | code.claude.com/docs/en/errors |
| ChatGPT | "You've hit your usage limit", out of credits, spend cap, "Quota exceeded. Check your plan" | openai/codex, `codex-rs/protocol/src/error.rs` |
| DeepSeek | 402 | api-docs.deepseek.com, error codes |
| Gemini key | 402; 429 that names a quota per day. Not the ones per minute | aistudio.google.com/docs, billing and rate limits |
| OpenRouter | 402, but not for a request still at work, a too heavy one or a guardrail | openrouter.ai, limits |
| Qwen | Only that the free part is used up (`AllocationQuota.FreeTierOnly`) | its error codes |

| AI | Not known, so nobody goes on after it |
|---|---|
| Google Antigravity | Its docs give no words, and `RESOURCE_EXHAUSTED` is also "too fast" |
| Grok | Its docs name no answer for it |
| Qwen, paid | `insufficient_quota` is also a limit per minute, `Arrearage` has more than one cause |
| A service of the user's own | Anything may stand behind the address |

These can still take over from another one. A limit of one Claude model counts as used up: KapeCut does not change the user's model.

**After a press.** The account offered when one is used up goes by the one that ran, not by the one in use now, so the empty one is not offered again. The study of a video does the same.

## Left out

- **The study of a video** does not move on by itself. It ends and offers the others, as before.
- **A list for each Project.** It is one of the user, as the AI is.
- How much of a plan is left: no program says it.

Tried with stand-ins only, for every AI. No real account was used up.
