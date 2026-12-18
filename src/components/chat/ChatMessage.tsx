import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  LoaderCircle,
  MapPin,
  Ticket,
  UserRound,
} from "lucide-react";

import { api } from "../../api";
import type { ApprovalResponse } from "../../api";
import ApprovalForm from "../../features/approvals/ApprovalForm";
import BookingDetailView from "../../features/bookings/BookingDetailView";
import FlightResults from "../../features/travel/FlightResults";
import HotelResults from "../../features/travel/HotelResults";
import TravelPlanCard, {
  type PlaceSelection,
} from "../../features/travel/TravelPlanCard";

import type {
  BookingDetail,
  BookingHistory,
  BookingProposal,
  FlightOffer,
  PlaceResult,
  StayResult,
  TravelPlan,
} from "../../types";

import { formatDateTimeIN, formatINR, formatTimeIN } from "../../utils/format";

export type PassengerInput = {
  given_name: string;
  family_name: string;
  born_on: string;
  title: string;
  gender: string;
};

export type HotelGuestInput = {
  given_name: string;
  family_name: string;
  born_on: string;
  room_id: number;
  type: "AD" | "CH";
};

export type TravellerDetails = {
  passengers: PassengerInput[];
  hotelGuests: HotelGuestInput[];
  email: string;
  phone: string;
};

export type ChatMessageItem = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  loading?: boolean;
  error?: string;
  places?: PlaceResult[];

  travelPlan?: {
    plan: TravelPlan;
    originPlace?: PlaceSelection | null;
    destinationPlace?: PlaceSelection | null;
  };

  flightsResult?: {
    offers: FlightOffer[];
    originLabel: string;
    destinationLabel: string;
    departureDate: string;
    returnDate?: string;
  };

  hotelsResult?: {
    stays: StayResult[];
    destinationLabel: string;
    checkIn: string;
    checkOut: string;
    adults?: number;
    rooms?: number;
  };

  travellerForm?: {
    flightOfferId?: string;
    hotelRateId?: string;
    passengerCount?: number;
    hotelGuestCount?: number;
    hotelRoomCount?: number;
    selectionLabel: string;
  };

  bookingProposal?: {
    proposal: BookingProposal;
    approvalResult?: ApprovalResponse | null;
  };

  bookingHistory?: BookingHistory[];
  bookingDetail?: BookingDetail;
};

type ChatMessageProps = {
  message: ChatMessageItem;
  busy: boolean;
  selectedFlightId?: string;
  selectedRateId?: string;

  onSearchFlights: (params: {
    origin: PlaceSelection;
    destination: PlaceSelection;
    departureDate: string;
    returnDate: string;
    adults: number;
    cabinClass: string;
  }) => void;

  onSearchHotels: (params: {
    destination: PlaceSelection;
    checkIn: string;
    checkOut: string;
    adults: number;
    rooms: number;
  }) => void;

  onSelectFlight: (offer: FlightOffer) => void;

  onFetchRates: (stayId: string) => Promise<Record<string, unknown>[]>;

  onSelectRate: (
    stay: StayResult,
    rate: Record<string, unknown>,
    meta?: {
      adults?: number;
      rooms?: number;
    },
  ) => void;

  onPrepareBooking: (params: {
    flightOfferId?: string;
    hotelRateId?: string;
    hotelRoomCount?: number;
    traveller: TravellerDetails;
  }) => Promise<void>;

  onApproveProposal: (
    messageId: string,
    proposalId: string,
    approve: boolean,
    approvalToken: string,
  ) => Promise<void>;

  onInspectBooking: (id: string) => void;
};

/* =========================================================
   RAZORPAY CHECKOUT (loaded on demand, never at page load)
========================================================= */

const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";

type RazorpaySuccessResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type RazorpayFailureResponse = {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
};

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  theme?: { color: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
};

type RazorpayInstance = {
  open: () => void;
  on: (
    event: string,
    callback: (response: RazorpayFailureResponse) => void,
  ) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }

  if (window.Razorpay) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const finish = () => resolve(Boolean(window.Razorpay));
    const timer = window.setTimeout(finish, 15000);

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`,
    );

    if (!script) {
      script = document.createElement("script");
      script.src = RAZORPAY_SCRIPT_URL;
      script.async = true;
      document.body.appendChild(script);
    }

    const target = script;

    target.addEventListener(
      "load",
      () => {
        window.clearTimeout(timer);
        finish();
      },
      { once: true },
    );

    target.addEventListener(
      "error",
      () => {
        window.clearTimeout(timer);
        target.remove();
        resolve(false);
      },
      { once: true },
    );
  });
}

/* =========================================================
   SMALL HELPERS
========================================================= */

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function prettyStatus(status: string): string {
  return status.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function readStatus(value: unknown): string {
  const record = asRecord(value);
  return record && typeof record.status === "string" ? record.status : "";
}

type OrderSession = {
  orderId: string;
  keyId: string;
  amountPaise: number | null;
};

function toOrderSession(value: unknown): OrderSession | null {
  const record = asRecord(value);

  if (!record) return null;

  const orderId = typeof record.order_id === "string" ? record.order_id : "";

  if (!orderId) return null;

  const keyId = typeof record.key_id === "string" ? record.key_id : "";
  const amount = Number(record.amount);

  return {
    orderId,
    keyId,
    amountPaise: Number.isFinite(amount) && amount > 0 ? amount : null,
  };
}

/* =========================================================
   BOOKING STATUS FORMATTER

   Turns a backend status into readable text.
   Raw JSON is never displayed to the user.
========================================================= */

type ApprovalDisplay = {
  status: string;
  heading: string;
  message: string;
  reference?: string;
  isSuccess: boolean;
  isFailure: boolean;
};

function extractReference(
  result?: Record<string, unknown>,
): string | undefined {
  if (!result) return undefined;

  const flight = asRecord(result.flight);
  const hotel = asRecord(result.hotel);
  const hotelBooking = asRecord(hotel?.booking);

  const candidates = [
    flight?.booking_reference,
    hotel?.reference,
    hotelBooking?.reference,
    flight?.id,
    hotel?.id,
    hotelBooking?.id,
  ];

  for (const value of candidates) {
    if (
      (typeof value === "string" || typeof value === "number") &&
      String(value).trim()
    ) {
      return String(value);
    }
  }

  return undefined;
}

function getApprovalDisplay(input: {
  status: string;
  message?: string;
  error?: string | null;
  result?: Record<string, unknown>;
}): ApprovalDisplay {
  const status = String(input.status || "unknown");
  const key = status.toLowerCase().replaceAll("_", " ").trim();

  const isTicketed = key === "ticket issued";
  const isSuccess = [
    "confirmed",
    "ticket issued",
    "completed",
    "booked",
  ].includes(key);
  const isRejected = key === "rejected";
  const isPartial = key.includes("partial");
  const isPaymentOrderFailed = key === "payment order failed";
  const isPaidButFailed =
    key.includes("payment received") && key.includes("failed");

  const isFailure =
    isRejected || isPartial || /failed|failure|error|cancelled/.test(key);

  let heading = "Booking Status";
  let message =
    input.message ||
    "Your booking is not confirmed yet. Please check the latest booking status.";

  if (isTicketed) {
    heading = "Ticket Issued";
    message = "Your ticket has been issued by the airline.";
  } else if (isSuccess) {
    heading = "Booking Confirmed";
    message = "Your booking has been confirmed by the supplier.";
  } else if (isRejected) {
    heading = "Proposal Rejected";
    message = "You rejected this proposal. Nothing was booked or charged.";
  } else if (isPartial) {
    heading = "Partial Booking";
    message =
      "Your payment was received, but only part of the booking could be completed. Do not pay again. Manual reconciliation or a refund is required.";
  } else if (isPaidButFailed) {
    heading = "Booking Failed After Payment";
    message =
      "Your payment was received, but the supplier booking could not be completed. Do not pay again. A refund or manual reconciliation is required.";
  } else if (isPaymentOrderFailed) {
    heading = "Payment Could Not Start";
    message =
      "The payment order could not be created. Nothing was charged. Prepare the booking again.";
  } else if (isFailure) {
    heading = "Booking Failed";
    message =
      "The booking could not be completed. Search for fresh offers and prepare a new booking.";
  } else if (key === "booking processing") {
    message =
      "Your payment was received and the booking is being processed. It is not confirmed yet.";
  } else if (key === "payment received") {
    message =
      "Your payment was received. The booking is waiting for supplier confirmation.";
  }

  if (isFailure && !isRejected && input.error) {
    message = `${message} Details: ${input.error}`;
  }

  return {
    status: prettyStatus(status),
    heading,
    message,
    reference: extractReference(input.result),
    isSuccess,
    isFailure,
  };
}

/* =========================================================
   TRAVELLER FORM
========================================================= */

function InlineTravellerCard({
  selectionLabel,
  passengerCount = 0,
  hotelGuestCount = 0,
  hotelRoomCount = 1,
  onSubmit,
}: {
  selectionLabel: string;
  passengerCount?: number;
  hotelGuestCount?: number;
  hotelRoomCount?: number;
  onSubmit: (traveller: TravellerDetails) => Promise<void>;
}) {
  const flightCount = Math.max(0, passengerCount);
  const roomCount = Math.max(1, hotelRoomCount);
  const initialGuestCount = Math.max(0, hotelGuestCount);

  const [passengers, setPassengers] = useState<PassengerInput[]>(() =>
    Array.from({ length: flightCount }, () => ({
      given_name: "",
      family_name: "",
      born_on: "1998-01-01",
      title: "mr",
      gender: "m",
    })),
  );

  const [hotelGuests, setHotelGuests] = useState<HotelGuestInput[]>(() =>
    Array.from({ length: initialGuestCount }, (_, idx) => ({
      given_name: "",
      family_name: "",
      born_on: "1998-01-01",
      room_id: (idx % roomCount) + 1,
      type: "AD",
    })),
  );

  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  const updatePassenger = (
    index: number,
    field: keyof PassengerInput,
    value: string,
  ) => {
    setPassengers((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item,
      ),
    );
  };

  const updateHotelGuest = <K extends keyof HotelGuestInput>(
    index: number,
    field: K,
    value: HotelGuestInput[K],
  ) => {
    setHotelGuests((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item,
      ),
    );
  };

  const addHotelGuest = () => {
    setHotelGuests((prev) => [
      ...prev,
      {
        given_name: "",
        family_name: "",
        born_on: "1998-01-01",
        room_id: (prev.length % roomCount) + 1,
        type: "AD",
      },
    ]);
  };

  const removeHotelGuest = (index: number) => {
    setHotelGuests((prev) =>
      prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev,
    );
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    for (let i = 0; i < passengers.length; i += 1) {
      const pax = passengers[i];

      if (!pax.given_name.trim() || !pax.family_name.trim() || !pax.born_on) {
        setFormError(`Please complete all details for passenger ${i + 1}.`);
        return;
      }

      if (/\d/.test(pax.given_name) || /\d/.test(pax.family_name)) {
        setFormError(`Passenger ${i + 1} name cannot contain numbers.`);
        return;
      }
    }

    for (let i = 0; i < hotelGuests.length; i += 1) {
      const guest = hotelGuests[i];

      if (
        !guest.given_name.trim() ||
        !guest.family_name.trim() ||
        !guest.born_on
      ) {
        setFormError(`Please complete all details for hotel guest ${i + 1}.`);
        return;
      }

      if (/\d/.test(guest.given_name) || /\d/.test(guest.family_name)) {
        setFormError(`Hotel guest ${i + 1} name cannot contain numbers.`);
        return;
      }
    }

    if (hotelGuests.length > 0 && roomCount > 1) {
      const assignedRooms = new Set(hotelGuests.map((g) => g.room_id));

      for (let r = 1; r <= roomCount; r += 1) {
        if (!assignedRooms.has(r)) {
          setFormError(`Assign at least one guest to Room ${r}.`);
          return;
        }
      }
    }

    if (!email.trim() || !phone.trim()) {
      setFormError("Please provide contact email and phone number.");
      return;
    }

    setSubmitting(true);
    setFormError("");

    try {
      await onSubmit({
        passengers: passengers.map((pax) => ({
          given_name: pax.given_name.trim(),
          family_name: pax.family_name.trim(),
          born_on: pax.born_on,
          title: pax.title,
          gender: pax.gender,
        })),

        hotelGuests: hotelGuests.map((guest) => ({
          given_name: guest.given_name.trim(),
          family_name: guest.family_name.trim(),
          born_on: guest.born_on,
          room_id: guest.room_id,
          type: guest.type,
        })),

        email: email.trim(),
        phone: phone.trim(),
      });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Could not prepare booking proposal.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const badgeText =
    flightCount > 0 && hotelGuests.length > 0
      ? `Traveller Details (${flightCount} Passenger${flightCount === 1 ? "" : "s"}, ${hotelGuests.length} Guest${hotelGuests.length === 1 ? "" : "s"})`
      : flightCount > 0
        ? `Traveller Details (${flightCount} ${flightCount === 1 ? "Passenger" : "Passengers"})`
        : `Hotel Guest Details (${hotelGuests.length} ${hotelGuests.length === 1 ? "Guest" : "Guests"}${roomCount > 1 ? ` · ${roomCount} Rooms` : ""})`;

  return (
    <form className="travel-card" onSubmit={handleSubmit}>
      <div className="travel-card-header">
        <span className="travel-badge">
          <UserRound size={13} /> {badgeText}
        </span>

        <span className="travel-meta">{selectionLabel}</span>
      </div>

      {passengers.map((pax, index) => (
        <div key={`pax-${index}`} className="travel-form-grid">
          {flightCount > 1 && (
            <div
              className="travel-meta"
              style={{
                gridColumn: "1 / -1",
                fontWeight: 600,
              }}
            >
              Flight Passenger {index + 1}
            </div>
          )}

          <label className="chat-field">
            <span>First name</span>
            <input
              type="text"
              value={pax.given_name}
              onChange={(e) =>
                updatePassenger(index, "given_name", e.target.value)
              }
              placeholder={`Passenger ${index + 1} first name`}
              disabled={submitting}
              required
            />
          </label>

          <label className="chat-field">
            <span>Last name</span>
            <input
              type="text"
              value={pax.family_name}
              onChange={(e) =>
                updatePassenger(index, "family_name", e.target.value)
              }
              placeholder={`Passenger ${index + 1} last name`}
              disabled={submitting}
              required
            />
          </label>

          <label className="chat-field">
            <span>Date of birth</span>
            <input
              type="date"
              value={pax.born_on}
              onChange={(e) =>
                updatePassenger(index, "born_on", e.target.value)
              }
              disabled={submitting}
              required
            />
          </label>
        </div>
      ))}

      {hotelGuests.map((guest, index) => (
        <div key={`guest-${index}`} className="travel-form-grid">
          <div
            className="travel-meta"
            style={{
              gridColumn: "1 / -1",
              fontWeight: 600,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>
              Hotel Guest {index + 1}
              {roomCount > 1 ? ` (Room ${guest.room_id})` : ""}
            </span>

            {hotelGuests.length > 1 && (
              <button
                type="button"
                className="btn-secondary"
                style={{
                  height: 26,
                  padding: "0 8px",
                  fontSize: 11,
                }}
                disabled={submitting}
                onClick={() => removeHotelGuest(index)}
              >
                Remove
              </button>
            )}
          </div>

          <label className="chat-field">
            <span>First name</span>
            <input
              type="text"
              value={guest.given_name}
              onChange={(e) =>
                updateHotelGuest(index, "given_name", e.target.value)
              }
              placeholder={`Guest ${index + 1} first name`}
              disabled={submitting}
              required
            />
          </label>

          <label className="chat-field">
            <span>Last name</span>
            <input
              type="text"
              value={guest.family_name}
              onChange={(e) =>
                updateHotelGuest(index, "family_name", e.target.value)
              }
              placeholder={`Guest ${index + 1} last name`}
              disabled={submitting}
              required
            />
          </label>

          <label className="chat-field">
            <span>Date of birth</span>
            <input
              type="date"
              value={guest.born_on}
              onChange={(e) =>
                updateHotelGuest(index, "born_on", e.target.value)
              }
              disabled={submitting}
              required
            />
          </label>

          {roomCount > 1 && (
            <label className="chat-field">
              <span>Room</span>
              <select
                value={guest.room_id}
                onChange={(e) =>
                  updateHotelGuest(index, "room_id", Number(e.target.value))
                }
                disabled={submitting}
                style={{
                  height: 38,
                  padding: "0 10px",
                  borderRadius: 9,
                  border: "1px solid var(--border)",
                  background: "var(--bg-subtle)",
                }}
              >
                {Array.from({ length: roomCount }, (_, rIdx) => (
                  <option key={rIdx + 1} value={rIdx + 1}>
                    Room {rIdx + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      ))}

      {hotelGuests.length > 0 && hotelGuests.length < 16 && (
        <div>
          <button
            type="button"
            className="btn-secondary"
            disabled={submitting}
            onClick={addHotelGuest}
          >
            + Add Hotel Guest
          </button>
        </div>
      )}

      <div className="travel-form-grid">
        <label className="chat-field">
          <span>Email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            disabled={submitting}
            required
          />
        </label>

        <label className="chat-field">
          <span>Phone</span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+919876543210"
            disabled={submitting}
            required
          />
        </label>
      </div>

      {formError && (
        <p className="inline-error" role="alert">
          {formError}
        </p>
      )}

      <div className="travel-card-actions">
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting && <LoaderCircle className="spin" size={16} />}
          Prepare Booking for Approval
        </button>
      </div>
    </form>
  );
}

/* =========================================================
   MAIN CHAT MESSAGE
========================================================= */

export default function ChatMessage({
  message,
  busy,
  selectedFlightId,
  selectedRateId,
  onSearchFlights,
  onSearchHotels,
  onSelectFlight,
  onFetchRates,
  onSelectRate,
  onPrepareBooking,
  onApproveProposal,
  onInspectBooking,
}: ChatMessageProps) {
  const isUser = message.role === "user";

  const bookingProposal = message.bookingProposal?.proposal;
  const approval = message.bookingProposal?.approvalResult ?? null;
  const approvalStatus = readStatus(approval);
  const proposalId = bookingProposal?.proposal_id ?? "";

  const approvalToken = bookingProposal?.approval_token ?? "";

  const expiryTimestamp = Date.parse(
    bookingProposal?.approval_expires_at ?? "",
  );

  const tokenUnavailable =
    !approvalToken.trim() ||
    !Number.isFinite(expiryTimestamp) ||
    Date.now() >= expiryTimestamp;

  /* ---------- Payment state ---------- */

  // Real status from the backend (source of truth after a reload).
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  // Result of payment verification done in this session.
  const [outcome, setOutcome] = useState<{
    status: string;
    message?: string;
    result?: Record<string, unknown>;
  } | null>(null);

  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [payError, setPayError] = useState("");

  // Checkout succeeded but verification did not finish yet.
  const [unverified, setUnverified] = useState<RazorpaySuccessResponse | null>(
    null,
  );

  useEffect(() => {
    if (!proposalId || approvalStatus !== "payment_pending") {
      return undefined;
    }

    let cancelled = false;

    api
      .booking(proposalId)
      .then((detail) => {
        if (cancelled) return;

        setLiveStatus(detail.status);
        setLiveError(detail.error ?? null);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [proposalId, approvalStatus]);

  const totalRupees = bookingProposal
    ? bookingProposal.total_paise != null
      ? Number(bookingProposal.total_paise) / 100
      : Number(bookingProposal.total)
    : 0;

  const effectiveStatus =
    outcome?.status ??
    (liveStatus && liveStatus !== "payment_pending"
      ? liveStatus
      : approvalStatus || bookingProposal?.status || "");

  const verifyCheckout = async (response: RazorpaySuccessResponse) => {
    setVerifying(true);
    setPayError("");

    try {
      const result = await api.verifyPayment(proposalId, {
        razorpay_order_id: response.razorpay_order_id,
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_signature: response.razorpay_signature,
      });

      const record = asRecord(result) ?? {};

      setOutcome({
        status: typeof record.status === "string" ? record.status : "unknown",
        message:
          typeof record.message === "string" ? record.message : undefined,
        result: asRecord(record.result) ?? undefined,
      });

      setUnverified(null);
    } catch (err) {
      const errorText =
        err instanceof Error ? err.message : "Payment verification failed.";

      // Ask the backend what really happened before showing anything.
      try {
        const detail = await api.booking(proposalId);

        setLiveStatus(detail.status);
        setLiveError(detail.error ?? errorText);

        if (detail.status !== "payment_pending") {
          setUnverified(null);
          return;
        }
      } catch {
        // Backend unreachable: fall through to the retry panel.
      }

      setUnverified(response);
      setPayError(errorText);
    } finally {
      setVerifying(false);
    }
  };

  const startCheckout = async () => {
    if (!bookingProposal || paying || verifying) return;

    setPayError("");
    setPaying(true);

    const fail = (text: string) => {
      setPayError(text);
      setPaying(false);
    };

    let session = toOrderSession(approval);

    if (!session || !session.keyId) {
      try {
        session = toOrderSession(await api.paymentSession(proposalId));
      } catch (err) {
        fail(
          err instanceof Error
            ? err.message
            : "Could not load the payment session.",
        );
        return;
      }
    }

    if (!session) {
      fail("The payment order is unavailable. Prepare the booking again.");
      return;
    }

    if (!session.keyId) {
      fail(
        "Razorpay key is not configured on the server. Set RAZORPAY_KEY_ID in the backend .env and restart it.",
      );
      return;
    }

    const loaded = await loadRazorpayScript();
    const RazorpayCheckout = window.Razorpay;

    if (!loaded || !RazorpayCheckout) {
      fail(
        "Could not load Razorpay Checkout. Check your internet connection or ad blocker and try again.",
      );
      return;
    }

    try {
      const checkout = new RazorpayCheckout({
        key: session.keyId,
        amount: session.amountPaise ?? Math.round(totalRupees * 100),
        currency: "INR",
        name: "Voyara",
        description: `Travel booking ${proposalId.slice(0, 8)}`,
        order_id: session.orderId,
        theme: { color: "#6d5bff" },
        handler: (response) => {
          setPaying(false);
          void verifyCheckout(response);
        },
        modal: {
          ondismiss: () => setPaying(false),
        },
      });

      checkout.on("payment.failed", (failure) => {
        fail(
          failure.error?.description ||
            "The payment failed. You have not been charged for a booking. You can try again.",
        );
      });

      checkout.open();
    } catch {
      fail("Could not open Razorpay Checkout. Please try again.");
    }
  };

  /* ---------- Booking review action area ---------- */

  const renderReviewAction = () => {
    if (!bookingProposal) return null;

    // 1. Not approved yet.
    if (!approval) {
      if (tokenUnavailable) {
        return (
          <div className="message-error" role="alert">
            <AlertCircle size={16} />

            <span>
              This approval session is unavailable or expired. Prepare the
              booking again to get a new approval token.
            </span>
          </div>
        );
      }

      return (
        <ApprovalForm
          onApprove={() =>
            onApproveProposal(
              message.id,
              bookingProposal.proposal_id,
              true,
              approvalToken,
            )
          }
          onReject={() =>
            onApproveProposal(
              message.id,
              bookingProposal.proposal_id,
              false,
              approvalToken,
            )
          }
        />
      );
    }

    const showPayPanel =
      approvalStatus === "payment_pending" &&
      !outcome &&
      (liveStatus === null || liveStatus === "payment_pending");

    // 2. Approved, waiting for payment.
    if (showPayPanel) {
      const session = toOrderSession(approval);
      const payRupees = session?.amountPaise
        ? session.amountPaise / 100
        : totalRupees;

      // 2a. Checkout finished but verification did not complete.
      if (unverified) {
        return (
          <div className="confirmation booking-pending" role="status">
            <div className="approval-heading">
              <LoaderCircle size={26} />
              <h4>Payment Not Verified Yet</h4>
            </div>

            <p>
              Your payment was completed in Razorpay, but we could not verify it
              yet. Do not pay again. Tap the button to verify it now.
            </p>

            {payError && (
              <p className="inline-error" role="alert">
                {payError}
              </p>
            )}

            <div className="travel-card-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={verifying}
                onClick={() => void verifyCheckout(unverified)}
              >
                {verifying && <LoaderCircle className="spin" size={16} />}
                {verifying ? "Verifying payment..." : "Verify payment"}
              </button>
            </div>
          </div>
        );
      }

      // 2b. Normal pay panel.
      return (
        <div className="confirmation booking-pending" role="status">
          <div className="approval-heading">
            <CreditCard size={26} />
            <h4>Payment Required</h4>
          </div>

          <p>
            Your approval was received. Pay securely with Razorpay to continue.
            Your booking is confirmed only after the payment is verified and the
            supplier confirms it.
          </p>

          <div className="summary-card">
            <div>
              <span>Amount to Pay</span>
              <b>{formatINR(payRupees)}</b>
            </div>

            <div>
              <span>Booking Status</span>
              <b>Payment Pending</b>
            </div>
          </div>

          {payError && (
            <p className="inline-error" role="alert">
              {payError}
            </p>
          )}

          <div className="travel-card-actions">
            <button
              type="button"
              className="btn-primary"
              disabled={paying || verifying}
              onClick={() => void startCheckout()}
            >
              {(paying || verifying) && (
                <LoaderCircle className="spin" size={16} />
              )}
              {verifying
                ? "Verifying payment..."
                : paying
                  ? "Complete payment in the Razorpay window"
                  : `Pay ${formatINR(payRupees)} securely`}
            </button>
          </div>

          <p className="travel-meta">
            Card, UPI and net banking details are entered only inside Razorpay's
            secure window, never in Voyara.
          </p>
        </div>
      );
    }

    // 3. Final or in-progress status (from this session or the backend).
    const display = getApprovalDisplay(
      outcome
        ? {
            status: outcome.status,
            message: outcome.message,
            result: outcome.result,
          }
        : liveStatus && liveStatus !== "payment_pending"
          ? { status: liveStatus, error: liveError }
          : { status: approvalStatus || "unknown" },
    );

    const stateClass = display.isSuccess
      ? "booking-success"
      : display.isFailure
        ? "booking-failed"
        : "booking-pending";

    const showDetailsButton = approvalStatus !== "rejected";

    return (
      <div className={`confirmation ${stateClass}`} role="status">
        <div className="approval-heading">
          {display.isSuccess ? (
            <CheckCircle2 size={26} color="green" />
          ) : display.isFailure ? (
            <AlertCircle size={26} color="red" />
          ) : (
            <LoaderCircle size={26} />
          )}

          <h4>{display.heading}</h4>
        </div>

        <p>{display.message}</p>

        <div className="summary-card">
          <div>
            <span>Booking Status</span>
            <b>{display.status}</b>
          </div>

          {display.reference && (
            <div>
              <span>Booking Reference</span>
              <b>{display.reference}</b>
            </div>
          )}

          <div>
            <span>Total Amount</span>
            <b>{formatINR(totalRupees)}</b>
          </div>
        </div>

        {display.isFailure && approvalStatus === "rejected" && (
          <p className="travel-meta">
            Search again to prepare a new booking proposal. Do not reuse the
            previous approval token.
          </p>
        )}

        {showDetailsButton && (
          <div className="travel-card-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={() => onInspectBooking(proposalId)}
            >
              View booking details
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <article className={`chat-message ${isUser ? "user" : "assistant"}`}>
      {!isUser && (
        <div className="message-avatar" aria-hidden="true">
          <Bot size={18} />
        </div>
      )}

      <div className="message-body">
        {message.loading ? (
          <div className="typing-indicator" aria-label="AI is responding">
            <span />
            <span />
            <span />
          </div>
        ) : (
          <>
            {message.text && <p className="message-text">{message.text}</p>}

            {message.error && (
              <div className="message-error" role="alert">
                <AlertCircle size={16} />
                <span>{message.error}</span>
              </div>
            )}

            {/* MATCHING PLACES */}

            {message.places && (
              <div className="travel-card">
                <div className="travel-card-header">
                  <span className="travel-badge">
                    <MapPin size={13} />
                    Matching Places
                  </span>

                  <span className="travel-meta">
                    {message.places.length} results
                  </span>
                </div>

                {message.places.length === 0 ? (
                  <p className="travel-empty">No matching places found.</p>
                ) : (
                  <div className="result-list">
                    {message.places.map((place, idx) => (
                      <div
                        key={place.id || place.iata_code || idx}
                        className="offer-item"
                      >
                        <div className="offer-main">
                          <strong>
                            {place.display_name ||
                              place.city_name ||
                              place.name ||
                              "Unknown place"}
                          </strong>

                          <small>
                            {[place.airport_name, place.iata_country_code]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </div>

                        {place.iata_code && (
                          <span className="iata-pill">{place.iata_code}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TRAVEL PLAN */}

            {message.travelPlan && (
              <TravelPlanCard
                plan={message.travelPlan.plan}
                originPlace={message.travelPlan.originPlace}
                destinationPlace={message.travelPlan.destinationPlace}
                busy={busy}
                onSearchFlights={onSearchFlights}
                onSearchHotels={onSearchHotels}
              />
            )}

            {/* FLIGHT RESULTS */}

            {message.flightsResult && (
              <FlightResults
                offers={message.flightsResult.offers}
                originLabel={message.flightsResult.originLabel}
                destinationLabel={message.flightsResult.destinationLabel}
                departureDate={message.flightsResult.departureDate}
                returnDate={message.flightsResult.returnDate}
                selectedFlightId={selectedFlightId}
                onSelectFlight={onSelectFlight}
              />
            )}

            {/* HOTEL RESULTS */}

            {message.hotelsResult && (
              <HotelResults
                stays={message.hotelsResult.stays}
                destinationLabel={message.hotelsResult.destinationLabel}
                checkIn={message.hotelsResult.checkIn}
                checkOut={message.hotelsResult.checkOut}
                selectedRateId={selectedRateId}
                onFetchRates={onFetchRates}
                onSelectRate={(stay, rate) =>
                  onSelectRate(stay, rate, {
                    adults: message.hotelsResult?.adults,
                    rooms: message.hotelsResult?.rooms,
                  })
                }
              />
            )}

            {/* TRAVELLER FORM */}

            {message.travellerForm && (
              <InlineTravellerCard
                selectionLabel={message.travellerForm.selectionLabel}
                passengerCount={message.travellerForm.passengerCount}
                hotelGuestCount={message.travellerForm.hotelGuestCount}
                hotelRoomCount={message.travellerForm.hotelRoomCount}
                onSubmit={(traveller) =>
                  onPrepareBooking({
                    flightOfferId: message.travellerForm?.flightOfferId,
                    hotelRateId: message.travellerForm?.hotelRateId,
                    hotelRoomCount: message.travellerForm?.hotelRoomCount,
                    traveller,
                  })
                }
              />
            )}

            {/* BOOKING REVIEW */}

            {message.bookingProposal && bookingProposal && (
              <div className="travel-card">
                <div className="travel-card-header">
                  <span className="travel-badge">Booking Review</span>

                  <span className="travel-meta">
                    {prettyStatus(effectiveStatus)}
                  </span>
                </div>

                <div className="summary-card">
                  <div>
                    <span>Proposal</span>
                    <b>{bookingProposal.proposal_id}</b>
                  </div>

                  <div>
                    <span>Status</span>
                    <b>{prettyStatus(effectiveStatus)}</b>
                  </div>

                  <div>
                    <span>Total</span>
                    <b>{formatINR(totalRupees)}</b>
                  </div>
                </div>

                <div className="payment-card">
                  <div className="payment-icon">
                    <CreditCard size={18} />
                  </div>

                  <div>
                    <b>Approval-gated provider booking</b>

                    <small>
                      No card, CVV, or UPI PIN is collected here. A booking is
                      made only after your explicit approval and a verified
                      payment.
                    </small>
                  </div>
                </div>

                {renderReviewAction()}
              </div>
            )}

            {/* BOOKING HISTORY */}

            {message.bookingHistory && (
              <div className="travel-card">
                <div className="travel-card-header">
                  <span className="travel-badge">
                    <Ticket size={13} />
                    Booking History
                  </span>

                  <span className="travel-meta">
                    {message.bookingHistory.length} proposals
                  </span>
                </div>

                {message.bookingHistory.length === 0 ? (
                  <p className="travel-empty">No booking proposals found.</p>
                ) : (
                  <div className="result-list">
                    {message.bookingHistory.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        className="booking-history-row"
                        onClick={() => onInspectBooking(item.id)}
                      >
                        <div>
                          <small className="mono-id">{item.id}</small>

                          <strong>{item.status.replaceAll("_", " ")}</strong>

                          {item.created_at && (
                            <small className="travel-meta">
                              {formatDateTimeIN(item.created_at)} IST
                            </small>
                          )}
                        </div>

                        <div className="booking-history-right">
                          <span>{formatINR(item.total_inr)}</span>

                          <ChevronRight size={16} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* BOOKING DETAILS */}

            {message.bookingDetail && (
              <div className="travel-card">
                <div className="travel-card-header">
                  <span className="travel-badge">Booking Details</span>
                </div>

                <BookingDetailView detail={message.bookingDetail} />
              </div>
            )}

            {/* MESSAGE TIME */}

            {message.createdAt && (
              <small className="travel-meta">
                {formatTimeIN(message.createdAt)} IST
              </small>
            )}
          </>
        )}
      </div>
    </article>
  );
}
