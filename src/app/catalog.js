// Shared Character (12+), Kite (24+), Language & Content Moderation Catalog

// 12 distinct age / gender / build archetypes. Role words such as Kaka, Uncle,
// Bhau, Aunty, Aaji or Ajoba are player-selectable titles (see PLAYER_TITLES),
// not separate models, so every body is visually unique.
export const CHARACTER_TYPES = [
  { id: "boy", label: "School Boy", info: "Child build • uniform shirt & cap", age: "child", female: false, scale: 0.82, waist: 0.92, chest: 0.92, defaultOutfit: "shirt", defaultHeadwear: "cap", defaultHair: "short" },
  { id: "girl", label: "School Girl", info: "Child build • salwar & braid", age: "child", female: true, scale: 0.80, waist: 0.88, chest: 0.88, defaultOutfit: "salwar", defaultHeadwear: "none", defaultHair: "braid" },
  { id: "teen_boy", label: "Teen Boy", info: "Lean teen build", age: "teen", female: false, scale: 0.92, waist: 0.94, chest: 0.96, defaultOutfit: "shirt", defaultHeadwear: "none", defaultHair: "spiky" },
  { id: "teen_girl", label: "Teen Girl", info: "Lean teen build", age: "teen", female: true, scale: 0.90, waist: 0.9, chest: 0.92, defaultOutfit: "kurti", defaultHeadwear: "none", defaultHair: "long" },
  { id: "young_man", label: "Young Man", info: "Athletic young adult", age: "young", female: false, scale: 1.0, waist: 1.0, chest: 1.05, defaultOutfit: "kurta", defaultHeadwear: "none", defaultHair: "short" },
  { id: "young_woman", label: "Young Woman", info: "Graceful young adult", age: "young", female: true, scale: 0.96, waist: 0.9, chest: 0.95, defaultOutfit: "kurti", defaultHeadwear: "none", defaultHair: "long" },
  { id: "college_rider", label: "College Flyer", info: "Sporty jacket & sneakers", age: "young", female: false, scale: 1.02, waist: 0.96, chest: 1.04, defaultOutfit: "jacket", defaultHeadwear: "headband", defaultHair: "parted" },
  { id: "man", label: "Adult Man", info: "Broad-shouldered adult", age: "adult", female: false, scale: 1.03, waist: 1.08, chest: 1.1, defaultOutfit: "kurta", defaultHeadwear: "none", defaultHair: "parted" },
  { id: "woman", label: "Adult Woman", info: "Adult build • saree drape", age: "adult", female: true, scale: 0.96, waist: 1.0, chest: 1.0, defaultOutfit: "saree", defaultHeadwear: "none", defaultHair: "bun" },
  { id: "aunty", label: "Homely Matron", info: "Warm matron build • saree", age: "adult", female: true, scale: 0.95, waist: 1.12, chest: 1.06, defaultOutfit: "saree", defaultHeadwear: "none", defaultHair: "bun" },
  { id: "elder_woman", label: "Elder Woman (Aaji)", info: "Elder build • silver bun", age: "elder", female: true, scale: 0.91, waist: 1.06, chest: 1.0, defaultOutfit: "saree", defaultHeadwear: "none", defaultHair: "bun" },
  { id: "elder_man", label: "Elder Man (Ajoba)", info: "Elder build • topi & dhoti", age: "elder", female: false, scale: 0.95, waist: 1.04, chest: 1.0, defaultOutfit: "dhoti", defaultHeadwear: "gandhi_topi", defaultHair: "balding" },
];

// Configurable display titles — independent from the chosen body model.
export const PLAYER_TITLES = [
  { id: "", label: "No title" },
  { id: "Bhau", label: "Bhau" },
  { id: "Tai", label: "Tai" },
  { id: "Kaka", label: "Kaka" },
  { id: "Kaku", label: "Kaku" },
  { id: "Aunty", label: "Aunty" },
  { id: "Uncle", label: "Uncle" },
  { id: "Aaji", label: "Aaji" },
  { id: "Ajoba", label: "Ajoba" },
  { id: "Dada", label: "Dada" },
  { id: "Tau", label: "Tau" },
  { id: "Mavshi", label: "Mavshi" },
  { id: "Bhaiya", label: "Bhaiya" },
  { id: "Didi", label: "Didi" },
  { id: "Coach", label: "Coach" },
];

export const SKIN_TONES = [
  { id: "fair", label: "Wheatish Light", hex: "#e0ab89" },
  { id: "warm", label: "Warm Wheat", hex: "#cc8c64" },
  { id: "caramel", label: "Caramel", hex: "#b8764c" },
  { id: "bronze", label: "Bronze", hex: "#9b5d3b" },
  { id: "deep", label: "Deep Umber", hex: "#74422a" },
  { id: "ebony", label: "Rich Espresso", hex: "#542f1e" },
];

export const HAIR_STYLES = [
  { id: "short", label: "Classic Short" },
  { id: "spiky", label: "Spiky" },
  { id: "parted", label: "Side Part" },
  { id: "long", label: "Long Flowing" },
  { id: "bob", label: "Shoulder Bob" },
  { id: "bun", label: "Traditional Bun" },
  { id: "braid", label: "Long Braid" },
  { id: "balding", label: "Receding / Elder" },
];

export const HAIR_COLORS = [
  { id: "black", label: "Jet Black", hex: "#1e1b24" },
  { id: "brown", label: "Dark Brown", hex: "#3c2920" },
  { id: "auburn", label: "Henna", hex: "#6b3928" },
  { id: "salt_pepper", label: "Salt & Pepper", hex: "#6d7078" },
  { id: "silver", label: "Silver Grey", hex: "#c8ccd4" },
];

export const FACIAL_HAIR = [
  { id: "none", label: "Clean" },
  { id: "mustache", label: "Mustache" },
  { id: "stubble", label: "Light Beard" },
  { id: "full_beard", label: "Full Beard" },
];

export const GLASSES_OPTIONS = [
  { id: "none", label: "None" },
  { id: "round", label: "Round Frames" },
  { id: "aviator", label: "Sunglasses" },
  { id: "square", label: "Classic Specs" },
];

export const HEADWEAR_OPTIONS = [
  { id: "none", label: "None" },
  { id: "pheta", label: "Maharashtrian Pheta" },
  { id: "gandhi_topi", label: "Topi" },
  { id: "cap", label: "Sports Cap" },
  { id: "headband", label: "Festive Band" },
];

export const OUTFIT_TYPES = [
  { id: "kurta", label: "Kurta Pajama" },
  { id: "kurti", label: "Kurti & Leggings" },
  { id: "saree", label: "Saree" },
  { id: "nauvari", label: "Nauvari Saree" },
  { id: "salwar", label: "Salwar Suit" },
  { id: "lehenga", label: "Festive Lehenga" },
  { id: "dhoti", label: "Dhoti Kurta" },
  { id: "shirt", label: "Casual Shirt" },
  { id: "jacket", label: "Denim / Hoodie" },
  { id: "festive", label: "Sankranti Sherwani" },
];

export const ACCESSORIES = [
  { id: "scarf", label: "Saffron Scarf" },
  { id: "dupatta", label: "Festive Dupatta" },
  { id: "bindi", label: "Tikka / Bindi" },
  { id: "none", label: "None" },
];

export const FOOTWEAR_OPTIONS = [
  { id: "kolhapuri", label: "Kolhapuri Chappal" },
  { id: "sneakers", label: "Sneakers" },
  { id: "mojari", label: "Jutti / Mojari" },
  { id: "sandals", label: "Sandals" },
];

export const EXPRESSIONS = [
  { id: "smile", label: "Smile" },
  { id: "cheerful", label: "Cheerful" },
  { id: "focused", label: "Duel Focus" },
  { id: "calm", label: "Calm" },
];

// 24 Distinct Kite Designs across 4 silhouettes & cultural/Nagpur motifs
export const KITE_DESIGNS = [
  { id: 0, name: "Surya Patang", silhouette: "traditional", primary: "#c92a2a", secondary: "#f2b705", pattern: 0 },
  { id: 1, name: "Neel Guddi", silhouette: "fighter", primary: "#19539e", secondary: "#dce6f2", pattern: 1 },
  { id: 2, name: "Gulabi Patang", silhouette: "traditional", primary: "#b81d62", secondary: "#f5e6cc", pattern: 2 },
  { id: 3, name: "Royal Guddi", silhouette: "diamond", primary: "#1f2026", secondary: "#e0ab24", pattern: 3 },
  { id: 4, name: "Nagpur Santra", silhouette: "traditional", primary: "#e66a17", secondary: "#fff2cc", pattern: 0 },
  { id: 5, name: "Bhagwa Pheta", silhouette: "fighter", primary: "#d94e1f", secondary: "#ffd54f", pattern: 2 },
  { id: 6, name: "Vidarbha Tiger", silhouette: "fighter", primary: "#e08e1b", secondary: "#1d1c21", pattern: 1 },
  { id: 7, name: "Haldi Kumkum", silhouette: "festival", primary: "#c2185b", secondary: "#fbc02d", pattern: 3 },
  { id: 8, name: "Zero Mile Blue", silhouette: "diamond", primary: "#0f4c81", secondary: "#72d6ff", pattern: 0 },
  { id: 9, name: "Ambazari Sunset", silhouette: "traditional", primary: "#d84315", secondary: "#ffab40", pattern: 2 },
  { id: 10, name: "Futala Breeze", silhouette: "diamond", primary: "#00838f", secondary: "#e0f7fa", pattern: 1 },
  { id: 11, name: "Sitabuldi Fort", silhouette: "fighter", primary: "#5d4037", secondary: "#ffcc80", pattern: 3 },
  { id: 12, name: "Paithani Silk", silhouette: "festival", primary: "#6a1b9a", secondary: "#ffd740", pattern: 2 },
  { id: 13, name: "Marigold Toran", silhouette: "festival", primary: "#ef6c00", secondary: "#4caf50", pattern: 0 },
  { id: 14, name: "Tiranga Pride", silhouette: "traditional", primary: "#ff9933", secondary: "#138808", pattern: 1 },
  { id: 15, name: "Kasturchand Gold", silhouette: "diamond", primary: "#283593", secondary: "#ffca28", pattern: 3 },
  { id: 16, name: "Manewada Star", silhouette: "fighter", primary: "#ad1457", secondary: "#80deea", pattern: 0 },
  { id: 17, name: "Sankranti Tilgul", silhouette: "traditional", primary: "#f5f5f5", secondary: "#e65100", pattern: 2 },
  { id: 18, name: "Deekshabhoomi Peace", silhouette: "diamond", primary: "#e3f2fd", secondary: "#1565c0", pattern: 1 },
  { id: 19, name: "Dharampeth Neon", silhouette: "fighter", primary: "#00bfa5", secondary: "#1de9b6", pattern: 3 },
  { id: 20, name: "Mahal Heritage", silhouette: "festival", primary: "#880e4f", secondary: "#ffeb3b", pattern: 0 },
  { id: 21, name: "Itwari Bazar", silhouette: "festival", primary: "#bf360c", secondary: "#ffea00", pattern: 2 },
  { id: 22, name: "Chatai Check", silhouette: "diamond", primary: "#2e7d32", secondary: "#fff176", pattern: 3 },
  { id: 23, name: "Midnight Manjha", silhouette: "fighter", primary: "#12131a", secondary: "#ff3d00", pattern: 1 },
];

export const KITE_SILHOUETTES = [
  { id: "traditional", label: "Traditional Patang" },
  { id: "fighter", label: "Fighter Tukkal" },
  { id: "diamond", label: "Diamond Kite" },
  { id: "festival", label: "Festival Decorative" },
];

export const TAIL_STYLES = [
  { id: "ribbon", label: "Classic Ribbon" },
  { id: "dum", label: "Triangle Dum" },
  { id: "double", label: "Double Streamer" },
  { id: "tassel", label: "Festival Tassel" },
];

export const FRAME_STYLES = [
  { id: "bamboo", label: "Natural Bamboo", hex: "#4a321f" },
  { id: "dark_bamboo", label: "Roasted Cane", hex: "#2d1d12" },
  { id: "carbon", label: "Black Carbon", hex: "#1d2026" },
  { id: "gold", label: "Festive Gold", hex: "#b88a28" },
];

export const SPOOL_STYLES = [
  { id: "classic", label: "Wooden Charkhi", rim: "#ffd055", core: "#e52d64" },
  { id: "brass", label: "Brass Firki", rim: "#e0b03b", core: "#295f98" },
  { id: "heritage", label: "Nagpuri Reel", rim: "#ff7043", core: "#2e7d32" },
  { id: "stealth", label: "Pro Carbon", rim: "#b0bec5", core: "#263238" },
];

export const THREAD_COLORS = [
  { id: "ivory", label: "Cotton Ivory", hex: "#fff7e0" },
  { id: "saffron", label: "Saffron Manjha", hex: "#ff9933" },
  { id: "crimson", label: "Crimson Thread", hex: "#ff4757" },
  { id: "neon_green", label: "Emerald", hex: "#2ed573" },
  { id: "royal_blue", label: "Neel", hex: "#3742fa" },
];

export const KITE_PHRASES = [
  { id: "none", label: "No Text", text: "" },
  { id: "kya_bolte", label: "Kya bolte public", text: "Kya bolte public" },
  { id: "bhidu", label: "Bhidu", text: "Bhidu" },
  { id: "aye_vedya", label: "Aye vedya", text: "Aye vedya" },
  { id: "ek_number", label: "Ek number", text: "Ek number" },
  { id: "jhakaas", label: "Jhakaas", text: "Jhakaas" },
  { id: "bhau", label: "Bhau", text: "Bhau" },
  { id: "kai_po_che", label: "Kai Po Che!", text: "Kai Po Che!" },
  { id: "nagpur_mr", label: "नागपूर पेंच", text: "नागपूर पेंच" },
  { id: "bhau_mr", label: "भाऊ नाद खुळा", text: "भाऊ नाद खुळा" },
  { id: "sankrant_hi", label: "मकर संक्रांत", text: "मकर संक्रांत" },
];

// Client & server shared UGC moderation filter (profanity, hate, threats, PII)
const BLOCKED_WORDS = [
  "fuck", "shit", "bitch", "asshole", "bastard", "dick", "cunt", "whore", "slut",
  "chutiya", "madarchod", "behenchod", "bhosdike", "loda", "lauda", "randi", "gandu",
  "harami", "kamina", "mc ", "bc ", "kill you", "murder", "rape", "terrorist", "nazi",
];

export function moderateText(raw, maxLen = 28) {
  const clean = String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, maxLen);
  if (!clean) return { ok: true, text: "", reason: null };

  const lower = clean.toLowerCase();
  for (const word of BLOCKED_WORDS) {
    if (lower.includes(word)) {
      return { ok: false, text: "", reason: "Message contains restricted language." };
    }
  }
  // Reject phone numbers or emails (PII protection)
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(clean) || /\d{8,}/.test(clean)) {
    return { ok: false, text: "", reason: "Personal contact info is not allowed on kites." };
  }
  return { ok: true, text: clean, reason: null };
}

const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "root", "system", "moderator", "mod", "support",
  "staff", "official", "nagpurpatangleague", "npl", "techpiyushchafle", "piyush",
]);

const TITLE_SET = new Set(PLAYER_TITLES.map((t) => t.id));

export function normalizeTitle(raw) {
  const t = String(raw ?? "").trim();
  return TITLE_SET.has(t) ? t : "";
}

export function formatDisplayName(name, title) {
  const t = normalizeTitle(title);
  const n = String(name ?? "").trim();
  return t ? `${t} ${n}` : n;
}

// Display-name validation shared by client and server. Letters in any Indic
// script are allowed; profanity, contact details and reserved/impersonation
// names are rejected.
export function validateDisplayName(raw) {
  const s = String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length < 2 || s.length > 16) {
    return { ok: false, reason: "Name must be 2–16 characters." };
  }
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(s)) {
    return { ok: false, reason: "Name may only use letters, numbers, spaces, . _ -" };
  }
  const mod = moderateText(s, 16);
  if (!mod.ok) return { ok: false, reason: mod.reason };
  const compact = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (
    RESERVED_USERNAMES.has(compact) ||
    /(admin|moderator|official|support|npl|bot|raju|neha|system)/.test(compact) ||
    /^(you|winner|player|guest)$/.test(compact)
  ) {
    return { ok: false, reason: "That name is reserved — please choose another." };
  }
  return { ok: true, name: s };
}

// Allowlists used by the server to reject unknown/invalid style fields so
// only options that the 3D models actually implement can be saved.
export const STYLE_OPTIONS = {
  outfit: new Set(OUTFIT_TYPES.map((o) => o.id)),
  hairStyle: new Set(HAIR_STYLES.map((h) => h.id)),
  facialHair: new Set(FACIAL_HAIR.map((f) => f.id)),
  glasses: new Set(GLASSES_OPTIONS.map((g) => g.id)),
  headwear: new Set(HEADWEAR_OPTIONS.map((h) => h.id)),
  accessory: new Set(ACCESSORIES.map((a) => a.id)),
  footwear: new Set(FOOTWEAR_OPTIONS.map((f) => f.id)),
  expression: new Set(EXPRESSIONS.map((e) => e.id)),
  silhouette: new Set(KITE_SILHOUETTES.map((k) => k.id)),
  tailStyle: new Set(TAIL_STYLES.map((t) => t.id)),
  frameStyle: new Set(FRAME_STYLES.map((f) => f.id)),
  spoolStyle: new Set(SPOOL_STYLES.map((s) => s.id)),
  threadColor: new Set(THREAD_COLORS.map((t) => t.id)),
  paperFinish: new Set(["matte", "glossy", "metallic"]),
};

export function pickStyleOption(field, value, fallback) {
  const set = STYLE_OPTIONS[field];
  return set && set.has(value) ? value : fallback;
}

export function validateUsername(raw) {
  const u = String(raw ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(u)) {
    return { ok: false, reason: "Username must be 3–20 lowercase letters, numbers, or _." };
  }
  if (RESERVED_USERNAMES.has(u)) {
    return { ok: false, reason: "This username is reserved." };
  }
  const mod = moderateText(u, 20);
  if (!mod.ok) return { ok: false, reason: mod.reason };
  return { ok: true, username: u };
}
