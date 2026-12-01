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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      api_usage: {
        Row: {
          account_checked_at: string | null
          account_lease_until: string | null
          block_reason: string | null
          blocked_until: string | null
          count: number
          day: string
          provider: string
        }
        Insert: {
          account_checked_at?: string | null
          account_lease_until?: string | null
          block_reason?: string | null
          blocked_until?: string | null
          count?: number
          day: string
          provider: string
        }
        Update: {
          account_checked_at?: string | null
          account_lease_until?: string | null
          block_reason?: string | null
          blocked_until?: string | null
          count?: number
          day?: string
          provider?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      flight_alerts: {
        Row: {
          callmebot_apikey: string | null
          checked_baggage: string | null
          created_at: string
          depart_from: string | null
          depart_to: string | null
          departure_date: string | null
          destination: string
          destination_type: string
          frequency: string
          id: string
          last_checked_at: string | null
          last_notified_at: string | null
          last_offers: Json | null
          last_price: number | null
          last_serpapi_at: string | null
          max_stops: string | null
          month_stats: Json | null
          notify_channel: string
          origin: string
          return_date: string | null
          search_mode: string
          serpapi_status: string | null
          status: string
          target_price: number
          trip_days: number | null
          trip_days_flex: number
          trip_name: string | null
          updated_at: string
          user_email: string
          user_id: string | null
          whatsapp_phone: string | null
        }
        Insert: {
          callmebot_apikey?: string | null
          checked_baggage?: string | null
          created_at?: string
          depart_from?: string | null
          depart_to?: string | null
          departure_date?: string | null
          destination: string
          destination_type?: string
          frequency?: string
          id?: string
          last_checked_at?: string | null
          last_notified_at?: string | null
          last_offers?: Json | null
          last_price?: number | null
          last_serpapi_at?: string | null
          max_stops?: string | null
          month_stats?: Json | null
          notify_channel?: string
          origin: string
          return_date?: string | null
          search_mode?: string
          serpapi_status?: string | null
          status?: string
          target_price: number
          trip_days?: number | null
          trip_days_flex?: number
          trip_name?: string | null
          updated_at?: string
          user_email: string
          user_id?: string | null
          whatsapp_phone?: string | null
        }
        Update: {
          callmebot_apikey?: string | null
          checked_baggage?: string | null
          created_at?: string
          depart_from?: string | null
          depart_to?: string | null
          departure_date?: string | null
          destination?: string
          destination_type?: string
          frequency?: string
          id?: string
          last_checked_at?: string | null
          last_notified_at?: string | null
          last_offers?: Json | null
          last_price?: number | null
          last_serpapi_at?: string | null
          max_stops?: string | null
          month_stats?: Json | null
          notify_channel?: string
          origin?: string
          return_date?: string | null
          search_mode?: string
          serpapi_status?: string | null
          status?: string
          target_price?: number
          trip_days?: number | null
          trip_days_flex?: number
          trip_name?: string | null
          updated_at?: string
          user_email?: string
          user_id?: string | null
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
      flight_price_history: {
        Row: {
          airline: string | null
          alert_id: string
          checked_at: string
          depart_at: string | null
          destination: string | null
          duration_minutes: number | null
          id: string
          link: string | null
          price: number
          return_at: string | null
          source: string
          stops: number | null
        }
        Insert: {
          airline?: string | null
          alert_id: string
          checked_at?: string
          depart_at?: string | null
          destination?: string | null
          duration_minutes?: number | null
          id?: string
          link?: string | null
          price: number
          return_at?: string | null
          source: string
          stops?: number | null
        }
        Update: {
          airline?: string | null
          alert_id?: string
          checked_at?: string
          depart_at?: string | null
          destination?: string | null
          duration_minutes?: number | null
          id?: string
          link?: string | null
          price?: number
          return_at?: string | null
          source?: string
          stops?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "flight_price_history_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "flight_alerts"
            referencedColumns: ["id"]
          },
        ]
      }
      hotel_alerts: {
        Row: {
          adults: number
          check_in: string | null
          check_out: string | null
          children_ages: number[]
          created_at: string
          currency: string
          depart_from: string | null
          depart_to: string | null
          fail_count: number
          frequency: string
          hotel_id: string
          id: string
          last_checked_at: string | null
          last_error: string | null
          last_notified_at: string | null
          last_notified_price: number | null
          last_price: number | null
          last_promo_text: string | null
          last_result: Json | null
          next_check_at: string | null
          nights_max: number | null
          nights_min: number | null
          notify_channel: string | null
          rooms: number
          search_mode: string
          status: string
          target_price: number | null
          target_type: string
          trip_name: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          adults?: number
          check_in?: string | null
          check_out?: string | null
          children_ages?: number[]
          created_at?: string
          currency?: string
          depart_from?: string | null
          depart_to?: string | null
          fail_count?: number
          frequency?: string
          hotel_id: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_notified_at?: string | null
          last_notified_price?: number | null
          last_price?: number | null
          last_promo_text?: string | null
          last_result?: Json | null
          next_check_at?: string | null
          nights_max?: number | null
          nights_min?: number | null
          notify_channel?: string | null
          rooms?: number
          search_mode?: string
          status?: string
          target_price?: number | null
          target_type?: string
          trip_name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          adults?: number
          check_in?: string | null
          check_out?: string | null
          children_ages?: number[]
          created_at?: string
          currency?: string
          depart_from?: string | null
          depart_to?: string | null
          fail_count?: number
          frequency?: string
          hotel_id?: string
          id?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_notified_at?: string | null
          last_notified_price?: number | null
          last_price?: number | null
          last_promo_text?: string | null
          last_result?: Json | null
          next_check_at?: string | null
          nights_max?: number | null
          nights_min?: number | null
          notify_channel?: string | null
          rooms?: number
          search_mode?: string
          status?: string
          target_price?: number | null
          target_type?: string
          trip_name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hotel_alerts_hotel_id_fkey"
            columns: ["hotel_id"]
            isOneToOne: false
            referencedRelation: "hotels"
            referencedColumns: ["id"]
          },
        ]
      }
      hotel_fetch_log: {
        Row: {
          block_reason: string | null
          blocked_until: string | null
          count: number
          day: string
          hotel_id: string
        }
        Insert: {
          block_reason?: string | null
          blocked_until?: string | null
          count?: number
          day?: string
          hotel_id: string
        }
        Update: {
          block_reason?: string | null
          blocked_until?: string | null
          count?: number
          day?: string
          hotel_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hotel_fetch_log_hotel_id_fkey"
            columns: ["hotel_id"]
            isOneToOne: false
            referencedRelation: "hotels"
            referencedColumns: ["id"]
          },
        ]
      }
      hotel_price_history: {
        Row: {
          alert_id: string
          check_in: string | null
          check_out: string | null
          checked_at: string
          currency: string | null
          id: string
          price_night: number | null
          price_total: number | null
          promo_text: string | null
          raw: Json | null
          source: string
          source_type: string | null
          url: string | null
        }
        Insert: {
          alert_id: string
          check_in?: string | null
          check_out?: string | null
          checked_at?: string
          currency?: string | null
          id?: string
          price_night?: number | null
          price_total?: number | null
          promo_text?: string | null
          raw?: Json | null
          source: string
          source_type?: string | null
          url?: string | null
        }
        Update: {
          alert_id?: string
          check_in?: string | null
          check_out?: string | null
          checked_at?: string
          currency?: string | null
          id?: string
          price_night?: number | null
          price_total?: number | null
          promo_text?: string | null
          raw?: Json | null
          source?: string
          source_type?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hotel_price_history_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "hotel_alerts"
            referencedColumns: ["id"]
          },
        ]
      }
      hotel_saved_offers: {
        Row: {
          alert_id: string | null
          check_in: string | null
          check_out: string | null
          created_at: string
          hotel_id: string | null
          id: string
          note: string | null
          price: number | null
          source: string | null
          source_type: string | null
          url: string | null
          user_id: string
        }
        Insert: {
          alert_id?: string | null
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          hotel_id?: string | null
          id?: string
          note?: string | null
          price?: number | null
          source?: string | null
          source_type?: string | null
          url?: string | null
          user_id: string
        }
        Update: {
          alert_id?: string | null
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          hotel_id?: string | null
          id?: string
          note?: string | null
          price?: number | null
          source?: string | null
          source_type?: string | null
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hotel_saved_offers_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "hotel_alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hotel_saved_offers_hotel_id_fkey"
            columns: ["hotel_id"]
            isOneToOne: false
            referencedRelation: "hotels"
            referencedColumns: ["id"]
          },
        ]
      }
      hotels: {
        Row: {
          address: string | null
          booking_engine: string | null
          booking_engine_id: string | null
          city: string | null
          country: string | null
          created_at: string
          id: string
          lat: number | null
          lon: number | null
          name: string
          official_checked_at: string | null
          official_reason: string | null
          official_source: string | null
          official_status: string
          official_url: string | null
          osm_id: number | null
          osm_type: string | null
          tripadvisor_key: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          address?: string | null
          booking_engine?: string | null
          booking_engine_id?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          lon?: number | null
          name: string
          official_checked_at?: string | null
          official_reason?: string | null
          official_source?: string | null
          official_status?: string
          official_url?: string | null
          osm_id?: number | null
          osm_type?: string | null
          tripadvisor_key?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          booking_engine?: string | null
          booking_engine_id?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          lon?: number | null
          name?: string
          official_checked_at?: string | null
          official_reason?: string | null
          official_source?: string | null
          official_status?: string
          official_url?: string | null
          osm_id?: number | null
          osm_type?: string | null
          tripadvisor_key?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          callmebot_apikey: string | null
          created_at: string
          notify_channel: string
          preferred_search_engine: string
          updated_at: string
          user_id: string
          whatsapp_phone: string | null
        }
        Insert: {
          callmebot_apikey?: string | null
          created_at?: string
          notify_channel?: string
          preferred_search_engine?: string
          updated_at?: string
          user_id: string
          whatsapp_phone?: string | null
        }
        Update: {
          callmebot_apikey?: string | null
          created_at?: string
          notify_channel?: string
          preferred_search_engine?: string
          updated_at?: string
          user_id?: string
          whatsapp_phone?: string | null
        }
        Relationships: []
      }
      route_price_stats: {
        Row: {
          avg_price: number
          destination: string
          min_price: number
          month: string
          origin: string
          sample_date: string
          samples: number
          updated_at: string
        }
        Insert: {
          avg_price: number
          destination: string
          min_price: number
          month: string
          origin: string
          sample_date?: string
          samples?: number
          updated_at?: string
        }
        Update: {
          avg_price?: number
          destination?: string
          min_price?: number
          month?: string
          origin?: string
          sample_date?: string
          samples?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      serpapi_reserve: {
        Args: {
          p_action: string
          p_alert_id?: string
          p_daily_alert?: boolean
          p_reason?: string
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
    Enums: {},
  },
} as const
