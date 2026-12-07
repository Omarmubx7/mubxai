#!/usr/bin/env node
/**
 * Builds public/data/curriculum-2008.json from the official 2008 study plans
 * in "study plan for each major/2008/*.md".
 *
 * The .md files are the source of truth: every course, code, credit value,
 * type, level and prerequisite is copied from them. The only transformations:
 *   - "Level" (Generic / Technician / Technical / Bachelor's) is kept as `tier`
 *     and also given a numeric `level` purely for sort order (see TIER_ORDER).
 *   - "A/ B" alternatives in a prerequisite become "A OR B" so the existing
 *     prerequisite parser understands them.
 *   - University electives are shown as the same "University Elective I/II/III"
 *     slots the 07-and-earlier plan uses; the options are kept under
 *     `university_elective_options`.
 *   - Rows with no course number (e.g. "6 Credit Hours from ... other SCI
 *     departments") cannot be ticked, so they are stored under `notes`.
 *
 * It also builds the one-time conversion map from the 07-and-earlier plan
 * (public/data/curriculum.json, which is only read, never written):
 *   - same course code              -> same code
 *   - exactly the same course name  -> the 2008 code
 *   - HNC Training                  -> Apprenticeship 1 + 2 (12 CH)
 *   - HND Training                  -> Apprenticeship 3      (6 CH)
 *
 * The script fails if any section total does not match the plan's summary
 * table. Usage: node scripts/build-curriculum-2008.js
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SRC_DIR = path.join(ROOT, "study plan for each major", "2008");
const LEGACY_PATH = path.join(ROOT, "public", "data", "curriculum.json");
const OUT_PATH = path.join(ROOT, "public", "data", "curriculum-2008.json");

/** Which .md file belongs to which major key used in the app. */
const SOURCES = {
    computer_science: "cs 2008.md",
    cybersecurity: "cyber security 2008.md",
    data_science: "ai 2008.md",
};

/** Sort order only. The label shown to students is the plan's own `tier`. */
const TIER_ORDER = {
    "Generic": 1,
    "Technician": 2,
    "Technician/ Technical": 2,
    "Technical": 3,
    "Bachelor's": 4,
};

const SECTION_TO_CATEGORY = {
    "University/Mandatory": "university_requirements",
    "University/Remedial": "remedial",
    "University/Elective": "university_electives",
    "College/Mandatory": "college_requirements",
    "Apprenticeship/Mandatory": "apprenticeship_requirements",
    "Program/Mandatory": "department_requirements",
    "Program/Elective": "electives",
};

const fail = (msg) => {
    console.error(`✗ ${msg}`);
    process.exit(1);
};

const normName = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const num = (s) => (s === "" || s == null ? null : Number(s));

function parsePlan(file) {
    const lines = fs.readFileSync(path.join(SRC_DIR, file), "utf8").split(/\r?\n/);
    const title = lines.filter((l) => l.startsWith("# ")).map((l) => l.slice(2).trim()).join(" ");
    const summary = {};
    const courses = [];
    const notes = [];
    let section = "";
    let type = "";

    for (const line of lines) {
        const sec = line.match(/\*\*(University|College|Apprenticeship|Program) Requirements\*\*/);
        if (sec) section = sec[1];
        const t = line.match(/Type of Requirement: (\w+)/);
        if (t) type = t[1];

        if (!line.startsWith("|") || line.includes("---")) continue;
        const cells = line.split("|").slice(1, -1).map((c) => c.replace(/\*\*/g, "").trim());

        // Summary table: | Requirement | Mandatory | Elective | Total |
        if (cells.length === 4) {
            if (cells[0] === "Requirement") continue;
            summary[cells[0]] = { mandatory: num(cells[1]), elective: num(cells[2]), total: num(cells[3]) };
            continue;
        }
        if (cells.length !== 8 || cells[0] === "Course #") continue;

        const [code, name, framework, tier, theory, practical, ch, prereq] = cells;
        const category = SECTION_TO_CATEGORY[`${section}/${type}`];
        if (!category) fail(`${file}: unknown section "${section}/${type}" for row "${name}"`);

        if (!code) {
            notes.push({ category, name, ch: num(ch), prereq });
            continue;
        }
        if (!(tier in TIER_ORDER)) fail(`${file}: unknown level "${tier}" for ${code}`);
        if (!["HTU", "HNC", "HND"].includes(framework)) fail(`${file}: unknown type "${framework}" for ${code}`);

        const course = {
            code,
            name,
            ch: num(ch) ?? 0,
            framework,
            level: TIER_ORDER[tier],
            tier,
        };
        if (num(theory) != null) course.theory = num(theory);
        if (num(practical) != null) course.practical = num(practical);
        if (prereq) course.prereq = prereq.replace(/(\d{4,10})\s*\/\s*(\d{4,10})/g, "$1 OR $2");
        courses.push({ category, course });
    }
    return { title, summary, courses, notes };
}

function sum(list) {
    return list.reduce((s, c) => s + c.ch, 0);
}

function buildMajor(key, file, legacy) {
    const { title, summary, courses, notes } = parsePlan(file);
    const major = {
        title,
        source: `study plan for each major/2008/${file}`,
        summary,
        university_requirements: [],
        university_electives: [],
        college_requirements: [],
        apprenticeship_requirements: [],
        department_requirements: [],
        electives: [],
        remedial: [],
        notes,
    };
    const seen = new Set();
    for (const { category, course } of courses) {
        if (seen.has(course.code)) fail(`${file}: duplicate course code ${course.code}`);
        seen.add(course.code);
        major[category].push(course);
    }

    // ── Check every section against the summary table ──
    const expect = (label, actual, expected) => {
        if (actual !== expected) fail(`${file}: ${label} adds up to ${actual}, plan says ${expected}`);
    };
    expect("University mandatory", sum(major.university_requirements), summary.University.mandatory);
    expect("College mandatory", sum(major.college_requirements), summary.College.mandatory);
    expect("Apprenticeship mandatory", sum(major.apprenticeship_requirements), summary.Apprenticeship.mandatory);
    expect("Program mandatory", sum(major.department_requirements), summary.Program.mandatory);

    // Electives are "pick N credit hours from this list". The tracker caps by
    // course count, so every option in a list must carry the same credits.
    const electiveCount = (list, hours, label) => {
        const values = new Set(list.map((c) => c.ch));
        if (values.size !== 1) fail(`${file}: ${label} options have mixed credit hours (${[...values]})`);
        const per = [...values][0];
        if (hours % per !== 0) fail(`${file}: ${label} ${hours} CH is not a whole number of ${per}-CH courses`);
        return hours / per;
    };
    const maxUni = electiveCount(major.university_electives, summary.University.elective, "University elective");
    const maxDept = electiveCount(major.electives, summary.Program.elective, "Program elective");

    const total =
        summary.University.mandatory + summary.University.elective +
        summary.College.mandatory + summary.Apprenticeship.mandatory +
        summary.Program.mandatory + summary.Program.elective;
    expect("Overall total", total, summary.Total.total);

    major.total_credits = summary.Total.total;
    major.max_uni_electives = maxUni;
    major.max_dept_electives = maxDept;

    // Show university electives the same way the 07-and-earlier plan does:
    // as "University Elective I / II / III" slots (taken from curriculum.json),
    // not every option. The plan's full option list is kept for reference.
    major.university_elective_options = major.university_electives;
    major.university_electives = legacyUniElectiveSlots(legacy, maxUni, file);

    major.legacy_conversion = buildConversion(key, file, major, legacy);
    return major;
}

function legacyUniElectiveSlots(legacy, count, file) {
    const slots = legacy.shared.university_electives.filter((c) => /^University Elective\b/i.test(c.name));
    if (slots.length !== count) {
        fail(`${file}: plan needs ${count} university electives, curriculum.json has ${slots.length} "University Elective" slots`);
    }
    return slots.map((c) => ({ ...c, tier: "Generic" }));
}

function buildConversion(key, file, major, legacy) {
    const legacyMajor = legacy.majors[key];
    if (!legacyMajor) fail(`curriculum.json has no "${key}" major`);
    const legacyCourses = [
        ...legacy.shared.university_requirements,
        ...legacy.shared.college_requirements,
        ...legacy.shared.university_electives,
        ...(legacyMajor.university_requirements || []),
        ...(legacyMajor.college_requirements || []),
        ...(legacyMajor.university_electives || []),
        ...legacyMajor.department_requirements,
        ...legacyMajor.electives,
        ...(legacyMajor.work_market_requirements || []),
    ];

    const newCourses = [
        ...major.university_requirements, ...major.university_electives, ...major.college_requirements,
        ...major.apprenticeship_requirements, ...major.department_requirements, ...major.electives,
    ];
    const byCode = new Map(newCourses.map((c) => [c.code, c]));
    const byName = new Map();
    for (const c of newCourses) {
        const n = normName(c.name);
        if (byName.has(n)) fail(`${file}: two courses named "${c.name}"`);
        byName.set(n, c);
    }

    // Apprenticeship 1, 2, 3 by the number at the end of the name.
    const apprenticeships = major.apprenticeship_requirements
        .filter((c) => /^Apprenticeship\b/i.test(c.name))
        .sort((a, b) => Number(a.name.match(/(\d+)\s*$/)[1]) - Number(b.name.match(/(\d+)\s*$/)[1]));
    if (apprenticeships.length !== 3) fail(`${file}: expected 3 apprenticeships, found ${apprenticeships.length}`);

    const map = {};
    for (const old of legacyCourses) {
        const code = String(old.code);
        if (map[code]) continue;
        if (/^HNC Training$/i.test(old.name.trim())) {
            map[code] = [apprenticeships[0].code, apprenticeships[1].code];
        } else if (/^HND Training$/i.test(old.name.trim())) {
            map[code] = [apprenticeships[2].code];
        } else if (byCode.has(code)) {
            map[code] = [code];
        } else if (byName.has(normName(old.name))) {
            map[code] = [byName.get(normName(old.name)).code];
        }
    }
    const trainingKeys = Object.entries(map).filter(([, v]) => v.length && apprenticeships.some((a) => a.code === v[0]));
    if (trainingKeys.length !== 2) fail(`${file}: expected HNC and HND Training in curriculum.json for ${key}`);
    return map;
}

function main() {
    const legacy = JSON.parse(fs.readFileSync(LEGACY_PATH, "utf8"));
    const majors = {};
    for (const [key, file] of Object.entries(SOURCES)) {
        majors[key] = buildMajor(key, file, legacy);
        const m = majors[key];
        const counted = [
            m.university_requirements, m.university_electives, m.college_requirements,
            m.apprenticeship_requirements, m.department_requirements, m.electives,
        ].reduce((n, l) => n + l.length, 0);
        console.log(
            `✓ ${key}: ${m.total_credits} CH, ${counted} courses, ${m.remedial.length} remedial, ` +
            `${Object.keys(m.legacy_conversion).length} old courses carry over`
        );
    }

    const out = {
        _comment: "Generated by scripts/build-curriculum-2008.js from the 2008 study plan .md files. Do not edit by hand.",
        plan: "2008",
        majors,
        // Kept empty so tools that read `shared` work the same as with curriculum.json.
        shared: { university_requirements: [], college_requirements: [], university_electives: [] },
        logic_rules: {
            prerequisites: {
                // 4+ digits so codes such as 7102 (Career Readiness Workshop) are recognised.
                code_regex: "\\b(?:\\d{4,10})\\b",
                separators: { and: ["AND", "&"], or: ["OR"] },
                auto_satisfy_external: true,
            },
        },
    };
    fs.writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + "\n");
    console.log(`Wrote ${path.relative(ROOT, OUT_PATH)}`);
}

main();
