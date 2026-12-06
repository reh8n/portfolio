# rehan-ali-labs.org

Personal portfolio. Plain HTML, CSS and JavaScript: no framework, no dependencies, and nothing for Netlify to build.

## How it is put together

Ten pages share one nav and footer, so the pages are stamped out by a small script.

| Path | What it is |
| --- | --- |
| `src/layout.html` | The shell every page gets: head, nav, theme lamp |
| `src/footer.html` | The shared footer |
| `src/pages/*.html` | One file per page: a short comment block of settings, then the page body |
| `tools/build.py` | Wraps each page in the layout and writes it to the repo root |
| `*.html` in the root | **Generated.** What Netlify serves. Do not edit these by hand |
| `css/site.css` | All shared styles, light and dark tokens at the top |
| `css/case.css` | Styles for the case study pages (Lively, Prospector) |
| `js/site.js` | Theme lamp, rise-in on scroll, contact form |
| `js/home.js` | Home page: the opening sequence and the curved carousel |
| `fonts/` | Prompt, self-hosted (SIL Open Font License) |
| `img/tiles/` | 1280×800 pictures for the home carousel and the Projects page |
| `img/lab/` | Screenshots for the Lab page |
| `tools/build-artifact.py` | Builds a single-file copy of the home page for a Claude Artifact |
| `tools/capture/` | Playwright scripts: `itest.mjs` (interaction tests), `pages.mjs` (screenshots of every page), `record.mjs` and `after.mjs` (screen recordings). Run `npm install` in that folder first, and serve the site on port 4173 |
| `netlify.toml` | Security headers, caching, `/index.html` → `/` redirect |

## Changing something

```bash
python3 tools/build.py
```

Edit files in `src/`, `css/` or `js/`, run that, and commit both the source and the generated pages. To look at it locally:

```bash
python3 -m http.server 4173
```

Then open http://localhost:4173/ .

## Deploying

Netlify is connected to this repo. **Any push to `main` deploys automatically.** There is no build command; Netlify publishes the repo root as it is.

## The home page

1. "Rehan Ali" comes out of a blur in the middle of an empty page.
2. It falls back in z-space and lands in the centre of the nav.
3. The nav pill, its icons and the theme lamp arrive around it.
4. The project carousel sweeps in from the right along its curve.

The sequence plays once per browser tab (a `sessionStorage` flag), is skipped for people who ask for reduced motion, and any key, click or scroll jumps to the end. To replay it, open the site in a new tab.

The carousel cuts each picture into vertical strips and lays them on the inside of a cylinder (`js/home.js`). Drag it, scroll sideways, or use the arrow keys. Without JavaScript it is a plain row of pictures.

## Adding a project

1. Make a 1280×800 WebP and save it in `img/tiles/`.
2. Add a `<a class="tile">` to `src/pages/index.html`. Keep the number in `<b>` in order.
3. Add a `work-item` block to `src/pages/projects.html` with a matching `id`.
4. Run `python3 tools/build.py`.

## Adding a page

Create `src/pages/name.html` starting with:

```html
<!--
title: Name, Rehan Ali
description: One sentence for search results and link previews.
page: name
-->
```

`page` decides which nav item is marked current. To put the page in the nav, add a link in `src/layout.html` with the same `data-page`. Keep three icons each side of the name so the name stays in the centre.

## Contact form

`contact.html` uses Netlify Forms (`data-netlify="true"`). Netlify finds the form at deploy time and submissions appear in the Netlify dashboard under Forms. Turn on email notifications there. The form cannot be tested on a local server.

## Design notes

- Light by default, dark through the lamp at the top right. The choice is saved in `localStorage`.
- Type is Prompt, weights 400 to 700.
- Colours are tokens at the top of `css/site.css`. `--muted` clears 4.5:1 on the background in both themes; `--faint` does not and is for decoration only.
- Prose uses no em dashes and no en dashes. Write year ranges as "2027 to 2028".
- `og.png` (the link-preview image) still shows the old dark design and needs regenerating.

## Publishing a preview

```bash
python3 tools/build-artifact.py
```

Writes `dist/artifact.html`: the home page with every image, stylesheet, font and script inlined, and page links pointed at the live site. `dist/` is ignored by git.
