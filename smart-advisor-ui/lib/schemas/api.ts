import { z } from "zod";

// Shared schemas
// Any string Date can read ("2026-09-01" or a full ISO time); garbage like
// "abc" used to pass and then crash the database write.
export const dateString = z.string().max(64).refine((s) => !Number.isNaN(Date.parse(s)), { message: "Invalid date" });

// Student Profile
export const studentProfileSchema = z.object({
    previous_gpa: z.number().min(0).max(4).optional().nullable(),
    previous_credits: z.number().min(0).max(200).optional().nullable(),
});

// Study plan generation (see lib/study-plan.ts)
export const cohortSchema = z.object({
    cohort: z.enum(["legacy", "2008"]),
});

// Study Sessions
export const studySessionSchema = z.object({
    course_id: z.number(),
    topic: z.string().min(1),
    duration_minutes: z.number().min(1).max(720), // Max 12 hours
    date: dateString,
});

// Semesters
export const semesterSchema = z.object({
    name: z.string().min(1).max(100),
    type: z.string().min(1).max(30),
    year: z.union([z.string().regex(/^\d{4}$/), z.number().int().min(2000).max(2100)]).optional(),
    start_date: dateString.optional().nullable(),
    end_date: dateString.optional().nullable(),
});

/** Editing a semester: every field optional (the dates dialog sends only the dates). */
export const semesterUpdateSchema = semesterSchema.partial();

// Semester Notes
export const createSemesterNoteSchema = z.object({
    title: z.string().optional(),
    notes: z.string().optional(),
    content: z.record(z.unknown()).optional().nullable(),
});

export const updateSemesterNoteSchema = createSemesterNoteSchema.extend({
    id: z.union([z.number(), z.string()]),
});

// Courses
export const createCourseSchema = z.object({
    semester_id: z.number().int(),
    name: z.string().trim().min(1).max(200),
    code: z.string().trim().min(1).max(50),
    credits: z.number().min(0).max(30),
    instructor_name: z.string().max(200).optional().nullable(),
    location: z.string().max(200).optional().nullable(),
});

export const updateCourseSchema = z.object({
    code: z.string().trim().min(1).max(50).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    credits: z.number().min(0).max(30).optional(),
    status: z.enum(["planned", "in_progress", "completed", "dropped", "failed"]).optional(),
    grade_letter: z.string().max(5).optional().nullable(),
    grade_point: z.number().min(0).max(4).optional().nullable(),
    final_mark: z.number().min(0).max(100).optional().nullable(),
    is_completed: z.boolean().optional(),
    instructor_name: z.string().max(200).optional().nullable(),
    location: z.string().max(200).optional().nullable(),
    // The UI sends a text schedule ("Sun/Tue 10:00-11:30"); the column is Json,
    // so a string, object or list are all valid. (Was record-only: every save failed.)
    class_schedule: z.union([z.string().max(500), z.record(z.unknown()), z.array(z.unknown()).max(50)]).optional().nullable(),
    midterm_date: dateString.optional().nullable(),
    final_date: dateString.optional().nullable(),
});

// Course Notes
export const updateCourseNotesSchema = z.object({
    notes: z.union([z.string(), z.record(z.unknown())]),
});

// Google Preferences
export const googlePreferencesSchema = z.object({
    autoSync: z.boolean(),
});

// Auth Credentials
export const authCredentialsSchema = z.object({
    student_id: z.string().min(5),
    password: z.string().min(6),
    is_claiming: z.union([z.boolean(), z.string()]).optional(),
    redirect: z.boolean().optional(),
});
