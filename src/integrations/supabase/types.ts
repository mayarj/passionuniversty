export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      academic_terms: {
        Row: {
          created_at: string
          end_date: string
          id: string
          is_active: boolean
          name_ar: string
          name_en: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          is_active?: boolean
          name_ar: string
          name_en: string
          start_date: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          is_active?: boolean
          name_ar?: string
          name_en?: string
          start_date?: string
        }
        Relationships: []
      }
      admissions: {
        Row: {
          applicant_email: string | null
          applicant_full_name: string | null
          applicant_national_id_enc: string | null
          applicant_national_id_hash: string | null
          applicant_national_id_keyver: number
          applicant_national_id_last4: string | null
          applicant_phone: string | null
          application_no: number
          conditions: string | null
          created_at: string
          created_by: string | null
          date_of_birth: string | null
          decision: Database["public"]["Enums"]["admission_decision"] | null
          decision_date: string | null
          decision_reason: string | null
          doc_certificate_path: string | null
          doc_identity_path: string | null
          doc_photo_path: string | null
          doc_portfolio_path: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          emergency_contact_relation: string | null
          father_name_ar: string | null
          father_name_en: string | null
          first_name_ar: string | null
          first_name_en: string | null
          gender: string | null
          guardian_consent_at: string | null
          guardian_full_name: string | null
          guardian_phone: string | null
          guardian_relation: string | null
          high_school_gpa: number | null
          id: string
          last_name_ar: string | null
          last_name_en: string | null
          mother_name_ar: string | null
          mother_name_en: string | null
          nationality: string | null
          nomination_summary: string | null
          notes: string | null
          offer_responded_at: string | null
          offer_response: Database["public"]["Enums"]["offer_response"] | null
          passport_no: string | null
          physical_address: string | null
          previous_institution: string | null
          prior_certificate_average: number | null
          prior_certificate_college: string | null
          prior_certificate_date: string | null
          prior_certificate_issuer: string | null
          prior_certificate_level: string | null
          prior_certificate_specialization: string | null
          program_id: string | null
          provisioned_at: string | null
          provisioned_student_id: string | null
          provisioned_user_id: string | null
          review_documents_verified: boolean
          review_identity_verified: boolean
          review_notes: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source: string
          status: Database["public"]["Enums"]["admission_status"]
          student_id: string | null
          submitted_at: string | null
          target_degree_level: string | null
          target_faculty_id: string | null
          target_specialization_other: string | null
          term_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applicant_email?: string | null
          applicant_full_name?: string | null
          applicant_national_id_enc?: string | null
          applicant_national_id_hash?: string | null
          applicant_national_id_keyver?: number
          applicant_national_id_last4?: string | null
          applicant_phone?: string | null
          application_no?: number
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          date_of_birth?: string | null
          decision?: Database["public"]["Enums"]["admission_decision"] | null
          decision_date?: string | null
          decision_reason?: string | null
          doc_certificate_path?: string | null
          doc_identity_path?: string | null
          doc_photo_path?: string | null
          doc_portfolio_path?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          father_name_ar?: string | null
          father_name_en?: string | null
          first_name_ar?: string | null
          first_name_en?: string | null
          gender?: string | null
          guardian_consent_at?: string | null
          guardian_full_name?: string | null
          guardian_phone?: string | null
          guardian_relation?: string | null
          high_school_gpa?: number | null
          id?: string
          last_name_ar?: string | null
          last_name_en?: string | null
          mother_name_ar?: string | null
          mother_name_en?: string | null
          nationality?: string | null
          nomination_summary?: string | null
          notes?: string | null
          offer_responded_at?: string | null
          offer_response?: Database["public"]["Enums"]["offer_response"] | null
          passport_no?: string | null
          physical_address?: string | null
          previous_institution?: string | null
          prior_certificate_average?: number | null
          prior_certificate_college?: string | null
          prior_certificate_date?: string | null
          prior_certificate_issuer?: string | null
          prior_certificate_level?: string | null
          prior_certificate_specialization?: string | null
          program_id?: string | null
          provisioned_at?: string | null
          provisioned_student_id?: string | null
          provisioned_user_id?: string | null
          review_documents_verified?: boolean
          review_identity_verified?: boolean
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: Database["public"]["Enums"]["admission_status"]
          student_id?: string | null
          submitted_at?: string | null
          target_degree_level?: string | null
          target_faculty_id?: string | null
          target_specialization_other?: string | null
          term_id?: string | null
          updated_at?: string
        }
        Update: {
          applicant_email?: string | null
          applicant_full_name?: string | null
          applicant_national_id_enc?: string | null
          applicant_national_id_hash?: string | null
          applicant_national_id_keyver?: number
          applicant_national_id_last4?: string | null
          applicant_phone?: string | null
          application_no?: number
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          date_of_birth?: string | null
          decision?: Database["public"]["Enums"]["admission_decision"] | null
          decision_date?: string | null
          decision_reason?: string | null
          doc_certificate_path?: string | null
          doc_identity_path?: string | null
          doc_photo_path?: string | null
          doc_portfolio_path?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          emergency_contact_relation?: string | null
          father_name_ar?: string | null
          father_name_en?: string | null
          first_name_ar?: string | null
          first_name_en?: string | null
          gender?: string | null
          guardian_consent_at?: string | null
          guardian_full_name?: string | null
          guardian_phone?: string | null
          guardian_relation?: string | null
          high_school_gpa?: number | null
          id?: string
          last_name_ar?: string | null
          last_name_en?: string | null
          mother_name_ar?: string | null
          mother_name_en?: string | null
          nationality?: string | null
          nomination_summary?: string | null
          notes?: string | null
          offer_responded_at?: string | null
          offer_response?: Database["public"]["Enums"]["offer_response"] | null
          passport_no?: string | null
          physical_address?: string | null
          previous_institution?: string | null
          prior_certificate_average?: number | null
          prior_certificate_college?: string | null
          prior_certificate_date?: string | null
          prior_certificate_issuer?: string | null
          prior_certificate_level?: string | null
          prior_certificate_specialization?: string | null
          program_id?: string | null
          provisioned_at?: string | null
          provisioned_student_id?: string | null
          provisioned_user_id?: string | null
          review_documents_verified?: boolean
          review_identity_verified?: boolean
          review_notes?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: Database["public"]["Enums"]["admission_status"]
          student_id?: string | null
          submitted_at?: string | null
          target_degree_level?: string | null
          target_faculty_id?: string | null
          target_specialization_other?: string | null
          term_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admissions_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admissions_provisioned_student_id_fkey"
            columns: ["provisioned_student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "admissions_provisioned_student_id_fkey"
            columns: ["provisioned_student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "admissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admissions_target_faculty_id_fkey"
            columns: ["target_faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admissions_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          locale: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          locale?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          locale?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
          sources: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
          sources?: NonNullable<Json>
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
          sources?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage: {
        Row: {
          created_at: string
          id: string
          prompt_chars: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          prompt_chars?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          prompt_chars?: number
          user_id?: string
        }
        Relationships: []
      }
      alert_state: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          alert_key: string
          escalated_at: string | null
          hits: number
          last_fired_at: string | null
          last_value: number | null
          updated_at: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_key: string
          escalated_at?: string | null
          hits?: number
          last_fired_at?: string | null
          last_value?: number | null
          updated_at?: string
          window_started_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_key?: string
          escalated_at?: string | null
          hits?: number
          last_fired_at?: string | null
          last_value?: number | null
          updated_at?: string
          window_started_at?: string
        }
        Relationships: []
      }
      alumni: {
        Row: {
          city: string | null
          consent_updated_at: string | null
          contact_consent: boolean
          contact_email: string | null
          contact_phone: string | null
          country: string | null
          created_at: string
          graduation_year: number
          id: string
          linkedin_url: string | null
          notes: string | null
          program_id: string | null
          student_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          consent_updated_at?: string | null
          contact_consent?: boolean
          contact_email?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string
          graduation_year: number
          id?: string
          linkedin_url?: string | null
          notes?: string | null
          program_id?: string | null
          student_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          city?: string | null
          consent_updated_at?: string | null
          contact_consent?: boolean
          contact_email?: string | null
          contact_phone?: string | null
          country?: string | null
          created_at?: string
          graduation_year?: number
          id?: string
          linkedin_url?: string | null
          notes?: string | null
          program_id?: string | null
          student_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "alumni_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "alumni_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "alumni_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      alumni_employment: {
        Row: {
          alumni_id: string
          country: string | null
          created_at: string
          employer: string
          ended_on: string | null
          id: string
          job_title: string
          related_to_study: boolean
          sector: string | null
          started_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumni_id: string
          country?: string | null
          created_at?: string
          employer: string
          ended_on?: string | null
          id?: string
          job_title: string
          related_to_study?: boolean
          sector?: string | null
          started_on: string
          updated_at?: string
        }
        Update: {
          alumni_id?: string
          country?: string | null
          created_at?: string
          employer?: string
          ended_on?: string | null
          id?: string
          job_title?: string
          related_to_study?: boolean
          sector?: string | null
          started_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumni_employment_alumni_id_fkey"
            columns: ["alumni_id"]
            isOneToOne: false
            referencedRelation: "alumni"
            referencedColumns: ["id"]
          },
        ]
      }
      alumni_further_study: {
        Row: {
          alumni_id: string
          created_at: string
          ended_on: string | null
          field: string | null
          id: string
          institution: string
          qualification: string
          started_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumni_id: string
          created_at?: string
          ended_on?: string | null
          field?: string | null
          id?: string
          institution: string
          qualification: string
          started_on: string
          updated_at?: string
        }
        Update: {
          alumni_id?: string
          created_at?: string
          ended_on?: string | null
          field?: string | null
          id?: string
          institution?: string
          qualification?: string
          started_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumni_further_study_alumni_id_fkey"
            columns: ["alumni_id"]
            isOneToOne: false
            referencedRelation: "alumni"
            referencedColumns: ["id"]
          },
        ]
      }
      alumni_outreach: {
        Row: {
          alumni_id: string
          channel: Database["public"]["Enums"]["alumni_contact_channel"]
          contacted_at: string
          contacted_by: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          requested_by: string | null
          response: string | null
          status: Database["public"]["Enums"]["alumni_outreach_status"]
          summary: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alumni_id: string
          channel: Database["public"]["Enums"]["alumni_contact_channel"]
          contacted_at?: string
          contacted_by?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          requested_by?: string | null
          response?: string | null
          status?: Database["public"]["Enums"]["alumni_outreach_status"]
          summary: string
          updated_at?: string
        }
        Update: {
          alumni_id?: string
          channel?: Database["public"]["Enums"]["alumni_contact_channel"]
          contacted_at?: string
          contacted_by?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          requested_by?: string | null
          response?: string | null
          status?: Database["public"]["Enums"]["alumni_outreach_status"]
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alumni_outreach_alumni_id_fkey"
            columns: ["alumni_id"]
            isOneToOne: false
            referencedRelation: "alumni"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_threads: {
        Row: {
          announcement_id: string
          conversation_id: string
          created_at: string
          id: string
          student_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          conversation_id: string
          created_at?: string
          id?: string
          student_user_id: string
          updated_at?: string
        }
        Update: {
          announcement_id?: string
          conversation_id?: string
          created_at?: string
          id?: string
          student_user_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_threads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_threads_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience: string
          author_id: string
          body_ar: string
          body_en: string
          course_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          notified_at: string | null
          publish_at: string
          reply_allowed: boolean
          term_id: string | null
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          author_id: string
          body_ar: string
          body_en: string
          course_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          notified_at?: string | null
          publish_at?: string
          reply_allowed?: boolean
          term_id?: string | null
          title_ar: string
          title_en: string
          updated_at?: string
        }
        Update: {
          audience?: string
          author_id?: string
          body_ar?: string
          body_en?: string
          course_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          notified_at?: string | null
          publish_at?: string
          reply_allowed?: boolean
          term_id?: string | null
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcements_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcements_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      app_events: {
        Row: {
          correlation_id: string | null
          created_at: string
          detail: Json | null
          duration_ms: number | null
          error_code: string | null
          event: string
          id: string
          level: string
          route: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          correlation_id?: string | null
          created_at?: string
          detail?: Json | null
          duration_ms?: number | null
          error_code?: string | null
          event: string
          id?: string
          level: string
          route?: string | null
          user_id?: string | null
        }
        Update: {
          correlation_id?: string | null
          created_at?: string
          detail?: Json | null
          duration_ms?: number | null
          error_code?: string | null
          event?: string
          id?: string
          level?: string
          route?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      app_metric_increments: {
        Row: {
          bucket: string | null
          created_at: string
          id: number
          instance_id: string
          metric: string
          minute: string
          value: number
        }
        ComputedFields: never
        Insert: {
          bucket?: string | null
          created_at?: string
          id?: number
          instance_id?: string
          metric: string
          minute: string
          value?: number
        }
        Update: {
          bucket?: string | null
          created_at?: string
          id?: number
          instance_id?: string
          metric?: string
          minute?: string
          value?: number
        }
        Relationships: []
      }
      app_metrics: {
        Row: {
          buckets: NonNullable<Json>
          count: number
          metric: string
          minute: string
          sum: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buckets?: NonNullable<Json>
          count?: number
          metric: string
          minute: string
          sum?: number
          updated_at?: string
        }
        Update: {
          buckets?: NonNullable<Json>
          count?: number
          metric?: string
          minute?: string
          sum?: number
          updated_at?: string
        }
        Relationships: []
      }
      app_releases: {
        Row: {
          created_at: string
          file_path: string
          file_size: number
          id: string
          notes: string | null
          uploaded_by: string | null
          version: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path: string
          file_size?: number
          id?: string
          notes?: string | null
          uploaded_by?: string | null
          version: string
        }
        Update: {
          created_at?: string
          file_path?: string
          file_size?: number
          id?: string
          notes?: string | null
          uploaded_by?: string | null
          version?: string
        }
        Relationships: []
      }
      approval_requests: {
        Row: {
          action_key: string
          approver_id: string | null
          created_at: string
          decided_at: string | null
          decision_note: string | null
          executed_at: string | null
          execution_result: Json | null
          expires_at: string
          id: string
          initiator_id: string
          mutation_payload: NonNullable<Json>
          reason: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_key: string
          approver_id?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          executed_at?: string | null
          execution_result?: Json | null
          expires_at?: string
          id?: string
          initiator_id: string
          mutation_payload?: NonNullable<Json>
          reason?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          action_key?: string
          approver_id?: string | null
          created_at?: string
          decided_at?: string | null
          decision_note?: string | null
          executed_at?: string | null
          execution_result?: Json | null
          expires_at?: string
          id?: string
          initiator_id?: string
          mutation_payload?: NonNullable<Json>
          reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      assignment_submissions: {
        Row: {
          assignment_id: string
          content: string | null
          feedback: string | null
          file_url: string | null
          graded_at: string | null
          graded_by: string | null
          id: string
          score: number | null
          student_id: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          content?: string | null
          feedback?: string | null
          file_url?: string | null
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          score?: number | null
          student_id: string
          submitted_at?: string
        }
        Update: {
          assignment_id?: string
          content?: string | null
          feedback?: string | null
          file_url?: string | null
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          score?: number | null
          student_id?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_submissions_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "assignment_submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      assignments: {
        Row: {
          category_id: string | null
          course_id: string
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string
          grades_released: boolean
          id: string
          max_score: number
          target_student_ids: string[] | null
          term_id: string | null
          title_ar: string
          title_en: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          course_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date: string
          grades_released?: boolean
          id?: string
          max_score?: number
          target_student_ids?: string[] | null
          term_id?: string | null
          title_ar: string
          title_en?: string | null
        }
        Update: {
          category_id?: string | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string
          grades_released?: boolean
          id?: string
          max_score?: number
          target_student_ids?: string[] | null
          term_id?: string | null
          title_ar?: string
          title_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "course_grade_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignments_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_records: {
        Row: {
          created_at: string
          id: string
          marked_at: string
          marked_by: string | null
          notes: string | null
          reason: string | null
          session_id: string
          status: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          marked_at?: string
          marked_by?: string | null
          notes?: string | null
          reason?: string | null
          session_id: string
          status?: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          marked_at?: string
          marked_by?: string | null
          notes?: string | null
          reason?: string | null
          session_id?: string
          status?: Database["public"]["Enums"]["attendance_status"]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_records_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "class_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "attendance_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          actor_id: string | null
          correlation_id: string | null
          created_at: string
          entity: string
          entity_id: string | null
          id: string
          metadata: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          correlation_id?: string | null
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          correlation_id?: string | null
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
        }
        Relationships: []
      }
      buildings: {
        Row: {
          address: string | null
          code: string
          created_at: string
          id: string
          name_ar: string
          name_en: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          created_at?: string
          id?: string
          name_ar: string
          name_en?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      class_sessions: {
        Row: {
          course_id: string
          created_at: string
          end_time: string
          id: string
          instructor_id: string | null
          is_cancelled: boolean
          notes: string | null
          offering_id: string
          room_id: string | null
          scheduled_date: string
          session_type: Database["public"]["Enums"]["session_type"]
          start_time: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          end_time: string
          id?: string
          instructor_id?: string | null
          is_cancelled?: boolean
          notes?: string | null
          offering_id: string
          room_id?: string | null
          scheduled_date: string
          session_type?: Database["public"]["Enums"]["session_type"]
          start_time: string
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          end_time?: string
          id?: string
          instructor_id?: string | null
          is_cancelled?: boolean
          notes?: string | null
          offering_id?: string
          room_id?: string | null
          scheduled_date?: string
          session_type?: Database["public"]["Enums"]["session_type"]
          start_time?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_sessions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_sessions_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_sessions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      cms_pages: {
        Row: {
          blocks: NonNullable<Json>
          body_ar: string | null
          body_en: string | null
          created_at: string
          excerpt_ar: string | null
          excerpt_en: string | null
          featured_image_url: string | null
          featured_media_id: string | null
          id: string
          is_published: boolean
          meta_description_ar: string | null
          meta_description_en: string | null
          meta_title_ar: string | null
          meta_title_en: string | null
          published_at: string | null
          slug: string
          sort_order: number
          title_ar: string
          title_en: string
          type: Database["public"]["Enums"]["cms_page_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocks?: NonNullable<Json>
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          excerpt_ar?: string | null
          excerpt_en?: string | null
          featured_image_url?: string | null
          featured_media_id?: string | null
          id?: string
          is_published?: boolean
          meta_description_ar?: string | null
          meta_description_en?: string | null
          meta_title_ar?: string | null
          meta_title_en?: string | null
          published_at?: string | null
          slug: string
          sort_order?: number
          title_ar: string
          title_en: string
          type?: Database["public"]["Enums"]["cms_page_type"]
          updated_at?: string
        }
        Update: {
          blocks?: NonNullable<Json>
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          excerpt_ar?: string | null
          excerpt_en?: string | null
          featured_image_url?: string | null
          featured_media_id?: string | null
          id?: string
          is_published?: boolean
          meta_description_ar?: string | null
          meta_description_en?: string | null
          meta_title_ar?: string | null
          meta_title_en?: string | null
          published_at?: string | null
          slug?: string
          sort_order?: number
          title_ar?: string
          title_en?: string
          type?: Database["public"]["Enums"]["cms_page_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cms_pages_featured_media_id_fkey"
            columns: ["featured_media_id"]
            isOneToOne: false
            referencedRelation: "media_assets"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          id: string
          locale: string
          message: string
          name: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          locale?: string
          message: string
          name: string
          subject: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          locale?: string
          message?: string
          name?: string
          subject?: string
        }
        Relationships: []
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          joined_at: string
          last_read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          joined_at?: string
          last_read_at?: string | null
          user_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          last_read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_group: boolean
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_group?: boolean
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_group?: boolean
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      course_attendance_summary: {
        Row: {
          absence_rate: number
          absences: number
          attended: number
          computed_at: string
          course_id: string
          created_at: string
          excused_count: number
          id: string
          late_count: number
          meets_threshold: boolean
          offering_id: string
          student_id: string
          total_sessions: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          absence_rate?: number
          absences?: number
          attended?: number
          computed_at?: string
          course_id: string
          created_at?: string
          excused_count?: number
          id?: string
          late_count?: number
          meets_threshold?: boolean
          offering_id: string
          student_id: string
          total_sessions?: number
          updated_at?: string
        }
        Update: {
          absence_rate?: number
          absences?: number
          attended?: number
          computed_at?: string
          course_id?: string
          created_at?: string
          excused_count?: number
          id?: string
          late_count?: number
          meets_threshold?: boolean
          offering_id?: string
          student_id?: string
          total_sessions?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_attendance_summary_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_attendance_summary_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_attendance_summary_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "course_attendance_summary_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      course_competencies: {
        Row: {
          competency: Database["public"]["Enums"]["competency_code"]
          course_id: string
          created_at: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competency: Database["public"]["Enums"]["competency_code"]
          course_id: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Update: {
          competency?: Database["public"]["Enums"]["competency_code"]
          course_id?: string
          created_at?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_competencies_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_content: {
        Row: {
          body: string | null
          course_id: string
          created_at: string
          created_by: string | null
          file_url: string | null
          id: string
          order: number
          target_student_ids: string[] | null
          term_id: string | null
          title_ar: string
          title_en: string | null
          type: Database["public"]["Enums"]["content_type"]
          unit: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          course_id: string
          created_at?: string
          created_by?: string | null
          file_url?: string | null
          id?: string
          order?: number
          target_student_ids?: string[] | null
          term_id?: string | null
          title_ar: string
          title_en?: string | null
          type: Database["public"]["Enums"]["content_type"]
          unit?: string | null
          video_url?: string | null
        }
        Update: {
          body?: string | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          file_url?: string | null
          id?: string
          order?: number
          target_student_ids?: string[] | null
          term_id?: string | null
          title_ar?: string
          title_en?: string | null
          type?: Database["public"]["Enums"]["content_type"]
          unit?: string | null
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "course_content_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_content_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      course_grade_categories: {
        Row: {
          course_id: string
          created_at: string
          id: string
          name_ar: string
          name_en: string | null
          position: number
          updated_at: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          name_ar: string
          name_en?: string | null
          position?: number
          updated_at?: string
          weight: number
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string | null
          position?: number
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "course_grade_categories_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_instructors: {
        Row: {
          course_id: string
          id: string
          teacher_id: string
          term_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          id?: string
          teacher_id: string
          term_id: string
        }
        Update: {
          course_id?: string
          id?: string
          teacher_id?: string
          term_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_instructors_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_instructors_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      course_offerings: {
        Row: {
          attendance_threshold_rate: number
          capacity: number
          course_id: string
          created_at: string
          enrolled_count: number
          enrollment_status: Database["public"]["Enums"]["offering_enrollment_status"]
          id: string
          notes: string | null
          per_credit_amount: number | null
          section_number: string
          term_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendance_threshold_rate?: number
          capacity?: number
          course_id: string
          created_at?: string
          enrolled_count?: number
          enrollment_status?: Database["public"]["Enums"]["offering_enrollment_status"]
          id?: string
          notes?: string | null
          per_credit_amount?: number | null
          section_number?: string
          term_id: string
          updated_at?: string
        }
        Update: {
          attendance_threshold_rate?: number
          capacity?: number
          course_id?: string
          created_at?: string
          enrolled_count?: number
          enrollment_status?: Database["public"]["Enums"]["offering_enrollment_status"]
          id?: string
          notes?: string | null
          per_credit_amount?: number | null
          section_number?: string
          term_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_offerings_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_offerings_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          code: string
          created_at: string
          credits: number
          description_ar: string | null
          description_en: string | null
          id: string
          program_id: string
          title_ar: string
          title_en: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          credits?: number
          description_ar?: string | null
          description_en?: string | null
          id?: string
          program_id: string
          title_ar: string
          title_en: string
        }
        Update: {
          code?: string
          created_at?: string
          credits?: number
          description_ar?: string | null
          description_en?: string | null
          id?: string
          program_id?: string
          title_ar?: string
          title_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      data_change_requests: {
        Row: {
          created_at: string
          current_value: string | null
          decided_at: string | null
          field: Database["public"]["Enums"]["profile_change_field"]
          id: string
          reason: string | null
          requested_value: string
          review_note: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["data_change_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_value?: string | null
          decided_at?: string | null
          field: Database["public"]["Enums"]["profile_change_field"]
          id?: string
          reason?: string | null
          requested_value: string
          review_note?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["data_change_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_value?: string | null
          decided_at?: string | null
          field?: Database["public"]["Enums"]["profile_change_field"]
          id?: string
          reason?: string | null
          requested_value?: string
          review_note?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["data_change_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      email_outbox: {
        Row: {
          created_at: string
          error: string | null
          html_body: string
          id: string
          locale: string
          provider_message_id: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["email_status"]
          subject: string
          template: string
          text_body: string
          to_email: string
          to_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          html_body: string
          id?: string
          locale?: string
          provider_message_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          subject: string
          template: string
          text_body: string
          to_email: string
          to_user_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          html_body?: string
          id?: string
          locale?: string
          provider_message_id?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["email_status"]
          subject?: string
          template?: string
          text_body?: string
          to_email?: string
          to_user_id?: string | null
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          body_ar: string
          body_en: string
          created_at: string
          id: string
          key: string
          subject_ar: string
          subject_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_ar: string
          body_en: string
          created_at?: string
          id?: string
          key: string
          subject_ar: string
          subject_en: string
          updated_at?: string
        }
        Update: {
          body_ar?: string
          body_en?: string
          created_at?: string
          id?: string
          key?: string
          subject_ar?: string
          subject_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      enrollment_marks: {
        Row: {
          enrollment_id: string
          practical_max: number
          practical_score: number | null
          released: boolean
          theoretical_max: number
          theoretical_score: number | null
          total: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enrollment_id: string
          practical_max: number
          practical_score?: number | null
          released?: boolean
          theoretical_max: number
          theoretical_score?: number | null
          total?: never
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enrollment_id?: string
          practical_max?: number
          practical_score?: number | null
          released?: boolean
          theoretical_max?: number
          theoretical_score?: number | null
          total?: never
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrollment_marks_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: true
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollment_marks_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollments: {
        Row: {
          computed_at: string | null
          computed_total: number | null
          course_id: string
          created_at: string
          final_released: boolean
          grade: number | null
          grade_code: string | null
          grade_letter: string | null
          id: string
          student_id: string
          term_id: string
        }
        ComputedFields: never
        Insert: {
          computed_at?: string | null
          computed_total?: number | null
          course_id: string
          created_at?: string
          final_released?: boolean
          grade?: number | null
          grade_code?: string | null
          grade_letter?: string | null
          id?: string
          student_id: string
          term_id: string
        }
        Update: {
          computed_at?: string | null
          computed_total?: number | null
          course_id?: string
          created_at?: string
          final_released?: boolean
          grade?: number | null
          grade_code?: string | null
          grade_letter?: string | null
          id?: string
          student_id?: string
          term_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_answer_grades: {
        Row: {
          attempt_id: string
          comment: string | null
          created_at: string
          graded_at: string | null
          graded_by: string | null
          id: string
          is_auto: boolean
          max_score: number
          question_id: string
          released: boolean
          score: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          comment?: string | null
          created_at?: string
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          is_auto?: boolean
          max_score?: number
          question_id: string
          released?: boolean
          score?: number | null
          updated_at?: string
        }
        Update: {
          attempt_id?: string
          comment?: string | null
          created_at?: string
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          is_auto?: boolean
          max_score?: number
          question_id?: string
          released?: boolean
          score?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_answer_grades_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_answer_grades_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_bank"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_attempt_questions: {
        Row: {
          attempt_id: string
          created_at: string
          id: string
          points: number
          position: number
          question_id: string
          section_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          created_at?: string
          id?: string
          points?: number
          position?: number
          question_id: string
          section_id?: string | null
        }
        Update: {
          attempt_id?: string
          created_at?: string
          id?: string
          points?: number
          position?: number
          question_id?: string
          section_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_attempt_questions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempt_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_bank"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempt_questions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "exam_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_attempts: {
        Row: {
          answers: Json | null
          exam_id: string
          graded_at: string | null
          id: string
          locked: boolean
          locked_at: string | null
          locked_reason: string | null
          mfa_verified: boolean
          started_at: string
          student_id: string
          submitted_at: string | null
          violation_count: number
          void_reason: string | null
          voided: boolean
        }
        ComputedFields: never
        Insert: {
          answers?: Json | null
          exam_id: string
          graded_at?: string | null
          id?: string
          locked?: boolean
          locked_at?: string | null
          locked_reason?: string | null
          mfa_verified?: boolean
          started_at?: string
          student_id: string
          submitted_at?: string | null
          violation_count?: number
          void_reason?: string | null
          voided?: boolean
        }
        Update: {
          answers?: Json | null
          exam_id?: string
          graded_at?: string | null
          id?: string
          locked?: boolean
          locked_at?: string | null
          locked_reason?: string | null
          mfa_verified?: boolean
          started_at?: string
          student_id?: string
          submitted_at?: string | null
          violation_count?: number
          void_reason?: string | null
          voided?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "exam_attempts_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "exam_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_questions: {
        Row: {
          display_order: number
          exam_id: string
          id: string
          question_id: string
          section_id: string | null
        }
        ComputedFields: never
        Insert: {
          display_order?: number
          exam_id: string
          id?: string
          question_id: string
          section_id?: string | null
        }
        Update: {
          display_order?: number
          exam_id?: string
          id?: string
          question_id?: string
          section_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_questions_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_bank"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_questions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "exam_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_results: {
        Row: {
          attempt_id: string
          finalized: boolean
          graded_at: string
          graded_by: string | null
          id: string
          max_score: number
          score: number
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          finalized?: boolean
          graded_at?: string
          graded_by?: string | null
          id?: string
          max_score: number
          score: number
        }
        Update: {
          attempt_id?: string
          finalized?: boolean
          graded_at?: string
          graded_by?: string | null
          id?: string
          max_score?: number
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "exam_results_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_sections: {
        Row: {
          created_at: string
          difficulty: Database["public"]["Enums"]["question_difficulty"] | null
          draw_count: number | null
          exam_id: string
          id: string
          points_per_question: number | null
          position: number
          shuffle: boolean
          title_ar: string
          title_en: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          difficulty?: Database["public"]["Enums"]["question_difficulty"] | null
          draw_count?: number | null
          exam_id: string
          id?: string
          points_per_question?: number | null
          position?: number
          shuffle?: boolean
          title_ar: string
          title_en?: string | null
        }
        Update: {
          created_at?: string
          difficulty?: Database["public"]["Enums"]["question_difficulty"] | null
          draw_count?: number | null
          exam_id?: string
          id?: string
          points_per_question?: number | null
          position?: number
          shuffle?: boolean
          title_ar?: string
          title_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_sections_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "exams"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_violations: {
        Row: {
          attempt_id: string
          created_at: string
          detail: Json | null
          id: string
          kind: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          created_at?: string
          detail?: Json | null
          id?: string
          kind: string
          severity?: string
        }
        Update: {
          attempt_id?: string
          created_at?: string
          detail?: Json | null
          id?: string
          kind?: string
          severity?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_violations_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "exam_attempts"
            referencedColumns: ["id"]
          },
        ]
      }
      exams: {
        Row: {
          category_id: string | null
          course_id: string
          created_at: string
          duration_minutes: number
          ends_at: string | null
          enforce_lock: boolean
          grades_released: boolean
          id: string
          is_published: boolean
          require_fullscreen: boolean
          requires_mfa: boolean
          shuffle_questions: boolean
          starts_at: string | null
          term_id: string
          title_ar: string
          title_en: string | null
          violation_threshold: number
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          course_id: string
          created_at?: string
          duration_minutes?: number
          ends_at?: string | null
          enforce_lock?: boolean
          grades_released?: boolean
          id?: string
          is_published?: boolean
          require_fullscreen?: boolean
          requires_mfa?: boolean
          shuffle_questions?: boolean
          starts_at?: string | null
          term_id: string
          title_ar: string
          title_en?: string | null
          violation_threshold?: number
        }
        Update: {
          category_id?: string | null
          course_id?: string
          created_at?: string
          duration_minutes?: number
          ends_at?: string | null
          enforce_lock?: boolean
          grades_released?: boolean
          id?: string
          is_published?: boolean
          require_fullscreen?: boolean
          requires_mfa?: boolean
          shuffle_questions?: boolean
          starts_at?: string | null
          term_id?: string
          title_ar?: string
          title_en?: string | null
          violation_threshold?: number
        }
        Relationships: [
          {
            foreignKeyName: "exams_category_fk"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "course_grade_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exams_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exams_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      faculties: {
        Row: {
          code: string | null
          created_at: string
          id: string
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          name_ar: string
          name_en: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: []
      }
      fee_export_log: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          detail: string | null
          document_count: number
          document_ids: string[]
          document_numbers: string[]
          failed_count: number
          filters: NonNullable<Json>
          id: string
          recipient: string | null
          scope: string
          status: string
          succeeded_count: number
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          detail?: string | null
          document_count?: number
          document_ids?: string[]
          document_numbers?: string[]
          failed_count?: number
          filters?: NonNullable<Json>
          id?: string
          recipient?: string | null
          scope: string
          status?: string
          succeeded_count?: number
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          detail?: string | null
          document_count?: number
          document_ids?: string[]
          document_numbers?: string[]
          failed_count?: number
          filters?: NonNullable<Json>
          id?: string
          recipient?: string | null
          scope?: string
          status?: string
          succeeded_count?: number
        }
        Relationships: []
      }
      fee_filter_presets: {
        Row: {
          created_at: string
          document_type: string
          id: string
          issued_from: string | null
          issued_to: string | null
          name: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_type?: string
          id?: string
          issued_from?: string | null
          issued_to?: string | null
          name: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          document_type?: string
          id?: string
          issued_from?: string | null
          issued_to?: string | null
          name?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fee_items: {
        Row: {
          category: Database["public"]["Enums"]["fee_category"]
          code: string
          created_at: string
          currency: string
          default_amount: number
          id: string
          is_active: boolean
          name_ar: string
          name_en: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["fee_category"]
          code: string
          created_at?: string
          currency?: string
          default_amount?: number
          id?: string
          is_active?: boolean
          name_ar: string
          name_en: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["fee_category"]
          code?: string
          created_at?: string
          currency?: string
          default_amount?: number
          id?: string
          is_active?: boolean
          name_ar?: string
          name_en?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      fee_schedules: {
        Row: {
          category: Database["public"]["Enums"]["fee_category"]
          created_at: string
          currency: string
          description_ar: string
          flat_amount: number | null
          id: string
          is_active: boolean
          per_credit_amount: number | null
          program_id: string | null
          term_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["fee_category"]
          created_at?: string
          currency?: string
          description_ar: string
          flat_amount?: number | null
          id?: string
          is_active?: boolean
          per_credit_amount?: number | null
          program_id?: string | null
          term_id: string
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["fee_category"]
          created_at?: string
          currency?: string
          description_ar?: string
          flat_amount?: number | null
          id?: string
          is_active?: boolean
          per_credit_amount?: number | null
          program_id?: string | null
          term_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_schedules_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_schedules_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_application_files: {
        Row: {
          application_id: string
          category: Database["public"]["Enums"]["intake_file_category"]
          created_at: string
          id: string
          metadata: NonNullable<Json>
          mime_type: string
          original_filename: string
          size_bytes: number
          storage_ref: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          category: Database["public"]["Enums"]["intake_file_category"]
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          mime_type: string
          original_filename: string
          size_bytes: number
          storage_ref: string
        }
        Update: {
          application_id?: string
          category?: Database["public"]["Enums"]["intake_file_category"]
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          mime_type?: string
          original_filename?: string
          size_bytes?: number
          storage_ref?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_application_files_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "instructor_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_applications: {
        Row: {
          competencies: Database["public"]["Enums"]["competency_code"][]
          created_at: string
          decided_at: string | null
          decided_by: string | null
          directory_handle: string | null
          email: string
          full_name: string
          id: string
          national_id_enc: string | null
          national_id_hash: string | null
          national_id_keyver: number
          national_id_last4: string | null
          phone: string
          reference_code: string
          review_note: string | null
          status: Database["public"]["Enums"]["intake_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          competencies: Database["public"]["Enums"]["competency_code"][]
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          directory_handle?: string | null
          email: string
          full_name: string
          id?: string
          national_id_enc?: string | null
          national_id_hash?: string | null
          national_id_keyver?: number
          national_id_last4?: string | null
          phone: string
          reference_code: string
          review_note?: string | null
          status?: Database["public"]["Enums"]["intake_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          competencies?: Database["public"]["Enums"]["competency_code"][]
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          directory_handle?: string | null
          email?: string
          full_name?: string
          id?: string
          national_id_enc?: string | null
          national_id_hash?: string | null
          national_id_keyver?: number
          national_id_last4?: string | null
          phone?: string
          reference_code?: string
          review_note?: string | null
          status?: Database["public"]["Enums"]["intake_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_applications_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "instructor_applications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_assignments: {
        Row: {
          created_at: string
          id: string
          instructor_id: string
          is_primary: boolean
          offering_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          instructor_id: string
          is_primary?: boolean
          offering_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          instructor_id?: string
          is_primary?: boolean
          offering_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructor_assignments_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
        ]
      }
      instructor_competencies: {
        Row: {
          competency: Database["public"]["Enums"]["competency_code"]
          created_at: string
          id: string
          note: string | null
          updated_at: string
          user_id: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          competency: Database["public"]["Enums"]["competency_code"]
          created_at?: string
          id?: string
          note?: string | null
          updated_at?: string
          user_id: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          competency?: Database["public"]["Enums"]["competency_code"]
          created_at?: string
          id?: string
          note?: string | null
          updated_at?: string
          user_id?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: []
      }
      interview_slots: {
        Row: {
          booked_by_student_id: string | null
          created_at: string
          ends_at: string
          id: string
          interviewer_id: string
          is_available: boolean
          location_or_url: string | null
          mode: Database["public"]["Enums"]["interview_mode"]
          starts_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          booked_by_student_id?: string | null
          created_at?: string
          ends_at: string
          id?: string
          interviewer_id: string
          is_available?: boolean
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          starts_at: string
          updated_at?: string
        }
        Update: {
          booked_by_student_id?: string | null
          created_at?: string
          ends_at?: string
          id?: string
          interviewer_id?: string
          is_available?: boolean
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          starts_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interview_slots_booked_by_student_id_fkey"
            columns: ["booked_by_student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "interview_slots_booked_by_student_id_fkey"
            columns: ["booked_by_student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      interviews: {
        Row: {
          admission_id: string | null
          created_at: string
          ends_at: string | null
          id: string
          interviewer_id: string | null
          location_or_url: string | null
          mode: Database["public"]["Enums"]["interview_mode"]
          notes: string | null
          result: Database["public"]["Enums"]["interview_result"] | null
          slot_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["interview_status"]
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admission_id?: string | null
          created_at?: string
          ends_at?: string | null
          id?: string
          interviewer_id?: string | null
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          notes?: string | null
          result?: Database["public"]["Enums"]["interview_result"] | null
          slot_id?: string | null
          starts_at: string
          status?: Database["public"]["Enums"]["interview_status"]
          student_id: string
          updated_at?: string
        }
        Update: {
          admission_id?: string | null
          created_at?: string
          ends_at?: string | null
          id?: string
          interviewer_id?: string | null
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          notes?: string | null
          result?: Database["public"]["Enums"]["interview_result"] | null
          slot_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["interview_status"]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "interviews_admission_id_fkey"
            columns: ["admission_id"]
            isOneToOne: false
            referencedRelation: "admissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "interview_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interviews_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "interviews_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_line_items: {
        Row: {
          amount: number
          category: Database["public"]["Enums"]["fee_category"]
          course_id: string | null
          created_at: string
          credit_hours: number | null
          description_ar: string
          description_en: string | null
          id: string
          invoice_id: string
          is_credit: boolean
          quantity: number
          unit_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category?: Database["public"]["Enums"]["fee_category"]
          course_id?: string | null
          created_at?: string
          credit_hours?: number | null
          description_ar: string
          description_en?: string | null
          id?: string
          invoice_id: string
          is_credit?: boolean
          quantity?: number
          unit_amount?: number
          updated_at?: string
        }
        Update: {
          amount?: number
          category?: Database["public"]["Enums"]["fee_category"]
          course_id?: string | null
          created_at?: string
          credit_hours?: number | null
          description_ar?: string
          description_en?: string | null
          id?: string
          invoice_id?: string
          is_credit?: boolean
          quantity?: number
          unit_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_line_items_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_lines: {
        Row: {
          created_at: string
          description: string
          enrollment_id: string | null
          fee_item_id: string | null
          id: string
          invoice_id: string
          line_total: number | null
          quantity: number
          unit_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          enrollment_id?: string | null
          fee_item_id?: string | null
          id?: string
          invoice_id: string
          line_total?: never
          quantity?: number
          unit_amount?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          enrollment_id?: string | null
          fee_item_id?: string | null
          id?: string
          invoice_id?: string
          line_total?: never
          quantity?: number
          unit_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lines_enrollment_id_fkey"
            columns: ["enrollment_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lines_fee_item_id_fkey"
            columns: ["fee_item_id"]
            isOneToOne: false
            referencedRelation: "fee_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          discount_amount: number
          due_at: string | null
          id: string
          invoice_number: string
          issued_at: string | null
          notes: string | null
          paid_amount: number
          status: Database["public"]["Enums"]["invoice_status"]
          student_id: string
          subtotal_amount: number
          term_id: string | null
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          discount_amount?: number
          due_at?: string | null
          id?: string
          invoice_number: string
          issued_at?: string | null
          notes?: string | null
          paid_amount?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          student_id: string
          subtotal_amount?: number
          term_id?: string | null
          total_amount?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          discount_amount?: number
          due_at?: string | null
          id?: string
          invoice_number?: string
          issued_at?: string | null
          notes?: string | null
          paid_amount?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          student_id?: string
          subtotal_amount?: number
          term_id?: string | null
          total_amount?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "invoices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      job_leases: {
        Row: {
          correlation_id: string | null
          expires_at: string
          job_name: string
          locked_at: string
        }
        ComputedFields: never
        Insert: {
          correlation_id?: string | null
          expires_at: string
          job_name: string
          locked_at?: string
        }
        Update: {
          correlation_id?: string | null
          expires_at?: string
          job_name?: string
          locked_at?: string
        }
        Relationships: []
      }
      job_runs: {
        Row: {
          correlation_id: string | null
          error: string | null
          finished_at: string | null
          id: string
          job_name: string
          rows_affected: number
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          correlation_id?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          job_name: string
          rows_affected?: number
          started_at?: string
          status?: string
        }
        Update: {
          correlation_id?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          job_name?: string
          rows_affected?: number
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      kb_chunks: {
        Row: {
          char_count: number
          content: string
          created_at: string
          document_id: string
          embedding: string
          id: string
          ordinal: number
        }
        ComputedFields: never
        Insert: {
          char_count?: number
          content: string
          created_at?: string
          document_id: string
          embedding: string
          id?: string
          ordinal: number
        }
        Update: {
          char_count?: number
          content?: string
          created_at?: string
          document_id?: string
          embedding?: string
          id?: string
          ordinal?: number
        }
        Relationships: [
          {
            foreignKeyName: "kb_chunks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "kb_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      kb_documents: {
        Row: {
          byte_size: number | null
          char_count: number
          chunk_count: number
          content_type: string | null
          created_at: string
          created_by: string | null
          error: string | null
          filename: string
          id: string
          raw_text: string | null
          source_kind: string
          status: string
          storage_path: string | null
          tags: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          char_count?: number
          chunk_count?: number
          content_type?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          filename: string
          id?: string
          raw_text?: string | null
          source_kind?: string
          status?: string
          storage_path?: string | null
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          byte_size?: number | null
          char_count?: number
          chunk_count?: number
          content_type?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          filename?: string
          id?: string
          raw_text?: string | null
          source_kind?: string
          status?: string
          storage_path?: string | null
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      knowledge_base: {
        Row: {
          content_ar: string
          content_en: string
          created_at: string
          id: string
          tags: string[] | null
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_ar: string
          content_en: string
          created_at?: string
          id?: string
          tags?: string[] | null
          topic: string
          updated_at?: string
        }
        Update: {
          content_ar?: string
          content_en?: string
          created_at?: string
          id?: string
          tags?: string[] | null
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      leave_schedule_tasks: {
        Row: {
          course_id: string | null
          created_at: string
          id: string
          instructor_id: string
          note: string | null
          offering_id: string | null
          request_id: string
          resolved_at: string | null
          resolved_by: string | null
          session_id: string
          status: string
          substitute_instructor_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          id?: string
          instructor_id: string
          note?: string | null
          offering_id?: string | null
          request_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          session_id: string
          status?: string
          substitute_instructor_id?: string | null
          updated_at?: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          id?: string
          instructor_id?: string
          note?: string | null
          offering_id?: string | null
          request_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          session_id?: string
          status?: string
          substitute_instructor_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_schedule_tasks_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_schedule_tasks_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_schedule_tasks_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_schedule_tasks_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "class_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_holds: {
        Row: {
          created_at: string
          id: string
          kind: string
          placed_by: string | null
          reason: string
          reference: string | null
          released_at: string | null
          released_by: string | null
          subject_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          placed_by?: string | null
          reason: string
          reference?: string | null
          released_at?: string | null
          released_by?: string | null
          subject_user_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          placed_by?: string | null
          reason?: string
          reference?: string | null
          released_at?: string | null
          released_by?: string | null
          subject_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      lesson_progress: {
        Row: {
          completed_at: string | null
          content_id: string
          created_at: string
          id: string
          position_seconds: number
          started_at: string
          state: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          content_id: string
          created_at?: string
          id?: string
          position_seconds?: number
          started_at?: string
          state?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          content_id?: string
          created_at?: string
          id?: string
          position_seconds?: number
          started_at?: string
          state?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_progress_content_id_fkey"
            columns: ["content_id"]
            isOneToOne: false
            referencedRelation: "course_content"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "lesson_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      library_copies: {
        Row: {
          acquired_on: string | null
          barcode: string
          condition: Database["public"]["Enums"]["library_copy_condition"]
          condition_checked_at: string | null
          created_at: string
          id: string
          title_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acquired_on?: string | null
          barcode: string
          condition?: Database["public"]["Enums"]["library_copy_condition"]
          condition_checked_at?: string | null
          created_at?: string
          id?: string
          title_id: string
          updated_at?: string
        }
        Update: {
          acquired_on?: string | null
          barcode?: string
          condition?: Database["public"]["Enums"]["library_copy_condition"]
          condition_checked_at?: string | null
          created_at?: string
          id?: string
          title_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_copies_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "library_titles"
            referencedColumns: ["id"]
          },
        ]
      }
      library_incidents: {
        Row: {
          borrower_id: string | null
          charge_applied: boolean
          copy_id: string
          created_at: string
          description: string | null
          id: string
          incident_type: Database["public"]["Enums"]["library_incident_type"]
          reported_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          borrower_id?: string | null
          charge_applied?: boolean
          copy_id: string
          created_at?: string
          description?: string | null
          id?: string
          incident_type: Database["public"]["Enums"]["library_incident_type"]
          reported_by?: string | null
          updated_at?: string
        }
        Update: {
          borrower_id?: string | null
          charge_applied?: boolean
          copy_id?: string
          created_at?: string
          description?: string | null
          id?: string
          incident_type?: Database["public"]["Enums"]["library_incident_type"]
          reported_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_incidents_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "library_copies"
            referencedColumns: ["id"]
          },
        ]
      }
      library_loans: {
        Row: {
          borrowed_on: string
          borrower_id: string
          copy_id: string
          created_at: string
          due_on: string
          id: string
          issued_by: string | null
          last_renewed_at: string | null
          renewals: number
          returned_at: string | null
          status: Database["public"]["Enums"]["library_loan_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          borrowed_on?: string
          borrower_id: string
          copy_id: string
          created_at?: string
          due_on: string
          id?: string
          issued_by?: string | null
          last_renewed_at?: string | null
          renewals?: number
          returned_at?: string | null
          status?: Database["public"]["Enums"]["library_loan_status"]
          updated_at?: string
        }
        Update: {
          borrowed_on?: string
          borrower_id?: string
          copy_id?: string
          created_at?: string
          due_on?: string
          id?: string
          issued_by?: string | null
          last_renewed_at?: string | null
          renewals?: number
          returned_at?: string | null
          status?: Database["public"]["Enums"]["library_loan_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_loans_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "library_copies"
            referencedColumns: ["id"]
          },
        ]
      }
      library_reservations: {
        Row: {
          borrower_id: string
          cancelled_reason: string | null
          created_at: string
          hold_expires_at: string | null
          id: string
          ready_at: string | null
          status: Database["public"]["Enums"]["library_reservation_status"]
          title_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          borrower_id: string
          cancelled_reason?: string | null
          created_at?: string
          hold_expires_at?: string | null
          id?: string
          ready_at?: string | null
          status?: Database["public"]["Enums"]["library_reservation_status"]
          title_id: string
          updated_at?: string
        }
        Update: {
          borrower_id?: string
          cancelled_reason?: string | null
          created_at?: string
          hold_expires_at?: string | null
          id?: string
          ready_at?: string | null
          status?: Database["public"]["Enums"]["library_reservation_status"]
          title_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_reservations_title_id_fkey"
            columns: ["title_id"]
            isOneToOne: false
            referencedRelation: "library_titles"
            referencedColumns: ["id"]
          },
        ]
      }
      library_titles: {
        Row: {
          author: string | null
          created_at: string
          id: string
          isbn: string | null
          language: string
          shelf_location: string | null
          subject: string | null
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          id?: string
          isbn?: string | null
          language?: string
          shelf_location?: string | null
          subject?: string | null
          title_ar: string
          title_en: string
          updated_at?: string
        }
        Update: {
          author?: string | null
          created_at?: string
          id?: string
          isbn?: string | null
          language?: string
          shelf_location?: string | null
          subject?: string | null
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      media_assets: {
        Row: {
          alt_ar: string
          alt_en: string
          bucket_path: string
          bytes: number | null
          caption_ar: string | null
          caption_en: string | null
          created_at: string
          height: number | null
          id: string
          mime_type: string | null
          updated_at: string
          uploaded_by: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt_ar: string
          alt_en: string
          bucket_path: string
          bytes?: number | null
          caption_ar?: string | null
          caption_en?: string | null
          created_at?: string
          height?: number | null
          id?: string
          mime_type?: string | null
          updated_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Update: {
          alt_ar?: string
          alt_en?: string
          bucket_path?: string
          bytes?: number | null
          caption_ar?: string | null
          caption_en?: string | null
          created_at?: string
          height?: number | null
          id?: string
          mime_type?: string | null
          updated_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Relationships: []
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      mfa_recovery_codes: {
        Row: {
          code_hash: string
          created_at: string
          id: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      national_id_access_log: {
        Row: {
          actor_id: string | null
          correlation_id: string | null
          created_at: string
          id: string
          purpose: string
          subject_count: number
          subject_id: string | null
          subject_kind: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          correlation_id?: string | null
          created_at?: string
          id?: string
          purpose: string
          subject_count?: number
          subject_id?: string | null
          subject_kind: string
        }
        Update: {
          actor_id?: string | null
          correlation_id?: string | null
          created_at?: string
          id?: string
          purpose?: string
          subject_count?: number
          subject_id?: string | null
          subject_kind?: string
        }
        Relationships: []
      }
      national_id_registry: {
        Row: {
          created_at: string
          national_id_hash: string
          owner_id: string
          owner_kind: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          national_id_hash: string
          owner_id: string
          owner_kind: string
        }
        Update: {
          created_at?: string
          national_id_hash?: string
          owner_id?: string
          owner_kind?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          link: string | null
          message: string
          read_at: string | null
          source_system: Database["public"]["Enums"]["notification_source"]
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          link?: string | null
          message: string
          read_at?: string | null
          source_system?: Database["public"]["Enums"]["notification_source"]
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link?: string | null
          message?: string
          read_at?: string | null
          source_system?: Database["public"]["Enums"]["notification_source"]
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      office_hour_bookings: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          created_at: string
          id: string
          slot_id: string
          status: string
          student_id: string | null
          student_user_id: string
          topic: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          id?: string
          slot_id: string
          status?: string
          student_id?: string | null
          student_user_id: string
          topic?: string | null
          updated_at?: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          id?: string
          slot_id?: string
          status?: string
          student_id?: string | null
          student_user_id?: string
          topic?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "office_hour_bookings_slot_id_fkey"
            columns: ["slot_id"]
            isOneToOne: false
            referencedRelation: "office_hour_slots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "office_hour_bookings_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "office_hour_bookings_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      office_hour_slots: {
        Row: {
          course_id: string | null
          created_at: string
          ends_at: string
          id: string
          is_open: boolean
          location_or_url: string | null
          mode: Database["public"]["Enums"]["interview_mode"]
          note: string | null
          starts_at: string
          teacher_id: string
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          ends_at: string
          id?: string
          is_open?: boolean
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          note?: string | null
          starts_at: string
          teacher_id: string
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          ends_at?: string
          id?: string
          is_open?: boolean
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          note?: string | null
          starts_at?: string
          teacher_id?: string
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "office_hour_slots_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "office_hour_slots_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "office_hour_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      office_hour_templates: {
        Row: {
          course_id: string | null
          created_at: string
          end_time: string
          horizon_days: number
          id: string
          is_active: boolean
          location_or_url: string | null
          mode: Database["public"]["Enums"]["interview_mode"]
          slot_minutes: number
          start_time: string
          teacher_id: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          end_time: string
          horizon_days?: number
          id?: string
          is_active?: boolean
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          slot_minutes?: number
          start_time: string
          teacher_id: string
          updated_at?: string
          weekday: number
        }
        Update: {
          course_id?: string | null
          created_at?: string
          end_time?: string
          horizon_days?: number
          id?: string
          is_active?: boolean
          location_or_url?: string | null
          mode?: Database["public"]["Enums"]["interview_mode"]
          slot_minutes?: number
          start_time?: string
          teacher_id?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "office_hour_templates_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      ops_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      payment_attempts: {
        Row: {
          amount: number
          checkout_url: string | null
          created_at: string
          created_by: string | null
          currency: string
          expires_at: string
          failure_reason: string | null
          gateway_tran_id: string | null
          id: string
          idempotency_key: string
          invoice_id: string
          needs_review: boolean
          payment_record_id: string | null
          provider_code: string
          provider_payload: NonNullable<Json>
          provider_ref: string | null
          settled_at: string | null
          status: Database["public"]["Enums"]["payment_attempt_status"]
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          checkout_url?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          expires_at?: string
          failure_reason?: string | null
          gateway_tran_id?: string | null
          id?: string
          idempotency_key: string
          invoice_id: string
          needs_review?: boolean
          payment_record_id?: string | null
          provider_code?: string
          provider_payload?: NonNullable<Json>
          provider_ref?: string | null
          settled_at?: string | null
          status?: Database["public"]["Enums"]["payment_attempt_status"]
          student_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          checkout_url?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          expires_at?: string
          failure_reason?: string | null
          gateway_tran_id?: string | null
          id?: string
          idempotency_key?: string
          invoice_id?: string
          needs_review?: boolean
          payment_record_id?: string | null
          provider_code?: string
          provider_payload?: NonNullable<Json>
          provider_ref?: string | null
          settled_at?: string | null
          status?: Database["public"]["Enums"]["payment_attempt_status"]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_attempts_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_attempts_payment_record_id_fkey"
            columns: ["payment_record_id"]
            isOneToOne: false
            referencedRelation: "payment_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "payment_attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_providers: {
        Row: {
          code: string
          config: NonNullable<Json>
          created_at: string
          id: string
          is_active: boolean
          name_ar: string
          name_en: string
          supports_webhook: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          name_ar: string
          name_en: string
          supports_webhook?: boolean
          updated_at?: string
        }
        Update: {
          code?: string
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          is_active?: boolean
          name_ar?: string
          name_en?: string
          supports_webhook?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      payment_records: {
        Row: {
          amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          currency: string
          failure_reason: string | null
          id: string
          invoice_id: string | null
          payment_date: string | null
          payment_method: string
          provider_metadata: NonNullable<Json>
          provider_session_id: string | null
          provider_transaction_id: string | null
          status: Database["public"]["Enums"]["payment_status"]
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          invoice_id?: string | null
          payment_date?: string | null
          payment_method: string
          provider_metadata?: NonNullable<Json>
          provider_session_id?: string | null
          provider_transaction_id?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          student_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          currency?: string
          failure_reason?: string | null
          id?: string
          invoice_id?: string | null
          payment_date?: string | null
          payment_method?: string
          provider_metadata?: NonNullable<Json>
          provider_session_id?: string | null
          provider_transaction_id?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_records_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "payment_records_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_webhook_events: {
        Row: {
          created_at: string
          event_ref: string
          id: string
          payload: NonNullable<Json>
          processed_at: string | null
          provider_code: string
          provider_ref: string | null
          result: string | null
          signature_verified: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_ref: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider_code?: string
          provider_ref?: string | null
          result?: string | null
          signature_verified?: boolean
        }
        Update: {
          created_at?: string
          event_ref?: string
          id?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider_code?: string
          provider_ref?: string | null
          result?: string | null
          signature_verified?: boolean
        }
        Relationships: []
      }
      preference_items: {
        Row: {
          created_at: string
          id: string
          offering_id: string
          outcome: Database["public"]["Enums"]["preference_item_outcome"]
          outcome_reason: string | null
          rank: number
          submission_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          offering_id: string
          outcome?: Database["public"]["Enums"]["preference_item_outcome"]
          outcome_reason?: string | null
          rank: number
          submission_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          offering_id?: string
          outcome?: Database["public"]["Enums"]["preference_item_outcome"]
          outcome_reason?: string | null
          rank?: number
          submission_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preference_items_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preference_items_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "preference_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      preference_rounds: {
        Row: {
          allocated_at: string | null
          closes_at: string | null
          created_at: string
          created_by: string | null
          id: string
          instructions_ar: string | null
          instructions_en: string | null
          max_credits: number | null
          max_preferences: number
          min_preferences: number
          name_ar: string
          name_en: string
          opens_at: string | null
          status: Database["public"]["Enums"]["preference_round_status"]
          term_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_at?: string | null
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instructions_ar?: string | null
          instructions_en?: string | null
          max_credits?: number | null
          max_preferences?: number
          min_preferences?: number
          name_ar: string
          name_en: string
          opens_at?: string | null
          status?: Database["public"]["Enums"]["preference_round_status"]
          term_id: string
          updated_at?: string
        }
        Update: {
          allocated_at?: string | null
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instructions_ar?: string | null
          instructions_en?: string | null
          max_credits?: number | null
          max_preferences?: number
          min_preferences?: number
          name_ar?: string
          name_en?: string
          opens_at?: string | null
          status?: Database["public"]["Enums"]["preference_round_status"]
          term_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "preference_rounds_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preference_rounds_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      preference_submissions: {
        Row: {
          created_at: string
          decided_at: string | null
          id: string
          review_note: string | null
          reviewed_by: string | null
          round_id: string
          status: Database["public"]["Enums"]["preference_submission_status"]
          student_id: string
          submitted_at: string | null
          updated_at: string
          validated_at: string | null
          validation_errors: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          id?: string
          review_note?: string | null
          reviewed_by?: string | null
          round_id: string
          status?: Database["public"]["Enums"]["preference_submission_status"]
          student_id: string
          submitted_at?: string | null
          updated_at?: string
          validated_at?: string | null
          validation_errors?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          id?: string
          review_note?: string | null
          reviewed_by?: string | null
          round_id?: string
          status?: Database["public"]["Enums"]["preference_submission_status"]
          student_id?: string
          submitted_at?: string | null
          updated_at?: string
          validated_at?: string | null
          validation_errors?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "preference_submissions_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preference_submissions_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "preference_rounds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "preference_submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "preference_submissions_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      prerequisite_group_items: {
        Row: {
          created_at: string
          group_id: string
          id: string
          is_corequisite: boolean
          min_grade_letter: string | null
          prerequisite_course_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          is_corequisite?: boolean
          min_grade_letter?: string | null
          prerequisite_course_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          is_corequisite?: boolean
          min_grade_letter?: string | null
          prerequisite_course_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prerequisite_group_items_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "prerequisite_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prerequisite_group_items_prerequisite_course_id_fkey"
            columns: ["prerequisite_course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      prerequisite_groups: {
        Row: {
          course_id: string
          created_at: string
          id: string
          label: string | null
          logic: Database["public"]["Enums"]["prerequisite_logic"]
          min_credits_completed: number | null
          min_standing_term: number | null
          position: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          label?: string | null
          logic?: Database["public"]["Enums"]["prerequisite_logic"]
          min_credits_completed?: number | null
          min_standing_term?: number | null
          position?: number
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          label?: string | null
          logic?: Database["public"]["Enums"]["prerequisite_logic"]
          min_credits_completed?: number | null
          min_standing_term?: number | null
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prerequisite_groups_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      print_jobs: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          idempotency_key: string | null
          kind: string
          output_path: string | null
          params: NonNullable<Json>
          processed_items: number
          requested_by: string | null
          status: Database["public"]["Enums"]["print_job_status"]
          total_items: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string | null
          kind?: string
          output_path?: string | null
          params?: NonNullable<Json>
          processed_items?: number
          requested_by?: string | null
          status?: Database["public"]["Enums"]["print_job_status"]
          total_items?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          idempotency_key?: string | null
          kind?: string
          output_path?: string | null
          params?: NonNullable<Json>
          processed_items?: number
          requested_by?: string | null
          status?: Database["public"]["Enums"]["print_job_status"]
          total_items?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_jobs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_status: Database["public"]["Enums"]["account_status"]
          avatar_url: string | null
          created_at: string
          department: Database["public"]["Enums"]["staff_department"] | null
          email: string | null
          employee_id: string | null
          full_name_ar: string | null
          full_name_en: string | null
          id: string
          job_title: string | null
          locale: string
          mfa_enabled: boolean
          phone: string | null
          requested_role: Database["public"]["Enums"]["app_role"] | null
          status_decided_at: string | null
          status_decided_by: string | null
          status_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_status?: Database["public"]["Enums"]["account_status"]
          avatar_url?: string | null
          created_at?: string
          department?: Database["public"]["Enums"]["staff_department"] | null
          email?: string | null
          employee_id?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          id: string
          job_title?: string | null
          locale?: string
          mfa_enabled?: boolean
          phone?: string | null
          requested_role?: Database["public"]["Enums"]["app_role"] | null
          status_decided_at?: string | null
          status_decided_by?: string | null
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          account_status?: Database["public"]["Enums"]["account_status"]
          avatar_url?: string | null
          created_at?: string
          department?: Database["public"]["Enums"]["staff_department"] | null
          email?: string | null
          employee_id?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          id?: string
          job_title?: string | null
          locale?: string
          mfa_enabled?: boolean
          phone?: string | null
          requested_role?: Database["public"]["Enums"]["app_role"] | null
          status_decided_at?: string | null
          status_decided_by?: string | null
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      program_requirements: {
        Row: {
          category: Database["public"]["Enums"]["requirement_category"]
          course_id: string
          created_at: string
          credits_toward_degree: number
          id: string
          is_required: boolean
          program_id: string
          recommended_term_number: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["requirement_category"]
          course_id: string
          created_at?: string
          credits_toward_degree?: number
          id?: string
          is_required?: boolean
          program_id: string
          recommended_term_number?: number | null
          updated_at?: string
        }
        Update: {
          category?: Database["public"]["Enums"]["requirement_category"]
          course_id?: string
          created_at?: string
          credits_toward_degree?: number
          id?: string
          is_required?: boolean
          program_id?: string
          recommended_term_number?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "program_requirements_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "program_requirements_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      programs: {
        Row: {
          code: string | null
          created_at: string
          degree_level: string | null
          faculty_id: string
          id: string
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          degree_level?: string | null
          faculty_id: string
          id?: string
          name_ar: string
          name_en: string
        }
        Update: {
          code?: string | null
          created_at?: string
          degree_level?: string | null
          faculty_id?: string
          id?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "programs_faculty_id_fkey"
            columns: ["faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
        ]
      }
      question_bank: {
        Row: {
          choices: Json | null
          correct_answer: Json | null
          course_id: string
          created_at: string
          created_by: string | null
          difficulty: Database["public"]["Enums"]["question_difficulty"]
          id: string
          points: number
          prompt: string
          type: Database["public"]["Enums"]["question_type"]
        }
        ComputedFields: never
        Insert: {
          choices?: Json | null
          correct_answer?: Json | null
          course_id: string
          created_at?: string
          created_by?: string | null
          difficulty?: Database["public"]["Enums"]["question_difficulty"]
          id?: string
          points?: number
          prompt: string
          type: Database["public"]["Enums"]["question_type"]
        }
        Update: {
          choices?: Json | null
          correct_answer?: Json | null
          course_id?: string
          created_at?: string
          created_by?: string | null
          difficulty?: Database["public"]["Enums"]["question_difficulty"]
          id?: string
          points?: number
          prompt?: string
          type?: Database["public"]["Enums"]["question_type"]
        }
        Relationships: [
          {
            foreignKeyName: "question_bank_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_events: {
        Row: {
          bucket: string
          created_at: string
          id: string
          metadata: Json | null
          subject: string
          user_id: string | null
          weight: number
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: string
          metadata?: Json | null
          subject: string
          user_id?: string | null
          weight?: number
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          subject?: string
          user_id?: string | null
          weight?: number
        }
        Relationships: []
      }
      receipts: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          currency: string
          file_path: string | null
          generated_at: string
          id: string
          payment_record_id: string
          receipt_number: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after?: number
          created_at?: string
          currency?: string
          file_path?: string | null
          generated_at?: string
          id?: string
          payment_record_id: string
          receipt_number: string
          student_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          currency?: string
          file_path?: string | null
          generated_at?: string
          id?: string
          payment_record_id?: string
          receipt_number?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipts_payment_record_id_fkey"
            columns: ["payment_record_id"]
            isOneToOne: true
            referencedRelation: "payment_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receipts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "receipts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      request_history: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          decision: string | null
          from_stage: string | null
          id: string
          note: string | null
          request_id: string
          stage: string
          to_stage: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          decision?: string | null
          from_stage?: string | null
          id?: string
          note?: string | null
          request_id: string
          stage: string
          to_stage?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          decision?: string | null
          from_stage?: string | null
          id?: string
          note?: string | null
          request_id?: string
          stage?: string
          to_stage?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_history_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_payments: {
        Row: {
          amount: number
          confirmed_by: string | null
          created_at: string
          currency: string
          id: string
          paid_at: string | null
          reference: string | null
          request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          confirmed_by?: string | null
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          reference?: string | null
          request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          confirmed_by?: string | null
          created_at?: string
          currency?: string
          id?: string
          paid_at?: string | null
          reference?: string | null
          request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_payments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_stage_definitions: {
        Row: {
          approver_role: Database["public"]["Enums"]["app_role"]
          created_at: string
          id: string
          is_terminal: boolean
          label_ar: string
          label_en: string
          position: number
          request_type: Database["public"]["Enums"]["request_type"]
          requires_upload: boolean
          sla_days: number
          stage_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approver_role: Database["public"]["Enums"]["app_role"]
          created_at?: string
          id?: string
          is_terminal?: boolean
          label_ar: string
          label_en: string
          position: number
          request_type: Database["public"]["Enums"]["request_type"]
          requires_upload?: boolean
          sla_days?: number
          stage_key: string
          updated_at?: string
        }
        Update: {
          approver_role?: Database["public"]["Enums"]["app_role"]
          created_at?: string
          id?: string
          is_terminal?: boolean
          label_ar?: string
          label_en?: string
          position?: number
          request_type?: Database["public"]["Enums"]["request_type"]
          requires_upload?: boolean
          sla_days?: number
          stage_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      request_transitions: {
        Row: {
          allowed_roles: string[]
          created_at: string
          from_status: Database["public"]["Enums"]["request_status"]
          id: string
          request_type: Database["public"]["Enums"]["request_type"]
          to_status: Database["public"]["Enums"]["request_status"]
        }
        ComputedFields: never
        Insert: {
          allowed_roles?: string[]
          created_at?: string
          from_status: Database["public"]["Enums"]["request_status"]
          id?: string
          request_type: Database["public"]["Enums"]["request_type"]
          to_status: Database["public"]["Enums"]["request_status"]
        }
        Update: {
          allowed_roles?: string[]
          created_at?: string
          from_status?: Database["public"]["Enums"]["request_status"]
          id?: string
          request_type?: Database["public"]["Enums"]["request_type"]
          to_status?: Database["public"]["Enums"]["request_status"]
        }
        Relationships: []
      }
      requests: {
        Row: {
          assigned_to: string | null
          created_at: string
          current_stage: string
          description: string | null
          due_at: string | null
          escalated_at: string | null
          id: string
          metadata: Json | null
          requester_id: string
          status: Database["public"]["Enums"]["request_status"]
          student_id: string | null
          title: string
          type: Database["public"]["Enums"]["request_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          current_stage?: string
          description?: string | null
          due_at?: string | null
          escalated_at?: string | null
          id?: string
          metadata?: Json | null
          requester_id: string
          status?: Database["public"]["Enums"]["request_status"]
          student_id?: string | null
          title: string
          type: Database["public"]["Enums"]["request_type"]
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          current_stage?: string
          description?: string | null
          due_at?: string | null
          escalated_at?: string | null
          id?: string
          metadata?: Json | null
          requester_id?: string
          status?: Database["public"]["Enums"]["request_status"]
          student_id?: string | null
          title?: string
          type?: Database["public"]["Enums"]["request_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "requests_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      roles_permissions: {
        Row: {
          action: string
          id: string
          resource: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          action: string
          id?: string
          resource: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          action?: string
          id?: string
          resource?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      room_schedules: {
        Row: {
          created_at: string
          day_of_week: number
          end_time: string
          id: string
          notes: string | null
          offering_id: string
          room_id: string | null
          session_type: Database["public"]["Enums"]["session_type"]
          start_time: string
          updated_at: string
          weeks_end: number
          weeks_start: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_of_week: number
          end_time: string
          id?: string
          notes?: string | null
          offering_id: string
          room_id?: string | null
          session_type?: Database["public"]["Enums"]["session_type"]
          start_time: string
          updated_at?: string
          weeks_end?: number
          weeks_start?: number
        }
        Update: {
          created_at?: string
          day_of_week?: number
          end_time?: string
          id?: string
          notes?: string | null
          offering_id?: string
          room_id?: string | null
          session_type?: Database["public"]["Enums"]["session_type"]
          start_time?: string
          updated_at?: string
          weeks_end?: number
          weeks_start?: number
        }
        Relationships: [
          {
            foreignKeyName: "room_schedules_offering_id_fkey"
            columns: ["offering_id"]
            isOneToOne: false
            referencedRelation: "course_offerings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_schedules_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          building_id: string | null
          capacity: number
          created_at: string
          equipment: NonNullable<Json>
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["room_kind"]
          name_ar: string | null
          notes: string | null
          room_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          building_id?: string | null
          capacity?: number
          created_at?: string
          equipment?: NonNullable<Json>
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["room_kind"]
          name_ar?: string | null
          notes?: string | null
          room_number: string
          updated_at?: string
        }
        Update: {
          building_id?: string | null
          capacity?: number
          created_at?: string
          equipment?: NonNullable<Json>
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["room_kind"]
          name_ar?: string | null
          notes?: string | null
          room_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_building_id_fkey"
            columns: ["building_id"]
            isOneToOne: false
            referencedRelation: "buildings"
            referencedColumns: ["id"]
          },
        ]
      }
      scholarship_appeals: {
        Row: {
          award_id: string
          contact: string | null
          created_at: string
          decided_at: string | null
          id: string
          outcome_reason: string | null
          reviewer_id: string | null
          reviewer_notes: string | null
          statement: string
          status: Database["public"]["Enums"]["scholarship_appeal_status"]
          submitted_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          award_id: string
          contact?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          outcome_reason?: string | null
          reviewer_id?: string | null
          reviewer_notes?: string | null
          statement: string
          status?: Database["public"]["Enums"]["scholarship_appeal_status"]
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          award_id?: string
          contact?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          outcome_reason?: string | null
          reviewer_id?: string | null
          reviewer_notes?: string | null
          statement?: string
          status?: Database["public"]["Enums"]["scholarship_appeal_status"]
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholarship_appeals_award_id_fkey"
            columns: ["award_id"]
            isOneToOne: false
            referencedRelation: "scholarship_awards"
            referencedColumns: ["id"]
          },
        ]
      }
      scholarship_awards: {
        Row: {
          appeal_deadline: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          final_amount: number | null
          id: string
          invoice_line_id: string | null
          overlap_reason: string | null
          programme_id: string
          proposed_amount: number
          proposed_by: string | null
          status: Database["public"]["Enums"]["scholarship_award_status"]
          student_id: string
          term_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appeal_deadline?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          final_amount?: number | null
          id?: string
          invoice_line_id?: string | null
          overlap_reason?: string | null
          programme_id: string
          proposed_amount?: number
          proposed_by?: string | null
          status?: Database["public"]["Enums"]["scholarship_award_status"]
          student_id: string
          term_id: string
          updated_at?: string
        }
        Update: {
          appeal_deadline?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          final_amount?: number | null
          id?: string
          invoice_line_id?: string | null
          overlap_reason?: string | null
          programme_id?: string
          proposed_amount?: number
          proposed_by?: string | null
          status?: Database["public"]["Enums"]["scholarship_award_status"]
          student_id?: string
          term_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scholarship_awards_programme_id_fkey"
            columns: ["programme_id"]
            isOneToOne: false
            referencedRelation: "scholarship_programmes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scholarship_awards_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "scholarship_awards_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scholarship_awards_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      scholarship_programmes: {
        Row: {
          created_at: string
          created_by: string | null
          display_order: number
          ends_on: string | null
          funder: string | null
          id: string
          is_active: boolean
          kind: Database["public"]["Enums"]["scholarship_kind"]
          name_ar: string
          name_en: string
          seats_per_term: number
          starts_on: string | null
          updated_at: string
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          display_order?: number
          ends_on?: string | null
          funder?: string | null
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["scholarship_kind"]
          name_ar: string
          name_en: string
          seats_per_term?: number
          starts_on?: string | null
          updated_at?: string
          value?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_order?: number
          ends_on?: string | null
          funder?: string | null
          id?: string
          is_active?: boolean
          kind?: Database["public"]["Enums"]["scholarship_kind"]
          name_ar?: string
          name_en?: string
          seats_per_term?: number
          starts_on?: string | null
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      session_fingerprints: {
        Row: {
          created_at: string
          id: string
          ip_prefix: string
          last_seen_at: string
          status: string
          token_hash: string
          ua_hash: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip_prefix: string
          last_seen_at?: string
          status?: string
          token_hash: string
          ua_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ip_prefix?: string
          last_seen_at?: string
          status?: string
          token_hash?: string
          ua_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      student_balances: {
        Row: {
          created_at: string
          credit_amount: number
          currency: string
          id: string
          last_computed_at: string
          outstanding_balance: number
          paid_amount: number
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_amount?: number
          currency?: string
          id?: string
          last_computed_at?: string
          outstanding_balance?: number
          paid_amount?: number
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          credit_amount?: number
          currency?: string
          id?: string
          last_computed_at?: string
          outstanding_balance?: number
          paid_amount?: number
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_balances_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "student_balances_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: true
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_documents: {
        Row: {
          created_at: string
          file_path: string
          id: string
          kind: string
          status: string
          student_id: string
          title: string
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path: string
          id?: string
          kind?: string
          status?: string
          student_id: string
          title: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_path?: string
          id?: string
          kind?: string
          status?: string
          student_id?: string
          title?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_documents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "student_documents_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      student_id_cards: {
        Row: {
          card_number: string
          created_at: string
          expires_at: string | null
          id: string
          issued_at: string
          issued_by: string | null
          photo_path: string | null
          revoked_at: string | null
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          card_number: string
          created_at?: string
          expires_at?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          photo_path?: string | null
          revoked_at?: string | null
          student_id: string
          updated_at?: string
        }
        Update: {
          card_number?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          photo_path?: string | null
          revoked_at?: string | null
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_id_cards_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_id_cards_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "student_id_cards_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      students: {
        Row: {
          academic_stage: string | null
          admission_status: Database["public"]["Enums"]["admission_status"]
          created_at: string
          enrolled_at: string | null
          id: string
          national_id_enc: string | null
          national_id_hash: string | null
          national_id_keyver: number
          national_id_last4: string | null
          nationality: string | null
          program_id: string | null
          student_number: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_stage?: string | null
          admission_status?: Database["public"]["Enums"]["admission_status"]
          created_at?: string
          enrolled_at?: string | null
          id?: string
          national_id_enc?: string | null
          national_id_hash?: string | null
          national_id_keyver?: number
          national_id_last4?: string | null
          nationality?: string | null
          program_id?: string | null
          student_number: string
          updated_at?: string
          user_id: string
        }
        Update: {
          academic_stage?: string | null
          admission_status?: Database["public"]["Enums"]["admission_status"]
          created_at?: string
          enrolled_at?: string | null
          id?: string
          national_id_enc?: string | null
          national_id_hash?: string | null
          national_id_keyver?: number
          national_id_last4?: string | null
          nationality?: string | null
          program_id?: string | null
          student_number?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "students_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
      study_plan_courses: {
        Row: {
          course_id: string
          created_at: string
          id: string
          status: Database["public"]["Enums"]["study_plan_course_status"]
          study_plan_id: string
          term_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          status?: Database["public"]["Enums"]["study_plan_course_status"]
          study_plan_id: string
          term_id?: string | null
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          status?: Database["public"]["Enums"]["study_plan_course_status"]
          study_plan_id?: string
          term_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_plan_courses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_plan_courses_study_plan_id_fkey"
            columns: ["study_plan_id"]
            isOneToOne: false
            referencedRelation: "study_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_plan_courses_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      study_plans: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          notes: string | null
          program_id: string
          student_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          program_id: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          program_id?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "study_plans_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "study_plans_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "study_plans_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_messages: {
        Row: {
          attachment_path: string | null
          author_id: string
          body: string
          created_at: string
          id: string
          internal_note: boolean
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          author_id: string
          body: string
          created_at?: string
          id?: string
          internal_note?: boolean
          ticket_id: string
        }
        Update: {
          attachment_path?: string | null
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          internal_note?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          category: Database["public"]["Enums"]["support_ticket_category"]
          created_at: string
          id: string
          idempotency_key: string | null
          last_activity_at: string
          priority: Database["public"]["Enums"]["support_ticket_priority"]
          requester_id: string
          status: Database["public"]["Enums"]["support_ticket_status"]
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          category?: Database["public"]["Enums"]["support_ticket_category"]
          created_at?: string
          id?: string
          idempotency_key?: string | null
          last_activity_at?: string
          priority?: Database["public"]["Enums"]["support_ticket_priority"]
          requester_id: string
          status?: Database["public"]["Enums"]["support_ticket_status"]
          subject: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: Database["public"]["Enums"]["support_ticket_category"]
          created_at?: string
          id?: string
          idempotency_key?: string | null
          last_activity_at?: string
          priority?: Database["public"]["Enums"]["support_ticket_priority"]
          requester_id?: string
          status?: Database["public"]["Enums"]["support_ticket_status"]
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "support_tickets_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_answers: {
        Row: {
          choices: string[]
          id: string
          question_id: string
          rating: number | null
          response_id: string
          text_value: string | null
        }
        ComputedFields: never
        Insert: {
          choices?: string[]
          id?: string
          question_id: string
          rating?: number | null
          response_id: string
          text_value?: string | null
        }
        Update: {
          choices?: string[]
          id?: string
          question_id?: string
          rating?: number | null
          response_id?: string
          text_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "survey_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "survey_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_answers_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "survey_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_forms: {
        Row: {
          closes_at: string | null
          created_at: string
          created_by: string | null
          id: string
          intro_ar: string | null
          intro_en: string | null
          is_published: boolean
          kind: Database["public"]["Enums"]["survey_kind"]
          min_responses: number
          opens_at: string
          term_id: string | null
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          intro_ar?: string | null
          intro_en?: string | null
          is_published?: boolean
          kind: Database["public"]["Enums"]["survey_kind"]
          min_responses?: number
          opens_at?: string
          term_id?: string | null
          title_ar: string
          title_en: string
          updated_at?: string
        }
        Update: {
          closes_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          intro_ar?: string | null
          intro_en?: string | null
          is_published?: boolean
          kind?: Database["public"]["Enums"]["survey_kind"]
          min_responses?: number
          opens_at?: string
          term_id?: string | null
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_forms_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "academic_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_invitations: {
        Row: {
          course_id: string | null
          created_at: string
          form_id: string
          has_responded: boolean
          id: string
          responded_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          created_at?: string
          form_id: string
          has_responded?: boolean
          id?: string
          responded_at?: string | null
          user_id: string
        }
        Update: {
          course_id?: string | null
          created_at?: string
          form_id?: string
          has_responded?: boolean
          id?: string
          responded_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_invitations_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_invitations_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "survey_forms"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_questions: {
        Row: {
          created_at: string
          form_id: string
          id: string
          is_required: boolean
          kind: Database["public"]["Enums"]["survey_question_kind"]
          options: NonNullable<Json>
          ordinal: number
          prompt_ar: string
          prompt_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          form_id: string
          id?: string
          is_required?: boolean
          kind: Database["public"]["Enums"]["survey_question_kind"]
          options?: NonNullable<Json>
          ordinal: number
          prompt_ar: string
          prompt_en: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          form_id?: string
          id?: string
          is_required?: boolean
          kind?: Database["public"]["Enums"]["survey_question_kind"]
          options?: NonNullable<Json>
          ordinal?: number
          prompt_ar?: string
          prompt_en?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_questions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "survey_forms"
            referencedColumns: ["id"]
          },
        ]
      }
      survey_responses: {
        Row: {
          course_id: string | null
          form_id: string
          id: string
          submitted_at: string
        }
        ComputedFields: never
        Insert: {
          course_id?: string | null
          form_id: string
          id?: string
          submitted_at?: string
        }
        Update: {
          course_id?: string | null
          form_id?: string
          id?: string
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "survey_responses_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "survey_responses_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "survey_forms"
            referencedColumns: ["id"]
          },
        ]
      }
      transcripts: {
        Row: {
          generated_at: string
          id: string
          snapshot_json: NonNullable<Json>
          student_id: string
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          id?: string
          snapshot_json: NonNullable<Json>
          student_id: string
        }
        Update: {
          generated_at?: string
          id?: string
          snapshot_json?: NonNullable<Json>
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transcripts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "content_visibility"
            referencedColumns: ["student_id"]
          },
          {
            foreignKeyName: "transcripts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          scope_faculty_id: string | null
          scope_program_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          scope_faculty_id?: string | null
          scope_program_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          scope_faculty_id?: string | null
          scope_program_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_scope_faculty_id_fkey"
            columns: ["scope_faculty_id"]
            isOneToOne: false
            referencedRelation: "faculties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_roles_scope_program_id_fkey"
            columns: ["scope_program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      content_visibility: {
        Row: {
          course_id: string | null
          student_id: string | null
          student_user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      allocate_preference_round: {
        Args: { _actor?: string; _round_id: string }
        Returns: Json
      }
      can_read_course_file: { Args: { _path: string }; Returns: boolean }
      can_read_learning_scope: {
        Args: { _course: string; _targets: string[]; _term: string }
        Returns: boolean
      }
      claim_print_job: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          error_message: string | null
          id: string
          idempotency_key: string | null
          kind: string
          output_path: string | null
          params: NonNullable<Json>
          processed_items: number
          requested_by: string | null
          status: Database["public"]["Enums"]["print_job_status"]
          total_items: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "print_jobs"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decide_profile_change: {
        Args: {
          _actor?: string
          _approve: boolean
          _note?: string
          _request_id: string
        }
        Returns: {
          created_at: string
          current_value: string | null
          decided_at: string | null
          field: Database["public"]["Enums"]["profile_change_field"]
          id: string
          reason: string | null
          requested_value: string
          review_note: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["data_change_status"]
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "data_change_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      enroll_student_atomic: {
        Args: {
          _actor: string
          _course_id: string
          _missing?: string[]
          _overridden?: boolean
          _override_reason?: string
          _student_id: string
          _term_id: string
        }
        Returns: string
      }
      enrollment_passed: { Args: { _enrollment: string }; Returns: boolean }
      grade_points_for_letter: { Args: { _letter: string }; Returns: number }
      has_permission: {
        Args: { _action: string; _resource: string; _user_id: string }
        Returns: boolean
      }
      is_founder: { Args: { _uid: string }; Returns: boolean }
      is_intake_reviewer: { Args: { _uid: string }; Returns: boolean }
      is_registry_officer: { Args: { _uid: string }; Returns: boolean }
      is_support_agent: { Args: { _uid: string }; Returns: boolean }
      kb_search: {
        Args: { _match_count?: number; _min_similarity?: number; _query: Json }
        Returns: {
          chunk_id: string
          content: string
          document_id: string
          filename: string
          ordinal: number
          similarity: number
          title: string
        }[]
      }
      next_invoice_number: { Args: Record<PropertyKey, never>; Returns: string }
      next_receipt_number: { Args: Record<PropertyKey, never>; Returns: string }
      ops_claim_job_lease: {
        Args: { _correlation_id?: string; _job: string; _ttl_seconds: number }
        Returns: boolean
      }
      ops_prune_table: {
        Args: {
          _column: string
          _cutoff: string
          _limit: number
          _table: string
        }
        Returns: number
      }
      ops_release_job_lease: { Args: { _job: string }; Returns: undefined }
      revoke_user_sessions: { Args: { _user_id: string }; Returns: number }
      settle_payment_attempt: {
        Args: {
          _failure_reason?: string
          _payload?: Json
          _provider_code: string
          _provider_ref: string
          _status: string
        }
        Returns: Json
      }
      student_credits_earned: { Args: { _student_id: string }; Returns: number }
      substitute_candidates: {
        Args: { _session_id: string }
        Returns: {
          competency_match: boolean
          full_name: string
          matched_competencies: Database["public"]["Enums"]["competency_code"][]
          score: number
          taught_before: boolean
          user_id: string
        }[]
      }
      term_tuition_total: {
        Args: { _student_id: string; _term_id: string }
        Returns: number
      }
      unmet_prerequisites: {
        Args: { _course_id: string; _student_id: string }
        Returns: string[]
      }
    }
    Enums: {
      account_status: "guest" | "approved" | "rejected"
      admission_decision: "admit" | "reject" | "conditional"
      admission_status:
        | "submitted"
        | "under_review"
        | "conditional_accept"
        | "final_accept"
        | "rejected"
        | "draft"
        | "deferred"
      alumni_contact_channel: "email" | "phone" | "event" | "survey" | "other"
      alumni_outreach_status: "pending" | "approved" | "rejected"
      app_role:
        | "student"
        | "teacher"
        | "staff"
        | "trainer"
        | "company"
        | "super_admin"
        | "registrar"
        | "department_head"
        | "dean"
        | "student_affairs"
        | "exam_board"
        | "finance_staff"
        | "admin"
      attendance_status: "present" | "absent" | "late" | "excused"
      cms_page_type: "page" | "news"
      competency_code:
        | "management"
        | "marketing_sales"
        | "software_engineering"
        | "database_systems"
        | "networking_infrastructure"
      content_type: "text" | "file" | "video" | "mixed"
      data_change_status: "pending" | "approved" | "rejected" | "cancelled"
      email_status: "queued" | "sent" | "failed" | "skipped"
      fee_category:
        | "tuition"
        | "lab"
        | "library"
        | "technology"
        | "exam"
        | "housing"
        | "registration"
        | "waiver"
        | "scholarship"
        | "discount"
        | "other"
      intake_file_category:
        | "profile_photo"
        | "national_id_scan"
        | "academic_certificate"
        | "experience_certificate"
        | "resume"
      intake_status: "pending" | "approved" | "rejected"
      interview_mode: "in_person" | "online"
      interview_result: "pass" | "fail" | "inconclusive"
      interview_status: "scheduled" | "completed" | "cancelled"
      invoice_status:
        | "draft"
        | "issued"
        | "sent"
        | "partial"
        | "paid"
        | "overdue"
        | "cancelled"
      library_copy_condition:
        | "good"
        | "worn"
        | "damaged"
        | "missing"
        | "withdrawn"
      library_incident_type: "lost" | "damaged" | "write_off"
      library_loan_status: "active" | "returned"
      library_reservation_status:
        | "waiting"
        | "ready_for_pickup"
        | "cancelled"
        | "fulfilled"
      notification_source:
        | "sis"
        | "lms"
        | "exams"
        | "requests"
        | "system"
        | "mail"
      offer_response: "accepted" | "declined"
      offering_enrollment_status:
        | "draft"
        | "open"
        | "closed"
        | "waitlist"
        | "cancelled"
      payment_attempt_status:
        | "pending"
        | "succeeded"
        | "failed"
        | "expired"
        | "cancelled"
      payment_status:
        | "pending"
        | "confirmed"
        | "failed"
        | "refunded"
        | "cancelled"
        | "withdrawn"
      preference_item_outcome:
        | "pending"
        | "allocated"
        | "waitlisted"
        | "rejected"
      preference_round_status:
        | "draft"
        | "open"
        | "closed"
        | "allocated"
        | "published"
      preference_submission_status:
        | "draft"
        | "submitted"
        | "validated"
        | "under_review"
        | "confirmed"
        | "rejected"
      prerequisite_logic: "all" | "any"
      print_job_status: "pending" | "processing" | "done" | "failed"
      profile_change_field: "full_name_ar" | "full_name_en" | "email" | "phone"
      question_difficulty: "easy" | "medium" | "hard"
      question_type:
        | "mcq_single"
        | "mcq_multi"
        | "true_false"
        | "short_answer"
        | "essay"
      request_status: "open" | "in_review" | "approved" | "rejected" | "closed"
      request_type:
        | "document"
        | "grade_objection"
        | "grievance"
        | "scholarship"
        | "other"
        | "leave"
      requirement_category:
        | "core"
        | "major"
        | "elective"
        | "general"
        | "capstone"
      room_kind:
        | "classroom"
        | "lab"
        | "auditorium"
        | "studio"
        | "office"
        | "online"
      scholarship_appeal_status: "submitted" | "reviewed" | "upheld" | "denied"
      scholarship_award_status:
        | "proposed"
        | "approved"
        | "active"
        | "ended"
        | "revoked"
        | "rejected"
      scholarship_kind: "percentage" | "fixed" | "full_waiver"
      session_type: "lecture" | "lab" | "seminar" | "tutorial" | "exam"
      staff_department:
        | "student_affairs"
        | "examinations"
        | "registry"
        | "general"
      study_plan_course_status:
        | "planned"
        | "enrolled"
        | "completed"
        | "dropped"
        | "failed"
      support_ticket_category: "technical" | "academic" | "financial" | "other"
      support_ticket_priority: "low" | "normal" | "high" | "urgent"
      support_ticket_status:
        | "open"
        | "awaiting_student"
        | "answered"
        | "resolved"
        | "closed"
      survey_kind: "course_feedback" | "graduate"
      survey_question_kind: "rating" | "single_choice" | "multi_choice" | "text"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_status: ["guest", "approved", "rejected"],
      admission_decision: ["admit", "reject", "conditional"],
      admission_status: [
        "submitted",
        "under_review",
        "conditional_accept",
        "final_accept",
        "rejected",
        "draft",
        "deferred",
      ],
      alumni_contact_channel: ["email", "phone", "event", "survey", "other"],
      alumni_outreach_status: ["pending", "approved", "rejected"],
      app_role: [
        "student",
        "teacher",
        "staff",
        "trainer",
        "company",
        "super_admin",
        "registrar",
        "department_head",
        "dean",
        "student_affairs",
        "exam_board",
        "finance_staff",
        "admin",
      ],
      attendance_status: ["present", "absent", "late", "excused"],
      cms_page_type: ["page", "news"],
      competency_code: [
        "management",
        "marketing_sales",
        "software_engineering",
        "database_systems",
        "networking_infrastructure",
      ],
      content_type: ["text", "file", "video", "mixed"],
      data_change_status: ["pending", "approved", "rejected", "cancelled"],
      email_status: ["queued", "sent", "failed", "skipped"],
      fee_category: [
        "tuition",
        "lab",
        "library",
        "technology",
        "exam",
        "housing",
        "registration",
        "waiver",
        "scholarship",
        "discount",
        "other",
      ],
      intake_file_category: [
        "profile_photo",
        "national_id_scan",
        "academic_certificate",
        "experience_certificate",
        "resume",
      ],
      intake_status: ["pending", "approved", "rejected"],
      interview_mode: ["in_person", "online"],
      interview_result: ["pass", "fail", "inconclusive"],
      interview_status: ["scheduled", "completed", "cancelled"],
      invoice_status: [
        "draft",
        "issued",
        "sent",
        "partial",
        "paid",
        "overdue",
        "cancelled",
      ],
      library_copy_condition: [
        "good",
        "worn",
        "damaged",
        "missing",
        "withdrawn",
      ],
      library_incident_type: ["lost", "damaged", "write_off"],
      library_loan_status: ["active", "returned"],
      library_reservation_status: [
        "waiting",
        "ready_for_pickup",
        "cancelled",
        "fulfilled",
      ],
      notification_source: [
        "sis",
        "lms",
        "exams",
        "requests",
        "system",
        "mail",
      ],
      offer_response: ["accepted", "declined"],
      offering_enrollment_status: [
        "draft",
        "open",
        "closed",
        "waitlist",
        "cancelled",
      ],
      payment_attempt_status: [
        "pending",
        "succeeded",
        "failed",
        "expired",
        "cancelled",
      ],
      payment_status: [
        "pending",
        "confirmed",
        "failed",
        "refunded",
        "cancelled",
        "withdrawn",
      ],
      preference_item_outcome: [
        "pending",
        "allocated",
        "waitlisted",
        "rejected",
      ],
      preference_round_status: [
        "draft",
        "open",
        "closed",
        "allocated",
        "published",
      ],
      preference_submission_status: [
        "draft",
        "submitted",
        "validated",
        "under_review",
        "confirmed",
        "rejected",
      ],
      prerequisite_logic: ["all", "any"],
      print_job_status: ["pending", "processing", "done", "failed"],
      profile_change_field: ["full_name_ar", "full_name_en", "email", "phone"],
      question_difficulty: ["easy", "medium", "hard"],
      question_type: [
        "mcq_single",
        "mcq_multi",
        "true_false",
        "short_answer",
        "essay",
      ],
      request_status: ["open", "in_review", "approved", "rejected", "closed"],
      request_type: [
        "document",
        "grade_objection",
        "grievance",
        "scholarship",
        "other",
        "leave",
      ],
      requirement_category: [
        "core",
        "major",
        "elective",
        "general",
        "capstone",
      ],
      room_kind: [
        "classroom",
        "lab",
        "auditorium",
        "studio",
        "office",
        "online",
      ],
      scholarship_appeal_status: ["submitted", "reviewed", "upheld", "denied"],
      scholarship_award_status: [
        "proposed",
        "approved",
        "active",
        "ended",
        "revoked",
        "rejected",
      ],
      scholarship_kind: ["percentage", "fixed", "full_waiver"],
      session_type: ["lecture", "lab", "seminar", "tutorial", "exam"],
      staff_department: [
        "student_affairs",
        "examinations",
        "registry",
        "general",
      ],
      study_plan_course_status: [
        "planned",
        "enrolled",
        "completed",
        "dropped",
        "failed",
      ],
      support_ticket_category: ["technical", "academic", "financial", "other"],
      support_ticket_priority: ["low", "normal", "high", "urgent"],
      support_ticket_status: [
        "open",
        "awaiting_student",
        "answered",
        "resolved",
        "closed",
      ],
      survey_kind: ["course_feedback", "graduate"],
      survey_question_kind: ["rating", "single_choice", "multi_choice", "text"],
    },
  },
} as const
