# Touchline docs site

The player handbook, engineering docs and marketing home page, built as a static site with [Astro](https://astro.build), [Tailwind CSS](https://tailwindcss.com) and [Pagefind](https://pagefind.app) search. It is an isolated npm package: it does not share dependencies with the game, and app CI ignores this folder.

## Commands

Run these from `docs/` with the Node version in [../.nvmrc](../.nvmrc).

| Command | What it does |
| --- | --- |
| `npm ci` | Install the site's dependencies. |
| `npm run dev` | Start the dev server at <http://localhost:4321/touchline/>. Search is unavailable here because the index is built afterwards. |
| `npm run build` | Build to `dist/` and generate the Pagefind search index. |
| `npm run preview` | Serve the built site (with search) at <http://localhost:4321/touchline/>. |
| `npm run check` | Type-check content, components and pages. |
| `npm run verify` | Check, build, then fail on any broken internal link, missing `#anchor`, unindexed page or unrendered root document (`scripts/check-dist.mjs`). CI runs this. |

`DOCS_SITE` (origin) and `DOCS_BASE` (path, with trailing slash) override the default GitHub Pages target `https://carlossardo.github.io/touchline/`.

## Content

| Path | Owner |
| --- | --- |
| [src/content/docs/play/](src/content/docs/play/) | Player handbook (sidebar section "Player guide") |
| [src/content/docs/technical/](src/content/docs/technical/) | Engineering docs (sidebar section "Engineering") |
| [public/images/game/](public/images/game/) | Real in-game screenshots, with captions and alt text in `manifest.json` |
| [../DEVELOPMENT.md](../DEVELOPMENT.md) | Engineering guide, rendered in place at `docs/technical/development/` |

Pages are plain Markdown with `title` and `description` frontmatter, so they also read well on GitHub.

Root documents listed in `ROOT_DOCS` ([src/lib/routes.mjs](src/lib/routes.mjs)) are loaded from their canonical repository files instead of being copied. They need no frontmatter: the first `# ` heading becomes the title. Each one must also be a push path in [docs.yml](../.github/workflows/docs.yml), and `npm run verify` enforces that. Pull requests are unfiltered, including stacked branches, so every PR receives the required verification context.

- Link between pages with relative `.md` links. The build rewrites them to site routes, including relative links and GitHub `blob/main` links to root documents. Links to other repository files become GitHub links.
- Sidebar order follows the links in each folder's `index.md`. An optional `order:` frontmatter value overrides it.
- `mermaid` code blocks are rendered as diagrams in the browser.

## Search and navigation

Astro's client router keeps Pagefind's JavaScript, WASM and loaded index chunks warm
between pages without changing the Tailwind design. Search initializes on button
hover/focus or Ctrl/Command+K. `pagefind.yml` excludes navigation and code blocks;
`rehype-pagefind.mjs` gives h2/h3 headings double weight and marks code as ignored.
Interactive components initialize on `astro:page-load` and clean up document
listeners/observers before swaps. The theme is copied to the incoming document
before the swap to avoid a light-mode flash.

## Publishing

[.github/workflows/docs.yml](../.github/workflows/docs.yml) builds and verifies the site for every pull request and every push to `main` that changes it or `DEVELOPMENT.md`. Only a verified build is published, so a failing change leaves the last published site in place. It publishes to GitHub Pages only after Pages is enabled with "GitHub Actions" as the source and the repository variable `DOCS_PAGES_ENABLED` is set to `true`.

## Social preview

The shared layout uses [public/images/social/touchline-docs.png](public/images/social/touchline-docs.png), an intentional 1200x630 PNG rather than a gameplay screenshot, with page-specific titles and descriptions. To reproduce it after installing dependencies, open [scripts/social-card.html](scripts/social-card.html) in Chromium at a 1200x630 viewport with device scale 1, wait for the local font to load, and capture the viewport without browser chrome. No image-generation dependency is needed. `npm run verify` checks the image dimensions and built social metadata. WhatsApp and other services cache previews; publishing new metadata cannot guarantee an immediate refresh of an already-shared URL.
