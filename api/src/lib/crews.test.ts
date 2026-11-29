import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { CREW, CREW_COLORS, CREW_PROGRESS, canInvite, canKick, chatTag, cleanName, cleanTag, crewProblem } from "./crews";
import { FEATURES, can } from "./plans";

const here = path.dirname(fileURLToPath(import.meta.url));

test("accepts ordinary crew names, tags and descriptions", () => {
  assert.equal(crewProblem({ name: "Aspiring Builders", tag: "ASP", color: "b", description: "We build every weekend." }), null);
  assert.equal(crewProblem({ name: "Kai's Crew", tag: "k41" }), null);
  assert.equal(crewProblem({ name: "the-best_team", tag: "TB" }), null);
  assert.equal(cleanName("  Aspiring    Builders "), "Aspiring Builders");
  assert.equal(cleanTag(" asp "), "ASP");
});

test("turns down malformed names and tags", () => {
  assert.equal(crewProblem({ name: "ab" }), "bad_name");
  assert.equal(crewProblem({ name: "x".repeat(25) }), "bad_name");
  assert.equal(crewProblem({ name: "Crew <script>" }), "bad_name");
  assert.equal(crewProblem({ tag: "A" }), "bad_tag");
  assert.equal(crewProblem({ tag: "TOOLONG" }), "bad_tag");
  assert.equal(crewProblem({ tag: "A-B" }), "bad_tag");
  assert.equal(crewProblem({ tag: "staff" }), "reserved_tag");
  assert.equal(crewProblem({ color: "0" }), "bad_color");
  assert.equal(crewProblem({ color: "z" }), "bad_color");
  assert.equal(crewProblem({ description: "x".repeat(201) }), "bad_description");
});

test("runs names, tags and descriptions through the word filter", () => {
  assert.equal(crewProblem({ name: "Fuck Squad" }), "inappropriate");
  assert.equal(crewProblem({ tag: "KKK" }), "inappropriate");
  assert.equal(crewProblem({ tag: "D1CK" }), "inappropriate");
  assert.equal(crewProblem({ description: "we hate p e n i s" }), "inappropriate");
});

test("formats the chat tag with a Minecraft colour code", () => {
  assert.equal(chatTag("asp", "b"), "§b[ASP]");
  assert.equal(chatTag("ASP", "nope"), "§f[ASP]");
  assert.ok(!CREW_COLORS["0"], "black is not offered");
  for (const c of Object.keys(CREW_COLORS)) assert.match(c, /^[1-9a-f]$/);
});

test("roles: officers invite and kick members, only owners kick officers", () => {
  assert.ok(canInvite("owner") && canInvite("officer") && !canInvite("member") && !canInvite(null));
  assert.ok(canKick("owner", "officer") && canKick("owner", "member") && canKick("officer", "member"));
  assert.ok(!canKick("officer", "officer") && !canKick("officer", "owner") && !canKick("member", "member") && !canKick("owner", "owner"));
});

test("crews are free; only the banner is a paid look", () => {
  assert.equal(CREW.maxMembers, 20);
  assert.equal(FEATURES.crewBanner, "architect");
  assert.ok(!can("free", "crewBanner") && can("architect", "crewBanner") && can("master", "crewBanner"));
});

test("every crew challenge in the catalog has a progress counter", () => {
  const yaml = YAML.parse(fs.readFileSync(path.resolve(here, "../../db/seeds/achievements.yaml"), "utf8"));
  const pool: { id: string; text: string; xp: number; target: number }[] = yaml.crew_weekly_pool;
  assert.ok(pool.length >= 5);
  for (const c of pool) {
    assert.ok(CREW_PROGRESS[c.id], `no counter for ${c.id}`);
    assert.ok(c.target > 0 && c.xp > 0 && c.text, `incomplete: ${c.id}`);
  }
  assert.deepEqual(Object.keys(CREW_PROGRESS).sort(), pool.map((c) => c.id).sort());
});
