import { readFileSync } from "node:fs";
import { findLooseDependencies, findUnpinnedSupply } from "./dependencies.mjs";
import { findLongFiles } from "./file-size.mjs";
import { listFiles } from "./files.mjs";
import { findSecrets } from "./secrets.mjs";
import { findMisplacedSql } from "./sql.mjs";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const GATES = [findSecrets, findUnpinnedSupply, findMisplacedSql, findLongFiles];

const problems = [
  ...listFiles({ staged: process.argv.includes("--staged") }).flatMap((file) => GATES.flatMap((gate) => gate(file))),
  ...findLooseDependencies(readJson("package.json"), readJson("tools/gates/allowed-dependencies.json")),
];

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("Gates: sem segredo, dependência solta, SQL fora do lugar ou arquivo grande.");
