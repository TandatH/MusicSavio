-- Group mid-course joining & First-Package Renewal tracking columns on enrollments
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS package_no INTEGER NOT NULL DEFAULT 1;
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS joined_existing_group INTEGER NOT NULL DEFAULT 0;
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS group_ref_start_date TEXT DEFAULT '';
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS renewal_status TEXT DEFAULT '';
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS renewal_notified_at TEXT DEFAULT '';
ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS renewal_note TEXT DEFAULT '';

-- Backfill package_no chronologically per student for existing enrollments
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY student_id ORDER BY id ASC) AS seq
  FROM enrollments
)
UPDATE enrollments e
SET package_no = r.seq
FROM ranked r
WHERE e.id = r.id;
