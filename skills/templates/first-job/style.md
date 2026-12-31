# First Job

A tired man of the stone age with a round white head, black hair in all directions and limbs like wire; a round visitor with a bone in his hair; a cave painted in ochre. Everything is told with a straight face. The joke lies in the pause.

The clip on the card is the sample of this look, made with a video AI. A film made here is drawn by code over two painted places. It keeps the two people, the cave, the spear and the meat; bodies turn less, the hides do not swing. Say so if the user asks for the clip exactly.

Before any code, turn the subject into a thing that cave people can hold. A flood of mail is a heap of stones before the door; a subscription is a man who comes for one more fish each morning. Then name who wants what from whom, and the last line.

**Only a few words from the user.** Two people, one thing, one bad deal. The place is the cave. It is a made-up story: never say that something of today really began this way.

A Scene loads `kc-parts.js`, `motion.js`, `cave.js`, in this order, and ends with `window.ready = motion.ready(motion.load('cave', 'outside'), motion.letters('Grandstander', 'grandstander.woff2', '100 900'))`. Copy an example and change it.

## Colours

| Use | Colour |
|---|---|
| Light rock, dark rock | `#c58a3c`, `#8a5426` |
| Lines, limbs, hair | `#0d0a08`, 6 to 9 px, never quite even |
| Head and feet of the man | `#ffffff`, lids `#c6c3c1` |
| His hide, its spots | `#9c541c`, `#4f2a12` |
| Skin, stubble, hide of the visitor | `#edd0b4`, `#cdb096`, `#7a431b` |
| Straw | `#d9ab4a` |
| Fire, meat | `#ef5a1c`, `#b0472a` |

Brown and ochre everywhere, warm light from the fire. White is only for the man's head and the words, so the eye goes there first.

## Type

- Grandstander 700, 62 px, `#ffffff` with a dark edge of 17 px `#0d0a08`, in the middle at y 1002.
- One line, at most 7 words. The words tell it dryly; the picture shows how bad it is.
- What somebody hears or cries out is one word on the same place.

## Layout

- 1920x1080, seen from the side. The man is on the left, whoever wants something comes from the right.
- In the cave: fire at x 70, bed at x 672, y 772, door at x 1600. `stone` stands before the door.
- Heads: 250 px wide. The man lies at y 644, sits at y 470, stands at y 399 with his feet at y 912. The visitor's head is at y 455 to 512.
- Keep y 940 to 1060 free for the words.
- Only 16:9: the painted places are no taller. For another place ask the user for a picture in this hand: flat colours, black lines, no people.

## Motion

- `cave.lying`, `cave.sitting`, `cave.standing` draw the man, `cave.visitor` the other one. Place them by the middle of the head; hands are places in the picture and the arms follow.
- `mood` of the man: `sleepy`, `tired`, `shock`. He is `tired` nearly always. `shock` comes once in a film.
- `look` moves the eyes before the head does anything. Look, wait 0.5 s, then act.
- The stone rolls away in 0.65 s. A thing that is offered is simply there, with `shine` round it for 0.8 s.
- Between two actions people stand still. Only the fire, a blink and one hand move.

## Pace

10 s: 2.5, 4.4 and 3.1 s, cut hard. The meat comes at 4.4 s, the shock at 5.3 s, the last line stays for 1.5 s.

A longer film is offer, more work, worse offer, and ends with the first picture again. Leave 0.5 to 2 s with nothing but a look before each last word.

**When the user brings a recording of their voice** it leads: the knock before the first sentence, the thing with its light on the word that names it, the look into nothing in the pause after the joke. The words below are then KapeCut's captions; leave out your own. In `project.json`: `"captions": { "color": "#ffffff", "ground": "#0d0a08", "accent": "#ffd24a" }`.

## Avoid

- Saying that this is how it was. It is a joke, not history.
- Phones, desks and signs of today. Their place is taken by stone, bone, straw and meat.
- A smile on the man. The visitor may grin.
- Real people as cave people.
- New clothes, hair or spots from one Scene to the next.
- More than three people. A new one needs another outline: hair, height, what he carries.

## The examples

- `examples/scene-1.html`: he lies on the straw, somebody knocks, the stone rolls away.
- `examples/scene-2.html`: a small favor, a piece of meat, and what he makes of it.
- `examples/scene-3.html`: outside, with the spear. He has understood.
