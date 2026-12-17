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
        ComputedFields: never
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
      app_erros: {
        Row: {
          aparelho: string | null
          criado_em: string
          detalhe: string | null
          id: number
          instalado: boolean | null
          mensagem: string
          pagina: string | null
          resolvido: boolean
          resolvido_em: string | null
          tipo: string
          user_id: string | null
          versao: string | null
        }
        ComputedFields: never
        Insert: {
          aparelho?: string | null
          criado_em?: string
          detalhe?: string | null
          id?: number
          instalado?: boolean | null
          mensagem: string
          pagina?: string | null
          resolvido?: boolean
          resolvido_em?: string | null
          tipo: string
          user_id?: string | null
          versao?: string | null
        }
        Update: {
          aparelho?: string | null
          criado_em?: string
          detalhe?: string | null
          id?: number
          instalado?: boolean | null
          mensagem?: string
          pagina?: string | null
          resolvido?: boolean
          resolvido_em?: string | null
          tipo?: string
          user_id?: string | null
          versao?: string | null
        }
        Relationships: []
      }
      app_settings: {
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
      blocked_contacts: {
        Row: {
          created_at: string
          id: string
          kind: string
          note: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          value: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          value?: string
        }
        Relationships: []
      }
      callmebot_pedidos: {
        Row: {
          criado_em: string
          id: number
          url: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id: number
          url: string
        }
        Update: {
          criado_em?: string
          id?: number
          url?: string
        }
        Relationships: []
      }
      cruise_alert_history: {
        Row: {
          alert_id: string
          checked_at: string
          currency: string
          dia: string
          id: number
          observed_at: string | null
          price: number
          sailing_id: string | null
          source: string | null
          source_url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alert_id: string
          checked_at?: string
          currency: string
          dia: string
          id?: number
          observed_at?: string | null
          price: number
          sailing_id?: string | null
          source?: string | null
          source_url?: string | null
          user_id: string
        }
        Update: {
          alert_id?: string
          checked_at?: string
          currency?: string
          dia?: string
          id?: number
          observed_at?: string | null
          price?: number
          sailing_id?: string | null
          source?: string | null
          source_url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cruise_alert_history_alert_id_fkey"
            columns: ["alert_id"]
            isOneToOne: false
            referencedRelation: "cruise_alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cruise_alert_history_sailing_id_fkey"
            columns: ["sailing_id"]
            isOneToOne: false
            referencedRelation: "cruise_sailings"
            referencedColumns: ["id"]
          },
        ]
      }
      cruise_alerts: {
        Row: {
          adults: number
          best_sailing_id: string | null
          cabin_type: string
          cabins: number
          children_ages: number[]
          created_at: string
          currency: string
          id: string
          label: string
          last_checked_at: string | null
          last_notified_at: string | null
          last_notified_price: number | null
          last_price: number | null
          last_price_currency: string | null
          monitor_until: string | null
          notify_channel: string | null
          sailing_id: string | null
          search: NonNullable<Json>
          status: string
          target_basis: string
          target_price: number | null
          trip_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          adults?: number
          best_sailing_id?: string | null
          cabin_type?: string
          cabins?: number
          children_ages?: number[]
          created_at?: string
          currency?: string
          id?: string
          label: string
          last_checked_at?: string | null
          last_notified_at?: string | null
          last_notified_price?: number | null
          last_price?: number | null
          last_price_currency?: string | null
          monitor_until?: string | null
          notify_channel?: string | null
          sailing_id?: string | null
          search?: NonNullable<Json>
          status?: string
          target_basis?: string
          target_price?: number | null
          trip_name?: string | null
          user_id: string
        }
        Update: {
          adults?: number
          best_sailing_id?: string | null
          cabin_type?: string
          cabins?: number
          children_ages?: number[]
          created_at?: string
          currency?: string
          id?: string
          label?: string
          last_checked_at?: string | null
          last_notified_at?: string | null
          last_notified_price?: number | null
          last_price?: number | null
          last_price_currency?: string | null
          monitor_until?: string | null
          notify_channel?: string | null
          sailing_id?: string | null
          search?: NonNullable<Json>
          status?: string
          target_basis?: string
          target_price?: number | null
          trip_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cruise_alerts_best_sailing_id_fkey"
            columns: ["best_sailing_id"]
            isOneToOne: false
            referencedRelation: "cruise_sailings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cruise_alerts_sailing_id_fkey"
            columns: ["sailing_id"]
            isOneToOne: false
            referencedRelation: "cruise_sailings"
            referencedColumns: ["id"]
          },
        ]
      }
      cruise_prices: {
        Row: {
          basis: string
          currency: string
          id: string
          observed_at: string
          price: number
          sailing_id: string | null
          ship_id: string | null
          source: string
          source_url: string | null
        }
        ComputedFields: never
        Insert: {
          basis?: string
          currency: string
          id?: string
          observed_at?: string
          price: number
          sailing_id?: string | null
          ship_id?: string | null
          source: string
          source_url?: string | null
        }
        Update: {
          basis?: string
          currency?: string
          id?: string
          observed_at?: string
          price?: number
          sailing_id?: string | null
          ship_id?: string | null
          source?: string
          source_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cruise_prices_sailing_id_fkey"
            columns: ["sailing_id"]
            isOneToOne: false
            referencedRelation: "cruise_sailings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cruise_prices_ship_id_fkey"
            columns: ["ship_id"]
            isOneToOne: false
            referencedRelation: "cruise_ships"
            referencedColumns: ["id"]
          },
        ]
      }
      cruise_sailings: {
        Row: {
          brazil_role: string | null
          disembark_country: string | null
          disembark_date: string | null
          disembark_port: string | null
          embark_country: string | null
          embark_date: string
          embark_port: string
          id: string
          itinerary: string[]
          kind: string
          line: string
          nights: number | null
          notes: string | null
          official_url: string | null
          region: string
          sailing_key: string
          ship: string
          source_url: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          brazil_role?: string | null
          disembark_country?: string | null
          disembark_date?: string | null
          disembark_port?: string | null
          embark_country?: string | null
          embark_date: string
          embark_port: string
          id?: string
          itinerary?: string[]
          kind?: string
          line: string
          nights?: number | null
          notes?: string | null
          official_url?: string | null
          region?: string
          sailing_key: string
          ship: string
          source_url: string
          updated_at?: string
        }
        Update: {
          brazil_role?: string | null
          disembark_country?: string | null
          disembark_date?: string | null
          disembark_port?: string | null
          embark_country?: string | null
          embark_date?: string
          embark_port?: string
          id?: string
          itinerary?: string[]
          kind?: string
          line?: string
          nights?: number | null
          notes?: string | null
          official_url?: string | null
          region?: string
          sailing_key?: string
          ship?: string
          source_url?: string
          updated_at?: string
        }
        Relationships: []
      }
      cruise_ships: {
        Row: {
          first_brazil_port: string | null
          home_ports: string[]
          id: string
          last_brazil_port: string | null
          line: string
          notes: string | null
          price_currency: string | null
          price_from: number | null
          price_note: string | null
          price_source_url: string | null
          season_end: string | null
          season_start: string | null
          ship: string
          source_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          first_brazil_port?: string | null
          home_ports?: string[]
          id?: string
          last_brazil_port?: string | null
          line: string
          notes?: string | null
          price_currency?: string | null
          price_from?: number | null
          price_note?: string | null
          price_source_url?: string | null
          season_end?: string | null
          season_start?: string | null
          ship: string
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          first_brazil_port?: string | null
          home_ports?: string[]
          id?: string
          last_brazil_port?: string | null
          line?: string
          notes?: string | null
          price_currency?: string | null
          price_from?: number | null
          price_note?: string | null
          price_source_url?: string | null
          season_end?: string | null
          season_start?: string | null
          ship?: string
          source_url?: string | null
          updated_at?: string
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
          monitor_until: string | null
          month_stats: Json | null
          notify_channel: string
          origin: string
          passengers: number
          return_date: string | null
          search_mode: string
          serpapi_status: string | null
          status: string
          target_price: number
          target_type: string
          trip_days: number | null
          trip_days_flex: number
          trip_name: string | null
          updated_at: string
          user_email: string
          user_id: string | null
          whatsapp_phone: string | null
        }
        ComputedFields: never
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
          monitor_until?: string | null
          month_stats?: Json | null
          notify_channel?: string
          origin: string
          passengers?: number
          return_date?: string | null
          search_mode?: string
          serpapi_status?: string | null
          status?: string
          target_price: number
          target_type?: string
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
          monitor_until?: string | null
          month_stats?: Json | null
          notify_channel?: string
          origin?: string
          passengers?: number
          return_date?: string | null
          search_mode?: string
          serpapi_status?: string | null
          status?: string
          target_price?: number
          target_type?: string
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
        ComputedFields: never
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
          monitor_until: string | null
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
        ComputedFields: never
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
          monitor_until?: string | null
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
          monitor_until?: string | null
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
          booking_checked_at: string | null
          booking_engine: string | null
          booking_engine_id: string | null
          booking_name: string | null
          booking_status: string | null
          booking_url: string | null
          city: string | null
          country: string | null
          created_at: string
          id: string
          lat: number | null
          links_auto: Json | null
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
        ComputedFields: never
        Insert: {
          address?: string | null
          booking_checked_at?: string | null
          booking_engine?: string | null
          booking_engine_id?: string | null
          booking_name?: string | null
          booking_status?: string | null
          booking_url?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          links_auto?: Json | null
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
          booking_checked_at?: string | null
          booking_engine?: string | null
          booking_engine_id?: string | null
          booking_name?: string | null
          booking_status?: string | null
          booking_url?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          lat?: number | null
          links_auto?: Json | null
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
      links_cruzeiros_pedidos: {
        Row: {
          criado_em: string
          id: number
          url: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id: number
          url: string
        }
        Update: {
          criado_em?: string
          id?: number
          url?: string
        }
        Relationships: []
      }
      notification_log: {
        Row: {
          alert_id: string | null
          channel: string
          created_at: string
          id: number
          ok: boolean
          reply: string | null
          site: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          alert_id?: string | null
          channel: string
          created_at?: string
          id?: number
          ok: boolean
          reply?: string | null
          site: string
          user_id?: string | null
        }
        Update: {
          alert_id?: string | null
          channel?: string
          created_at?: string
          id?: number
          ok?: boolean
          reply?: string | null
          site?: string
          user_id?: string | null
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
        ComputedFields: never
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
        ComputedFields: never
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
      admin_access_log: {
        Args: { p_limit?: number }
        Returns: {
          action: string
          at: string
          email: string
          ip: string
        }[]
      }
      admin_app_controle: {
        Args: { p_build_minimo: string; p_mensagem: string }
        Returns: Json
      }
      admin_app_erros: { Args: { p_dias?: number }; Returns: Json }
      admin_block_contact: {
        Args: { p_kind: string; p_note?: string; p_value: string }
        Returns: undefined
      }
      admin_delete_user: { Args: { p_user: string }; Returns: undefined }
      admin_is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      admin_list_blocked: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          kind: string
          note: string
          value: string
        }[]
      }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          blocked: boolean
          created_at: string
          email: string
          email_confirmed: boolean
          flight_alerts_active: number
          flight_alerts_total: number
          hotel_alerts_total: number
          id: string
          last_sign_in_at: string
          logins_30d: number
          phone: string
        }[]
      }
      admin_monitor: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_norm_phone: { Args: { p: string }; Returns: string }
      admin_resolver_erro: {
        Args: {
          p_id?: number
          p_mensagem: string
          p_resolvido?: boolean
          p_tipo: string
        }
        Returns: undefined
      }
      admin_set_user_blocked: {
        Args: { p_blocked: boolean; p_user: string }
        Returns: undefined
      }
      admin_unblock_contact: { Args: { p_id: string }; Returns: undefined }
      app_registrar_erro: {
        Args: {
          p_aparelho?: string
          p_detalhe?: string
          p_instalado?: boolean
          p_mensagem: string
          p_pagina?: string
          p_tipo: string
          p_versao?: string
        }
        Returns: undefined
      }
      callmebot_buscar: { Args: Record<PropertyKey, never>; Returns: undefined }
      callmebot_formatar: { Args: { d: string }; Returns: string }
      callmebot_processar: { Args: Record<PropertyKey, never>; Returns: Json }
      callmebot_rodar: { Args: Record<PropertyKey, never>; Returns: undefined }
      links_cruzeiros_buscar: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      links_cruzeiros_ler: { Args: Record<PropertyKey, never>; Returns: Json }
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
