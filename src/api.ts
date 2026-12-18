function resolveApiBase(): string {
  const configured = (import.meta.env.VITE_API_URL || "")
    .trim()
    .replace(/\/+$/, "");

  if (!configured) return "";

  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    const isLocalBrowser = host === "localhost" || host === "127.0.0.1";

    const pointsToLocalhost =
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(configured);

    if (!isLocalBrowser && pointsToLocalhost) {
      return "";
    }
  }

  return configured;
}

const API = resolveApiBase();

export type ChatHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatTravelPlan = {
  intent: "flight" | "hotel" | "both" | "general";
  origin_iata: string | null;
  destination_iata: string | null;
  departure_date: string | null;
  return_date: string | null;
  adults: number | null;
  cabin_class: string | null;
  hotel_destination: string | null;
  hotel_check_in: string | null;
  hotel_check_out: string | null;
  budget_inr: number | null;
  missing_information: string[];
  summary: string;
};

export type ChatResponse = {
  reply: string;
  intent: "flight" | "hotel" | "both" | "general";
  travel_plan: ChatTravelPlan;
  ready_to_search: boolean;
};

export type ApprovalResponse =
  | import("./types").RazorpayOrderSession
  | {
      status: "rejected";
    };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "Network error: unable to reach the travel API. Please check your connection and server status.",
    );
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    let detail = `HTTP ${response.status} ${response.statusText}`;

    if (data && typeof data === "object" && "detail" in data) {
      if (typeof data.detail === "string") {
        detail = data.detail;
      } else if (Array.isArray(data.detail)) {
        const messages = data.detail
          .map((item: unknown) =>
            item && typeof item === "object" && "msg" in item
              ? String(item.msg)
              : JSON.stringify(item),
          )
          .filter(Boolean);

        if (messages.length > 0) {
          detail = messages.join("; ");
        }
      } else {
        detail = JSON.stringify(data.detail);
      }
    }

    throw new Error(detail);
  }

  return (data ?? {}) as T;
}

export const api = {
  health: () => request<{ status: string }>("/health"),

  plan: (message: string) =>
    request<import("./types").TravelPlan>("/api/v1/agent/plan", {
      method: "POST",
      body: JSON.stringify({ message }),
    }),

  chat: (message: string, history: ChatHistoryMessage[] = []) =>
    request<ChatResponse>("/api/v1/agent/chat", {
      method: "POST",
      body: JSON.stringify({
        message,
        history: history.slice(-12),
      }),
    }),

  searchFlights: (body: Record<string, unknown>) =>
    request<{ offers?: unknown[] }>("/api/v1/travel/flights/search", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  searchStays: (body: Record<string, unknown>) =>
    request<{ search_results?: unknown[] }>("/api/v1/travel/stays/search", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  stayRates: (id: string) =>
    request<{ rates?: unknown[] }>(
      `/api/v1/travel/stays/${encodeURIComponent(id)}/rates`,
      {
        method: "POST",
      },
    ),

  prepare: (body: Record<string, unknown>) =>
    request<import("./types").BookingProposal>("/api/v1/bookings/prepare", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  approve: (
    proposalId: string,
    body: {
      approve: boolean;
      approval_token: string;
    },
  ) =>
    request<ApprovalResponse>(
      `/api/v1/bookings/${encodeURIComponent(proposalId)}/approve`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),

  paymentSession: (proposalId: string) =>
    request<import("./types").RazorpayOrderSession>(
      `/api/v1/bookings/${encodeURIComponent(proposalId)}/payment`,
    ),

  verifyPayment: (
    proposalId: string,
    body: import("./types").RazorpayPaymentVerification,
  ) =>
    request<import("./types").RazorpayVerificationResponse>(
      `/api/v1/bookings/${encodeURIComponent(proposalId)}/payment/verify`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),

  history: () =>
    request<import("./types").BookingHistory[]>("/api/v1/bookings"),

  booking: (id: string) =>
    request<import("./types").BookingDetail>(
      `/api/v1/bookings/${encodeURIComponent(id)}`,
    ),

  searchPlaces: (query: string) =>
    request<{ places?: import("./types").PlaceResult[] }>(
      `/api/v1/travel/places/search?query=${encodeURIComponent(query.trim())}`,
    ),
};
