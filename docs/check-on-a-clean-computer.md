# Check on a clean computer

What no test can do: a computer that never had KapeCut, a real sign-in, and a film from a real AI. Do it once for each row, about 45
minutes each. It uses your own plan.

| | Computer | AI | Way in |
|---|---|---|---|
| 1 | Mac | Claude | Follow a video |
| 2 | Mac | ChatGPT | From scratch |
| 3 | Windows | ChatGPT | Follow a video |
| 4 | Windows | Claude | From scratch |

## A clean computer

- **Mac:** System Settings > Users & Groups > Add User, a Standard one. Log in as that user. Programs in `/Applications` and
  `/opt/homebrew` stay visible to it, so a Mac that never had Homebrew is better.
- **Windows:** a new local user, or Windows Sandbox (Windows Pro: Turn Windows features on or off > Windows Sandbox).

## The build

On your own computer, in this repo and on this branch: `npm ci`, then `npm run dist`. The installer is in `release/`. Make it on a
Mac for the Mac and on Windows for Windows. Copy it to the clean user, for example through `/Users/Shared`.

## The steps

1. Install and open it. **Expect:** the Guide, and after it "New project".
2. New project, pick TikTok, then the way in of your row. Add two clips, one where somebody talks.
   **Expect:** a line says the video tools are on their way, and the clips come in by themselves after it.
3. Say **Yes** to captions. **Expect:** it says the size first, and nothing is fetched before the Yes.
4. Follow: press **Study the video**. From scratch: write one line and press **Start**.
   **Expect:** "Connect your AI" with two choices.
5. Pick the AI of your row. **Expect:** Download, Set up, Sign in, and your browser opens. No black window with text.
6. Sign in. **Expect:** KapeCut goes on by itself, without another click.
7. Watch the film being made. Write down the minutes until the first Scene, and until "Your film is ready".
8. Ask: "Make the title bigger". Then put one Note on the picture and press **Ask your AI** under Notes.
   **Expect:** the title changes, the Note gets its check.
9. In the Templates tab use another look, then **Ask your AI to redraw**. **Expect:** same words and lengths, new look.
10. Export, press **Show in Finder** (Windows: **Show in folder**), and play the file. **Expect:** its folder opens with the file picked; picture, voice and captions together.
11. During a second Start, turn the internet off. **Expect:** one sentence and **Go on**. Turn it on and press it.

Write down each step that went another way: the whole sentence on the screen, and a picture of it without your account name.
