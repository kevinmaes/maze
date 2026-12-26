// Bundles each round into one HTML file with its script, styles and font inlined.
// Run with Bun from any folder. Nothing needs to be installed.
import { fileURLToPath } from 'node:url';

const here = new URL('./', import.meta.url);
const read = (path) => Bun.file(new URL(path, here));
const font = Buffer.from(
  await read('font/schibsted-grotesk.woff2').arrayBuffer()
).toString('base64');

const rounds = [
  { folder: 'round-1', page: 'round-1-layers.html' },
  { folder: 'round-2', page: 'round-2-first-person.html' },
];

function replaceOnce(text, from, to) {
  if (text.split(from).length !== 2) throw new Error(`Expected one: ${from}`);
  return text.replace(from, () => to);
}

for (const { folder, page } of rounds) {
  const bundle = await Bun.build({
    entrypoints: [fileURLToPath(new URL(`src/${folder}/main.ts`, here))],
    minify: true,
  });
  const script = (await bundle.outputs[0].text())
    .trim()
    .replaceAll('</script', '<\\/script');
  const styles = replaceOnce(
    await read(`src/${folder}/page.css`).text(),
    '../../font/schibsted-grotesk.woff2',
    `data:font/woff2;base64,${font}`
  );
  let html = await read(`src/${folder}/page.html`).text();
  html = replaceOnce(
    html,
    '<link rel="stylesheet" href="page.css">',
    `<style>\n${styles}</style>`
  );
  html = replaceOnce(
    html,
    '<script type="module" src="main.ts"></script>',
    `<script type="module">${script}</script>`
  );
  await Bun.write(new URL(page, here), html);
  console.log(`${page}: ${(html.length / 1024).toFixed(0)} KB`);
}
