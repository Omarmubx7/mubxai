-- Study plan generation for each student.
-- NULL = not asked yet, 'legacy' = 07 and earlier, '2008' = 08 and later.
ALTER TABLE "student_profile" ADD COLUMN "cohort" TEXT;
