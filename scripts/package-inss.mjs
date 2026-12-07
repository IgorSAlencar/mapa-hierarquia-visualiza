// Explicit allowlist: never package credentials, node_modules or collected responses.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
const files = [
  ...[
    "cli.mjs",
    "source.mjs",
    "source.test.mjs",
    "package.json",
    "package-lock.json",
    "coletor.env.example",
    "README.md",
  ].map((name) => `jobs/inss/${name}`),
  ...[
    "13_inss_base.sql",
    "14_inss_operacao.sql",
    "15_inss_validacao.sql",
    "16_inss_api.sql",
    "17_inss_teste_transacional.sql",
    "18_inss_qualidade.sql",
  ].map((name) => `create_table/${name}`),
  "documentacao/inss-integracao.md",
];
const zip = new JSZip();
for (const file of files)
  zip.file(file, await readFile(new URL(`../${file}`, import.meta.url)));
const output = new URL("../outputs/inss-coletor.zip", import.meta.url);
await mkdir(new URL("../outputs/", import.meta.url), { recursive: true });
await writeFile(
  output,
  await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
);
const saved = await JSZip.loadAsync(await readFile(output));
const entries = Object.values(saved.files)
  .filter((file) => !file.dir)
  .map((file) => file.name);
if (
  entries.length !== files.length ||
  entries.some((name) => !files.includes(name))
)
  throw new Error("Conteúdo inesperado no pacote INSS.");
console.log(
  JSON.stringify(
    {
      output: fileURLToPath(output),
      files: entries,
      credentialsIncluded: false,
    },
    null,
    2,
  ),
);
