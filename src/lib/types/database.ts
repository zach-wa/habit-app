// Hand-written mirror of supabase/migrations/0001_init_schema.sql, for the
// admin (service-role) Supabase client. Raw snake_case row shapes — the
// app's own domain types (src/lib/types.ts) are camelCase and mapped at the
// data-access boundary, not here.

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export interface Database {
  public: {
    Tables: {
      habits: {
        Row: {
          id: string;
          name: string;
          color: number;
          sort_order: number;
          created_at: string;
          archived_at: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          color: number;
          sort_order?: number;
          created_at?: string;
          archived_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["habits"]["Insert"]>;
        Relationships: [];
      };
      schedule_versions: {
        Row: {
          id: string;
          habit_id: string;
          effective_from: string;
          type: string;
          params: Json;
          times_per_period: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          habit_id: string;
          effective_from: string;
          type: string;
          params: Json;
          times_per_period?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["schedule_versions"]["Insert"]>;
        Relationships: [];
      };
      logs: {
        Row: {
          id: string;
          habit_id: string;
          date: string;
          count: number;
          is_skip: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          habit_id: string;
          date: string;
          count?: number;
          is_skip?: boolean;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["logs"]["Insert"]>;
        Relationships: [];
      };
      settings: {
        Row: {
          id: boolean;
          count_text_mode: string;
        };
        Insert: {
          id?: boolean;
          count_text_mode?: string;
        };
        Update: Partial<Database["public"]["Tables"]["settings"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
