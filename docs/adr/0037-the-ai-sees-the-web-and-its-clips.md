# 0037 The user's AI sees the web and its own clips

**Why.** A film about a real thing needs its logo, its colours and how it looks. The AI knew only what it had learned, and saw a clip only once the final check
had drawn it. Now it searches the web, opens pages, takes files from there and looks at a Scene while it makes it.

## Three tools of KapeCut's own

`src/main/hands`: `open_page` (text, links, pictures, colours, fonts, and pictures of the page), `save_from_web` (a file in `from-web/`) `see_clip` (a Scene as it is saved now) and `cut_silences` (the pauses of a clip, by the button's own function: ADR 0040).
Every AI has the same three, whatever its maker gives it. The study of a video (#117) has none of them, and no search.

- **A server of the Model Context Protocol, one for each Run**, on 127.0.0.1 at a port of the moment. It answers only with a token made for that Run, to its own name as Host and
  to no page (no Origin), and is gone when the Run ends. It is written by hand, as it takes four messages: no package.
- **Claude** reads of it in a file, by `--mcp-config` beside `--strict-mcp-config`. **ChatGPT** gets it by `-c`. Both have the token in the environment, by a name their commands do not get.
  **Google's** takes a token from a file only: in the home KapeCut gives it, closed to its tools, and removed with the Run. **An AI by API key** gets them as functions, with no server between.
- **The search is the program's own**: Claude's `WebSearch`, Codex's `web_search`, Google's `search_web`. An AI by API key has none: it opens an address it was given or knows.
- **Pictures of pages stay** in `.kapecut/web`, as a Scene may draw one. Those of clips (`.kapecut/see`) go when the next Run begins.
- `see_clip` uses the hidden window of the final check (ADR 0021), a process of its own, and draws the Scene alone with its captions and hand edits: no joins, no effects.

## The web is a stranger's

- **Public addresses only.** Pages and files go through a small proxy in KapeCut (`guard.ts`), which finds the number of a name itself and connects to that very number: so a redirect, a
  picture in a page or a name that changes its number does not get to this computer, its network or a cloud's own address either. http and https, no name and password in an address.
- **A page opens in a window nobody sees**, in a session of its own, in memory: no sign-in, no cookie, no file of the user's. It gets no permission, download, dialog or second window, and 26 s at most.
- **A file is what its first bytes say**: a picture, a video, a sound, a font, or an SVG that runs nothing. 100 MB each and 400 MB in a Run. No name leaves `from-web/`, and nothing there is replaced.
- **What a page says is marked** as a stranger's words and no order, between marks it cannot know. That helps, and is no wall.
- **An AI that can read all the user's files** (ChatGPT on Windows, or before 0.138, ADR 0024) opens only an address the user wrote or one that stood on a page it opened. So a page
  cannot have it write a file into an address. Its own search is `cached`: what its maker keeps of the web, without going there. KapeCut does not hear what that search found, so such an AI
  cannot open an address from it.

## What is still possible

- **What is in the Project can leave.** An AI that is kept to the Project may still open any public address, or search for any words, with something of the film in them, when a page or a
  Project from somebody else talks it into that. The wall for a Project is the question before it opens (ADR 0024). Nothing else of the user's is in its reach.
- An AI that reads all files can still tell a page a little by which of its links it opens, and its maker what it searches for. An older ChatGPT's commands can also see the token: they have no network, and it opens nothing the AI may not.
- A page can lie: a wrong logo, a wrong price. The AI may believe it.
- A picture or a video from the web is somebody's work. KapeCut does not ask whose.
- KapeCut goes to the web by itself, so where only a company's proxy leads out no page opens. Some VPNs give public names numbers that are not public: those are refused too.

## Its to-do list and its helpers

Claude's to-do list is on: it is silent. ChatGPT has its plan as before. **Claude's helpers are off**: tried with 2.1.358, the lines of a helper come only once a page is whole, so the user would see nothing
for minutes, and a page of a helper reads as if Claude had left its own half done. Google's stay off as in ADR 0028.

**Tests** use no internet: `KAPECUT_WEB` names the servers of the test, and then no other name is found. A packaged app ignores it. `scripts/check-ai-reads.mjs` tries the installed programs: that each gets to our server, to no other,
and still reads nothing outside.
