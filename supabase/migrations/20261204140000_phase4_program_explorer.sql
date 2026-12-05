-- Phase 4: University Admission & Program Explorer (PIU-aligned MVP)
-- Reuses existing public.programs, public.academic_terms, public.admissions, and public.audit_log.

CREATE TABLE IF NOT EXISTS public.certificate_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  grading_scale text NOT NULL DEFAULT 'percentage_100',
  is_foreign boolean NOT NULL DEFAULT false,
  requires_equivalency boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admission_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id uuid REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  opens_at timestamptz,
  closes_at timestamptz,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admission_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid REFERENCES public.admission_cycles(id) ON DELETE CASCADE,
  program_slug text NOT NULL,
  program_id uuid REFERENCES public.programs(id) ON DELETE SET NULL,
  campus text NOT NULL DEFAULT 'main',
  study_mode text NOT NULL DEFAULT 'on_campus' CHECK (study_mode IN ('on_campus', 'online', 'blended')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'published', 'archived')),
  min_gpa numeric(5,2) NOT NULL DEFAULT 50 CHECK (min_gpa >= 0 AND min_gpa <= 100),
  accepted_certificates jsonb NOT NULL DEFAULT '[]'::jsonb,
  accepted_branches jsonb NOT NULL DEFAULT '[]'::jsonb,
  conditions jsonb NOT NULL DEFAULT '{}'::jsonb,
  requires_exam boolean NOT NULL DEFAULT false,
  exam_info jsonb,
  credit_hours integer NOT NULL DEFAULT 132 CHECK (credit_hours > 0),
  fee_per_credit numeric(10,2) NOT NULL DEFAULT 0 CHECK (fee_per_credit >= 0),
  registration_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (registration_fee >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'SYP')),
  seat_capacity integer CHECK (seat_capacity IS NULL OR seat_capacity >= 0),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cycle_id, program_slug, campus, study_mode, version)
);

-- Permanently bind submitted admissions to the exact rule version active at submission.
ALTER TABLE public.admissions
  ADD COLUMN IF NOT EXISTS rule_version_id uuid REFERENCES public.admission_rules(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_admission_rules_published
  ON public.admission_rules (status, campus, study_mode)
  WHERE status = 'published';

ALTER TABLE public.certificate_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admission_rules ENABLE ROW LEVEL SECURITY;

-- Public (anon + authenticated) read-only access to active/open/published explorer catalog.
DROP POLICY IF EXISTS "certificate_types_public_read" ON public.certificate_types;
CREATE POLICY "certificate_types_public_read"
  ON public.certificate_types FOR SELECT
  TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "admission_cycles_public_read" ON public.admission_cycles;
CREATE POLICY "admission_cycles_public_read"
  ON public.admission_cycles FOR SELECT
  TO anon, authenticated
  USING (status = 'open');

DROP POLICY IF EXISTS "admission_rules_public_read" ON public.admission_rules;
CREATE POLICY "admission_rules_public_read"
  ON public.admission_rules FOR SELECT
  TO anon, authenticated
  USING (status = 'published');

-- Staff management policies (registrar, admin, super_admin).
DROP POLICY IF EXISTS "certificate_types_staff_manage" ON public.certificate_types;
CREATE POLICY "certificate_types_staff_manage"
  ON public.certificate_types FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin', 'registrar')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin', 'registrar')
    )
  );

DROP POLICY IF EXISTS "admission_cycles_staff_manage" ON public.admission_cycles;
CREATE POLICY "admission_cycles_staff_manage"
  ON public.admission_cycles FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin', 'registrar')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin', 'registrar')
    )
  );

DROP POLICY IF EXISTS "admission_rules_staff_manage" ON public.admission_rules;
CREATE POLICY "admission_rules_staff_manage"
  ON public.admission_rules FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin', 'registrar')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('super_admin', 'admin', 'registrar')
    )
  );

-- Explicit table privilege grants (required by public schema RLS contract).
GRANT SELECT ON TABLE public.certificate_types TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.certificate_types TO authenticated;

GRANT SELECT ON TABLE public.admission_cycles TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.admission_cycles TO authenticated;

GRANT SELECT ON TABLE public.admission_rules TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.admission_rules TO authenticated;
