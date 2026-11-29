// Crew colours and limits. Shared by the site (to draw tags and the create form) and the API (to check them).
// Colours are Minecraft's chat colours, so the mod can show a tag exactly as the site does. Black is left
// out: it can't be read on the dark site or in chat.

export const CREW_COLORS = {
  "1": { name: "Dark blue", hex: "#0000AA" }, "2": { name: "Dark green", hex: "#00AA00" },
  "3": { name: "Dark aqua", hex: "#00AAAA" }, "4": { name: "Dark red", hex: "#AA0000" },
  "5": { name: "Dark purple", hex: "#AA00AA" }, "6": { name: "Gold", hex: "#FFAA00" },
  "7": { name: "Gray", hex: "#AAAAAA" }, "8": { name: "Dark gray", hex: "#555555" },
  "9": { name: "Blue", hex: "#5555FF" }, a: { name: "Green", hex: "#55FF55" },
  b: { name: "Aqua", hex: "#55FFFF" }, c: { name: "Red", hex: "#FF5555" },
  d: { name: "Pink", hex: "#FF55FF" }, e: { name: "Yellow", hex: "#FFFF55" },
  f: { name: "White", hex: "#FFFFFF" },
};

/** Name: 3-24 letters, digits, spaces, _ ' -. Tag: 2-5 letters or digits. Description: up to 200 characters. */
export const CREW_LIMITS = { nameMin: 3, nameMax: 24, tagMin: 2, tagMax: 5, descriptionMax: 200 };
