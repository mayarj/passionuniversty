CREATE OR REPLACE FUNCTION private.mfa_satisfied()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(auth.jwt()->>'aal','aal1') = 'aal2'
      OR NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = auth.uid() AND f.status = 'verified');
$$;
REVOKE EXECUTE ON FUNCTION private.mfa_satisfied() FROM public, anon;
GRANT EXECUTE ON FUNCTION private.mfa_satisfied() TO authenticated, service_role;

CREATE POLICY "Require completed MFA for enrollments" ON public.enrollments
  AS RESTRICTIVE FOR SELECT TO authenticated USING ((select private.mfa_satisfied()));
CREATE POLICY "Require completed MFA for survey invitations" ON public.survey_invitations
  AS RESTRICTIVE FOR SELECT TO authenticated USING ((select private.mfa_satisfied()));

CREATE OR REPLACE FUNCTION public.protect_admission_decision_fields()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF current_setting('role', true) = 'service_role' OR auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF private.has_role(auth.uid(), 'staff')
     OR private.has_role(auth.uid(), 'super_admin')
     OR private.is_registry_officer(auth.uid()) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.review_identity_verified  := false;
    NEW.review_documents_verified := false;
    NEW.review_notes := NULL;
    NEW.reviewed_at  := NULL;
    NEW.reviewed_by  := NULL;
    RETURN NEW;
  END IF;

  NEW.student_id      := OLD.student_id;
  NEW.status          := OLD.status;
  NEW.decision        := OLD.decision;
  NEW.decision_date   := OLD.decision_date;
  NEW.decision_reason := OLD.decision_reason;
  NEW.conditions      := OLD.conditions;
  NEW.review_identity_verified  := OLD.review_identity_verified;
  NEW.review_documents_verified := OLD.review_documents_verified;
  NEW.review_notes := OLD.review_notes;
  NEW.reviewed_at  := OLD.reviewed_at;
  NEW.reviewed_by  := OLD.reviewed_by;

  IF NEW.offer_response IS DISTINCT FROM OLD.offer_response THEN
    IF OLD.decision IS NULL OR OLD.offer_response IS NOT NULL OR NEW.offer_response IS NULL THEN
      NEW.offer_response := OLD.offer_response;
      NEW.offer_responded_at := OLD.offer_responded_at;
    ELSE
      NEW.offer_responded_at := now();
    END IF;
  ELSE
    NEW.offer_responded_at := OLD.offer_responded_at;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS protect_admission_review_fields_on_insert ON public.admissions;
CREATE TRIGGER protect_admission_review_fields_on_insert
  BEFORE INSERT ON public.admissions
  FOR EACH ROW EXECUTE FUNCTION public.protect_admission_decision_fields();

ALTER POLICY "Scoped media read" ON storage.objects USING (
  (bucket_id = 'media'::text) AND (
    private.has_role(auth.uid(), 'staff'::app_role) OR private.has_role(auth.uid(), 'super_admin'::app_role)
    OR ((owner = auth.uid()) AND ((storage.foldername(name))[1] IS DISTINCT FROM 'course'))
    OR (((storage.foldername(name))[1] = 'cms'::text) AND (EXISTS (SELECT 1 FROM public.media_assets m
        WHERE ((m.bucket_path = objects.name) OR (m.bucket_path = ('media::'::text || objects.name)))
          AND private.is_published_media_reference(m.id, m.bucket_path))))
    OR (((storage.foldername(name))[1] = 'course'::text) AND (private.uuid_or_null((storage.foldername(name))[2]) IS NOT NULL)
        AND (private.is_instructor_of_course(auth.uid(), private.uuid_or_null((storage.foldername(name))[2]))
          OR private.is_enrolled_in_course(auth.uid(), private.uuid_or_null((storage.foldername(name))[2]))))
  )
);

CREATE OR REPLACE FUNCTION public.allocate_preference_round(_round_id uuid, _actor uuid DEFAULT NULL::uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := COALESCE(_actor, auth.uid());
  r public.preference_rounds;
  sub record; item record; off record;
  taken integer; missing text[]; placed boolean;
  allocated_total integer := 0; rejected_total integer := 0;
BEGIN
  IF actor IS NULL OR NOT private.is_selection_officer(actor) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT pg_try_advisory_xact_lock(hashtext('preference_round:' || _round_id::text)) THEN RAISE EXCEPTION 'round_busy'; END IF;
  SELECT * INTO r FROM public.preference_rounds WHERE id = _round_id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF r.status NOT IN ('closed', 'allocated') THEN RAISE EXCEPTION 'ROUND_NOT_CLOSED: %', r.status; END IF;

  PERFORM set_config('app.preference_allocating', 'on', true);

  FOR sub IN
    SELECT s.* FROM public.preference_submissions s
    WHERE s.round_id = _round_id AND s.status IN ('submitted', 'validated', 'under_review')
    ORDER BY s.submitted_at NULLS LAST, s.created_at
  LOOP
    -- Only finally accepted students may be given seats.
    IF NOT EXISTS (SELECT 1 FROM public.students st WHERE st.id = sub.student_id AND st.admission_status = 'final_accept') THEN
      UPDATE public.preference_items SET outcome = 'rejected', outcome_reason = 'STUDENT_NOT_ADMITTED' WHERE submission_id = sub.id;
      UPDATE public.preference_submissions SET status = 'rejected', decided_at = now(), reviewed_by = actor,
             review_note = COALESCE(review_note, 'STUDENT_NOT_ADMITTED') WHERE id = sub.id;
      rejected_total := rejected_total + 1;
      CONTINUE;
    END IF;

    placed := false;
    FOR item IN SELECT * FROM public.preference_items WHERE submission_id = sub.id ORDER BY rank LOOP
      SELECT o.*, c.code AS course_code INTO off FROM public.course_offerings o
      JOIN public.courses c ON c.id = o.course_id WHERE o.id = item.offering_id FOR UPDATE OF o;
      IF off.id IS NULL THEN
        UPDATE public.preference_items SET outcome = 'rejected', outcome_reason = 'OFFERING_MISSING' WHERE id = item.id; CONTINUE;
      END IF;
      IF placed THEN
        UPDATE public.preference_items SET outcome = 'waitlisted', outcome_reason = 'LOWER_PREFERENCE' WHERE id = item.id; CONTINUE;
      END IF;
      IF off.enrollment_status <> 'open' THEN
        UPDATE public.preference_items SET outcome = 'rejected', outcome_reason = 'SECTION_' || upper(off.enrollment_status::text) WHERE id = item.id; CONTINUE;
      END IF;
      IF EXISTS (SELECT 1 FROM public.enrollments e WHERE e.student_id = sub.student_id AND e.course_id = off.course_id AND e.term_id = off.term_id) THEN
        UPDATE public.preference_items SET outcome = 'allocated', outcome_reason = 'ALREADY_ENROLLED' WHERE id = item.id;
        placed := true; allocated_total := allocated_total + 1; CONTINUE;
      END IF;
      missing := public.unmet_prerequisites(sub.student_id, off.course_id);
      IF array_length(missing, 1) > 0 THEN
        UPDATE public.preference_items SET outcome = 'rejected',
               outcome_reason = 'PREREQUISITES_NOT_MET: ' || array_to_string(missing, ', ') WHERE id = item.id; CONTINUE;
      END IF;
      SELECT count(*) INTO taken FROM public.enrollments e WHERE e.course_id = off.course_id AND e.term_id = off.term_id;
      IF taken >= off.capacity THEN
        UPDATE public.preference_items SET outcome = 'waitlisted', outcome_reason = 'SECTION_FULL' WHERE id = item.id; CONTINUE;
      END IF;
      INSERT INTO public.enrollments (student_id, course_id, term_id) VALUES (sub.student_id, off.course_id, off.term_id);
      UPDATE public.course_offerings SET enrolled_count = taken + 1,
             enrollment_status = CASE WHEN taken + 1 >= capacity THEN 'closed'::public.offering_enrollment_status ELSE enrollment_status END
       WHERE id = off.id;
      UPDATE public.preference_items SET outcome = 'allocated', outcome_reason = NULL WHERE id = item.id;
      placed := true; allocated_total := allocated_total + 1;
    END LOOP;

    IF placed THEN
      UPDATE public.preference_submissions SET status = 'confirmed', decided_at = now(), reviewed_by = actor,
             validation_errors = '[]'::jsonb WHERE id = sub.id;
    ELSE
      rejected_total := rejected_total + 1;
      UPDATE public.preference_submissions SET status = 'rejected', decided_at = now(), reviewed_by = actor,
             review_note = COALESCE(review_note, 'NO_ELIGIBLE_PREFERENCE') WHERE id = sub.id;
    END IF;
  END LOOP;

  UPDATE public.preference_rounds SET status = 'allocated', allocated_at = now() WHERE id = _round_id;
  PERFORM set_config('app.preference_allocating', 'off', true);
  INSERT INTO public.audit_log (actor_id, action, entity, entity_id, metadata)
  VALUES (actor, 'preference_round.allocated', 'preference_rounds', _round_id,
          jsonb_build_object('confirmed', allocated_total, 'rejected', rejected_total));
  RETURN jsonb_build_object('ok', true, 'confirmed', allocated_total, 'rejected', rejected_total);
END;
$function$;