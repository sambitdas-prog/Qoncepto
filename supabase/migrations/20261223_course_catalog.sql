-- =============================================================================
-- Qoncepto Migration: Explore Courses Catalog (`public.course_catalog`)
-- =============================================================================
-- Stores semester-wise and year-wise purchasable course bundles for the
-- Explore Courses catalog. Maps directly to `public.user_entitlements` via
-- `plan_code`, `semester_number`, and `semester_numbers`.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.course_catalog (
  id                 uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id      uuid        NOT NULL REFERENCES public.universities(id) ON DELETE CASCADE,
  course_id          uuid        NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  department_id      uuid        REFERENCES public.departments(id) ON DELETE CASCADE,
  plan_code          text        NOT NULL,
  plan_type          text        NOT NULL CHECK (plan_type IN ('semester', 'year')),
  title              text        NOT NULL,
  subtitle           text,
  description        text,
  academic_year      smallint    NOT NULL CHECK (academic_year BETWEEN 1 AND 4),
  semester_number    smallint    CHECK (semester_number IS NULL OR (semester_number BETWEEN 1 AND 8)),
  semester_numbers   smallint[]  NOT NULL CHECK (cardinality(semester_numbers) >= 1),
  price_inr          integer     CHECK (price_inr IS NULL OR price_inr >= 0),
  original_price_inr integer     CHECK (original_price_inr IS NULL OR original_price_inr >= 0),
  validity_months    smallint    NOT NULL DEFAULT 6 CHECK (validity_months BETWEEN 1 AND 48),
  thumbnail_url      text,
  features           text[]      NOT NULL DEFAULT '{}'::text[],
  badge_text         text,
  is_active          boolean     NOT NULL DEFAULT true,
  sort_order         integer     NOT NULL DEFAULT 0,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_catalog_semester_consistency CHECK (
    (plan_type = 'semester' AND semester_number IS NOT NULL AND cardinality(semester_numbers) = 1)
    OR (plan_type = 'year' AND semester_number IS NULL AND cardinality(semester_numbers) = 2)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_course_catalog_plan_scope
  ON public.course_catalog (
    university_id,
    course_id,
    COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid),
    plan_code
  );

CREATE INDEX IF NOT EXISTS idx_course_catalog_active_scope
  ON public.course_catalog (university_id, course_id, sort_order)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_course_catalog_department
  ON public.course_catalog (department_id)
  WHERE department_id IS NOT NULL;

ALTER TABLE public.course_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.course_catalog FROM PUBLIC;
REVOKE ALL ON TABLE public.course_catalog FROM anon;
REVOKE ALL ON TABLE public.course_catalog FROM authenticated;
GRANT SELECT ON TABLE public.course_catalog TO authenticated;

DROP POLICY IF EXISTS course_catalog_select_active ON public.course_catalog;
CREATE POLICY course_catalog_select_active
  ON public.course_catalog
  FOR SELECT
  TO authenticated
  USING (is_active = true);

-- Seed default MAKAUT B.Tech semester & year bundles (idempotent)
WITH scope AS (
  SELECT u.id AS university_id, c.id AS course_id
  FROM public.universities u
  CROSS JOIN public.courses c
  WHERE u.is_active = true AND c.is_active = true
  LIMIT 1
),
seed_rows (
  plan_code,
  plan_type,
  title,
  subtitle,
  description,
  academic_year,
  semester_number,
  semester_numbers,
  price_inr,
  original_price_inr,
  validity_months,
  features,
  badge_text,
  sort_order
) AS (
  VALUES
    (
      'btech-sem-1', 'semester', '1st Semester Course',
      'Complete Sem 1 Video Lectures, PPTs & Short Notes',
      'Full syllabus-mapped 1st Semester batch covering every core engineering subject with professor video lectures, teacher PPT decks, exam-eve short notes, and live upload alerts.',
      1, 1, ARRAY[1]::smallint[], 599, 799, 6,
      ARRAY['Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes', 'Live Batch Upload Alerts']::text[],
      NULL, 10
    ),
    (
      'btech-year-1', 'year', '1st Year Course',
      'Combined Sem 1 + Sem 2 All-Access Foundation Pass',
      'Save ₹199 with the complete 1st Year combo covering all Semester 1 and Semester 2 subjects, professor lectures, faculty PPTs, and rapid revision short notes for 12 months.',
      1, NULL, ARRAY[1, 2]::smallint[], 999, 1199, 12,
      ARRAY['Both Sem 1 & Sem 2 Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes', '12-Month Full-Year Validity']::text[],
      'Save ₹199', 15
    ),
    (
      'btech-sem-2', 'semester', '2nd Semester Course',
      'Complete Sem 2 Video Lectures, PPTs & Short Notes',
      'Full syllabus-mapped 2nd Semester batch with professor-led lectures, teacher PPT decks, exam-eve short notes, and live batch updates.',
      1, 2, ARRAY[2]::smallint[], 599, 799, 6,
      ARRAY['Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes', 'Live Batch Upload Alerts']::text[],
      NULL, 20
    ),
    (
      'btech-sem-3', 'semester', '3rd Semester Course',
      'Department-Aligned Sem 3 Lectures, PPTs & Short Notes',
      'Department-specific 3rd Semester curriculum with structured video lectures, teacher PPT decks, and concise exam-eve short notes.',
      2, 3, ARRAY[3]::smallint[], NULL, NULL, 6,
      ARRAY['Department Core Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      NULL, 30
    ),
    (
      'btech-year-2', 'year', '2nd Year Course',
      'Combined Sem 3 + Sem 4 Department All-Access Pass',
      'Full 2nd Year bundle covering both Semester 3 and Semester 4 department subjects with complete video lectures, PPTs, and short notes.',
      2, NULL, ARRAY[3, 4]::smallint[], NULL, NULL, 12,
      ARRAY['Both Sem 3 & Sem 4 Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      'Best Value', 35
    ),
    (
      'btech-sem-4', 'semester', '4th Semester Course',
      'Department-Aligned Sem 4 Lectures, PPTs & Short Notes',
      'Department-specific 4th Semester curriculum with structured video lectures, teacher PPT decks, and concise exam-eve short notes.',
      2, 4, ARRAY[4]::smallint[], NULL, NULL, 6,
      ARRAY['Department Core Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      NULL, 40
    ),
    (
      'btech-sem-5', 'semester', '5th Semester Course',
      'Department-Aligned Sem 5 Lectures, PPTs & Short Notes',
      'Department-specific 5th Semester curriculum with structured video lectures, teacher PPT decks, and concise exam-eve short notes.',
      3, 5, ARRAY[5]::smallint[], NULL, NULL, 6,
      ARRAY['Department Core Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      NULL, 50
    ),
    (
      'btech-year-3', 'year', '3rd Year Course',
      'Combined Sem 5 + Sem 6 Department All-Access Pass',
      'Full 3rd Year bundle covering both Semester 5 and Semester 6 department subjects with complete video lectures, PPTs, and short notes.',
      3, NULL, ARRAY[5, 6]::smallint[], NULL, NULL, 12,
      ARRAY['Both Sem 5 & Sem 6 Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      'Best Value', 55
    ),
    (
      'btech-sem-6', 'semester', '6th Semester Course',
      'Department-Aligned Sem 6 Lectures, PPTs & Short Notes',
      'Department-specific 6th Semester curriculum with structured video lectures, teacher PPT decks, and concise exam-eve short notes.',
      3, 6, ARRAY[6]::smallint[], NULL, NULL, 6,
      ARRAY['Department Core Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      NULL, 60
    ),
    (
      'btech-sem-7', 'semester', '7th Semester Course',
      'Department-Aligned Sem 7 Lectures, PPTs & Short Notes',
      'Department-specific 7th Semester curriculum with structured video lectures, teacher PPT decks, and concise exam-eve short notes.',
      4, 7, ARRAY[7]::smallint[], NULL, NULL, 6,
      ARRAY['Department Core Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      NULL, 70
    ),
    (
      'btech-year-4', 'year', '4th Year Course',
      'Combined Sem 7 + Sem 8 Department All-Access Pass',
      'Full 4th Year bundle covering both Semester 7 and Semester 8 department subjects with complete video lectures, PPTs, and short notes.',
      4, NULL, ARRAY[7, 8]::smallint[], NULL, NULL, 12,
      ARRAY['Both Sem 7 & Sem 8 Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      'Best Value', 75
    ),
    (
      'btech-sem-8', 'semester', '8th Semester Course',
      'Department-Aligned Sem 8 Lectures, PPTs & Short Notes',
      'Department-specific 8th Semester curriculum with structured video lectures, teacher PPT decks, and concise exam-eve short notes.',
      4, 8, ARRAY[8]::smallint[], NULL, NULL, 6,
      ARRAY['Department Core Subjects', 'Professor Video Lectures', 'Teacher PPT Slide Decks', 'Exam-Eve Short Notes']::text[],
      NULL, 80
    )
)
INSERT INTO public.course_catalog (
  university_id,
  course_id,
  department_id,
  plan_code,
  plan_type,
  title,
  subtitle,
  description,
  academic_year,
  semester_number,
  semester_numbers,
  price_inr,
  original_price_inr,
  validity_months,
  features,
  badge_text,
  sort_order
)
SELECT
  s.university_id,
  s.course_id,
  NULL,
  r.plan_code,
  r.plan_type,
  r.title,
  r.subtitle,
  r.description,
  r.academic_year,
  r.semester_number,
  r.semester_numbers,
  r.price_inr,
  r.original_price_inr,
  r.validity_months,
  r.features,
  r.badge_text,
  r.sort_order
FROM scope s
CROSS JOIN seed_rows r
ON CONFLICT DO NOTHING;

COMMIT;
