# Phase 0 experiments

Throwaway code. It answers four questions and must not become product code.

```
npm install && npm run build
. tests/env.sh                  # browser and driver paths, edit for your machine
npm run test:model              # storage model, no browser
xvfb-run -a npm run test:collab # three browsers, one line
xvfb-run -a npm run test:zoom
xvfb-run -a npm run test:ring
```

`xvfb-run` gives WebKitGTK a display on Linux. You need Chrome, Firefox, WebKitGTK's MiniBrowser and their WebDrivers.

Image recognition uses Python with `rapidocr-onnxruntime`, plus the `tesseract` command. The sample maker needs the Caveat, Reenie Beanie and Homemade Apple fonts, saved as `Caveat.ttf`, `Reenie.ttf` and `Homemade.ttf`:

```
python tests/ocr_samples.py <image folder> <font folder>
python tests/ocr_run.py <image folder> results/ocr.json
```

To look around by hand, run `npm run serve`, open `http://localhost:4300/?board=demo` in two windows, and use the browser console: `vb.addBubble(60, 60, 'A'); vb.addItem('A', 'Ideas')`. Add `&style=whiteboard` or `&style=sketchbook`, or `&zoom=2`.

Results are in `results/`, and the summary is in `docs/phase-0-evidence.md`.
