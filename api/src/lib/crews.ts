// Crew rules with no database: the size cap and other settings, and checking what players type.
// Crews are free for everyone (see lib/plans.ts); only the cosmetic crew banner needs a paid plan.
import { CREW_COLORS, CREW_LIMITS } from "../../../web/crew-options.js";
import { flaggedWord } from "./wordFilter";

export { CREW_COLORS, CREW_LIMITS };

const envInt = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export const CREW = {
  /** Most members a crew can have, owner included. */
  maxMembers: envInt("CREW_MAX_MEMBERS", 20),
  /** The average-score board only ranks crews with at least this many members. */
  averageMinMembers: envInt("CREW_AVERAGE_MIN_MEMBERS", 3),
  /** Activity entries on the crew page. */
  activityShown: 25,
};

/** Tags that would look official or impersonate staff. */
const RESERVED_TAGS = new Set(["ADMIN", "MOD", "MODS", "STAFF", "HELP", "BB", "BBB", "OWNER", "DEV", "DEVS", "HYPIX", "YT", "VIP", "MVP"]);

const NAME_RE = /^[A-Za-z0-9_'-]+( [A-Za-z0-9_'-]+)*$/;
const TAG_RE = new RegExp(`^[A-Za-z0-9]{${CREW_LIMITS.tagMin},${CREW_LIMITS.tagMax}}$`);

export type CrewProblem = "bad_name" | "bad_tag" | "reserved_tag" | "bad_color" | "bad_description" | "inappropriate";

/** Tidies a crew name: trims and collapses runs of spaces. */
export const cleanName = (name: string) => name.trim().replace(/\s+/g, " ");
/** Tags are stored as typed but compared without case; shown in capitals. */
export const cleanTag = (tag: string) => tag.trim().toUpperCase();
export const cleanDescription = (text: string) => text.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** The first problem with a crew's name, tag, colour or description, or null when all of it is fine. */
export function crewProblem(input: { name?: string; tag?: string; color?: string; description?: string }): CrewProblem | null {
  if (input.name !== undefined) {
    const name = cleanName(input.name);
    if (name.length < CREW_LIMITS.nameMin || name.length > CREW_LIMITS.nameMax || !NAME_RE.test(name)) return "bad_name";
    if (flaggedWord(name)) return "inappropriate";
  }
  if (input.tag !== undefined) {
    const tag = cleanTag(input.tag);
    if (!TAG_RE.test(tag)) return "bad_tag";
    if (RESERVED_TAGS.has(tag)) return "reserved_tag";
    if (flaggedWord(tag)) return "inappropriate";
  }
  if (input.color !== undefined && !CREW_COLORS[input.color]) return "bad_color";
  if (input.description !== undefined) {
    const d = cleanDescription(input.description);
    if (d.length > CREW_LIMITS.descriptionMax) return "bad_description";
    if (flaggedWord(d)) return "inappropriate";
  }
  return null;
}

/** "§b[ASP]": how the mod shows a tag in chat and on its menu. */
export const chatTag = (tag: string, color: string) => `§${CREW_COLORS[color] ? color : "f"}[${tag.toUpperCase()}]`;

export type CrewRole = "owner" | "officer" | "member";
const RANK: Record<CrewRole, number> = { member: 0, officer: 1, owner: 2 };

/** Owners and officers invite; owners kick anyone, officers kick plain members. */
export const canInvite = (role: CrewRole | null | undefined) => !!role && RANK[role] >= RANK.officer;
export const canKick = (actor: CrewRole | null | undefined, target: CrewRole) =>
  !!actor && RANK[actor] >= RANK.officer && RANK[actor] > RANK[target];

// ---------------------------------------------------------------- weekly crew challenge

const CREW_ROUNDS = "jsonb_array_elements(CASE WHEN jsonb_typeof(x.spb_rounds) = 'array' THEN x.spb_rounds ELSE '[]'::jsonb END)";

/** What each challenge counts, over the crew's games this week. Ids match crew_weekly_pool in achievements.yaml. */
export const CREW_PROGRESS: Record<string, string> = {
  c_teams_25: "count(*) FILTER (WHERE x.mode = 'teams' AND x.placement = 1)",
  c_wins_50: "count(*) FILTER (WHERE x.placement = 1)",
  c_games_150: "count(*)",
  c_xp_25k: "coalesce(sum(x.xp_earned), 0)",
  c_gtb_150: "coalesce(sum(x.gtb_correct) FILTER (WHERE x.mode = 'gtb'), 0)",
  c_spb_40: `coalesce(sum((SELECT count(*) FROM ${CREW_ROUNDS} e WHERE coalesce((e->>'perfect')::boolean, (e->>'accuracy')::float >= 1))), 0)`,
  c_pro_10: "count(*) FILTER (WHERE x.mode = 'pro' AND x.placement = 1)",
  c_themes_40: "count(DISTINCT lower(x.theme)) FILTER (WHERE x.mode IN ('solo', 'teams', 'pro') AND x.theme IS NOT NULL)",
};
