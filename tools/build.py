#!/usr/bin/env python3
"""Stamp the shared layout onto every page.

Reads src/pages/*.html, wraps each in src/layout.html and writes the result to the
repo root, which is what Netlify publishes. Run it after editing anything in src/.

It also writes sitemap.xml (every page that is not noindex) and puts schema.org data in each
page's head: who Rehan is and what Rehan Ali Labs is on every page, plus what the page itself is
(see `page_schema` below).

A page starts with a comment block of `key: value` lines:

    <!--
    title: Projects, Rehan Ali
    description: One sentence for search results and link previews.
    page: projects        (which nav item is current; also the body class)
    css: css/case.css     (optional, extra stylesheets, comma separated)
    js: js/home.js        (optional, extra scripts, comma separated)
    footer: no            (optional, leaves the footer out)
    image: img/x.webp     (optional, the link-preview picture; og.png otherwise)
    robots: noindex       (optional, keeps the page out of search engines and out of sitemap.xml)
    type: article         (optional, the og:type; website otherwise)
    absolute: yes         (optional, makes every local path start at /, for the 404 page which is served at any depth)
    -->
"""
import datetime
import html
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
SITE = "https://rehan-ali-labs.org/"
PERSON = {"@id": SITE + "#rehan"}
LABS = {"@id": SITE + "#labs"}

# The same on every page: the person, the business and the site.
SITE_SCHEMA = [
    {
        "@type": "Person",
        "@id": PERSON["@id"],
        "name": "Rehan Ali",
        "url": SITE,
        "image": SITE + "img/me/rehan-card.webp",
        "jobTitle": "Founder",
        "worksFor": LABS,
        "description": "Student founder in Dubai who designs and builds websites, AI agents and automation, and apps.",
        "address": {"@type": "PostalAddress", "addressLocality": "Dubai", "addressCountry": "AE"},
        "knowsAbout": ["Web design", "Web development", "AI agents", "Workflow automation", "App development", "Design systems"],
        "sameAs": ["https://www.linkedin.com/in/rehan-ali-1b15353a6/", "https://github.com/reh8n"],
    },
    {
        "@type": "ProfessionalService",
        "@id": LABS["@id"],
        "name": "Rehan Ali Labs",
        "url": SITE,
        "image": SITE + "og.png",
        "founder": PERSON,
        "description": "Websites, AI agents and automation, apps and tools, and design systems, designed and built in Dubai.",
        "address": {"@type": "PostalAddress", "addressLocality": "Dubai", "addressCountry": "AE"},
        "areaServed": [{"@type": "City", "name": "Dubai"}, {"@type": "Country", "name": "United Arab Emirates"}],
        "sameAs": ["https://github.com/reh8n"],
    },
    {
        "@type": "WebSite",
        "@id": SITE + "#site",
        "name": "Rehan Ali Labs",
        "alternateName": "Rehan Ali",
        "url": SITE,
        "inLanguage": "en",
        "publisher": PERSON,
    },
]

SERVICES = [
    ("Websites", "Web design and development"),
    ("AI agents and automation", "AI agent and workflow automation development"),
    ("Apps and tools", "App and software development"),
    ("Design systems", "Design system and UI kit design"),
]


def software(name, url, repo, text, image):
    return {
        "@type": "SoftwareSourceCode",
        "name": name,
        "url": url,
        "codeRepository": repo,
        "description": text,
        "image": SITE + image,
        "license": "https://opensource.org/licenses/MIT",
        "author": PERSON,
    }


def page_schema(stem, url, meta):
    """schema.org data for one page: the page itself, its place in the site, and what it is about."""
    kind = {"me": "ProfilePage", "contact": "ContactPage", "projects": "CollectionPage", "lab": "CollectionPage"}.get(stem, "WebPage")
    page = {
        "@type": kind,
        "@id": url + "#page",
        "url": url,
        "name": meta["title"],
        "description": meta["description"],
        "isPartOf": {"@id": SITE + "#site"},
        "about": PERSON,
        "inLanguage": "en",
    }
    out = [page]
    if stem == "me":
        page["mainEntity"] = PERSON
    if stem != "index":
        trail = [("Home", SITE)]
        if stem in ("lively", "prospector"):
            trail.append(("Projects", SITE + "projects"))
        trail.append((meta["title"].split(",")[0].split(":")[0], url))
        out.append({
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": i + 1, "name": name, "item": link}
                for i, (name, link) in enumerate(trail)
            ],
        })
    if stem == "services":
        for name, what in SERVICES:
            out.append({
                "@type": "Service",
                "name": name,
                "serviceType": what,
                "provider": LABS,
                "areaServed": {"@type": "Country", "name": "United Arab Emirates"},
                "url": url,
            })
    if stem == "lively":
        out.append(software("Lively", url, "https://github.com/reh8n/lively-voice-ui-editor", meta["description"], meta["image"]))
    if stem == "prospector":
        out.append(software("Prospector", url, "https://github.com/reh8n/prospector", meta["description"], meta["image"]))
    return out


def last_changed(path):
    """The day the page's source last changed in git; today if it is not committed yet."""
    try:
        dirty = subprocess.run(["git", "status", "--porcelain", "--", str(path)], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        day = "" if dirty else subprocess.run(["git", "log", "-1", "--format=%cs", "--", str(path)], cwd=ROOT, capture_output=True, text=True).stdout.strip()
    except OSError:
        day = ""
    return day or datetime.date.today().isoformat()


def build() -> int:
    layout = (SRC / "layout.html").read_text(encoding="utf-8")
    footer = (SRC / "footer.html").read_text(encoding="utf-8")
    pages = sorted((SRC / "pages").glob("*.html"))
    listed = []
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
        url = SITE + slug
        meta.setdefault("image", "og.png")
        hidden = "noindex" in meta.get("robots", "")
        schema = "" if hidden else '<script type="application/ld+json">' + json.dumps(
            {"@context": "https://schema.org", "@graph": SITE_SCHEMA + page_schema(path.stem, url, meta)},
            ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + "</script>"
        if not hidden:
            listed.append((url, last_changed(path)))
        files = lambda key: [f.strip() for f in meta.get(key, "").split(",") if f.strip()]
        out = layout
        for key, value in {
            "title": html.escape(meta["title"], quote=True),
            "description": html.escape(meta["description"], quote=True),
            "slug": slug,
            "page": meta["page"],
            "image": meta["image"],
            "type": meta.get("type", "website"),
            "schema": schema,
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
    rows = "".join(f"  <url><loc>{url}</loc><lastmod>{day}</lastmod></url>\n" for url, day in listed)
    (ROOT / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + rows + "</urlset>\n",
        encoding="utf-8")
    print(f"built sitemap.xml ({len(listed)} pages)")
    return 0


if __name__ == "__main__":
    sys.exit(build())
