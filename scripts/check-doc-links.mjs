// Fails on a relative Markdown link to a missing file or heading. External links are not fetched.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const files = [
  ...readdirSync(".").filter((f) => f.endsWith(".md")),
  ...readdirSync("docs", { recursive: true }).filter((f) => f.endsWith(".md")).map((f) => join("docs", f)),
];
const prose = (file) => readFileSync(file, "utf8").replace(/^```[\s\S]*?^```/gm, "");
// GitHub's heading anchors.
const anchors = (file) =>
  [...prose(file).matchAll(/^#{1,6}\s+(.+)$/gm)].map(([, title]) =>
    title.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-"),
  );

const dead = [];
for (const file of files) {
  for (const [, link] of prose(file).matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^[a-z][a-z+.-]*:/i.test(link)) continue;
    const [path, anchor] = link.split("#");
    const target = path ? resolve(dirname(file), path) : resolve(file);
    if (!existsSync(target)) dead.push(`${file}: ${link}`);
    else if (anchor && statSync(target).isFile() && target.endsWith(".md") && !anchors(target).includes(anchor))
      dead.push(`${file}: ${link} (no such heading)`);
  }
}

if (dead.length) {
  console.error(`Dead links:\n${dead.join("\n")}`);
  process.exit(1);
}
console.log(`Checked links in ${files.length} Markdown files.`);
