-- Phase 1 audit remediation:
-- 1. Atomic scholarship award decision + waiver line write/reversal (B2-1, Q2-1)
-- 2. Partial unique index preventing concurrent live payment checkouts per invoice (Q3-04)

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_attempts_one_pending_per_invoice
  ON public.payment_attempts (invoice_id)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.decide_scholarship_award(
  _award_id uuid,
  _decision text,
  _actor_id uuid,
  _amount numeric DEFAULT NULL,
  _reason text DEFAULT NULL,
  _overlap_reason text DEFAULT NULL
)
RETURNS public.scholarship_awards
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_award public.scholarship_awards;
  v_programme_name text;
  v_invoice_id uuid;
  v_line_id uuid;
  v_orig_line record;
  v_amount numeric;
  v_new_status text;
BEGIN
  -- Lock the award row so concurrent decisions serialize cleanly.
  SELECT * INTO v_award
  FROM public.scholarship_awards
  WHERE id = _award_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'award_not_found';
  END IF;

  -- Enforce explicit state-machine transitions.
  IF _decision IN ('approve', 'reject') AND v_award.status <> 'proposed' THEN
    RAISE EXCEPTION 'invalid_award_transition:%->%', v_award.status, _decision;
  ELSIF _decision IN ('revoke', 'end') AND v_award.status <> 'active' THEN
    RAISE EXCEPTION 'invalid_award_transition:%->%', v_award.status, _decision;
  ELSIF _decision NOT IN ('approve', 'reject', 'revoke', 'end') THEN
    RAISE EXCEPTION 'invalid_decision';
  END IF;

  SELECT COALESCE(NULLIF(name_en, ''), NULLIF(name_ar, ''), 'Scholarship')
    INTO v_programme_name
  FROM public.scholarship_programmes
  WHERE id = v_award.programme_id;
  v_programme_name := COALESCE(v_programme_name, 'Scholarship');

  v_line_id := v_award.invoice_line_id;
  v_amount := v_award.final_amount;

  IF _decision = 'approve' THEN
    v_amount := COALESCE(_amount, v_award.final_amount, v_award.proposed_amount, 0);
    IF v_amount < 0 THEN
      RAISE EXCEPTION 'invalid_amount';
    END IF;
    v_new_status := 'active';

    IF v_line_id IS NULL AND v_amount > 0 THEN
      SELECT id INTO v_invoice_id
      FROM public.invoices
      WHERE student_id = v_award.student_id
        AND term_id = v_award.term_id
        AND status <> 'cancelled'
      ORDER BY created_at DESC
      LIMIT 1;

      IF v_invoice_id IS NULL THEN
        RAISE EXCEPTION 'no_invoice_for_term';
      END IF;

      INSERT INTO public.invoice_lines (invoice_id, description, quantity, unit_amount)
      VALUES (v_invoice_id, 'Scholarship waiver — ' || v_programme_name, 1, -ABS(v_amount))
      RETURNING id INTO v_line_id;
    END IF;

  ELSIF _decision = 'reject' THEN
    IF _reason IS NULL OR btrim(_reason) = '' THEN
      RAISE EXCEPTION 'reason_required';
    END IF;
    v_new_status := 'rejected';

  ELSIF _decision = 'revoke' THEN
    IF _reason IS NULL OR btrim(_reason) = '' THEN
      RAISE EXCEPTION 'reason_required';
    END IF;
    v_new_status := 'revoked';

    IF v_award.invoice_line_id IS NOT NULL THEN
      SELECT invoice_id, unit_amount, quantity
        INTO v_orig_line
      FROM public.invoice_lines
      WHERE id = v_award.invoice_line_id;

      IF FOUND THEN
        INSERT INTO public.invoice_lines (invoice_id, description, quantity, unit_amount)
        VALUES (
          v_orig_line.invoice_id,
          'Scholarship waiver reversed — ' || v_programme_name,
          1,
          ABS(COALESCE(v_orig_line.unit_amount, 0) * COALESCE(v_orig_line.quantity, 1))
        );
      END IF;
      v_line_id := NULL;
    END IF;

  ELSE
    v_new_status := 'ended';
  END IF;

  UPDATE public.scholarship_awards
  SET
    status = v_new_status,
    final_amount = v_amount,
    invoice_line_id = v_line_id,
    decided_by = _actor_id,
    decided_at = now(),
    decision_reason = COALESCE(_reason, decision_reason),
    overlap_reason = COALESCE(_overlap_reason, overlap_reason)
  WHERE id = _award_id
  RETURNING * INTO v_award;

  RETURN v_award;
END;
$$;

REVOKE ALL ON FUNCTION public.decide_scholarship_award(uuid, text, uuid, numeric, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decide_scholarship_award(uuid, text, uuid, numeric, text, text) TO service_role;
