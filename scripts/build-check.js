import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requiredFiles = [
  "index.html",
  "styles.css",
  "config.js",
  "src/main.js",
  "src/lib/supabase.js",
];

let failed = false;
for (const file of requiredFiles) {
  const target = path.join(root, file);
  if (!fs.existsSync(target)) {
    console.error(`FAIL: missing ${file}`);
    failed = true;
  }
}

for (const file of ["src/main.js", "src/lib/supabase.js", "server.js", "scripts/build-check.js"]) {
  const target = path.join(root, file);
  if (fs.existsSync(target)) {
    const result = spawnSync(process.execPath, ["--check", target], { encoding: "utf8" });
    if (result.status !== 0) {
      console.error(`FAIL: syntax check failed for ${file}`);
      console.error(result.stderr || result.stdout);
      failed = true;
    }
  }
}

const migrations = fs.readdirSync(path.join(root, "supabase", "migrations"))
  .filter((file) => file.endsWith(".sql"))
  .sort();
if (migrations.length !== 10) {
  console.error(`FAIL: expected 10 migrations, found ${migrations.length}`);
  failed = true;
}

if (failed) process.exit(1);
console.log("PASS: production build check");
console.log(`PASS: ${requiredFiles.length} required app files found`);
console.log(`PASS: JavaScript syntax valid`);
console.log(`PASS: ${migrations.length} migrations found`);
