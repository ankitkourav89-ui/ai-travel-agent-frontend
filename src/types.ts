
export type FlightOffer = {
  id: string;
  owner?: { name?: string };
  passengers?: Array<{ id?: string; type?: string }>;
  total_amount?: string | number;
  total_currency?: string;
  expires_at?: string;
  [key: string]: unknown;
};

export type StayResult = {
  id: string;
  name?: string;
  [key: string]: unknown;
};

export type BookingHistory = {
  id: string;
  status: string;
  total_inr: number | string;
  currency: string;
  created_at?: string;
  result?: Record<string, unknown> | null;
  error?: string | null;
};

export type BookingDetail = BookingHistory & {
  flight_quote?: Record<string, unknown> | null;
  hotel_quote?: Record<string, unknown> | null;
};

export type BookingProposal = {
  proposal_id: string;
  status: string;
  total: number | string;
  total_inr?: number;
  total_paise?: number | string;
  currency: string;
  flight?: Record<string, unknown> | null;
  hotel_quote?: Record<string, unknown> | null;
  approval_token: string;
  approval_expires_at: string;
  approval_interrupt?: string;
};

export type TravelIntent = "hotel" | "flight" | "both" | "general";

export type TravelPlan = {
  intent?: TravelIntent;

  origin_iata?: string | null;
  destination_iata?: string | null;
  departure_date?: string | null;
  return_date?: string | null;

  adults?: number | null;
  cabin_class?: string | null;

  hotel_destination?: string | null;
  hotel_check_in?: string | null;
  hotel_check_out?: string | null;

  budget_inr?: number | null;
  missing_information?: string[];
  summary: string;
};

export type PlaceResult = {
  id: string | null;
  type: string | null;
  name: string | null;
  display_name: string | null;
  city_name: string | null;
  airport_name: string | null;
  iata_code: string | null;
  iata_city_code: string | null;
  icao_code: string | null;
  iata_country_code: string | null;
  latitude: number | null;
  longitude: number | null;
  time_zone: string | null;
};

export type RazorpayOrderSession = {
  status: string;
  proposal_id: string;
  order_id: string;
  amount: number; // paise
  amount_rupees: number;
  currency: "INR" | string;
  key_id: string;
};

export type RazorpayPaymentVerification = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

export type RazorpayVerificationResponse = {
  status: string;
  payment_status: string;
  result?: Record<string, unknown> | null;
};
