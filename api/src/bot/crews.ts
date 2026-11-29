// /crew in Discord: a crew's card, the top crews and the week's crew challenge. Reads the same data as the site.
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder, type ChatInputCommandInteraction,
} from "discord.js";
import { pool } from "../db/pool";
import { CREW, CREW_COLORS } from "../lib/crews";
import { siteOrigin } from "../lib/site";
import { CREW_BOARDS, crewBoardById, crewBoardPage, crewChallenge, crewStandings, crewTotals, crewWeeklyProgress } from "../services/crews";
import { resolveStatsName } from "./data";

const num = (n: number | null | undefined) => (n == null ? "–" : Number(n).toLocaleString("en-US"));
const medal = (rank: number) => (["🥇", "🥈", "🥉"][rank - 1] ?? `\`#${num(rank)}\``);
const colorOf = (code: string) => parseInt((CREW_COLORS[code]?.hex ?? "#FFAA00").slice(1), 16);
const bar = (progress: number, target: number, width = 12) => {
  const filled = Math.round((Math.min(progress, target) / Math.max(target, 1)) * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
};
const footer = { text: "Better Battle · battle.aspir3.net" };
const link = (label: string, path: string) =>
  new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(siteOrigin() + path));

export const crewCommands = [
  new SlashCommandBuilder().setName("crew").setDescription("Better Battle crews")
    .addSubcommand((s) => s.setName("info").setDescription("A crew's members and stats (yours if left empty)")
      .addStringOption((o) => o.setName("tag").setDescription("Crew tag, e.g. ASP").setMinLength(2).setMaxLength(5)))
    .addSubcommand((s) => s.setName("top").setDescription("The top crews")
      .addStringOption((o) => o.setName("board").setDescription("Which crew leaderboard")
        .addChoices(...CREW_BOARDS.map((b) => ({ name: b.name, value: b.id })))))
    .addSubcommand((s) => s.setName("weekly").setDescription("This week's crew challenge (and your crew's progress)")),
];

/** The crew the Discord user's linked Minecraft account is in. */
async function myCrewTag(discordId: string): Promise<string | null> {
  const name = await resolveStatsName(discordId);
  if (!name) return null;
  const r = await pool.query(
    "SELECT c.tag FROM users u JOIN crew_members m ON m.user_id = u.id JOIN crews c ON c.id = m.crew_id WHERE u.mc_name = $1", [name]);
  return r.rows[0]?.tag ? String(r.rows[0].tag).toUpperCase() : null;
}

async function info(interaction: ChatInputCommandInteraction) {
  const given = interaction.options.getString("tag")?.trim();
  const tag = given && /^[A-Za-z0-9]{2,5}$/.test(given) ? given : given ? null : await myCrewTag(interaction.user.id);
  if (!tag) {
    return interaction.reply({
      content: given ? "Crew tags are 2 to 5 letters or digits." : "Give a crew tag, or run `/verify <name>` and join a crew on the website.",
      ephemeral: true,
    });
  }
  const c = (await pool.query("SELECT id, name, tag, color, description FROM crews WHERE tag = $1", [tag])).rows[0];
  if (!c) return interaction.reply({ content: `There's no crew with the tag **${tag.toUpperCase()}**.`, ephemeral: true });
  const id = Number(c.id);
  const [[t], standings, weekly, members] = await Promise.all([
    crewTotals(pool, id), crewStandings(id), crewWeeklyProgress(pool, id),
    pool.query(
      `SELECT u.mc_name, m.role, t.bb_score FROM crew_members m JOIN users u ON u.id = m.user_id
       LEFT JOIN tracked_players t ON t.mc_uuid = u.mc_uuid WHERE m.crew_id = $1
       ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, t.bb_score DESC NULLS LAST`, [id]),
  ]);
  const shown = String(c.tag).toUpperCase();
  const rank = (b: string) => { const s = standings.find((x) => x.id === b); return s?.rank ? `#${num(s.rank)} of ${num(s.of)}` : "not ranked"; };
  const roster = members.rows.slice(0, 10).map((m: any) =>
    `${m.role === "owner" ? "👑" : m.role === "officer" ? "⭐" : "▫️"} **${m.mc_name}** · ${num(m.bb_score)}`).join("\n");
  const e = new EmbedBuilder().setColor(colorOf(c.color)).setTitle(`[${shown}] ${c.name}`).setURL(siteOrigin() + `/crew/${shown}`).setFooter(footer)
    .setDescription(c.description || null)
    .addFields(
      { name: "Members", value: `${num(t?.members ?? 0)} / ${num(CREW.maxMembers)}`, inline: true },
      { name: "Combined score", value: `${num(t?.score)}\n${rank("score")}`, inline: true },
      { name: "Average score", value: `${num(t?.members ? Math.round(t.score / t.members) : 0)}\n${rank("average")}`, inline: true },
      { name: "Combined wins", value: `${num(t?.wins)}\n${rank("wins")}`, inline: true },
      { name: "XP this week", value: `${num(t?.week_xp)}\n${rank("weekxp")}`, inline: true },
      { name: "Wins this week", value: `${num(t?.week_wins)}\n${rank("weekwins")}`, inline: true },
      { name: "Roster", value: (roster || "–") + (members.rows.length > 10 ? `\n…and ${members.rows.length - 10} more` : "") },
    );
  if (weekly) {
    e.addFields({ name: `Crew challenge${weekly.done ? " ✅" : ""}`, value: `**${weekly.text}** · +${num(weekly.xp)} XP each\n${bar(weekly.progress, weekly.target)} ${num(weekly.progress)} / ${num(weekly.target)}` });
  }
  return interaction.reply({ embeds: [e], components: [link("Open crew page", `/crew/${shown}`)] });
}

async function top(interaction: ChatInputCommandInteraction) {
  const board = crewBoardById(interaction.options.getString("board") ?? "score") ?? CREW_BOARDS[0];
  const { total, rows } = await crewBoardPage(board.id, 1, 10);
  const e = new EmbedBuilder().setColor(0xffaa00).setTitle(`Top crews · ${board.name}`).setURL(siteOrigin() + `/crews?board=${board.id}`)
    .setFooter({ text: `${num(total)} crews · Better Battle` })
    .setDescription(rows.length
      ? rows.map((r) => `${medal(r.rank)} **[${r.tag}] ${r.name}** · ${num(r.value)} · ${num(r.members)} members`).join("\n")
      : "No crews on this leaderboard yet. Start one at battle.aspir3.net/crews.");
  return interaction.reply({ embeds: [e], components: [link("All crews", `/crews?board=${board.id}`)] });
}

async function weekly(interaction: ChatInputCommandInteraction) {
  const challenge = await crewChallenge();
  if (!challenge) return interaction.reply({ content: "There's no crew challenge this week yet.", ephemeral: true });
  const ends = Math.floor(new Date(challenge.weekEndsAt).getTime() / 1000);
  const e = new EmbedBuilder().setColor(0xffaa00).setTitle("This week's crew challenge").setFooter(footer)
    .setDescription(`**${challenge.text}**\nEvery member who plays towards it gets **+${num(challenge.xp)} XP** when the crew finishes it.\n\nNew challenge <t:${ends}:R>.`);
  const tag = await myCrewTag(interaction.user.id);
  if (tag) {
    const id = Number((await pool.query("SELECT id FROM crews WHERE tag = $1", [tag])).rows[0]?.id);
    const p = id ? await crewWeeklyProgress(pool, id) : null;
    if (p) e.addFields({ name: `[${tag}]${p.done ? " ✅" : ""}`, value: `${bar(p.progress, p.target)} ${num(p.progress)} / ${num(p.target)}` });
  }
  return interaction.reply({ embeds: [e] });
}

/** Returns false when the command isn't /crew. */
export async function handleCrewCommand(interaction: ChatInputCommandInteraction) {
  if (interaction.commandName !== "crew") return false;
  switch (interaction.options.getSubcommand()) {
    case "info": return info(interaction);
    case "top": return top(interaction);
    case "weekly": return weekly(interaction);
  }
  return false;
}
