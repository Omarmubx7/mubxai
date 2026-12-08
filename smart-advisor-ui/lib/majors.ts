/**
 * Major metadata. Safe for client and server (no React, no server imports).
 *
 * MAJOR_LIST is the bundled DEFAULT. The live list is admin-editable (content
 * item "majors"): servers read it with getMajors() (lib/content-server.ts),
 * client components with useMajors() (components/SiteDataProvider.tsx).
 */

/** A major's stable id, e.g. "computer_science". Saved progress is filed under it, so it never changes. */
export type MajorKey = string;

export interface Major {
  key: MajorKey;
  label: string;
  description: string;
  icon: string;
  color: string;
  school: string;
  /** Hidden majors aren't offered to new students; existing students keep working. */
  hidden?: boolean;
}

/** Schools a major can belong to. */
export const SCHOOLS = ["Computing", "Engineering"] as const;

/**
 * Card colours a major can use. The full class names must be written out here
 * so the CSS build includes them; any other value is not allowed.
 */
export const MAJOR_COLORS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "from-blue-500 to-purple-600", label: "Blue → purple" },
  { value: "from-emerald-500 to-teal-600", label: "Green → teal" },
  { value: "from-orange-500 to-red-600", label: "Orange → red" },
  { value: "from-pink-500 to-rose-600", label: "Pink → rose" },
  { value: "from-yellow-400 to-amber-500", label: "Yellow → amber" },
  { value: "from-lime-500 to-emerald-600", label: "Lime → green" },
  { value: "from-slate-400 to-gray-500", label: "Slate → gray" },
  { value: "from-blue-500 to-indigo-600", label: "Blue → indigo" },
  { value: "from-cyan-500 to-blue-600", label: "Cyan → blue" },
  { value: "from-violet-500 to-fuchsia-600", label: "Violet → fuchsia" },
  { value: "from-red-500 to-orange-500", label: "Red → orange" },
  { value: "from-teal-500 to-cyan-600", label: "Teal → cyan" },
];

export const MAJOR_KEY_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;

export const MAJOR_LIST: Major[] = [
  {
    key: "data_science",
    label: "Data Science & AI",
    description: "Machine Learning, Analytics, and Artificial Intelligence",
    icon: "🧠",
    color: "from-blue-500 to-purple-600",
    school: "Computing",
  },
  {
    key: "computer_science",
    label: "Computer Science",
    description: "Software Engineering, Algorithms, and Systems",
    icon: "💻",
    color: "from-emerald-500 to-teal-600",
    school: "Computing",
  },
  {
    key: "cybersecurity",
    label: "Cybersecurity",
    description: "Network Security, Ethical Hacking, and Cryptography",
    icon: "🔐",
    color: "from-orange-500 to-red-600",
    school: "Computing",
  },
  {
    key: "game_design",
    label: "Game Design",
    description: "Game Mechanics, Graphics, and Interactive Design",
    icon: "🎮",
    color: "from-pink-500 to-rose-600",
    school: "Computing",
  },
  {
    key: "electrical_engineering",
    label: "Electrical Engineering",
    description: "Power Systems, Electronics, and Control Systems",
    icon: "⚡",
    color: "from-yellow-400 to-amber-500",
    school: "Engineering",
  },
  {
    key: "energy_engineering",
    label: "Energy Engineering",
    description: "Renewable Energy, Power Generation, and Sustainability",
    icon: "🔋",
    color: "from-lime-500 to-emerald-600",
    school: "Engineering",
  },
  {
    key: "industrial_engineering",
    label: "Industrial Engineering",
    description: "Optimization, Logistics, and Manufacturing Systems",
    icon: "🏭",
    color: "from-slate-400 to-gray-500",
    school: "Engineering",
  },
  {
    key: "mechanical_engineering",
    label: "Mechanical Engineering",
    description: "Thermodynamics, Robotics, and Machine Design",
    icon: "⚙️",
    color: "from-blue-500 to-indigo-600",
    school: "Engineering",
  },
];

/** URL slug for a major key: `computer_science` -> `computer-science`. */
export function majorSlug(key: MajorKey): string {
  return key.replaceAll("_", "-");
}

/** Reverse of `majorSlug`; returns null for unknown slugs. */
export function majorFromSlug(slug: string, list: readonly Major[] = MAJOR_LIST): Major | null {
  const normalized = slug.replaceAll("-", "_");
  return list.find((major) => major.key === normalized) ?? null;
}

/** Majors offered to students (not hidden). */
export function visibleMajors(list: readonly Major[]): Major[] {
  return list.filter((m) => !m.hidden);
}

/** Display name of a major key (falls back to the key itself). */
export function majorLabel(key: string, list: readonly Major[] = MAJOR_LIST): string {
  return list.find((m) => m.key === key)?.label ?? key;
}

export const MAJOR_KEYS = MAJOR_LIST.map((major) => major.key);
