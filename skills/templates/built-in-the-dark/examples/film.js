// Everything in this film that is yours: words, colours, things, figure, doors, logo. The Scenes only say when.
// Copy it to the Project and fill it in; style.md says what each value may be.
window.FILM = {
  // over the room, all the way through: *bold*, and [in a pill]
  title: '*My laptop* made this',
  second: 'Comment [CUT] and I will show you how',
  name: 'your-cut-is-served', // the film's name in the editor

  build: 10.5, // seconds the Crew builds, 3.6 to 14
  hold: 0, // seconds longer on the logo, -0.8 to 6
  cat: true, // the cat behind the laptop

  tone: '#cc551e', // the dark grounds, rings and warm light are mixed from it
  product: { thing: 'cup', color: '#dd5a1a', label: 'KAPE' },
  bits: { thing: 'bean', color: '#6a3113' }, // the small thing there are hundreds of
  open: { sky: ['#c8501a', '#f08a2c', '#6d260c'], sun: '#ffd68c' },

  words: [
    { text: 'Your', color: '#fff6e6', side: '#e9b16a' },
    { text: 'Cut', color: '#fff6e6', side: '#ffb04a' },
    { text: 'Is', color: '#fdfdfb', side: '#7fb4e4' },
    { text: 'Served', color: '#fff6e6', side: '#e08a3a' },
  ],
  // the first picture with the figure, then the four worlds, one for each word
  hill: { sky: ['#8e5bd0', '#f08a8e', '#ffc27a', '#ffd9a0'], ground: '#4a210d', hills: ['#b0607e', '#8d4a78'] },
  worlds: [
    { place: 'land', look: { sky: ['#4fa9dc', '#b7e0ee', '#fff0cc', '#ffe9bd'], ground: '#8fae45', path: '#eec48b', rows: { thing: 'bush', color: '#3f7a34' }, dots: '#d6301c', plant: '#2f7a35' } },
    { place: 'tunnel', look: { wall: '#d02a12', ribs: '#ff5a28', light: ['#ffcf7a', '#ff6a22', '#a81408'] } },
    { place: 'blocks', look: { sky: ['#2f6fae', '#86b8de', '#cfe6f5', '#b8d6ea'], ground: '#c9e0f2', stand: { thing: 'block', color: '#79b7e8' }, pool: '#4a1f0c' } },
    { place: 'shop', look: { wall: '#9dbb93', tile: '#b9d3aa', counter: '#a45c28', shelf: '#5e2f14', lamp: '#d9531c', goods: 'cup', colors: ['#dd5a1a', '#f3dfbf', '#5a8a6a', '#ecb23a', '#b7a6ff'] } },
  ],

  // the four shapes that open from one world into the next, in this order
  doors: [
    { shape: 'drop', color: '#ffb43a' },
    { shape: 'bean', color: '#ff5a2c', body: { color: '#8a3f1a' } },
    { shape: 'mark', color: '#fff1dc' },
    { shape: 'cup', color: '#b7a6ff', body: { color: '#dd5a1a' } },
  ],

  // pictures with a clear ground; null for a film without anyone in it
  figure: {
    close: '../figures/kape-close.png',
    sit: '../figures/kape-sit.png',
    world1: '../figures/kape-present.png',
    world2: '../figures/kape-jump.png',
    world3: '../figures/kape-coat.png',
    world4: '../figures/kape-portafilter.png',
  },
  // a second one: one picture, or one for each place it is in; null for nobody
  friend: { stand: '../figures/cat-sit.png', world3: '../figures/cat-scarf.png' },

  // the machine that floats apart; null: a film without it, 1.9 s shorter
  parts: { body: '#f3dfbf', metal: '#e0a24a', accent: '#d9531c', wood: '#8a4c22', tool: null, dials: ['92°C', '9 bar'], hint: 'press to pour' },

  // the row on the shelf: the camera stops at the first five
  items: [
    { thing: 'cup', color: '#dd5a1a', name: 'Kape' },
    { thing: 'glass', color: '#7a3a18', name: 'Iced' },
    { thing: 'cup', color: '#f3dfbf', name: 'Latte' },
    { thing: 'bag', color: '#e7c08c', name: 'Beans' },
    { thing: 'cup', color: '#5a8a6a', name: 'Matcha' },
    { thing: 'jar', color: '#b5502c' },
    { thing: 'cup', color: '#b7a6ff' },
  ],
  shelf: { board: '#5e2f14', count: 'No.' }, // null: a film without the shelf, 2.2 s shorter

  // drawn as paths, a picture's file name, or null for the name alone
  logo: {
    mark: { box: 64, parts: [{ path: 'M10 12H19V52H10Z', color: '#f6f2ea' }, { path: 'M42 12H53L35 32L53 52H42L25 32Z', color: '#f0a726' }] },
    name: [{ text: 'Kape', color: '#f6f2ea' }, { text: 'Cut', color: '#f0a726' }],
  },
}
