# Golden Touch

A classic tale as painted cartoon cels. A figure with a big painted head, a small body and thin dark arms with round pale hands
stands in warm places at sunset. The camera does little; the cut does the work: the place, the hand that touches, the thing that
changes, the face that sees it. It runs from cause to result, and the last picture answers the first.

Everything here is `cel` over `place` (motion.js): a finished picture, moved whole. Nothing is bent, no arm is stretched, no face
is morphed. A new pose or a new feeling is another picture, put in while the head still moves.

## Pictures

- The pictures in art/ are the king, his hands, his table and seven places. Use them for this tale and for others he can carry: greed, luck, a rule, a wish.
- A tale with other people needs new pictures in the same hand: brown-black outline 4 to 6 px, flat colour in two or three steps with a hard shadow edge, warm light from the left, a head about a third of the height, limbs as one thin dark line, round pale hands. Only the user can bring them, each on a clear background: ask for them, and never put a picture you made into the film. Save them as .webp, add their size to SIZE in motion.js.
- Without new pictures, tell the tale with the places, the hands and the things, and leave the people out. Never draw a person in code beside these: it shows.
- For each person three pictures are enough: standing whole, from the chest up at rest, from the chest up as it feels at the turn.

## Colours

- Ink #181a1c, paper and words #f6eddf.
- Sunset #e9a06a into violet #8d6a93 outdoors; teal #1f4650 with ochre #b9852f indoors.
- The king: hair #b5402a, cloak #7a2433, linen #ead9c2.
- Gold #e0a72e, its shade #82450a, its light #fff2b6. Gold is only for what was touched. Nothing else shines.

## Type

- One face, Gelasio regular (fonts/), a warm book serif. Never bold, never capitals.
- One line at a time, in the middle: 34 px of 720 high for 16:9, 37 px of 1280 high for 9:16 (motion.told()). Colour #f6eddf, a thin #181a1c edge of a tenth of its size, over a soft dark foot that comes only with the words.
- 3 to 9 words a line. It comes and goes at once, on the breath of the voice. No fade, no pop, no word by word.

## Layout

- 16:9: a face fills 60 to 75 percent of the height and stands to one side, looking into the free side. A thing seen close takes half the width, in the middle.
- Whole figures are 55 to 65 percent of the height, their feet on the ground with a shade under them; for the end, a figure of 20 percent in a wide place.
- 9:16 is laid out by itself, by the last argument of cel(): whole figures instead of busts where the width is short, the king behind his table and not beside it, places cut by `look`. Words stand at 85 percent of the height, clear of every app's buttons.
- Near things frame the far ones: a door leaf, a branch, a table edge at the side.

## Motion

- Everything moves by ease(): soft at both ends, 0.3 to 0.8 seconds, and then it is still.
- A hand comes in 0.33 s, touches, stays while the change runs, leaves in 0.4 s. The change starts on the very Frame of the touch.
- Gold runs from the fingertip over 0.4 to 0.6 s, along the thing and never over the ground (gilded()). One band of light, once (glint()).
- A face: a lean of 1 degree and 7 to 11 px, back in 0.3 s. The picture is changed at 0.7 s, inside that move.
- The camera moves once in a film: a slow way back of 8 percent over 2 seconds, on the last picture.

## Pace

- 14 shots in 20 seconds: 0.6 to 2.2 s each, the last one 2.9 s.
- The order that works: place, touch, face, result. Then again, quicker. Then the turn: what was a gift does harm.
- One quiet picture without words ends it, at least 2 seconds.
- With the user's voice: cut on the sentence, let the touch fall on the noun. The words on screen are what is said, in short lines. Give a face a third of a second alone before the next sentence.

## Avoid

- Bending or stretching a picture, limbs drawn by code, a face that melts into another.
- Shake, bounce, sparks, glow over the whole picture, gold dust.
- Zooming on a still picture to make it seem alive.
- Two lines of words, or words over a face's eyes or mouth.
- Real people's faces, and well-known figures from films or games.
