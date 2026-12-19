import { useEffect, useState } from "react";
import { api } from "./api";
import type {
  ChatMessageItem,
  TravellerDetails,
  PassengerInput,
  HotelGuestInput,
} from "./components/chat/ChatMessage";
import ChatSidebar, {
  type SidebarConversation,
} from "./components/chat/ChatSidebar";
import ChatWindow from "./components/chat/ChatWindow";
import type { PlaceSelection } from "./features/travel/TravelPlanCard";
import type {
  FlightOffer,
  PlaceResult,
  StayResult,
  RazorpayOrderSession,
  RazorpayPaymentVerification,
  RazorpayVerificationResponse,
} from "./types";
import { formatDateIN } from "./utils/format";

type Conversation = {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessageItem[];
};

type BookingStep =
  | "name"
  | "dob"
  | "gender"
  | "title"
  | "hotel_companions"
  | "guest_type"
  | "room"
  | "extra_guest_choice"
  | "extra_guest_count"
  | "email"
  | "phone";

type BookingKind = "flight" | "hotel" | "both";

type BookingChatFlow = {
  conversationId: string;
  kind: BookingKind;
  flightOfferId?: string;
  hotelRateId?: string;
  hotelRoomCount: number;

  targetCount: number;
  currentIndex: number;

  step: BookingStep;

  passengers: PassengerInput[];
  hotelGuests: HotelGuestInput[];

  currentPerson: Partial<PassengerInput & HotelGuestInput>;

  hotelCompanionIndexes: number[];
  companionCursor: number;

  extraGuestCount: number;
  extraGuestIndex: number;

  personMode: "flight" | "hotel_companion" | "extra_hotel_guest";

  email: string;
  phone: string;
  selectionLabel: string;
};

type RazorpayCheckoutResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type RazorpayCheckoutOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    email?: string;
    contact?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: RazorpayCheckoutResponse) => void | Promise<void>;
  modal?: {
    ondismiss?: () => void;
  };
};

type RazorpayInstance = {
  open: () => void;
  on: (
    event: "payment.failed",
    callback: (response: {
      error?: {
        code?: string;
        description?: string;
        reason?: string;
      };
    }) => void,
  ) => void;
};

type RazorpayCtor = new (options: RazorpayCheckoutOptions) => RazorpayInstance;

// We intentionally do NOT re-declare `window.Razorpay` here, because
// `ChatMessage.tsx` already augments the global `Window` interface with a
// differently-named options type. Re-declaring it would trigger TS2717
// ("Subsequent property declarations must have the same type"). Instead we
// access it through a narrow local cast.
function getRazorpayCtor(): RazorpayCtor | undefined {
  return (window as unknown as { Razorpay?: RazorpayCtor }).Razorpay;
}

const STORAGE_KEY = "voyara.chat.conversations.v1";
const THEME_KEY = "voyara.theme.v1";

const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyConversation(): Conversation {
  return {
    id: makeId(),
    title: "New Chat",
    updatedAt: new Date().toISOString(),
    messages: [],
  };
}

function loadInitialConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return [createEmptyConversation()];

    const parsed = JSON.parse(raw) as Conversation[];

    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createEmptyConversation()];
    }

    return parsed.map((conv) => ({
      ...conv,
      messages: (conv.messages || []).filter((m) => !m.loading),
    }));
  } catch {
    return [createEmptyConversation()];
  }
}

function loadInitialTheme(): "light" | "dark" {
  try {
    const saved = localStorage.getItem(THEME_KEY);

    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Ignore storage errors.
  }

  if (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }

  return "light";
}

function toPlaceSelection(
  place: PlaceResult | null,
): PlaceSelection | null {
  if (!place) return null;

  const code = (place.iata_code || "").toUpperCase();

  const baseLabel =
    place.display_name || place.city_name || place.name || place.airport_name;

  const label =
    baseLabel && code && !baseLabel.includes(code)
      ? `${baseLabel} (${code})`
      : baseLabel || code;

  return {
    code,
    label,
    latitude: place.latitude,
    longitude: place.longitude,
  };
}


function exactCityMatches(places: PlaceResult[], query: string): PlaceResult[] {
  const normalizedQuery = query.trim().toLowerCase();

  const exactMatches = places.filter((place) => {
    return [place.name, place.city_name].some(
      (name) => name?.trim().toLowerCase() === normalizedQuery,
    );
  });

  const cityResults = exactMatches.filter(
    (place) => place.type?.toLowerCase() === "city",
  );

  const results = cityResults.length > 0 ? cityResults : exactMatches;

  return Array.from(
    new Map(
      results.map((place, index) => [
        (place.city_name || place.name || `${index}`)
          .trim()
          .toLowerCase(),
        place,
      ]),
    ).values(),
  );
}

function hasValidCoordinates(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  return (
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === "number" &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function hotelCityQuery(destination: PlaceSelection): string {
  const label = destination.label.trim();
  const cityLabel = (label.split(" — ")[0] || label)
    .replace(/\s*\([A-Za-z]{3}\)\s*$/, "")
    .trim();

  return cityLabel || destination.code.trim();
}

async function resolvePlaceByQuery(
  queryOrCode: string | null | undefined,
  mode: "city" | "iata" = "city",
): Promise<PlaceResult | null> {
  const trimmed = (queryOrCode || "").trim();
  if (trimmed.length < 2) return null;

  try {
    const res = await api.searchPlaces(trimmed);
    const list = res.places || [];

    if (mode === "iata") {
      if (!/^[A-Za-z]{3}$/.test(trimmed)) return null;

      return (
        list.find(
          (place) =>
            place.iata_code?.toUpperCase() === trimmed.toUpperCase(),
        ) || null
      );
    }

    // City names are resolved only against exact city results, never IATA codes.
    const matches = exactCityMatches(list, trimmed);
    return matches.length === 1 ? matches[0] : null;
  } catch {
    return null;
  }
}

function isFutureDate(dateStr?: string | null): boolean {
  if (!dateStr) return false;

  const parsed = new Date(`${dateStr}T00:00:00`);

  if (Number.isNaN(parsed.getTime())) return false;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return parsed > today;
}

function parseDateOfBirth(value: string): string | null {
  const input = value.trim();

  let year: number;
  let month: number;
  let day: number;

  let match = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = input.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);

    if (!match) return null;

    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  }

  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (date >= today || year < 1900) return null;

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getPersonName(person: Partial<PassengerInput>): string {
  return `${person.given_name || ""} ${person.family_name || ""}`.trim();
}

function getBookingQuestion(flow: BookingChatFlow): string {
  const personNumber = flow.currentIndex + 1;
  const total = flow.targetCount;

  if (flow.step === "name") {
    const label =
      flow.personMode === "flight"
        ? "flight passenger"
        : "additional hotel guest";

    return `What is the full name of ${label} ${personNumber} of ${total}, exactly as shown on their ID?`;
  }

  if (flow.step === "dob") {
    return "What is their date of birth? Please use DD-MM-YYYY or YYYY-MM-DD.";
  }

  if (flow.step === "gender") {
    return "What is their gender? Please enter Male or Female.";
  }

  if (flow.step === "title") {
    return "What is their title? Please enter Mr, Mrs, Ms, or Miss.";
  }

  if (flow.step === "hotel_companions") {
    const names = flow.passengers
      .map((pax, index) => `${index + 1}. ${getPersonName(pax)}`)
      .join("\n");

    return (
      "Which of these flight passengers will also stay at the hotel?\n\n" +
      names +
      "\n\nEnter passenger numbers separated by commas (example: 1, 2), or enter All or None."
    );
  }

  if (flow.step === "guest_type") {
    return "Is this hotel guest an Adult or a Child? Please enter Adult or Child.";
  }

  if (flow.step === "room") {
    return `Which room is this guest assigned to? Enter a room number from 1 to ${flow.hotelRoomCount}.`;
  }

  if (flow.step === "extra_guest_choice") {
    return "Will anyone else stay at the hotel who is NOT included in the flight passenger list? Please answer Yes or No.";
  }

  if (flow.step === "extra_guest_count") {
    return "How many additional hotel guests should I add? Please enter a number.";
  }

  if (flow.step === "email") {
    return "Please provide the contact email address for this booking.";
  }

  return "Please provide your contact phone number with country code (example: +919876543210).";
}

function createBookingFlow(params: {
  conversationId: string;
  flightOfferId?: string;
  hotelRateId?: string;
  passengerCount?: number;
  hotelGuestCount?: number;
  hotelRoomCount?: number;
  selectionLabel: string;
}): BookingChatFlow {
  const hasFlight = Boolean(params.flightOfferId);
  const hasHotel = Boolean(params.hotelRateId);

  const kind: BookingKind =
    hasFlight && hasHotel ? "both" : hasFlight ? "flight" : "hotel";

  const passengerCount = Math.max(1, params.passengerCount || 1);

  return {
    conversationId: params.conversationId,
    kind,
    flightOfferId: params.flightOfferId,
    hotelRateId: params.hotelRateId,
    hotelRoomCount: Math.max(1, params.hotelRoomCount || 1),

    targetCount: hasFlight
      ? passengerCount
      : Math.max(1, params.hotelGuestCount || 1),

    currentIndex: 0,

    step: "name",

    passengers: [],
    hotelGuests: [],

    currentPerson: {},

    hotelCompanionIndexes: [],
    companionCursor: 0,

    extraGuestCount: 0,
    extraGuestIndex: 0,

    personMode: hasFlight ? "flight" : "extra_hotel_guest",

    email: "",
    phone: "",
    selectionLabel: params.selectionLabel,
  };
}

async function loadRazorpayScript(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Razorpay Checkout is unavailable in this environment.");
  }

  if (getRazorpayCtor()) return;

  const existingScript = document.querySelector<HTMLScriptElement>(
    `script[src="${RAZORPAY_SCRIPT_URL}"]`,
  );

  if (existingScript) {
    await new Promise<void>((resolve, reject) => {
      existingScript.addEventListener("load", () => resolve(), {
        once: true,
      });

      existingScript.addEventListener(
        "error",
        () => reject(new Error("Could not load Razorpay Checkout.")),
        { once: true },
      );
    });

    if (getRazorpayCtor()) return;
  }

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");

    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;

    script.onload = () => resolve();

    script.onerror = () => {
      script.remove();
      reject(new Error("Could not load Razorpay Checkout."));
    };

    document.body.appendChild(script);
  });

  if (!getRazorpayCtor()) {
    throw new Error("Razorpay Checkout did not initialize correctly.");
  }
}

function App() {
  const [conversations, setConversations] = useState<Conversation[]>(
    loadInitialConversations,
  );

  const [activeId, setActiveId] = useState<string>(
    () => conversations[0]?.id || "",
  );

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(loadInitialTheme);
  const [busy, setBusy] = useState(false);

  const [selectedFlightId, setSelectedFlightId] = useState("");
  const [selectedRateId, setSelectedRateId] = useState("");

  const [bookingChatFlow, setBookingChatFlow] =
    useState<BookingChatFlow | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;

    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors.
    }
  }, [theme]);

  // Persist conversations, but NEVER persist one-time approval tokens.
  useEffect(() => {
    try {
      const serializable = conversations.map((c) => ({
        ...c,
        messages: c.messages.filter((m) => !m.loading),
      }));

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(serializable, (key, value) =>
          key === "approval_token" ? undefined : value,
        ),
      );
    } catch {
      // Ignore storage errors.
    }
  }, [conversations]);

  const activeConversation =
    conversations.find((c) => c.id === activeId) || conversations[0];

  const updateConversation = (
    convId: string,
    updater: (conv: Conversation) => Conversation,
  ) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? updater(c) : c)),
    );
  };

  const appendMessages = (convId: string, ...items: ChatMessageItem[]) => {
    updateConversation(convId, (conv) => ({
      ...conv,
      updatedAt: new Date().toISOString(),
      messages: [...conv.messages, ...items],
    }));
  };

  const replaceMessage = (
    convId: string,
    msgId: string,
    next: ChatMessageItem,
  ) => {
    updateConversation(convId, (conv) => ({
      ...conv,
      updatedAt: new Date().toISOString(),
      messages: conv.messages.map((m) => (m.id === msgId ? next : m)),
    }));
  };

  const updateApprovalResult = (
    convId: string,
    messageId: string,
    result: {
      status: string;
      payment_status?: string;
      result?: Record<string, unknown>;
    },
  ) => {
    // Partial status updates are persisted here; the UI renders these
    // conditionally. The cast bridges the local partial shape and the
    // full ApprovalResponse union declared in ChatMessage.
    type ApprovalResult = NonNullable<
      ChatMessageItem["bookingProposal"]
    >["approvalResult"];

    updateConversation(convId, (conv) => ({
      ...conv,
      updatedAt: new Date().toISOString(),
      messages: conv.messages.map((message) =>
        message.id === messageId && message.bookingProposal
          ? {
              ...message,
              bookingProposal: {
                ...message.bookingProposal,
                approvalResult: result as unknown as ApprovalResult,
              },
            }
          : message,
      ),
    }));
  };

  const handleNewChat = () => {
    const fresh = createEmptyConversation();

    setBookingChatFlow(null);
    setConversations((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
    setSelectedFlightId("");
    setSelectedRateId("");
  };

  const handleDeleteChat = (id: string) => {
    if (bookingChatFlow?.conversationId === id) {
      setBookingChatFlow(null);
    }

    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);

      if (remaining.length === 0) {
        const fresh = createEmptyConversation();
        setActiveId(fresh.id);
        return [fresh];
      }

      if (id === activeId) {
        setActiveId(remaining[0].id);
      }

      return remaining;
    });
  };

  const runFlightSearchInChat = async (
    convId: string,
    params: {
      origin: PlaceSelection;
      destination: PlaceSelection;
      departureDate: string;
      returnDate: string;
      adults: number;
      cabinClass: string;
    },
    announceUserAction: boolean,
  ) => {
    const loadingId = makeId();
    const initialMsgs: ChatMessageItem[] = [];

    if (announceUserAction) {
      initialMsgs.push({
        id: makeId(),
        role: "user",
        text: `Search flights from ${params.origin.label || params.origin.code} to ${params.destination.label || params.destination.code} (${formatDateIN(params.departureDate)}${params.returnDate ? ` to ${formatDateIN(params.returnDate)}` : ""})`,
        createdAt: new Date().toISOString(),
      });
    }

    initialMsgs.push({
      id: loadingId,
      role: "assistant",
      text: "",
      createdAt: new Date().toISOString(),
      loading: true,
    });

    setBusy(true);
    appendMessages(convId, ...initialMsgs);

    try {
      const res = await api.searchFlights({
        origin: params.origin.code.toUpperCase(),
        destination: params.destination.code.toUpperCase(),
        departure_date: params.departureDate,
        return_date: params.returnDate || null,
        adults: params.adults,
        cabin_class: params.cabinClass || "economy",
      });

      const offers = (res.offers || []) as FlightOffer[];

      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text:
          offers.length > 0
            ? `I found ${offers.length} flight option${offers.length === 1 ? "" : "s"} from ${params.origin.label || params.origin.code} to ${params.destination.label || params.destination.code}. Select an offer below to continue with traveller details.`
            : "No flight offers were returned for those dates.",
        createdAt: new Date().toISOString(),
        flightsResult: {
          offers,
          originLabel: params.origin.label || params.origin.code,
          destinationLabel: params.destination.label || params.destination.code,
          departureDate: params.departureDate,
          returnDate: params.returnDate || undefined,
        },
      });
    } catch (err) {
      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: "",
        error:
          err instanceof Error
            ? err.message
            : "Unable to search flights right now.",
        createdAt: new Date().toISOString(),
      });
    } finally {
      setBusy(false);
    }
  };

  const runHotelSearchInChat = async (
    convId: string,
    params: {
      destination: PlaceSelection;
      checkIn: string;
      checkOut: string;
      adults: number;
      rooms?: number;
    },
  ) => {
    const rooms = Math.max(1, params.rooms ?? 1);
    const loadingId = makeId();

    setBusy(true);

    appendMessages(
      convId,
      {
        id: makeId(),
        role: "user",
        text: `Search hotels in ${params.destination.label || params.destination.code || "selected destination"} (${formatDateIN(params.checkIn)} to ${formatDateIN(params.checkOut)})`,
        createdAt: new Date().toISOString(),
      },
      {
        id: loadingId,
        role: "assistant",
        text: "",
        createdAt: new Date().toISOString(),
        loading: true,
      },
    );

    try {
      const cityQuery = hotelCityQuery(params.destination);
      const lookup = cityQuery
        ? await api.searchPlaces(cityQuery)
        : { places: [] };
      const matches = exactCityMatches(lookup.places || [], cityQuery);

      if (matches.length !== 1) {
        replaceMessage(convId, loadingId, {
          id: loadingId,
          role: "assistant",
          text:
            matches.length > 1
              ? `I found multiple exact city matches for "${cityQuery}". Please select the correct city (include its region or country) before I search hotels.`
              : `I couldn't find an exact city match for "${cityQuery}". Please select or provide the correct city before I search hotels.`,
          createdAt: new Date().toISOString(),
          ...(matches.length > 1 ? { places: matches } : {}),
        });
        return;
      }

      const city = matches[0];
      const latitude = city.latitude;
      const longitude = city.longitude;

      if (!hasValidCoordinates(latitude, longitude)) {
        throw new Error(
          `The city match for "${cityQuery}" has no valid coordinates. Please select another destination.`,
        );
      }

      const destLabel = toPlaceSelection(city)?.label || cityQuery;

      const res = await api.searchStays({
        latitude,
        longitude,
        radius_km: 10,
        check_in: params.checkIn,
        check_out: params.checkOut,
        adults: params.adults,
        rooms,
      });

      const stays = (res.search_results || []) as StayResult[];

      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text:
          stays.length > 0
            ? `Here are available stays near ${destLabel || "your destination"}. Click "View Rates" on any stay to choose a room rate.`
            : "No hotel stays were returned for this destination and dates.",
        createdAt: new Date().toISOString(),
        hotelsResult: {
          stays,
          destinationLabel: destLabel || "Selected destination",
          checkIn: params.checkIn,
          checkOut: params.checkOut,
          adults: params.adults,
          rooms,
        },
      });
    } catch (err) {
      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: "",
        error:
          err instanceof Error
            ? err.message
            : "Unable to search hotels right now.",
        createdAt: new Date().toISOString(),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleShowBookings = async () => {
    if (!activeConversation || busy) return;

    const convId = activeConversation.id;
    const loadingId = makeId();

    setBusy(true);

    updateConversation(convId, (conv) => ({
      ...conv,
      title: conv.messages.length === 0 ? "Booking History" : conv.title,
      updatedAt: new Date().toISOString(),
      messages: [
        ...conv.messages,
        {
          id: makeId(),
          role: "user",
          text: "Show my booking history",
          createdAt: new Date().toISOString(),
        },
        {
          id: loadingId,
          role: "assistant",
          text: "",
          createdAt: new Date().toISOString(),
          loading: true,
        },
      ],
    }));

    try {
      const items = await api.history();

      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text:
          items.length > 0
            ? `You have ${items.length} saved booking proposal${items.length === 1 ? "" : "s"}. Click any item to inspect full details.`
            : "You do not have any booking proposals yet.",
        createdAt: new Date().toISOString(),
        bookingHistory: items,
      });
    } catch (err) {
      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: "",
        error:
          err instanceof Error
            ? err.message
            : "Could not load booking history.",
        createdAt: new Date().toISOString(),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleInspectBooking = async (bookingId: string) => {
    if (!activeConversation || busy) return;

    const convId = activeConversation.id;
    const loadingId = makeId();

    setBusy(true);

    appendMessages(convId, {
      id: loadingId,
      role: "assistant",
      text: "",
      createdAt: new Date().toISOString(),
      loading: true,
    });

    try {
      const detail = await api.booking(bookingId);

      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: `Details for booking ${detail.id}:`,
        createdAt: new Date().toISOString(),
        bookingDetail: detail,
      });
    } catch (err) {
      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: "",
        error:
          err instanceof Error
            ? err.message
            : "Could not fetch booking details.",
        createdAt: new Date().toISOString(),
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePrepareBooking = async (params: {
    flightOfferId?: string;
    hotelRateId?: string;
    hotelRoomCount?: number;
    traveller: TravellerDetails;
  }) => {
    if (!activeConversation) {
      throw new Error("No active conversation is available.");
    }

    const convId = activeConversation.id;
    const rooms = Math.max(1, params.hotelRoomCount || 1);

    const passengersPayload = params.flightOfferId
      ? params.traveller.passengers.map((pax, idx) => ({
          id: `passenger_${idx}`,
          given_name: pax.given_name,
          family_name: pax.family_name,
          born_on: pax.born_on,
          title: pax.title,
          gender: pax.gender,
        }))
      : null;

    // Hotel guests are intentionally kept separate from flight passengers.
    // Only explicitly selected hotel guests are sent to the backend.
    const hotelGuestsPayload = params.hotelRateId
      ? params.traveller.hotelGuests.map((guest) => ({
          given_name: guest.given_name,
          family_name: guest.family_name,
          born_on: guest.born_on,
          room_id: guest.room_id,
          type: guest.type,
        }))
      : null;

    if (
      params.flightOfferId &&
      (!passengersPayload || passengersPayload.length === 0)
    ) {
      throw new Error("At least one flight passenger is required.");
    }

    if (
      params.hotelRateId &&
      (!hotelGuestsPayload || hotelGuestsPayload.length === 0)
    ) {
      throw new Error(
        "Please explicitly add at least one hotel guest before preparing the booking.",
      );
    }

    const prepared = await api.prepare({
      flight_offer_id: params.flightOfferId || null,
      hotel_rate_id: params.hotelRateId || null,
      passengers: passengersPayload,
      hotel_guests: hotelGuestsPayload,
      hotel_rooms: rooms,
      email: params.traveller.email,
      phone: params.traveller.phone,
    });

    if (!prepared.approval_token) {
      throw new Error(
        "The server did not return an approval token. Prepare the booking again.",
      );
    }

    appendMessages(convId, {
      id: makeId(),
      role: "assistant",
      text:
        prepared.approval_interrupt ||
        "Booking proposal prepared. Review the exact quote and approve or reject below.",
      createdAt: new Date().toISOString(),
      bookingProposal: {
        proposal: prepared,
        approvalResult: null,
      },
    });
  };

  const handleBookingChatAnswer = async (
    flow: BookingChatFlow,
    answer: string,
  ) => {
    const convId = flow.conversationId;
    const value = answer.trim();

    appendMessages(convId, {
      id: makeId(),
      role: "user",
      text: value,
      createdAt: new Date().toISOString(),
    });

    const ask = (nextFlow: BookingChatFlow, message?: string) => {
      setBookingChatFlow(nextFlow);

      appendMessages(convId, {
        id: makeId(),
        role: "assistant",
        text: message || getBookingQuestion(nextFlow),
        createdAt: new Date().toISOString(),
      });
    };

    const invalid = (message: string) => {
      appendMessages(convId, {
        id: makeId(),
        role: "assistant",
        text: message,
        createdAt: new Date().toISOString(),
      });
    };

    const askForEmail = (nextFlow: BookingChatFlow) => {
      ask({
        ...nextFlow,
        step: "email",
        currentPerson: {},
      });
    };

    const askExtraGuestChoice = (nextFlow: BookingChatFlow) => {
      if (nextFlow.kind === "both") {
        ask({
          ...nextFlow,
          step: "extra_guest_choice",
          currentPerson: {},
        });
      } else {
        askForEmail(nextFlow);
      }
    };

    const finishCurrentHotelGuest = (
      nextFlow: BookingChatFlow,
      guest: HotelGuestInput,
    ) => {
      const hotelGuests = [...nextFlow.hotelGuests, guest];

      if (nextFlow.personMode === "hotel_companion") {
        const nextCursor = nextFlow.companionCursor + 1;

        if (nextCursor < nextFlow.hotelCompanionIndexes.length) {
          const passengerIndex = nextFlow.hotelCompanionIndexes[nextCursor];

          const passenger = nextFlow.passengers[passengerIndex];

          ask({
            ...nextFlow,
            hotelGuests,
            companionCursor: nextCursor,
            currentIndex: nextCursor,
            personMode: "hotel_companion",
            currentPerson: {
              given_name: passenger.given_name,
              family_name: passenger.family_name,
              born_on: passenger.born_on,
            },
            step: "guest_type",
          });

          return;
        }

        askExtraGuestChoice({
          ...nextFlow,
          hotelGuests,
          currentPerson: {},
        });

        return;
      }

      if (nextFlow.personMode === "extra_hotel_guest") {
        const nextExtraIndex = nextFlow.extraGuestIndex + 1;

        if (nextExtraIndex < nextFlow.extraGuestCount) {
          ask({
            ...nextFlow,
            hotelGuests,
            extraGuestIndex: nextExtraIndex,
            currentIndex: nextExtraIndex,
            currentPerson: {},
            personMode: "extra_hotel_guest",
            step: "name",
          });

          return;
        }

        askForEmail({
          ...nextFlow,
          hotelGuests,
          currentPerson: {},
        });

        return;
      }

      const nextIndex = nextFlow.currentIndex + 1;

      if (nextIndex < nextFlow.targetCount) {
        ask({
          ...nextFlow,
          hotelGuests,
          currentIndex: nextIndex,
          currentPerson: {},
          step: "name",
        });
      } else {
        askForEmail({
          ...nextFlow,
          hotelGuests,
          currentPerson: {},
        });
      }
    };

    if (flow.step === "name") {
      const parts = value.split(/\s+/).filter(Boolean);

      if (
        parts.length < 2 ||
        !parts.every((part) => /^[\p{L}'-]+$/u.test(part))
      ) {
        invalid(
          "Please enter the full name with at least a first name and surname. Do not include numbers.",
        );
        return;
      }

      ask({
        ...flow,
        currentPerson: {
          ...flow.currentPerson,
          given_name: parts[0],
          family_name: parts.slice(1).join(" "),
        },
        step: "dob",
      });

      return;
    }

    if (flow.step === "dob") {
      const dob = parseDateOfBirth(value);

      if (!dob) {
        invalid(
          "Please enter a valid date of birth in DD-MM-YYYY or YYYY-MM-DD format. The date must be in the past.",
        );
        return;
      }

      const nextFlow: BookingChatFlow = {
        ...flow,
        currentPerson: {
          ...flow.currentPerson,
          born_on: dob,
        },
      };

      if (flow.personMode === "flight") {
        ask({
          ...nextFlow,
          step: "gender",
        });
      } else {
        ask({
          ...nextFlow,
          step: "guest_type",
        });
      }

      return;
    }

    if (flow.step === "gender") {
      const normalized = value.toLowerCase();

      let gender = "";

      if (["male", "m"].includes(normalized)) gender = "m";
      if (["female", "f"].includes(normalized)) gender = "f";

      if (!gender) {
        invalid("Please enter Male or Female.");
        return;
      }

      ask({
        ...flow,
        currentPerson: {
          ...flow.currentPerson,
          gender,
        },
        step: "title",
      });

      return;
    }

    if (flow.step === "title") {
      const normalized = value.toLowerCase();

      const titles: Record<string, string> = {
        mr: "mr",
        "mr.": "mr",
        mrs: "mrs",
        "mrs.": "mrs",
        ms: "ms",
        "ms.": "ms",
        miss: "miss",
      };

      const title = titles[normalized];

      if (!title) {
        invalid("Please enter one of these titles: Mr, Mrs, Ms, or Miss.");
        return;
      }

      const person: PassengerInput = {
        given_name: flow.currentPerson.given_name || "",
        family_name: flow.currentPerson.family_name || "",
        born_on: flow.currentPerson.born_on || "",
        gender: flow.currentPerson.gender || "",
        title,
      };

      const passengers = [...flow.passengers, person];

      if (passengers.length < flow.targetCount) {
        ask({
          ...flow,
          passengers,
          currentIndex: flow.currentIndex + 1,
          currentPerson: {},
          step: "name",
        });

        return;
      }

      if (flow.kind === "both") {
        ask({
          ...flow,
          passengers,
          currentPerson: {},
          step: "hotel_companions",
        });
      } else {
        askForEmail({
          ...flow,
          passengers,
          currentPerson: {},
        });
      }

      return;
    }

    if (flow.step === "hotel_companions") {
      const normalized = value.toLowerCase();

      let selectedIndexes: number[] = [];

      if (["none", "no", "nobody", "0"].includes(normalized)) {
        selectedIndexes = [];
      } else if (["all", "everyone", "everybody"].includes(normalized)) {
        selectedIndexes = flow.passengers.map((_, index) => index);
      } else {
        const tokens = value
          .split(/[,;]+/)
          .map((item) => item.trim())
          .filter(Boolean);

        if (tokens.length === 0) {
          invalid("Enter passenger numbers separated by commas, All, or None.");
          return;
        }

        const parsedIndexes: number[] = [];

        for (const token of tokens) {
          const number = Number(token);

          if (
            !Number.isInteger(number) ||
            number < 1 ||
            number > flow.passengers.length
          ) {
            invalid(
              `Please enter valid passenger numbers from 1 to ${flow.passengers.length}, or enter All or None.`,
            );
            return;
          }

          const index = number - 1;

          if (!parsedIndexes.includes(index)) {
            parsedIndexes.push(index);
          }
        }

        selectedIndexes = parsedIndexes;
      }

      if (selectedIndexes.length === 0) {
        askExtraGuestChoice({
          ...flow,
          hotelCompanionIndexes: [],
          companionCursor: 0,
          currentPerson: {},
        });

        return;
      }

      const firstIndex = selectedIndexes[0];
      const firstPassenger = flow.passengers[firstIndex];

      ask({
        ...flow,
        hotelCompanionIndexes: selectedIndexes,
        companionCursor: 0,
        currentIndex: 0,
        personMode: "hotel_companion",
        currentPerson: {
          given_name: firstPassenger.given_name,
          family_name: firstPassenger.family_name,
          born_on: firstPassenger.born_on,
        },
        step: "guest_type",
      });

      return;
    }

    if (flow.step === "guest_type") {
      const normalized = value.toLowerCase();

      let type: "AD" | "CH" | null = null;

      if (["adult", "ad"].includes(normalized)) type = "AD";
      if (["child", "ch", "kid"].includes(normalized)) type = "CH";

      if (!type) {
        invalid("Please enter Adult or Child.");
        return;
      }

      // Always ask the room number, even when there is only one room.
      ask({
        ...flow,
        currentPerson: {
          ...flow.currentPerson,
          type,
        },
        step: "room",
      });

      return;
    }

    if (flow.step === "room") {
      const room = Number(value);

      if (!Number.isInteger(room) || room < 1 || room > flow.hotelRoomCount) {
        invalid(
          `Please enter a valid room number between 1 and ${flow.hotelRoomCount}.`,
        );
        return;
      }

      const guest: HotelGuestInput = {
        given_name: flow.currentPerson.given_name || "",
        family_name: flow.currentPerson.family_name || "",
        born_on: flow.currentPerson.born_on || "",
        type: flow.currentPerson.type === "CH" ? "CH" : "AD",
        room_id: room,
      };

      finishCurrentHotelGuest(flow, guest);
      return;
    }

    if (flow.step === "extra_guest_choice") {
      const normalized = value.toLowerCase();

      if (["no", "n", "none"].includes(normalized)) {
        askForEmail(flow);
        return;
      }

      if (!["yes", "y"].includes(normalized)) {
        invalid("Please answer Yes or No.");
        return;
      }

      ask({
        ...flow,
        step: "extra_guest_count",
        currentPerson: {},
      });

      return;
    }

    if (flow.step === "extra_guest_count") {
      const count = Number(value);

      if (!Number.isInteger(count) || count < 1 || count > 20) {
        invalid(
          "Please enter a valid number of additional hotel guests between 1 and 20.",
        );
        return;
      }

      ask({
        ...flow,
        extraGuestCount: count,
        extraGuestIndex: 0,
        currentIndex: 0,
        personMode: "extra_hotel_guest",
        currentPerson: {},
        step: "name",
      });

      return;
    }

    if (flow.step === "email") {
      const email = value.toLowerCase();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        invalid("Please enter a valid email address.");
        return;
      }

      ask({
        ...flow,
        email,
        step: "phone",
      });

      return;
    }

    if (flow.step === "phone") {
      const compact = value.replace(/[\s()-]/g, "");

      if (!/^\+[1-9]\d{7,14}$/.test(compact)) {
        invalid(
          "Please enter a valid international phone number with country code, for example +919876543210.",
        );
        return;
      }

      const completedFlow: BookingChatFlow = {
        ...flow,
        phone: compact,
      };

      const traveller: TravellerDetails = {
        passengers: completedFlow.passengers,
        hotelGuests: completedFlow.hotelGuests,
        email: completedFlow.email,
        phone: completedFlow.phone,
      };

      appendMessages(convId, {
        id: makeId(),
        role: "assistant",
        text: "Thank you! I have collected the details. Preparing your booking proposal now...",
        createdAt: new Date().toISOString(),
      });

      setBookingChatFlow(null);
      setBusy(true);

      try {
        if (activeId !== convId) {
          throw new Error(
            "The booking conversation is no longer active. Please select it and try again.",
          );
        }

        await handlePrepareBooking({
          flightOfferId: completedFlow.flightOfferId,
          hotelRateId: completedFlow.hotelRateId,
          hotelRoomCount: completedFlow.hotelRoomCount,
          traveller,
        });
      } catch (err) {
        appendMessages(convId, {
          id: makeId(),
          role: "assistant",
          text: "",
          error:
            err instanceof Error
              ? err.message
              : "Could not prepare the booking. Please try again.",
          createdAt: new Date().toISOString(),
        });
      } finally {
        setBusy(false);
      }
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!activeConversation || busy) return;

    const convId = activeConversation.id;
    const trimmed = text.trim();

    if (!trimmed) return;

    // Pending booking questions take priority over Gemini.
    if (bookingChatFlow && bookingChatFlow.conversationId === convId) {
      await handleBookingChatAnswer(bookingChatFlow, trimmed);
      return;
    }

    if (
      /^\s*(show|view|list|get|check)?\s*(my\s+)?(booking\s*history|bookings?|reservations?)\b/i.test(
        trimmed,
      ) ||
      /\b(booking\s+history|my\s+bookings)\b/i.test(trimmed)
    ) {
      await handleShowBookings();
      return;
    }

    const normalized = trimmed
      .toLowerCase()
      .replace(/[.!?,]+$/g, "")
      .trim();

    const greetings: Record<string, string> = {
      hi: "Hello! How can I help you plan your trip?",
      hello: "Hi! Where would you like to travel?",
      hey: "Hey! How can I help you plan your trip?",
      "good morning": "Good morning! How can I help you?",
      "good afternoon": "Good afternoon! How can I help you?",
      "good evening": "Good evening! How can I help you?",
    };

    if (greetings[normalized]) {
      updateConversation(convId, (conv) => ({
        ...conv,
        title: conv.messages.length === 0 ? trimmed : conv.title,
        updatedAt: new Date().toISOString(),
        messages: [
          ...conv.messages,
          {
            id: makeId(),
            role: "user",
            text: trimmed,
            createdAt: new Date().toISOString(),
          },
          {
            id: makeId(),
            role: "assistant",
            text: greetings[normalized],
            createdAt: new Date().toISOString(),
          },
        ],
      }));

      return;
    }

    const loadingId = makeId();

    const history = activeConversation.messages
      .filter(
        (message) =>
          !message.loading &&
          typeof message.text === "string" &&
          message.text.trim().length > 0,
      )
      .map((message) => ({
        role: message.role as "user" | "assistant",
        content: message.text,
      }))
      .slice(-12);

    setBusy(true);

    updateConversation(convId, (conv) => ({
      ...conv,
      title:
        conv.messages.length === 0
          ? trimmed.slice(0, 40) + (trimmed.length > 40 ? "..." : "")
          : conv.title,
      updatedAt: new Date().toISOString(),
      messages: [
        ...conv.messages,
        {
          id: makeId(),
          role: "user",
          text: trimmed,
          createdAt: new Date().toISOString(),
        },
        {
          id: loadingId,
          role: "assistant",
          text: "",
          createdAt: new Date().toISOString(),
          loading: true,
        },
      ],
    }));

    const placeMatch = trimmed.match(
      /^(?:search|find|lookup)\s+(?:places?|airports?|cities?)\s+(?:for|in|near)?\s*(.+)/i,
    );

    if (placeMatch?.[1]) {
      try {
        const res = await api.searchPlaces(placeMatch[1].trim());
        const places = res.places || [];

        replaceMessage(convId, loadingId, {
          id: loadingId,
          role: "assistant",
          text:
            places.length > 0
              ? `Matching places for "${placeMatch[1].trim()}":`
              : `No matching places found for "${placeMatch[1].trim()}".`,
          createdAt: new Date().toISOString(),
          places,
        });
      } catch (err) {
        replaceMessage(convId, loadingId, {
          id: loadingId,
          role: "assistant",
          text: "",
          error:
            err instanceof Error
              ? err.message
              : "Unable to search places right now.",
          createdAt: new Date().toISOString(),
        });
      } finally {
        setBusy(false);
      }

      return;
    }

    let chatResponse: Awaited<ReturnType<typeof api.chat>> | null = null;

    try {
      chatResponse = await api.chat(trimmed, history);

      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: chatResponse.reply,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      replaceMessage(convId, loadingId, {
        id: loadingId,
        role: "assistant",
        text: "",
        error:
          err instanceof Error
            ? err.message
            : "The AI assistant could not process your request.",
        createdAt: new Date().toISOString(),
      });

      setBusy(false);
      return;
    }

    setBusy(false);

    if (!chatResponse?.ready_to_search) return;

    const plan = chatResponse.travel_plan;

    let sharedDestinationPlace: PlaceSelection | null = null;
    let sharedDestinationCityName = "";

    if (plan.intent === "flight" || plan.intent === "both") {
      try {
        const [originResolved, destinationResolved] = await Promise.all([
          resolvePlaceByQuery(plan.origin_iata, "iata"),
          resolvePlaceByQuery(plan.destination_iata, "iata"),
        ]);

        const originPlace = toPlaceSelection(originResolved);
        const destinationPlace = toPlaceSelection(destinationResolved);

        sharedDestinationPlace = destinationPlace;
        sharedDestinationCityName = (
          destinationResolved?.city_name ||
          (destinationResolved?.type?.toLowerCase() === "city"
            ? destinationResolved.name
            : "") ||
          ""
        ).trim();

        if (
          originPlace?.code.length === 3 &&
          destinationPlace?.code.length === 3 &&
          isFutureDate(plan.departure_date)
        ) {
          await runFlightSearchInChat(
            convId,
            {
              origin: originPlace,
              destination: destinationPlace,
              departureDate: plan.departure_date!,
              returnDate: plan.return_date || "",
              adults: plan.adults || 1,
              cabinClass: plan.cabin_class || "economy",
            },
            false,
          );
        } else {
          appendMessages(convId, {
            id: makeId(),
            role: "assistant",
            text: "I understood your flight request, but couldn't resolve the airport or validate the departure date. Please check the travel details.",
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        appendMessages(convId, {
          id: makeId(),
          role: "assistant",
          text: "",
          error:
            err instanceof Error
              ? err.message
              : "Unable to prepare the flight search.",
          createdAt: new Date().toISOString(),
        });
      }
    }

    if (plan.intent === "hotel" || plan.intent === "both") {
      try {
        const rawHotelDestination = (plan.hotel_destination || "").trim();

        if (!rawHotelDestination) {
          appendMessages(convId, {
            id: makeId(),
            role: "assistant",
            text: "Which city should I search hotels in? Please provide the hotel destination by city name.",
            createdAt: new Date().toISOString(),
          });
          return;
        }

        const hotelDestinationMatchesFlight =
          plan.intent === "both" &&
          sharedDestinationPlace &&
          sharedDestinationCityName.toLowerCase() ===
            rawHotelDestination.toLowerCase();
        const hotelPlace: PlaceSelection =
          hotelDestinationMatchesFlight && sharedDestinationPlace
            ? sharedDestinationPlace
            : { code: "", label: rawHotelDestination };

        if (
          isFutureDate(plan.hotel_check_in) &&
          isFutureDate(plan.hotel_check_out) &&
          new Date(`${plan.hotel_check_out}T00:00:00`) >
            new Date(`${plan.hotel_check_in}T00:00:00`)
        ) {
          await runHotelSearchInChat(convId, {
            destination: hotelPlace,
            checkIn: plan.hotel_check_in!,
            checkOut: plan.hotel_check_out!,
            adults: plan.adults || 1,
            rooms: 1,
          });
        } else {
          appendMessages(convId, {
            id: makeId(),
            role: "assistant",
            text: "I understood your hotel request, but couldn't resolve the destination or validate your check-in and check-out dates. Please provide the destination and valid future dates.",
            createdAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        appendMessages(convId, {
          id: makeId(),
          role: "assistant",
          text: "",
          error:
            err instanceof Error
              ? err.message
              : "Unable to prepare the hotel search.",
          createdAt: new Date().toISOString(),
        });
      }
    }
  };

  const handleSelectFlight = (offer: FlightOffer) => {
    if (!activeConversation || busy) return;

    const convId = activeConversation.id;
    const existingHotelRateId = selectedRateId;

    const passengerCount = Math.max(1, offer.passengers?.length || 1);

    const flow = createBookingFlow({
      conversationId: convId,
      flightOfferId: offer.id,
      hotelRateId: existingHotelRateId || undefined,
      passengerCount,
      hotelRoomCount: 1,
      selectionLabel: `${offer.owner?.name || "Flight"} · ${offer.id}`,
    });

    setBookingChatFlow(flow);
    setSelectedFlightId(offer.id);

    appendMessages(convId, {
      id: makeId(),
      role: "assistant",
      text: existingHotelRateId
        ? `Flight and hotel selected. Let's collect flight passenger details first. After that, I'll ask which passengers will also stay at the hotel.\n\n${getBookingQuestion(flow)}`
        : `Flight selected: ${flow.selectionLabel}. Let's collect details for ${passengerCount} ${passengerCount === 1 ? "passenger" : "passengers"} through chat.\n\n${getBookingQuestion(flow)}`,
      createdAt: new Date().toISOString(),
    });
  };

  const handleSelectRate = (
    stay: StayResult,
    rate: Record<string, unknown>,
    meta?: { adults?: number; rooms?: number },
  ) => {
    if (!activeConversation || busy) return;

    const rateId = String(rate.id || "");

    if (!rateId) return;

    const convId = activeConversation.id;
    const existingFlightOfferId = selectedFlightId;

    const guestCount = Math.max(1, meta?.adults || 1);
    const roomCount = Math.max(1, meta?.rooms || 1);

    const flow = createBookingFlow({
      conversationId: convId,
      flightOfferId: existingFlightOfferId || undefined,
      hotelRateId: rateId,
      passengerCount: 1,
      hotelGuestCount: guestCount,
      hotelRoomCount: roomCount,
      selectionLabel: `${stay.name || "Hotel"} · ${rateId}`,
    });

    setBookingChatFlow(flow);
    setSelectedRateId(rateId);

    appendMessages(convId, {
      id: makeId(),
      role: "assistant",
      text: existingFlightOfferId
        ? `Flight and hotel selected. Let's collect flight passenger details first. After that, I'll ask which passengers will also stay at the hotel.\n\n${getBookingQuestion(flow)}`
        : `Hotel rate selected: ${flow.selectionLabel}. Let's collect details for ${guestCount} ${guestCount === 1 ? "guest" : "guests"} across ${roomCount} ${roomCount === 1 ? "room" : "rooms"} through chat.\n\n${getBookingQuestion(flow)}`,
      createdAt: new Date().toISOString(),
    });
  };

  const handleApproveProposal = async (
    messageId: string,
    proposalId: string,
    approve: boolean,
    approvalToken: string,
  ) => {
    if (!activeConversation) return;

    const convId = activeConversation.id;

    if (!approvalToken || !approvalToken.trim()) {
      throw new Error(
        "Approval token is unavailable. Prepare the booking again.",
      );
    }

    // Rejection does not open Razorpay Checkout.
    if (!approve) {
      const result = await api.approve(proposalId, {
        approve: false,
        approval_token: approvalToken,
      });

      updateApprovalResult(convId, messageId, {
        status: result.status,
        payment_status: "not_required",
      });

      return;
    }

    // First request explicit approval from the backend.
    const approvalResponse = await api.approve(proposalId, {
      approve: true,
      approval_token: approvalToken,
    });

    if (!("order_id" in approvalResponse)) {
      updateApprovalResult(convId, messageId, {
        status: approvalResponse.status,
        payment_status: "not_started",
      });

      return;
    }

    let paymentSession: RazorpayOrderSession =
      approvalResponse as RazorpayOrderSession;

    if (
      !paymentSession.order_id ||
      !paymentSession.key_id ||
      !paymentSession.amount
    ) {
      paymentSession = await api.paymentSession(proposalId);
    }

    if (
      !paymentSession.order_id ||
      !paymentSession.key_id ||
      !paymentSession.amount
    ) {
      throw new Error(
        "The server did not return a valid Razorpay payment session.",
      );
    }

    updateApprovalResult(convId, messageId, {
      status: "payment_pending",
      payment_status: "created",
      result: {
        order_id: paymentSession.order_id,
        amount_rupees: paymentSession.amount_rupees,
        currency: paymentSession.currency,
      },
    });

    await loadRazorpayScript();

    const RazorpayCtor = getRazorpayCtor();

    if (!RazorpayCtor) {
      throw new Error("Razorpay Checkout is unavailable.");
    }

    const options: RazorpayCheckoutOptions = {
      key: paymentSession.key_id,
      amount: paymentSession.amount,
      currency: paymentSession.currency,
      name: "Voyara",
      description: "Travel booking payment",
      order_id: paymentSession.order_id,
      theme: {
        color: "#2563eb",
      },

      handler: async (response) => {
        const verification: RazorpayPaymentVerification = {
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        };

        try {
          // The backend verifies the signature, payment status,
          // captured amount and supplier booking result.
          const verified: RazorpayVerificationResponse =
            await api.verifyPayment(proposalId, verification);

          updateApprovalResult(convId, messageId, {
            status: verified.status,
            payment_status: verified.payment_status,
            result: verified.result || undefined,
          });
        } catch (err) {
          updateApprovalResult(convId, messageId, {
            status: "payment_verification_failed",
            payment_status: "verification_required",
            result: {
              message:
                err instanceof Error
                  ? err.message
                  : "Payment verification failed. Please check booking history before retrying.",
            },
          });
        }
      },

      modal: {
        ondismiss: () => {
          updateApprovalResult(convId, messageId, {
            status: "payment_pending",
            payment_status: "checkout_closed",
            result: {
              message:
                "Checkout was closed. No booking confirmation has been received.",
            },
          });
        },
      },
    };

    const checkout = new RazorpayCtor(options);

    checkout.on("payment.failed", (response) => {
      updateApprovalResult(convId, messageId, {
        status: "payment_pending",
        payment_status: "failed",
        result: {
          message:
            response.error?.description ||
            response.error?.reason ||
            "Payment failed. You can check the payment status before retrying.",
          code: response.error?.code,
        },
      });
    });

    checkout.open();
  };

  const sidebarItems: SidebarConversation[] = conversations.map((c) => ({
    id: c.id,
    title: c.title,
    updatedAt: c.updatedAt,
    messageCount: c.messages.length,
  }));

  return (
    <div className="chat-app">
      <ChatSidebar
        conversations={sidebarItems}
        activeId={activeConversation?.id || ""}
        open={sidebarOpen}
        theme={theme}
        onClose={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelectChat={(id) => {
          setBookingChatFlow(null);
          setActiveId(id);
          setSelectedFlightId("");
          setSelectedRateId("");
        }}
        onDeleteChat={handleDeleteChat}
        onShowBookings={() => void handleShowBookings()}
        onToggleTheme={() =>
          setTheme((prev) => (prev === "dark" ? "light" : "dark"))
        }
      />

      <ChatWindow
        title={activeConversation?.title || "New Chat"}
        messages={activeConversation?.messages || []}
        busy={busy}
        theme={theme}
        selectedFlightId={selectedFlightId}
        selectedRateId={selectedRateId}
        onOpenSidebar={() => setSidebarOpen(true)}
        onToggleTheme={() =>
          setTheme((prev) => (prev === "dark" ? "light" : "dark"))
        }
        onShowBookings={() => void handleShowBookings()}
        onSendMessage={(text) => void handleSendMessage(text)}
        onSearchFlights={(params) => {
          if (activeConversation) {
            void runFlightSearchInChat(activeConversation.id, params, true);
          }
        }}
        onSearchHotels={(params) => {
          if (activeConversation) {
            void runHotelSearchInChat(activeConversation.id, params);
          }
        }}
        onSelectFlight={handleSelectFlight}
        onFetchRates={async (stayId) => {
          const res = await api.stayRates(stayId);
          return (res.rates || []) as Record<string, unknown>[];
        }}
        onSelectRate={handleSelectRate}
        onPrepareBooking={handlePrepareBooking}
        onApproveProposal={handleApproveProposal}
        onInspectBooking={(id) => void handleInspectBooking(id)}
      />
    </div>
  );
}

export default App;
