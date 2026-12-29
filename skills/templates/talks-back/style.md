# Talks back

A thing made of clay stands in a small studio. A fat cursor is the hand of whoever makes it: it taps, pulls and pokes, and with each tap comes a new note. The thing has an opinion about every one of them. One note too many, and it bites.

Write the story in one sentence before any code: what is being made, which notes it gets, what it says to each, which one breaks its patience, and what it does with the hand once it has it. The maker speaks in huge words behind the actor, the actor in small ones under it. They never use the same place.

Sizes are parts of the picture's short side `S`, or units of the studio (the actor is 1.24 wide and 1.48 tall; one unit is 0.44 S). Times are seconds.

## Colours

| Use | Colour |
|---|---|
| Home: before the notes and after the bite | `#9ad2c5` |
| One note each | `#f3bd35`, `#dc4a34`, `#f3a6b9`, `#3a68c9`; the run of quick notes shares `#a48fdc` |
| The maker's words | the ground 25% darker: `#d99a10`, `#a82a1b`, `#df6f8e`, `#234c9f`, `#7a62bd`. White only for the note that is typed and for the name |
| Raw clay, then the actor | `#aab6b8`, `#f6f5f2` |
| What the actor says | white, the newest word `#ffe04a` |
| The pill | `#14312d` |

The ground is one flat colour with 10% of light in the middle. The floor is only a shadow in it. The actor takes some of the ground's colour from below by itself.

## Type

Round Sans (Gabarito), 900 for the maker, 800 for the actor, 600 in the pill. Letters stand 0.03 of the size closer than they would.

- The maker: one word, 0.3 S, up to 0.92 S wide, top edge of the letters 0.17 S over the crown. A typed line 0.17 S.
- The actor: 2 to 4 words, 0.105 S. A cry 0.17 S. Something said too quietly 0.085 S.
- The pill: 0.04 S, says what the maker is at in 2 to 4 words.

## Layout

- The actor stands in the middle, 0.55 S wide, its feet 0.22 S under the middle of the picture. With a hat the lens goes back to 7.8 and up 0.1.
- The maker's word stands behind it, and the crown touches or covers its foot. What the actor says stands 0.31 S under the middle, the pill 0.49 S.
- The cursor rests at the right edge, cut off by it. It is always somewhere in the picture until it is eaten.
- Two actors: 0.47 to the left and 0.63 to the right, the smaller one in raw clay.

## Motion

Everything is pushed, pulled or bitten. Nothing fades in, and nothing moves on a plain ease.

- **Tap**: the hand slows down at both ends of its way, on an arc of 12% of it, and presses for 0.05. On that Frame the shape gives way: a dent of 0.26 for a poke, 0.3 for a tap on top, back with 24 rad/s, still after 0.4.
- **Flood**: from the tapped point the next ground runs over the last one in 0.42, `1 - (1 - x) ** 2.6`, with an edge that swings by 7%.
- **The maker's word** stands up letter by letter, 0.028 apart, from the side of the tap (spring 330, 15). Then it does what it says: the crown pushes "Taller" up, "Scarier" shivers at 15 a second, "Cuter" beats, "Serious" comes to attention, "Flatter" is flat.
- **Pull**: 0.6 of slow stretch, then let go: spring 230, 13, and the colour runs down the body in 0.42.
- **Shape**: whatever makes it lower makes it wider by the same volume. Landing takes 0.3 of its height, then 21 rad/s, dying at 7.
- **Things it is given** pop in at spring 380 to 420, 13 to 15; a hat falls 1.6 in 0.16 and sits down hard.
- **Run**: six notes 0.4 apart, each word shoving the last one out at the top.
- **Bite**: back 0.2 for 0.2, mouth from shut to 0.33 in 0.1, forward 0.55, shut 1 Frame after the cursor is in. What it wears flies off, the typed note stops in the middle of a word and its letters fall.
- **Gulp**: a bump runs down the front in 0.42. Later the tip of the cursor shows from inside.
- **Blur, shadows, soft edges**: `motion.film` takes 16 pictures while the lens is open (0.018), with the lamps and the lens moved a hair for each.

## Pace

27 s, four Scenes. One line for the box, then a tap each 0.3 to 0.6. Four notes of 1.8 each: tap, change, the answer, a beat of silence. Six notes in 2.3. Then 1.1 in which only the cursor moves, slower and slower. The bite is at 17.7 of 27, and nothing else is as fast. The name comes while the two are busy with each other; the last beat belongs to the small one.

A Scene ends on a tap or a full stop and the next one begins with the same pose, so a cut is never seen; the eye sees the floods.

## Avoid

- An answer longer than 4 words, or an actor that explains the product.
- A note whose word does not act out what it says.
- A new colour without a tap that brings it.
- Two bites of the same size. The second one is small and is the end.
- Shiny plastic: clay is dull (roughness 0.62) and shows a few prints. Only eyes, horns and the cursor shine.
- More than three poses in one second outside the run.

## The actor

`motion.js` holds the body, face, paws and what it wears, as plain numbers of the moment: `body` (box, ball, dents, stretch, lean), `eyes`, `look`, `mouth`, `paws`, `wear`, `paint`, `chrome`. The example shows Wispy, the small ghost of BrewedOps, whose art is not under the MIT License of the rest: keep it for films about Wispy. For another film change `skin` in `motion.js` to your own product's outline (a cup, a bottle, a phone case) and keep the rest: anything with two eyes and a mouth can answer back.

`three.js` is a small cut of three.js 0.185 (MIT, its licence is in the file).

## The examples

- `examples/scene-1.html`: a box lands, is tapped into a ball, pulled into a ghost, and gets eyes and a mouth.
- `examples/scene-2.html`: four notes, four grounds, four answers.
- `examples/scene-3.html`: six quick notes, all of it at once, the slow last one, the bite.
- `examples/scene-4.html`: the cursor comes back up, and the ghost makes a friend, who also bites.
