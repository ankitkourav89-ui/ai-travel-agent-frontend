import { useEffect, useRef } from "react";
import { Compass, History, Menu, Moon, Plane, Sun } from "lucide-react";
import type { FlightOffer, StayResult } from "../../types";
import type { PlaceSelection } from "../../features/travel/TravelPlanCard";
import ChatInput from "./ChatInput";
import ChatMessage, {
  type ChatMessageItem,
  type TravellerDetails,
} from "./ChatMessage";

type ChatWindowProps = {
  title: string;
  messages: ChatMessageItem[];
  busy: boolean;
  theme: "light" | "dark";
  selectedFlightId?: string;
  selectedRateId?: string;
  onOpenSidebar: () => void;
  onToggleTheme: () => void;
  onShowBookings: () => void;
  onSendMessage: (text: string) => void;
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
    meta?: { adults?: number; rooms?: number },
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
    secret: string,
  ) => Promise<void>;
  onInspectBooking: (id: string) => void;
};

const STARTER_PROMPTS = [
  "Plan a 5-day trip from Bhopal to Goa.",
  "Find flights from Bhopal to Delhi next month for 2 adults.",
  "Show my booking history.",
];

export default function ChatWindow({
  title,
  messages,
  busy,
  theme,
  selectedFlightId,
  selectedRateId,
  onOpenSidebar,
  onToggleTheme,
  onShowBookings,
  onSendMessage,
  onSearchFlights,
  onSearchHotels,
  onSelectFlight,
  onFetchRates,
  onSelectRate,
  onPrepareBooking,
  onApproveProposal,
  onInspectBooking,
}: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [messages]);

  return (
    <section className="chat-main">
      <header className="chat-topbar">
        <div className="chat-topbar-left">
          <button
            type="button"
            className="icon-btn mobile-only"
            aria-label="Open sidebar"
            onClick={onOpenSidebar}
          >
            <Menu size={19} />
          </button>

          <h1 className="chat-title">{title}</h1>
        </div>

        <div className="chat-topbar-actions">
          <button
            type="button"
            className="topbar-pill"
            onClick={onShowBookings}
            disabled={busy}
          >
            <History size={15} />
            <span>My Bookings</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            aria-label="Toggle theme"
            onClick={onToggleTheme}
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      <div className="chat-scroll">
        <div className="chat-thread" aria-live="polite">
          {messages.length === 0 ? (
            <div className="chat-welcome">
              <div className="welcome-icon">
                <Compass size={28} />
              </div>

              <h2>Where would you like to travel?</h2>

              <p>
                Ask Voyara in plain English to plan your trip, resolve airports
                and full place names, compare live Duffel flights, browse stays,
                and review approval-gated bookings — all inside this chat.
              </p>

              <div className="starter-grid">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="starter-chip"
                    disabled={busy}
                    onClick={() => onSendMessage(prompt)}
                  >
                    <Plane size={15} />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <ChatMessage
                key={msg.id}
                message={msg}
                busy={busy}
                selectedFlightId={selectedFlightId}
                selectedRateId={selectedRateId}
                onSearchFlights={onSearchFlights}
                onSearchHotels={onSearchHotels}
                onSelectFlight={onSelectFlight}
                onFetchRates={onFetchRates}
                onSelectRate={onSelectRate}
                onPrepareBooking={onPrepareBooking}
                onApproveProposal={onApproveProposal}
                onInspectBooking={onInspectBooking}
              />
            ))
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      <ChatInput disabled={busy} onSend={onSendMessage} />
    </section>
  );
}
