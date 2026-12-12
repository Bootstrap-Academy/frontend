// Every visible text spells the coins "MorphCoins", like the legal texts. Keys and URLs
// such as "BuyMorphcoins" or "/morphcoins/buy" are not visible and keep their names.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

function values(node, path = []) {
  if (typeof node === "string") return [[path.join("."), node]];
  return Object.entries(node).flatMap(([key, child]) => values(child, [...path, key]));
}

for (const language of ["de", "en-US"]) {
  test(`${language}: every text spells the coins MorphCoins`, async () => {
    const locale = JSON.parse(await read(`locales/${language}.json`));
    const other = values(locale).filter(([, text]) =>
      /(?<![/\w])morphcoin/i.test(text.replace(/MorphCoin/g, ""))
    );
    assert.deepEqual(other, []);
  });
}
