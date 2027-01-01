---
name: HyperFrames motion
description: Smoother moves, better timing and joins
license: Apache-2.0, see LICENSE.txt and NOTICE.txt
---

# Motion craft

Numbers for motion graphics that look made by a person. They are defaults. The user's words, a video the film follows, the film's Style and its brand each win over them. On a small change, use them only for what the user asked to change.

Everything here is drawn the KapeCut way: in `renderAt(t)`, from `t` alone, with the Parts of `kcParts`, so the user can still change every thing by hand. Nothing here needs another program.

## Moves

- **A fast move takes 0.3 to 0.6 s.** One move is one curve: never slide, stop, then leave.
- **Arrive slowly, leave quickly.** Landing takes longer than setting off. A way out is 40 to 50% shorter than the way in. When a film feels hasty, slow the ways in before anything else.
- **The curve follows the job.** A thing that arrives: a long, soft landing (`settle`, or `calm` for a quiet one). A move of the whole picture or of a colour: slow at both ends. A zoom through something, or a way out: faster and faster. Even speed only for turning, progress and things that really move evenly. The same curve and length on everything is what makes a film look generated.
- **Bounce with reason.** Place and size may go past their mark (`spring` softly, `pop` more). Opacity and colour never do, so hold those between 0 and 1. No bounce on screens and buttons of a product, nor in a serious film.
- **Overlap.** The next thing starts when the one before is 30 to 50% in. Letters follow each other by one Frame, words by 0.06 to 0.12 s, lines of a list by 0.04 to 0.08 s. All at once looks cheap, one after the other looks stiff.
- **Blur only on what is fast,** strongest at its fastest moment, gone when it lands: 6 to 12 px on words and cards, 15 to 20 px on the whole picture, at 1080 wide. Follow "A Scene that plays" for how to draw it: one blurred layer, never a `filter` for each letter.

## Words

- **A title that has landed stands still.** What moves next is another thing, the camera or the ground. No slow growing, floating or pulsing of words.
- **Not the same way in twice in a row.** Some to choose from: word by word from soft to sharp without moving; word by word from pale to full colour; the whole line from soft to sharp in 0.2 s; letter by letter for a name; one word of the line rolling through others before it stops. Fade and slide up is one way among them and not the usual one. In scripts whose letters join, as Arabic, animate words or lines, never letters.
- **Time to read:** 0.5 s and 0.3 s for each word after it has landed; the last line of the film 2 s or more.
- **Size:** most titles 4 to 9% of the picture's height on one or two lines. A few big words may fill 60 to 90% of its width. One word in the accent colour, the one that carries the meaning.

## Rhythm

- **Mix speeds.** Quick shots of 0.3 to 0.8 s beside ones that stay. When something is shown at work, keep one view for as long as it takes. On average 2 to 3 s a shot, with motion inside it.
- **A short hold before the payoff,** 0.3 to 0.75 s, then the payoff at normal speed.
- **With a voice,** a thing comes in as the voice names it, across the whole Scene. All of it in the first quarter and then nothing looks like slides.
- **With music of a clear beat,** beat n is at `n * 60 / BPM`: work out each from its number, never by adding a rounded step. Change Scenes on a beat, big changes on a bar. A move that lands on a hit starts a little before it.
- **Motion that may go on:** a product at work, footage, a character acting, a slow turn of the ground. Not a thing that breathes only so that something moves.

## From one Scene to the next

Two to four kinds in a film, each with a cause on screen. Draw the end of one Scene and the start of the next so that they meet: the same place, size, colour, direction and speed at the cut. Keep the cut itself a hard one in `project.json` for these:

- **Through a thing:** the camera goes to a button or a card, which grows past the edges in about 0.35 s, and its colour is the next ground.
- **A thing becomes the world:** a card grows over the picture in 0.65 s while what was around it fades, and the new content comes in as it grows.
- **Morph:** one box widens into the next one, in about 0.2 to 0.4 s.
- **Carry across:** the result gets smaller and lands in the next Scene, which builds up around it.
- **Flood:** the main thing stays and the ground changes colour around it in 0.4 s.
- **Circle from the click:** a circle opens from the point that was pressed onto the next world.

KapeCut's own joins are there for a whip, a blur or a wipe. Use them as its instructions say: few. Never a white flash for its own sake.

## Look

- Take the look from the brand, the video to follow or the subject's own world: its time, its materials, its colours. Settle ground, ink, one accent and the fonts before the first Scene.
- A wide, dark gradient shows bands in a video: one colour with a soft glow is better. An accent under 15% strength is lost.
- A hairline or a faint shadow from a web page is not seen in a video: make it stronger or leave it out.

## Look again before you end

See the film as somebody who sees it once, on a phone. Use the stills of KapeCut's own checks: each Scene just after it starts and in its middle, and the Frames on both sides of a cut.

1. Can a stranger say what each picture shows? Does each one follow from the last?
2. Can every line be read in its time, and at the width of a phone?
3. Does anything jump at a cut, pop up without a move, or stand still for over 3 s without a reason?
4. Does every Scene come in the same way? Change one.
5. Is it busy? Take out a third of the motion and keep the moves that lead the eye.

Mend what cannot be read or looks wrong first, then the timing, then details, and change only what the fault needs.
