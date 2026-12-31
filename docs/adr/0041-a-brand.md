# 0041 A Brand: kept once, copied into each film

**Why.** Who makes videos for a shop, or for several clients, set the same logo, colours and fonts again for every film.

**A Brand** is a name, a logo for dark and one for light grounds, up to six colours each with its use (ground, words, accent), a font for headlines and one for text, and one of the
looks for captions. It is made in Settings > Brand. A **Style** says how a film moves and is laid out; a Brand says which colours, fonts and logo it does that with. Where both name one, the Brand wins.

**One folder each** in app data, `brands/<id>/`: `brand.json` and the files it names. `brands/used.json` names the one for new films; the first Brand made is that one until the user
says otherwise. One that cannot be read is named with the reason and left alone, and the others work. A deleted one goes to the OS trash.

**A film has its own copy**, `brand/`, the same folder with the same rules. So it opens on another computer, and does not change when the Brand does or goes. A folder of that name
with anything else in it is the user's: it is never written over.

**The interface for all that use one:**

- `brands.giveTo(project, id)` (`src/main/brand/store.ts`) copies a Brand into a film, in place of the one there. `brandOf(project)` (`src/main/brand/files.ts`) reads the film's own, null without one.
- `src/renderer/brand/brand.ts` has the choices everyone must make alike: `mainColours`, `logoOn` a colour, `captionsOf` as project.json has them, `hardToRead`.

A font that KapeCut ships goes by its name only and is not copied into the film.

## In a film edited by hand

What the Brand gives by hand is worked out in `src/renderer/brand/in-film.ts`; `film-brand.ts` holds the open film's Brand on the page and puts it first in the lists. The page asks main with `project.brand`, which is `brandOf`.

- **Colours and fonts.** Every list has the Brand's first, the others after them. The ready words and shapes have them too: letters of 80 px or more, in a film whose shorter side is 1080, are a headline, smaller ones text. Words on a box
  have the first ground and the words that read on it. Words right on the picture have the lightest colour for words, as their shadow is dark. Shapes have the accent. What a Brand does not name stays the look's.
- **A font file** goes to each page that draws the film: the Stage, the Export, the window that draws ahead and the check. It takes the place of one of KapeCut's of the same name. The window itself never loads one by such a name.
- **Captions** put on by hand begin as `captionsOf` says. Taken off and put on again they are as they were. Another look keeps the Brand's font and colours.
- **The logo** stands first in the Library. A press puts it over the whole film, at the top right of what the picked apps leave free, or all of them while none is picked in a tall film. It is never cut or stretched, and moves by hand like any picture.
- **Giving one to a film without one** is one step of Undo over three files: the `brand` folder, edits.json and project.json (`giveBrand` in `project-files.ts`, then the edits of the same name and `hold`). Undo puts the folder away in `.kapecut/brand-undone`,
  so Redo has the very same copy, whatever became of the Brand in Settings. A file of the user's in that folder stays. The question comes first; it can also keep what is there and only add the Brand.
- The AI's Scenes are not changed by it: their pages say their own fonts and colours, and only the AI can redraw them.

Considered: a Brand changed in the film by hand, in place of another. The film would be half one and half the other, as nobody knows which colours the first one gave.

## Files from the user are not trusted

- They come to main as bytes, never as a path. What they are is told by their first bytes, and KapeCut gives the name: `logo-` or `font-`, a part of their hash, and the ending of what they are. The user's name for a font is only shown.
- A logo is PNG, SVG, WebP or JPG, 10 MB and 50 million pixels at most; a font TTF, OTF, WOFF or WOFF2, 20 MB. The page decodes each before it is kept, so a broken one is refused.
- An SVG is a still picture or it is refused: no program, no movement, nothing from elsewhere, by the rule for those from the web (ADR 0037). It is drawn as an image only, and its own address answers with a policy under which nothing runs.
- `brand.json` is checked at each reading: it can name only files of that form, beside it, that are no links.

**Said, not refused:** a logo without a clear ground, and words that are hard to read. The line is 4.5 to 1 (WCAG AA), as for captions. A Brand may have a dark and a light ground with words for each, so a
colour for words needs one ground it reads on, and each ground needs words.

Considered: Brands inside settings.json. One damaged file would take all of them, and logos and fonts need a folder anyway.
Considered: the film pointing at the Brand in app data. It would change under a finished film, and be gone on another computer.
Considered: taking programs out of an SVG instead of refusing it. What is left may look different from what the user made, and nobody would say so.
