#!/usr/bin/env python3
"""Stamp the shared layout onto every page.

Reads src/pages/*.html, wraps each in src/layout.html and writes the result to the
repo root, which is what Netlify publishes. Run it after editing anything in src/.

A page starts with a comment block of `key: value` lines:

    <!--
    title: Projects, Rehan Ali
    description: One sentence for search results and link previews.
    page: projects        (which nav item is current; also the body class)
    css: css/case.css     (optional, extra stylesheets, comma separated)
    js: js/home.js        (optional, extra scripts, comma separated)
    footer: no            (optional, leaves the footer out)
    image: img/x.webp     (optional, the link-preview picture; og.png otherwise)
    robots: noindex       (optional, keeps the page out of search engines)
    absolute: yes         (optional, makes every local path start at /, for the 404 page which is served at any depth)
    -->
"""
import html
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"


def build() -> int:
    layout = (SRC / "layout.html").read_text(encoding="utf-8")
    footer = (SRC / "footer.html").read_text(encoding="utf-8")
    pages = sorted((SRC / "pages").glob("*.html"))
    for path in pages:
        text = path.read_text(encoding="utf-8")
        match = re.match(r"\s*<!--(.*?)-->\s*", text, re.S)
        if not match:
            print(f"{path.name}: no front matter comment", file=sys.stderr)
            return 1
        meta = {}
        for line in match.group(1).strip().splitlines():
            key, _, value = line.partition(":")
            meta[key.strip()] = value.strip()
        missing = [k for k in ("title", "description", "page") if not meta.get(k)]
        if missing:
            print(f"{path.name}: missing {', '.join(missing)}", file=sys.stderr)
            return 1
        # Notes to self in a page stay in src/ and are not published.
        body = re.sub(r"<!--.*?-->\n?", "", text[match.end():], flags=re.S)
        slug = "" if path.stem == "index" else path.stem
        files = lambda key: [f.strip() for f in meta.get(key, "").split(",") if f.strip()]
        out = layout
        for key, value in {
            "title": html.escape(meta["title"], quote=True),
            "description": html.escape(meta["description"], quote=True),
            "slug": slug,
            "page": meta["page"],
            "image": meta.get("image", "og.png"),
            "css": "\n".join(f'<link rel="stylesheet" href="{f}">' for f in files("css")),
            "js": "\n".join(f'<script src="{f}" defer></script>' for f in files("js")),
            "robots": f'<meta name="robots" content="{html.escape(meta["robots"], quote=True)}">' if meta.get("robots") else "",
            "footer": "" if meta.get("footer") == "no" else footer,
            "body": body.strip(),
        }.items():
            out = out.replace("{{" + key + "}}", value)
        # Mark the current page in the nav.
        out = out.replace(f'data-page="{meta["page"]}"', f'data-page="{meta["page"]}" aria-current="page"')
        left = re.findall(r"\{\{\w+\}\}", out)
        if left:
            print(f"{path.name}: unfilled {left}", file=sys.stderr)
            return 1
        if meta.get("absolute") == "yes":
            out = re.sub(r'(href|src)="\./"', r'\1="/"', out)
            out = re.sub(r'(href|src)="(?!https?:|/|#|mailto:|data:)', r'\1="/', out)
        (ROOT / path.name).write_text(out, encoding="utf-8")
        print(f"built {path.name}")
    return 0


if __name__ == "__main__":
    sys.exit(build())
