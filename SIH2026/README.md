# AI Yatri — Source Code

This is a static, framework-free prototype (HTML + vanilla JS + CSS). No build step required.

## Files
- **ai-yatri.html** — the finished, self-contained app (open this directly in a browser, or upload it anywhere). All CSS, JS, and images are inlined into this one file, so it's the only file you actually need to run the app.
- **index_template.html** — the HTML shell/template *before* the pieces below were inlined into it. Placeholders like `__CSS__`, `__DATA_JS__`, `__APP_JS__`, `__RENDER_JS__`, and `__IMG_*__` mark where each file below gets injected.
- **data.js** — all destination content: Guwahati, Shillong, Kaziranga (spots, stays, transport generator, local mobility, safety notes, culture/festivals) plus the mock-transport pricing logic.
- **app.js** — application state, the persona/chat logic (scripted flow + live Claude API calls with fallback), itinerary generation (AI call + rule-based fallback), and budget/offline helpers.
- **render.js** — all UI rendering: builds the HTML for each screen (Home, Itinerary, Map, Chat, Profile) and wires up event listeners.
- **style.css** — the full design system (colors, type, the postcard/ticket/passport-stamp motifs, responsive layout).

## How the files fit together
`index_template.html` loads `style.css` inside a `<style>` tag and `data.js` → `app.js` → `render.js` in that order inside `<script>` tags (order matters: data before logic before rendering). The images referenced as `IMG.home`, `IMG.chat`, etc. are the 6 photos you uploaded, base64-encoded into the `IMG` object at the top of the script block.

The build step (not included as a script here, but described below) just does simple string substitution — reads each file, drops it into the matching `__PLACEHOLDER__` in the template, and writes out one flat `ai-yatri.html`. If you want to keep editing the split files instead of the merged one, that substitution is trivial to redo:

```python
tpl = open('index_template.html').read()
tpl = tpl.replace('__CSS__', open('style.css').read())
tpl = tpl.replace('__DATA_JS__', open('data.js').read())
tpl = tpl.replace('__APP_JS__', open('app.js').read())
tpl = tpl.replace('__RENDER_JS__', open('render.js').read())
# __IMG_*__ placeholders expect base64 strings, e.g.:
# tpl = tpl.replace('__IMG_HOME__', base64.b64encode(open('hero_home.jpg','rb').read()).decode())
open('ai-yatri.html','w').write(tpl)
```

## Notes for extending this
- **AI calls**: `app.js` calls `https://api.anthropic.com/v1/messages` directly from the browser for chat and itinerary generation. This only works inside the Claude.ai artifact/API-proxy environment — outside it you'd get a CORS error, which is why every AI call is wrapped in try/catch with a deterministic fallback (scripted chat flow, rule-based itinerary sort).
- **Data**: destination content in `data.js` is manually researched sample data for a hackathon demo, not pulled from a live API — transport prices, hotel names, and the safety layer are all explicitly labeled as demo/illustrative in the UI.
- **No build tools**: everything is vanilla JS with template-string rendering (no React/Vue, no bundler). This keeps it runnable as one static file, but if you migrate to the React+TS+Tailwind stack from the original brief, `data.js`'s destination objects and `app.js`'s state shape should port over almost directly.
