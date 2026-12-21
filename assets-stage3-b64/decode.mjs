import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const EXPECTED = {
  "laosha-tea.png": "229750ffa0fc5ab271ce603d6d124165057c74db8e9075f84847436290b7c551",
  "laosha-happy.png": "882933ccfbf67e1d498adba4587ec2d3110ad4cf66a1b736c200e50527140d31",
  "laosha-support.png": "36b4665919559f5f301c15695243a4a3cc0cc8b752ae0e48484a52f34af3102b",
  "laosha-write.png": "f74d42dd48c467291a5b6fd4dbe1cb9e9d4ae62a7f5897df035cfbd58c29588a",
  "laosha-teach.png": "94f637b965f724985a453857885d53524907867bf37b7918d279c587520df573",
  "game-catch.jpg": "fd5f69987387ff8fff3b41bad0e019286d8c5ae68eee5a343a3fd86b7c2611a3",
  "game-lanterns.jpg": "170af630af7bd990e1ee652c8015cb582d6a8ee095c458cdbeda8daa3723e22e",
  "game-mahjong.jpg": "009d488662eb5caf1405134aa7f8ba031730121e978d2c1f2beda82d7c7c0eb0"
};
const srcDir = path.dirname(new URL(import.meta.url).pathname);
const dstDir = path.resolve(srcDir, "..", "public", "img");
fs.mkdirSync(dstDir, { recursive: true });

for (const [name, expectedSha] of Object.entries(EXPECTED)) {
  const b64 = fs.readFileSync(path.join(srcDir, name + ".b64"), "utf8").trim();
  const buf = Buffer.from(b64, "base64");
  const actualSha = crypto.createHash("sha256").update(buf).digest("hex");
  if (actualSha !== expectedSha) {
    throw new Error(`SHA-256 mismatch for ${name}: expected ${expectedSha}, got ${actualSha}`);
  }
  fs.writeFileSync(path.join(dstDir, name), buf);
  console.log(`Decoded public/img/${name} (${buf.length} bytes, SHA-256 verified)`);
}
