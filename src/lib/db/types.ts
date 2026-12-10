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
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ad_events: {
        Row: {
          business_id: string | null
          created_at: string
          id: number
          kind: Database["public"]["Enums"]["ad_event_kind"]
          place_id: string
          place_name: string
          profile_id: string
          zone_key: string | null
        }
        Insert: {
          /** Required for new rows; a trigger fills place_id and place_name from it. */
          business_id: string
          created_at?: string
          id?: never
          kind: Database["public"]["Enums"]["ad_event_kind"]
          place_id?: string
          place_name?: string
          profile_id?: string
          zone_key?: string | null
        }
        Update: {
          business_id?: string | null
          created_at?: string
          id?: never
          kind?: Database["public"]["Enums"]["ad_event_kind"]
          place_id?: string
          place_name?: string
          profile_id?: string
          zone_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ad_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ad_events_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ad_settings: {
        Row: {
          cpc_usd: number
          cpm_usd: number
          enabled: boolean
          every_n_posts: number
          id: number
          label: string
          max_distance_km: number
          max_results: number
          updated_at: string
        }
        Insert: {
          cpc_usd?: number
          cpm_usd?: number
          enabled?: boolean
          every_n_posts?: number
          id?: number
          label?: string
          max_distance_km?: number
          max_results?: number
          updated_at?: string
        }
        Update: {
          cpc_usd?: number
          cpm_usd?: number
          enabled?: boolean
          every_n_posts?: number
          id?: number
          label?: string
          max_distance_km?: number
          max_results?: number
          updated_at?: string
        }
        Relationships: []
      }
      account_roles: {
        Row: {
          profile_id: string
          role: Database["public"]["Enums"]["account_role"]
          updated_at: string
        }
        Insert: {
          profile_id: string
          role?: Database["public"]["Enums"]["account_role"]
          updated_at?: string
        }
        Update: {
          profile_id?: string
          role?: Database["public"]["Enums"]["account_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_roles_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          address: string
          approved_at: string | null
          category: Database["public"]["Enums"]["business_category"]
          created_at: string
          id: string
          latitude: number
          logo_path: string | null
          longitude: number
          name: string
          owner_id: string
          phone: string | null
          review_note: string | null
          status: Database["public"]["Enums"]["business_status"]
          updated_at: string
          website: string | null
        }
        Insert: {
          address: string
          approved_at?: string | null
          category: Database["public"]["Enums"]["business_category"]
          created_at?: string
          id?: string
          latitude: number
          logo_path?: string | null
          longitude: number
          name: string
          owner_id?: string
          phone?: string | null
          review_note?: string | null
          status?: Database["public"]["Enums"]["business_status"]
          updated_at?: string
          website?: string | null
        }
        Update: {
          address?: string
          approved_at?: string | null
          category?: Database["public"]["Enums"]["business_category"]
          created_at?: string
          id?: string
          latitude?: number
          logo_path?: string | null
          longitude?: number
          name?: string
          owner_id?: string
          phone?: string | null
          review_note?: string | null
          status?: Database["public"]["Enums"]["business_status"]
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "businesses_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      albums: {
        Row: {
          cover_memory_id: string | null
          created_at: string
          description: string | null
          id: string
          pet_id: string
          title: string
          updated_at: string
        }
        Insert: {
          cover_memory_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          pet_id: string
          title: string
          updated_at?: string
        }
        Update: {
          cover_memory_id?: string | null
          created_at?: string
          description?: string | null
          id?: string
          pet_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "albums_cover_memory_id_fkey"
            columns: ["cover_memory_id"]
            isOneToOne: false
            referencedRelation: "memories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "albums_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          created_at: string
          id: string
          location: string | null
          notes: string | null
          pet_id: string
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["appointment_type"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          location?: string | null
          notes?: string | null
          pet_id: string
          starts_at: string
          title: string
          type: Database["public"]["Enums"]["appointment_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          location?: string | null
          notes?: string | null
          pet_id?: string
          starts_at?: string
          title?: string
          type?: Database["public"]["Enums"]["appointment_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      memories: {
        Row: {
          album_id: string | null
          created_at: string
          description: string | null
          happened_at: string
          id: string
          media_duration_seconds: number | null
          media_path: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          pet_id: string
          title: string
          updated_at: string
        }
        Insert: {
          album_id?: string | null
          created_at?: string
          description?: string | null
          happened_at?: string
          id?: string
          media_duration_seconds?: number | null
          media_path?: string | null
          media_type: Database["public"]["Enums"]["media_type"]
          pet_id: string
          title: string
          updated_at?: string
        }
        Update: {
          album_id?: string | null
          created_at?: string
          description?: string | null
          happened_at?: string
          id?: string
          media_duration_seconds?: number | null
          media_path?: string | null
          media_type?: Database["public"]["Enums"]["media_type"]
          pet_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "memories_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memories_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      memory_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          memory_id: string
          updated_at: string
        }
        Insert: {
          author_id?: string
          body: string
          created_at?: string
          id?: string
          memory_id: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          memory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "memory_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memory_comments_memory_id_fkey"
            columns: ["memory_id"]
            isOneToOne: false
            referencedRelation: "memories"
            referencedColumns: ["id"]
          },
        ]
      }
      memory_likes: {
        Row: {
          created_at: string
          memory_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          memory_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          memory_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memory_likes_memory_id_fkey"
            columns: ["memory_id"]
            isOneToOne: false
            referencedRelation: "memories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "memory_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          actor_id: string | null
          appointment_id: string | null
          comment_id: string | null
          created_at: string
          id: string
          memory_id: string | null
          pet_id: string
          read_at: string | null
          recipient_id: string
          remind_for: string | null
          type: Database["public"]["Enums"]["notification_type"]
        }
        Insert: {
          actor_id?: string | null
          appointment_id?: string | null
          comment_id?: string | null
          created_at?: string
          id?: string
          memory_id?: string | null
          pet_id: string
          read_at?: string | null
          recipient_id: string
          remind_for: string | null
          type: Database["public"]["Enums"]["notification_type"]
        }
        Update: {
          actor_id?: string | null
          appointment_id?: string | null
          comment_id?: string | null
          created_at?: string
          id?: string
          memory_id?: string | null
          pet_id?: string
          read_at?: string | null
          recipient_id?: string
          remind_for?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "memory_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_memory_id_fkey"
            columns: ["memory_id"]
            isOneToOne: false
            referencedRelation: "memories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pet_follows: {
        Row: {
          created_at: string
          follower_id: string
          pet_id: string
        }
        Insert: {
          created_at?: string
          follower_id: string
          pet_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          pet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pet_follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pet_follows_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
      pets: {
        Row: {
          avatar_path: string | null
          bio: string
          birthday: string | null
          created_at: string
          id: string
          name: string
          owner_id: string
          species: Database["public"]["Enums"]["pet_species"]
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          bio?: string
          birthday?: string | null
          created_at?: string
          id?: string
          name: string
          owner_id: string
          species: Database["public"]["Enums"]["pet_species"]
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          bio?: string
          birthday?: string | null
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          species?: Database["public"]["Enums"]["pet_species"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pets_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          bio: string
          created_at: string
          handle: string
          id: string
          location: string | null
          name: string
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          bio?: string
          created_at?: string
          handle: string
          id: string
          location?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          bio?: string
          created_at?: string
          handle?: string
          id?: string
          location?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      reminder_settings: {
        Row: {
          emails_enabled: boolean
          enabled: boolean
          profile_id: string
          updated_at: string
        }
        Insert: {
          emails_enabled?: boolean
          enabled?: boolean
          profile_id: string
          updated_at?: string
        }
        Update: {
          emails_enabled?: boolean
          enabled?: boolean
          profile_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      reports: {
        Row: {
          comment_id: string | null
          content_excerpt: string | null
          content_owner_id: string | null
          created_at: string
          details: string | null
          id: string
          memory_id: string | null
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_id: string
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["report_status"]
          target_type: Database["public"]["Enums"]["report_target"]
        }
        Insert: {
          comment_id?: string | null
          content_excerpt?: string | null
          content_owner_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          memory_id?: string | null
          reason: Database["public"]["Enums"]["report_reason"]
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_type: Database["public"]["Enums"]["report_target"]
        }
        Update: {
          comment_id?: string | null
          content_excerpt?: string | null
          content_owner_id?: string | null
          created_at?: string
          details?: string | null
          id?: string
          memory_id?: string | null
          reason?: Database["public"]["Enums"]["report_reason"]
          reporter_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["report_status"]
          target_type?: Database["public"]["Enums"]["report_target"]
        }
        Relationships: []
      }
      vaccines: {
        Row: {
          applied_at: string | null
          created_at: string
          id: string
          name: string
          next_due_at: string | null
          notes: string | null
          pet_id: string
          updated_at: string
        }
        Insert: {
          applied_at?: string | null
          created_at?: string
          id?: string
          name: string
          next_due_at?: string | null
          notes?: string | null
          pet_id: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          created_at?: string
          id?: string
          name?: string
          next_due_at?: string | null
          notes?: string | null
          pet_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vaccines_pet_id_fkey"
            columns: ["pet_id"]
            isOneToOne: false
            referencedRelation: "pets"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ad_stats: {
        Args: never
        Returns: {
          clicks: number
          impressions: number
          place_id: string
          place_name: string
          viewers: number
        }[]
      }
      business_daily_stats: {
        Args: never
        Returns: {
          business_id: string
          clicks: number
          day: string
          impressions: number
        }[]
      }
      can_manage_business: { Args: { target_business_id: string }; Returns: boolean }
      current_account_role: {
        Args: never
        Returns: Database["public"]["Enums"]["account_role"]
      }
      is_ad_admin: { Args: never; Returns: boolean }
      is_pet_owner: { Args: { target_pet_id: string }; Returns: boolean }
      moderate_report: {
        Args: { action: string; target_report_id: string }
        Returns: undefined
      }
      sync_my_reminders: { Args: never; Returns: number }
      nearby_businesses: {
        Args: { user_lat: number; user_lng: number }
        Returns: {
          address: string
          category: Database["public"]["Enums"]["business_category"]
          distance_km: number
          id: string
          latitude: number
          logo_path: string | null
          longitude: number
          name: string
          phone: string | null
          website: string | null
        }[]
      }
      path_pet_id: { Args: { object_name: string }; Returns: string }
    }
    Enums: {
      ad_event_kind: "impression" | "click"
      account_role: "user" | "business" | "superadmin"
      appointment_type: "vet" | "grooming" | "vaccination"
      business_category: "vet" | "pet_shop" | "grooming" | "other"
      business_status: "pending" | "approved" | "paused" | "rejected"
      media_type: "image" | "video" | "audio" | "text"
      report_reason: "spam" | "inappropriate" | "harassment" | "other"
      report_status: "pending" | "hidden" | "deleted" | "kept"
      report_target: "memory" | "comment"
      notification_type: "follow" | "like" | "comment" | "reminder"
      pet_species: "dog" | "cat" | "rabbit" | "bird" | "other"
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      ad_event_kind: ["impression", "click"],
      account_role: ["user", "business", "superadmin"],
      appointment_type: ["vet", "grooming", "vaccination"],
      business_category: ["vet", "pet_shop", "grooming", "other"],
      business_status: ["pending", "approved", "paused", "rejected"],
      media_type: ["image", "video", "audio", "text"],
      report_reason: ["spam", "inappropriate", "harassment", "other"],
      report_status: ["pending", "hidden", "deleted", "kept"],
      report_target: ["memory", "comment"],
      notification_type: ["follow", "like", "comment", "reminder"],
      pet_species: ["dog", "cat", "rabbit", "bird", "other"],
    },
  },
} as const
