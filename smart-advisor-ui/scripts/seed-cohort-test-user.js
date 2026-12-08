#!/usr/bin/env node
/**
 * LOCAL DEV ONLY: creates a test student on the 07-and-earlier Computer Science
 * plan, with some completed courses and no study plan generation chosen yet,
 * so the one-time "Which generation are you?" question and the move to the
 * 2008 plan can be tried by hand.
 *
 *   Student ID: 99000801   Password: cohort-test-801
 *
 * Usage (from smart-advisor-ui, with .env.local loaded):
 *   node scripts/seed-cohort-test-user.js
 * Re-running resets the student to the same starting state.
 */
const { Client } = require("pg");
const bcrypt = require("bcryptjs");

const STUDENT_ID = "99000801";
const PASSWORD = "cohort-test-801";
const MAJOR = "computer_science";
const COMPLETED = [
    { code: "40201100", name: "Programming", grade: "D" },
    { code: "40201390", name: "HNC Training", grade: "M" },
    { code: "40201201", name: "Data Structures & Algorithms", grade: "M" },
    { code: "40201261", name: "Prototyping", grade: "P" },
];

function url() {
    const e = process.env;
    if (!["localhost", "127.0.0.1"].includes(e.POSTGRES_HOST || "localhost")) {
        throw new Error("Refusing to seed a non-local database");
    }
    const user = encodeURIComponent(e.POSTGRES_USER || "postgres");
    const pass = encodeURIComponent(e.POSTGRES_PASSWORD || "admin");
    return `postgresql://${user}:${pass}@${e.POSTGRES_HOST || "localhost"}:${e.POSTGRES_PORT || "5432"}/${e.POSTGRES_DATABASE || "htuai_dev"}`;
}

async function run() {
    const client = new Client({ connectionString: url() });
    await client.connect();
    try {
        const hash = await bcrypt.hash(PASSWORD, 10);
        const { rows } = await client.query(
            `INSERT INTO users (student_id, password_hash, name) VALUES ($1, $2, 'Cohort Test Student')
             ON CONFLICT (student_id) DO UPDATE SET password_hash = EXCLUDED.password_hash RETURNING id`,
            [STUDENT_ID, hash]
        );
        const userId = rows[0].id;
        const now = Math.floor(Date.now() / 1000);
        await client.query(
            `INSERT INTO student_profile (student_id, major, cohort, updated_at, user_id) VALUES ($1, $2, NULL, $3, $4)
             ON CONFLICT (student_id) DO UPDATE SET major = EXCLUDED.major, cohort = NULL`,
            [STUDENT_ID, MAJOR, now, userId]
        );
        await client.query(`DELETE FROM student_progress WHERE user_id = $1`, [userId]);
        await client.query(
            `INSERT INTO student_progress (student_id, major, completed, updated_at, user_id) VALUES ($1, $2, $3, $4, $5)`,
            [STUDENT_ID, MAJOR, JSON.stringify(COMPLETED), now, userId]
        );
        console.log(`Seeded test student ${STUDENT_ID} (user id ${userId}) on the legacy ${MAJOR} plan.`);
    } finally {
        await client.end();
    }
}

run().catch((e) => {
    console.error(e.message);
    process.exit(1);
});
