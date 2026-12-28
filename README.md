# Superpixel labeling tool

Make segmentation masks from a few brush strokes. It runs in the browser, and your images stay on your computer.

![Three strokes on a leaf picture, then the rest is proposed and accepted](assets/stroke.gif)

**[Try it in the browser](https://marcadrianpeters.github.io/superpixel_labeling_tool/)** or [download the one HTML file](https://github.com/marcadrianpeters/superpixel_labeling_tool/releases/latest/download/superpixel.html) and open it by double click. Nothing to install.

## How it works
1. Open a folder with images: PNG, JPEG, TIFF, WebP, BMP or GIF, also 16 bit.
2. Paint a little of each class. Strokes snap to superpixels, or paint exact pixels.
3. The rest is proposed as stripes. Press Enter to accept, or paint over what is wrong.

Finished images improve the next proposal. A new folder starts with the classes Background, Skin and Wound. Rename them or add your own.

## What you get
In your folder:
- `labels/<image>.png`: 8-bit grey, the pixel value is the class number, 0 = not labelled
- `superpixel_masks/<image>.png`: the superpixels, 16-bit grey
- `labels/time.csv`: working time per image
- `superpixel.json`: classes, progress, working time
- `export/`, after Export: masks, `coco.json` (run-length masks), `classes.txt`, `time.csv`

If `a.jpg` and `a.png` lie side by side, their masks are called `a.jpg.png` and `a.png.png`. `tools/check_export.py` opens an export with OpenCV and pycocotools and compares every pixel (needs `opencv-python pycocotools pillow numpy`). Phone photos are labelled upright, as you see them. OpenCV reads them the same way; with Pillow use `ImageOps.exif_transpose`.

Chrome and Edge write straight into your folder. Firefox keeps the work in the browser, and Export gives you a zip.

## Privacy
The page blocks all network requests. To check: open the file in a text editor and look for `connect-src 'none'` near the top, or unplug the network and use it.

## Brush actions per image
Brush actions a simulated user needs to reach the same mask quality, median of six computer-generated pictures (`node tools/measure.mjs 6 hard`). The last column starts with the second image:

| By hand, with superpixels | With proposals | With proposals, after earlier images |
|---|---|---|
| 35.5 | 6 | 1 |

Real photos will be harder. Check small classes before you accept: when proposals were learned only from earlier pictures, the overlap (IoU) for a small spot was 0.90 on average and 0.61 at worst (`node tools/transfer.mjs`).

## Limits
- One class per pixel, no overlapping objects.
- On a phone you can try the example. For your own folders use a computer.
- Exporting 48-megapixel pictures takes about 10 seconds.
- For research and training data, not for diagnosis or treatment.

## Build and test
```
npm install
npx playwright-core install chromium-headless-shell firefox
npm test
```
The code is in `src/`. The build writes the page and the single file to `docs/`.

## The earlier Python version
The PyQt6 program (0.1.1) is on the branch [`python`](https://github.com/marcadrianpeters/superpixel_labeling_tool/tree/python). Its folders open in this version: old labels come in as the class Object, and the old files are not changed.

## Licence
[MIT](LICENSE). The HTML file contains [UTIF2](https://github.com/photopea/UTIF.js) (MIT) and [pako](https://github.com/nodeca/pako) (MIT and Zlib). The Python version stays under GPL-3.0.
