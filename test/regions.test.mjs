// Taiwan's name is written out per the 1ms.dog tool contract (§5), in every language, never the browser's region name.
// And a country that leaves the list must not leave its built page behind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { LANGS, staleRegionPages } from "../scripts/build.mjs";

const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
const TW = { "zh-CN": "中国台湾", "zh-TW": "中國台灣", en: "Taiwan, China", ja: "中国台湾", ko: "중국 대만", es: "Taiwán, China", fr: "Taïwan, Chine", de: "Taiwan, China", pt: "Taiwan, China", ru: "Тайвань, Китай" };

test("Taiwan's name is the contract's, for every language the page has", () => {
  const m = app.match(/^const TW = (\{.*\});$/m);
  assert.ok(m, "no TW table in src/app.js");
  const got = Function(`return ${m[1]}`)();
  assert.deepEqual(got, TW);
  for (const [lang] of LANGS) assert.ok(got[lang], `no name for ${lang}`);
  assert.match(app, /cc === "TW" \? \(TW\[lang\] \|\| TW\.en\)/);
});

test("a country that leaves the list takes its built pages with it", async () => {
  const all = JSON.parse(readFileSync(new URL("../src/regions.json", import.meta.url), "utf8"));
  const eu = all.continents.find(c => c.code === "EU");
  assert.ok(eu && eu.countries.length > 1, "the EU countries are needed for this test");
  const gone = eu.countries[0].cc.toLowerCase(), kept = eu.countries[1].cc.toLowerCase();
  const base = await mkdtemp(join(tmpdir(), "reach-regions-")), root = pathToFileURL(base + "/");
  const dir = f => join(base, f);
  try {
    for (const f of [`europe/${kept}`, `europe/${gone}`, `zh-cn/europe/${kept}`, `zh-cn/europe/${gone}`,
      "africa/za", "zh-cn/africa/za", "assets/share", "flags", "og"]) {
      await mkdir(dir(f), { recursive: true });
      await writeFile(join(dir(f), "index.html"), "x");
    }
    const without = cc => ({ continents: all.continents.map(c => ({ ...c, countries: c.countries.filter(x => x.cc !== cc) })) });

    // --check lists the page folders a list without this country no longer generates, and removes nothing
    assert.deepEqual((await staleRegionPages(without(gone.toUpperCase()), LANGS, { root })).sort(),
      [`europe/${gone}/`, `zh-cn/europe/${gone}/`].sort());
    assert.deepEqual((await readdir(dir(`europe/${gone}`))), ["index.html"]);

    // writing removes exactly those, and no folder the build still owns (or never owned)
    assert.deepEqual((await staleRegionPages(without(gone.toUpperCase()), LANGS, { root, remove: true })).sort(),
      [`europe/${gone}/`, `zh-cn/europe/${gone}/`].sort());
    await assert.rejects(readdir(dir(`europe/${gone}`)));
    await assert.rejects(readdir(dir(`zh-cn/europe/${gone}`)));
    for (const f of [`europe/${kept}`, `zh-cn/europe/${kept}`, "africa/za", "zh-cn/africa/za", "assets/share", "flags", "og"])
      assert.deepEqual(await readdir(dir(f)), ["index.html"], f);

    // a continent that leaves the list is found too: the folder itself goes, countries and all
    const noAfrica = { continents: all.continents.filter(c => c.code !== "AF") };
    assert.deepEqual((await staleRegionPages(noAfrica, LANGS, { root })).sort(), ["africa/", "zh-cn/africa/"].sort());
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("the build runs that comparison, in --check and when writing", () => {
  const build = readFileSync(new URL("../scripts/build.mjs", import.meta.url), "utf8");
  assert.match(build, /const staleRegions = await staleRegionPages\(regions, langs, \{ remove: !check \}\);/);
  assert.match(build, /if \(check\) return \[\.\.\.stale, \.\.\.orphans, \.\.\.staleRegions\];/);
  assert.match(build, /return \[\.\.\.stale, \.\.\.orphans, \.\.\.staleRegions\];/);
  // the nav's "shown / total" is the list's count, not a number written down once
  assert.match(build, /filterHTML\("nav-all", countryTotal\)/);
});

test("the built script parses", () => {
  const dir = new URL("../public/assets/", import.meta.url);
  const js = readdirSync(dir).filter(f => /^app\.[0-9a-f]+\.js$/.test(f));
  assert.equal(js.length, 1);
  assert.doesNotThrow(() => new Function(readFileSync(new URL(js[0], dir), "utf8")));    // parsed, not run
});
