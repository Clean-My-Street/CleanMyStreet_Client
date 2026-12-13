// Builds Firebase Hosting pages from the same text the app shows
// (src/constants/legal.ts), for the App Store and Google Play listings.
//
//   node scripts/build-legal-pages.mjs        # refuses while placeholders remain
//   node scripts/build-legal-pages.mjs --draft
//   firebase deploy --only hosting
//
// Needs Node 22.18+ (it loads the TypeScript file directly). CI invokes it
// with Node's built-in TypeScript stripping enabled.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const legal = await import(
  new URL("../src/constants/legal.ts", import.meta.url).href
);
const {
  LEGAL_CONTACT_EMAIL,
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_OPERATOR_NAME,
} = legal;

const isDraft = process.argv.includes("--draft");
const placeholders = [LEGAL_OPERATOR_NAME, LEGAL_CONTACT_EMAIL].filter((value) =>
  value.includes("fill in before release"),
);
if (placeholders.length > 0 && !isDraft) {
  console.error(
    "Fill in LEGAL_OPERATOR_NAME and LEGAL_CONTACT_EMAIL in src/constants/legal.ts first,\n" +
      "or pass --draft to build pages that still contain the placeholders.",
  );
  process.exit(1);
}

const escape = (value) =>
  String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · CleanMyStreet</title>
<style>
  :root { color-scheme: light dark; --text:#17201A; --muted:#5F6862; --accent:#176A39; --bg:#FFFFFF; }
  @media (prefers-color-scheme: dark) { :root { --text:#E7ECE8; --muted:#A6AFA9; --accent:#6CD395; --bg:#111613; } }
  body { margin:0; background:var(--bg); color:var(--text); font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif; }
  main { max-width:720px; margin:0 auto; padding:32px 16px 64px; }
  h1 { font-size:28px; margin:0 0 4px; }
  h2 { font-size:19px; margin:32px 0 8px; }
  .meta, .summary { color:var(--muted); }
  a { color:var(--accent); }
  nav { margin-bottom:24px; display:flex; gap:16px; }
</style>
</head>
<body><main>
<nav><a href="/privacy">Privacy Policy</a><a href="/terms">Terms of Service</a></nav>
${body}
</main></body>
</html>
`;
}

function documentPage(document) {
  const sections = document.sections
    .map(
      (section) =>
        `<h2>${escape(section.heading)}</h2>\n${section.paragraphs
          .map((paragraph) => `<p>${escape(paragraph)}</p>`)
          .join("\n")}`,
    )
    .join("\n");
  return page(
    document.title,
    `<h1>${escape(document.title)}</h1>
<p class="meta">Effective ${escape(LEGAL_EFFECTIVE_DATE)}</p>
<p class="summary">${escape(document.summary)}</p>
${sections}`,
  );
}

const outDir = join(root, "firebase-public");
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, "privacy.html"), documentPage(LEGAL_DOCUMENTS.privacy));
await writeFile(join(outDir, "terms.html"), documentPage(LEGAL_DOCUMENTS.terms));
await writeFile(
  join(outDir, "index.html"),
  page(
    "CleanMyStreet",
    `<h1>CleanMyStreet</h1><p class="summary">Report illegal dumping and fund cleanups in your neighbourhood.</p>`,
  ),
);
console.log(`Wrote privacy.html, terms.html and index.html to ${outDir}${isDraft ? " (draft)" : ""}.`);
