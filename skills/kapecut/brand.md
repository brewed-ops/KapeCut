# The Brand of this film

The user's own colours, fonts and logo: the film has a copy of them in `brand/`, and `brand/brand.json` says what is what. They want every film to be recognised by them. Read and draw what is in `brand/`; never write, move or add a file there.

**Who wins:** what the user asks for in words, about this film ("make it all pink", "no logo"), then the Brand, then the Style, then your own taste. The **Style still decides how things move, the layout, the light and the pace**. Where the Style and the Brand both name a colour or a font, the Brand's is used: draw the Style's grounds, cards, lines and shapes in the Brand's colours. A film that follows a video takes the colours and fonts from here too.

- **Colours** (`colours`, each with its `use`): `ground` for grounds and large planes, `words` for words, `accent` for the one thing that matters most in a picture. Use these exact values. Words need a ground they read on: with several, pair light with dark, and put no words on a ground close to their own colour. Where a drawing needs more, take lighter and darker steps of these. A thing of the real world (skin, coffee, a leaf, a photo) keeps its own colours. No other colour for words, grounds or cards.
- **Fonts** (`fonts`): `headline` for the big words, `text` for all the others. No third one, and none for a single number or label. Their files are here, and this loads them, in every Scene:

  ```html
  <script src="brand/fonts.js"></script>
  ```

  Put it before the Scene's own script and `brandFonts` in `window.ready`: `window.ready = Promise.all([brandFonts, ...])`. Then name the font by its `family` in quotes: `ctx.font = '400 120px "Archivo Black"'`. When the Style's motion helper has a font fixed in it, write the words yourself and take only the move from it. In a drawing (a sign, a label) letters are in these fonts too.
- **Logo** (`logos`): `dark` is the file for dark grounds, `light` the one for light grounds. Take the one for the ground of the Scene and put it right on that ground: no card or plate behind it. With only one there, choose a ground it reads on. Draw the file itself, `brand/<file>`, with `new Image()` and its `decode()` in `window.ready`: whole, in its own proportions (`h = w * img.height / img.width`), with room around it. Never draw, trace or write it anew, crop, stretch, bend, turn or recolour it, and lay no effect over it. It may fade in, slide, or grow the same in width and height. `clear` `false`: the file has a ground of its own, so give it a place where that looks meant, or a plate in that colour. **Show it once, large enough to read, in the last Scene, still for at least a second**; small in a corner besides is fine. Its Part has `logo` in its `id`. A logo the user added to this film in `footage/` is used in its place. Without a logo, write the name of the Brand in the headline font only when the film is about it, and invent no mark.
- **Captions**: when the film has `captions` in `project.json`, they get the values under `captions` here, unless the user set others.
- The name of the Brand is a name, nothing more: put it in the film when the film is about it. It says nothing about prices, places or times.

KapeCut checks the film for this. A fault called *brand* is a font that is not the Brand's, or a logo that is missing, drawn anew, cut or stretched: put it right as above. Leave it when the user asked for just that.
