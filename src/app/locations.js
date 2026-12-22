// Nagpur location registry — single source of truth for playable places.
// Built-in neighbourhoods are stylised, game-scale interpretations of real
// Nagpur localities (not survey-accurate maps). Additional locations can be
// added/edited through the admin location-management API and are stored in
// PostgreSQL; the registry merges them at runtime so they appear in the
// selection UI and generate a 3D environment automatically.
//
// IMPORTANT: a location is only shown as playable when its `envType` has a
// real environment builder (see ENVIRONMENT_TYPES) and its data validates.

export const LOCATION_ENV_TYPES = {
  residential: {
    label: "Residential Rooftops",
    desc: "Galli lanes, chawls, water tanks, solar panels, scooters & rooftops.",
    sky: ["#3b82c4", "#bfe3f7"],
    fog: "#cfe6f5",
    ground: "#6d7480",
    accent: 0xff9f1c,
  },
  market: {
    label: "Bazaar & High Street",
    desc: "Shops, awnings, hanging lanterns, chai stalls and busy streets.",
    sky: ["#3f7ec2", "#f6d7a8"],
    fog: "#f1dfc4",
    ground: "#6f6a66",
    accent: 0xe85d24,
  },
  lakefront: {
    label: "Lake Promenade",
    desc: "Open water, promenade railings, food stalls and evening lights.",
    sky: ["#2c6fb3", "#ffd7a1"],
    fog: "#f5deb8",
    ground: "#708090",
    accent: 0x1f9e9e,
  },
  stupa: {
    label: "Stupa Precinct",
    desc: "A respectful, serene view of the Deekshabhoomi stupa and gardens.",
    sky: ["#3977b8", "#dcecf8"],
    fog: "#dbe9f4",
    ground: "#8b8f96",
    accent: 0xf2f2f0,
  },
  fort: {
    label: "Fort & Heritage",
    desc: "Stone ramparts, old city lanes and heritage rooftops.",
    sky: ["#4a7fb5", "#ecd9b7"],
    fog: "#e4d3b5",
    ground: "#7b6f63",
    accent: 0xa8743c,
  },
  metro: {
    label: "Metro Corridor",
    desc: "Double-decker viaduct, Orange/Aqua metro stations and city streets.",
    sky: ["#3a7cc0", "#d6e9f7"],
    fog: "#d6e3ee",
    ground: "#676d75",
    accent: 0xff7a1a,
  },
  railway: {
    label: "Railway Junction",
    desc: "Station facade, platforms, foot-over-bridge and passing trains.",
    sky: ["#4179ae", "#e7d8c2"],
    fog: "#ddcfbd",
    ground: "#6c6b6d",
    accent: 0xc0392b,
  },
  airport: {
    label: "Airport Approach",
    desc: "Terminal curves, ATC tower, runway lights and approach roads.",
    sky: ["#2f6fb0", "#cfe6f8"],
    fog: "#d4e5f2",
    ground: "#707680",
    accent: 0x2d7ff9,
  },
  campus: {
    label: "Campus & Institutions",
    desc: "College buildings, hospital blocks, gardens and hostel rooftops.",
    sky: ["#3b80bf", "#dbeaf4"],
    fog: "#d7e5ef",
    ground: "#737a80",
    accent: 0x2a9d8f,
  },
  park: {
    label: "Garden & Park",
    desc: "Tree canopies, lawns, walkways and heritage garden buildings.",
    sky: ["#347dbb", "#d4eedd"],
    fog: "#d5e8da",
    ground: "#6e7a70",
    accent: 0x2e8b57,
  },
  civic: {
    label: "Civic Landmark",
    desc: "Civic buildings, museums, plazas and ceremonial streets.",
    sky: ["#3d7ec2", "#e3eaf2"],
    fog: "#dbe4ec",
    ground: "#74767d",
    accent: 0xc9a227,
  },
  heritage: {
    label: "Old City Heritage",
    desc: "Temples, old gates, heritage facades and festival bunting.",
    sky: ["#4f82b8", "#f3d9b0"],
    fog: "#ecd9ba",
    ground: "#7a6e62",
    accent: 0xd97706,
  },
  industrial: {
    label: "Industrial Belt",
    desc: "Workshops, warehouses, freight sheds and wide approach roads.",
    sky: ["#5a7fa3", "#dfe5ea"],
    fog: "#d3dbe1",
    ground: "#696e74",
    accent: 0x4b5563,
  },
};

export const PLAYABLE_ENV_TYPES = Object.keys(LOCATION_ENV_TYPES);

export function isEnvironmentSupported(envType) {
  return Object.prototype.hasOwnProperty.call(LOCATION_ENV_TYPES, envType);
}

function L(
  id,
  name,
  lat,
  lng,
  envType,
  landmark = "neighbourhood",
  landmarkLabel = "",
  metro = "",
  zone = "Central",
) {
  return {
    id,
    name,
    lat,
    lng,
    envType,
    landmark,
    landmarkLabel: landmarkLabel || name,
    metro,
    zone,
    playable: true,
    source: "builtin",
  };
}

// The first 38 entries keep their original order so legacy integer `place`
// references (index 0 = Manewada Chowk) stay backwards-compatible.
export const BUILTIN_LOCATIONS = [
  L("manewada-chowk", "Manewada Chowk", 21.1055781, 79.1033374, "metro", "manewada_chowk", "Manewada Chowk Flyover", "Chhatrapati Square", "South"),
  L("manewada", "Manewada", 21.097, 79.106, "residential", "manewada", "Manewada Ring Road", "Chhatrapati Square", "South"),
  L("besa", "Besa", 21.083, 79.093, "residential", "besa", "Besa Square", "", "South"),
  L("beltarodi", "Beltarodi", 21.075, 79.078, "residential", "beltarodi", "Beltarodi Road", "", "South"),
  L("manish-nagar", "Manish Nagar", 21.097, 79.073, "residential", "manish_nagar", "Somalwada Flyover", "", "South-West"),
  L("narendra-nagar", "Narendra Nagar", 21.105, 79.08, "residential", "narendra_nagar", "Ring Road", "", "South-West"),
  L("somalwada", "Somalwada", 21.099, 79.066, "residential", "somalwada", "Wardha Road", "", "South-West"),
  L("pratap-nagar", "Pratap Nagar", 21.117, 79.047, "residential", "pratap_nagar", "Pratap Nagar Square", "", "West"),
  L("trimurti-nagar", "Trimurti Nagar", 21.113, 79.031, "residential", "trimurti_nagar", "NIT Garden", "Lokmanya Nagar", "West"),
  L("dharampeth", "Dharampeth", 21.142, 79.06, "market", "dharampeth", "Dharampeth Market", "Shankar Nagar Square", "West"),
  L("sadar", "Sadar", 21.165, 79.077, "market", "sadar_bazaar", "Sadar Bazaar", "", "North"),
  L("sitabuldi", "Sitabuldi", 21.145, 79.084, "fort", "sitabuldi_fort", "Sitabuldi Fort", "Sitabuldi", "Central"),
  L("mahal", "Mahal", 21.146, 79.105, "heritage", "mahal", "Gandhi Gate", "Mahal", "East"),
  L("itwari", "Itwari", 21.155, 79.112, "market", "itwari", "Sarafa Bazaar", "Itwari", "East"),
  L("nandanvan", "Nandanvan", 21.131, 79.122, "residential", "nandanvan", "Nandanvan Main Road", "", "East"),
  L("ajni", "Ajni", 21.125, 79.082, "railway", "ajni", "Ajni Railway Colony", "Ajni Square", "South-East"),
  L("dhantoli", "Dhantoli", 21.134, 79.081, "campus", "dhantoli", "Yashwant Stadium", "", "Central"),
  L("medical-square", "Medical Square", 21.129, 79.1, "campus", "medical_square", "Government Medical College", "", "Central"),
  L("wardha-road", "Wardha Road", 21.11, 79.069, "metro", "chhatrapati_square", "Chhatrapati Square", "Chhatrapati Square", "South-West"),
  L("mihan", "Mihan", 21.047, 79.034, "industrial", "mihan", "Mihan SEZ", "Khapri", "South"),
  L("futala", "Futala", 21.155, 79.042, "lakefront", "futala_lake", "Futala Lake", "", "West"),
  L("ambazari", "Ambazari", 21.132, 79.04, "lakefront", "ambazari_lake", "Ambazari Garden", "", "West"),
  L("civil-lines", "Civil Lines", 21.151, 79.067, "civic", "zero_mile", "Zero Mile Stone", "Zero Mile", "Central"),
  L("ramdaspeth", "Ramdaspeth", 21.135, 79.069, "market", "ramdaspeth", "Ramdaspeth Market", "", "Central"),
  L("sakkardara", "Sakkardara", 21.124, 79.115, "lakefront", "sakkardara", "Sakkardara Lake & Square", "", "East"),
  L("hudkeshwar", "Hudkeshwar", 21.095, 79.124, "residential", "hudkeshwar", "Hudkeshwar Road", "", "East"),
  L("dighori", "Dighori", 21.106, 79.139, "residential", "dighori", "Dighori Square", "", "East"),
  L("kharbi", "Kharbi", 21.119, 79.146, "residential", "kharbi", "Kharbi Square", "", "East"),
  L("shatabdi-square", "Shatabdi Square", 21.11, 79.11, "residential", "shatabdi_square", "Ring Road", "", "South-East"),
  L("khamla", "Khamla", 21.108, 79.058, "residential", "khamla", "Khamla Square", "", "South-West"),
  L("gokulpeth", "Gokulpeth", 21.14, 79.064, "market", "gokulpeth", "Gokulpeth Market", "Shankar Nagar Square", "West"),
  L("laxmi-nagar", "Laxmi Nagar", 21.126, 79.062, "residential", "laxmi_nagar", "Laxmi Nagar Square", "Lokmanya Nagar", "West"),
  L("bajaj-nagar", "Bajaj Nagar", 21.124, 79.054, "residential", "bajaj_nagar", "Bajaj Nagar Square", "", "West"),
  L("ganeshpeth", "Ganeshpeth", 21.142, 79.099, "market", "ganeshpeth", "Ganeshpeth Bus Stand", "Ambedkar Square", "Central"),
  L("jaripatka", "Jaripatka", 21.179, 79.089, "market", "jaripatka", "Jaripatka Market", "", "North"),
  L("mankapur", "Mankapur", 21.178, 79.068, "park", "mankapur", "Mankapur Sports Complex", "", "North-West"),
  L("koradi", "Koradi", 21.242, 79.097, "heritage", "koradi", "Koradi Temple Road", "", "North"),
  L("hingna", "Hingna", 21.097, 78.995, "industrial", "hingna", "Hingna MIDC", "", "West"),
  // --- Extended Nagpur landmarks, junctions & neighbourhoods ---
  L("bhande-plot", "Bhande Plot", 21.136, 79.093, "market", "bhande_plot", "Bhande Plot Market", "Ajni Square", "Central"),
  L("deekshabhoomi", "Deekshabhoomi", 21.128, 79.05, "stupa", "deekshabhoomi_stupa", "Deekshabhoomi Stupa", "Lokmanya Nagar", "West"),
  L("zero-mile", "Zero Mile", 21.1498, 79.0819, "civic", "zero_mile", "Zero Mile Marker", "Zero Mile", "Central"),
  L("kasturchand-park", "Kasturchand Park", 21.1555, 79.0805, "park", "kasturchand_park", "Kasturchand Park Grounds", "Kasturchand Park", "Central"),
  L("nagpur-railway-station", "Nagpur Railway Station", 21.1525, 79.0885, "railway", "nagpur_station", "Nagpur Junction", "Railway Station", "Central"),
  L("vidhan-bhavan", "Vidhan Bhavan", 21.152, 79.0735, "civic", "vidhan_bhavan", "Vidhan Bhavan", "Zero Mile", "Central"),
  L("raman-science-centre", "Raman Science Centre", 21.146, 79.094, "civic", "raman_science_centre", "Raman Science Centre", "Ambedkar Square", "Central"),
  L("maharajbagh", "Maharajbagh", 21.144, 79.075, "park", "maharajbagh", "Maharajbagh Garden", "Zero Mile", "Central"),
  L("tekdi-ganapati", "Tekdi Ganapati", 21.147, 79.086, "heritage", "tekdi_ganapati", "Tekdi Ganapati Tekdi", "Sitabuldi", "Central"),
  L("chhatrapati-square", "Chhatrapati Square", 21.1115, 79.0695, "metro", "chhatrapati_square", "Chhatrapati Square Metro", "Chhatrapati Square", "South-West"),
  L("ajni-square", "Ajni Square", 21.1265, 79.0805, "metro", "ajni_square", "Ajni Square Metro", "Ajni Square", "South-East"),
  L("ambedkar-square", "Ambedkar Square", 21.143, 79.0975, "metro", "ambedkar_square", "Ambedkar Square Metro", "Ambedkar Square", "Central"),
  L("shankar-nagar-square", "Shankar Nagar Square", 21.1405, 79.0595, "metro", "shankar_nagar_square", "Shankar Nagar Square Metro", "Shankar Nagar Square", "West"),
  L("lokmanya-nagar", "Lokmanya Nagar", 21.1175, 79.0355, "metro", "lokmanya_nagar", "Lokmanya Nagar Metro", "Lokmanya Nagar", "West"),
  L("nagpur-airport", "Nagpur Airport", 21.0922, 79.0472, "airport", "nagpur_airport", "Sonegaon Airport", "Airport", "South-West"),
];

export const LOCATION_ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;

export function isLocationPlayable(loc) {
  return Boolean(
    loc &&
      typeof loc.id === "string" &&
      LOCATION_ID_RE.test(loc.id) &&
      typeof loc.name === "string" &&
      loc.name.trim().length >= 2 &&
      Number.isFinite(loc.lat) &&
      Number.isFinite(loc.lng) &&
      isEnvironmentSupported(loc.envType) &&
      loc.playable !== false,
  );
}

// Validate + normalise a location-management payload. Returns either
// `{ ok: true, location }` or `{ ok: false, reason }`.
export function validateLocationInput(raw, { builtinIds = [] } = {}) {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "Invalid location payload." };
  const name = String(raw.name ?? "").trim().slice(0, 48);
  if (name.length < 2) return { ok: false, reason: "Location name must be at least 2 characters." };
  const envType = String(raw.envType ?? "").trim();
  if (!isEnvironmentSupported(envType)) {
    return { ok: false, reason: `Unsupported environment type "${envType}". Supported: ${PLAYABLE_ENV_TYPES.join(", ")}` };
  }
  let id = String(raw.id ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!id) {
    id = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }
  if (!LOCATION_ID_RE.test(id)) {
    return { ok: false, reason: "Location id must be 2–40 lowercase letters, numbers or hyphens." };
  }
  if (builtinIds.includes(id)) {
    return { ok: false, reason: `"${id}" is a built-in locality and cannot be overwritten.` };
  }
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!Number.isFinite(lat) || lat < 20.5 || lat > 22.0) {
    return { ok: false, reason: "Latitude must be a number between 20.5 and 22.0 (Nagpur region)." };
  }
  if (!Number.isFinite(lng) || lng < 78.5 || lng > 79.7) {
    return { ok: false, reason: "Longitude must be a number between 78.5 and 79.7 (Nagpur region)." };
  }
  const landmarkLabel = String(raw.landmarkLabel ?? name).trim().slice(0, 60) || name;
  const landmark = String(raw.landmark ?? "neighbourhood")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 32) || "neighbourhood";
  const metro = String(raw.metro ?? "").trim().slice(0, 40);
  const zone = String(raw.zone ?? "Nagpur").trim().slice(0, 24) || "Nagpur";
  const seed = Number.isFinite(Number(raw.seed))
    ? Math.abs(Math.floor(Number(raw.seed))) % 100000
    : [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100000, 7);
  return {
    ok: true,
    location: {
      id,
      name,
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
      envType,
      landmark,
      landmarkLabel,
      metro,
      zone,
      seed,
      playable: raw.playable !== false,
      source: "custom",
    },
  };
}

// Merge built-ins with management-saved locations. Custom records are
// re-validated on every read so a broken row can never appear playable.
export function mergeLocationRegistry(customRows = []) {
  const builtinIds = BUILTIN_LOCATIONS.map((l) => l.id);
  const out = BUILTIN_LOCATIONS.filter(isLocationPlayable).map((l, i) => ({
    ...l,
    index: i,
    seed: 414 + i * 1287,
  }));
  const seen = new Set(builtinIds);
  for (const row of customRows) {
    const res = validateLocationInput(row, { builtinIds });
    // Disabled or malformed rows are never exposed as playable locations.
    if (!res.ok || res.location.playable === false || seen.has(res.location.id))
      continue;
    seen.add(res.location.id);
    out.push({
      ...res.location,
      index: out.length,
      seed: res.location.seed ?? 414 + out.length * 1287,
    });
  }
  return out;
}
