const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const output = path.join(root, "site");

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const file of ["index.html", "app-v5.html", "renderer.js", "renderer-v3.js", "styles.css", "staticwebapp.config.json"]) {
  fs.copyFileSync(path.join(root, file), path.join(output, file));
}

fs.cpSync(path.join(root, "assets"), path.join(output, "assets"), { recursive: true });
fs.mkdirSync(path.join(output, "supabase"), { recursive: true });
fs.copyFileSync(path.join(root, "supabase", "config.js"), path.join(output, "supabase", "config.js"));
console.log(`Static site built at ${output}`);
