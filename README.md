# fishdraw

*procedurally generated fish drawings. [demo](https://fishdraw.glitch.me/)*

> **This is a fork.** The original fishdraw is by Lingdong Huang: https://github.com/LingDong-/fishdraw. The generator (`fishdraw.js`) and the sample drawings come from that project. This fork adds a browser interface (`index.html` and `web/`), described under [web ui](#web-ui).

![](samples/000020.svg)

- generates all sorts of weird fishes
- outputs polylines (supported format svg, json, csv, etc.)
- full procedural generation, single file no dependencies
- plotter-centric
- export drawing animation:

![](samples/animated.svg)



## web ui

This fork adds a browser interface: **https://jedrzej-grabski.github.io/fishdraw-web-ui/**

- type a seed and the fish redraws as you type, or roll a random name
- print any name on the drawing in place of the seed, or none. The fish stays the same
- a slider, switch or option for every value `generate_params()` picks, grouped by body part. Each one starts at the seed's own value
- pin a changed value to keep it while you try other seeds, and browse random specimens with your pinned values applied
- watch the drawing plot itself, then download SVG, animated SVG, PNG or JSON
- the address bar carries the seed and your changes, so a link reopens the same fish and Back steps through the fish you've drawn

Run it locally. Browsers won't start web workers from `file://` pages, so serve the folder:

```
python3 -m http.server 8000
```

and open http://localhost:8000.

`fishdraw.js` itself is unchanged. The UI loads it in a web worker (`web/worker.js`), applies your slider values on top of `generate_params()`, then calls `fish()`. Slider ranges live in `web/params.js`. After changing them, run:

```
node web/check.js
```

It checks that an untouched seed renders byte-for-byte like `node fishdraw.js --seed <seed>`, that every generated value has a control, that a custom name changes only the printed name, and that every slider extreme and option draws without errors.

Browsers compute `Math.sin`, `Math.atan2` and similar functions slightly differently from Node (and from each other) in the last bit. A seed's choices (body, fins, scales, markings) are always the same, but fine detail such as a barbel's curl or which scales get shaded can differ between the CLI and a browser.



## usage

basic

```
node fishdraw.js > output.svg
```

specify seed (from a string), speed of drawing and output format:

```
node fishdraw.js --seed "Biggus fishus" --format smil --speed 2 > output.svg
```

- the seed string is used as the name of the fish (printed in the drawing). If unspecified, a random pseudo-Latin name will be auto generated.
- the speed number is used to control the speed of drawing animation. Larger the number is, faster it draws. This option works only with format `smil`.
- format options: `svg` (regular svg), `smil` (animated svg), `csv` (each polyline on a comma-separated line) and `json`.

use as JS library:

```js
const {fish,generate_params} = require('./fishdraw.js');
let polylines = fish(generate_params());
console.log(polylines);
```


## gallery

![](samples/000000.svg)
![](samples/000001.svg)
![](samples/000002.svg)
![](samples/000003.svg)
![](samples/000004.svg)
![](samples/000005.svg)
![](samples/000006.svg)
![](samples/000007.svg)
![](samples/000008.svg)
![](samples/000009.svg)
![](samples/000010.svg)
![](samples/000011.svg)
![](samples/000012.svg)
![](samples/000013.svg)
![](samples/000014.svg)
![](samples/000015.svg)
![](samples/000016.svg)
![](samples/000017.svg)
![](samples/000018.svg)
![](samples/000019.svg)
![](samples/000021.svg)
![](samples/000022.svg)
![](samples/000023.svg)
![](samples/000024.svg)
![](samples/000025.svg)
![](samples/000026.svg)
![](samples/000027.svg)
![](samples/000028.svg)
![](samples/000029.svg)
![](samples/000030.svg)
![](samples/000031.svg)
![](samples/000032.svg)
