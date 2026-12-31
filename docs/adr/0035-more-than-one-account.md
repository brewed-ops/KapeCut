# 0035 More than one account of the same AI

Somebody with two accounts could not tell which one KapeCut used, and had to sign out and in to use the other. Now both are added once and the user picks. ChatGPT and Claude can do it.

**Each added account has a folder of its own**, `accounts/<id>` in app data. KapeCut hands it to the program and the program signs in there by itself. This is the makers' own way:
`CLAUDE_CONFIG_DIR` ("useful for running multiple accounts side by side", code.claude.com/docs/en/env-vars and /authentication) and `CODEX_HOME`, under which Codex keeps its sign-in
(learn.chatgpt.com/docs/auth). Read on 2026-12-31. KapeCut never opens, copies or moves what is in it.

- **The first account is the one the user's own program has.** It stays where it is and no variable is set for it. KapeCut cannot remove it.
- **What the environment says belongs to the first one**: a key, an address or a cloud service there would win over the sign-in, so an added account does not get them (`FIRST_ONLY` in `agents.ts`).
- **A Run is the same in both.** The instructions are named by their path and nothing of the user's settings is loaded (ADR 0016), so no skill has to be put into an added folder.
- Its commands cannot read the folder on a Mac, as it is in the home folder (ADR 0024). Where Codex can read all (Windows, an old one), it can read this too, as it can the first one's.
- `accounts.json` in app data has the names the user gave and which one is used. No address, plan or token.

**KapeCut never changes the account by itself.** That stands also where the next AI goes on (ADR 0042). Going from one to the next to get round the limit of a plan may be against the makers' terms. When a plan is used up, the other account
is a button with its name, and the film goes on where it stopped. The account counts from the next start: a Run at work keeps the one it began with,
though its program is started several times for it, and so does the study of a video.

**Adding** runs the program's own sign-in. The browser may know the first account and sign that in again, so the address and plan of the new one are compared with those that are there.
The same one is signed out again and not kept. The same address with another plan is another account.

**Removing** asks first, has the program sign out in that folder, then deletes the folder. The order matters: on a Mac Claude's sign-in is in the Keychain, where deleting a folder does not reach.

## Whose they are

The address and the plan come from the program: `claude auth status`, and `account/read` of Codex's app server, as `codex login status` names no account. It takes a second or two, so it is asked when the user wants to know.

**They are said in a window of the system, not in the page.** A Scene shares the page (ADR 0024) and could read them there. The page gets the names the user gave, and whether each is signed in.
Nothing of it is logged or saved. A plan KapeCut has no plain name for is left out.

## Left out

- **Google.** Its program does not say whose account it has, and no way for two is known. One has it as before.
- **Two Claude Console sign-ins without an API key**: Claude keeps those outside the folder (its own docs), so they are not apart. Plans are.
- A limit or what is left of a plan: only a Run says that it is used up.

Tried with the real programs, Claude Code 2.1.358 and Codex 0.178.0 on a Mac: in an empty folder each says that it is not signed in while the usual one is. Signing in, using, and signing out were tried with stand-ins only.
