# building.pub logo refinement — vector master

Preserves the modular lowercase **b** with an integrated builder silhouette (head + torso) and the charcoal + green palette.

## Colors
- Brand charcoal: `#1C2B30`
- Builder green: `#00BD85`
- Muted text: `#5D686C`

## Files
- `logo-primary-light.svg`: complete horizontal brand logo and exact slogan on light backgrounds
- `logo-primary-dark.svg`: complete logo for dark backgrounds (transparent SVG)
- `logo-primary-without-slogan.svg`: horizontal header logo without tagline
- `brand-icon-light.svg`: standalone transparent icon on light backgrounds
- `brand-icon-dark.svg`: icon within a dark rounded square
- `brand-icon-transparent-white.svg`: transparent white + green mark for dark UI
- `brand-icon-mono-{dark,white}.svg`: single-color icons
- `logo-primary-mono-{dark,white}.svg`: monochrome horizontal wordmarks
- `favicon.svg`: icon optimized for tiny tabs
- `favicon-dark.svg`: icon on dark background
- `favicon.ico`, `icon-{16,32,48,64,128,180,192,256,512,1024}.png`: raster variants
- `refinement-presentation-board.svg` and `.png`: consistent brand identity presentation board
- `logo-original-archive.svg`: vector tracing of earlier, more segmented arrangement for comparison

SVG content uses independently named `<g>` groups: `logo-symbol`, `brand-wordmark`, `tagline`; symbol paths are organized as `stem`, `building-block-left`, `letter-b-bowl`, `building-block-base`, `building-block-bottom`, `builder-head` and `builder-body`. Backgrounds are separate and omitted in transparent assets.

Typography: Inter ExtraBold or a close geometric sans fallback. Wordmark text is preserved as editable SVG text; when handing off to printers or teams without Inter, convert text to paths in a vector editor.

Small size note: while 16×16 is included, the brand icon includes a tiny human silhouette; native-size legibility must be confirmed in the final browser and at 100% display scale. At 16px, recognizability is necessarily limited by available pixels.
