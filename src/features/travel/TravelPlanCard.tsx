import { useEffect, useState } from "react";
import {
  CalendarDays,
  Hotel,
  LoaderCircle,
  MapPin,
  Plane,
  Users,
} from "lucide-react";

import { api } from "../../api";
import type { PlaceResult, TravelPlan } from "../../types";
import { formatDateIN, formatINR } from "../../utils/format";

export type PlaceSelection = {
  code: string;
  label: string;
  latitude?: number | null;
  longitude?: number | null;
};

type TravelPlanCardProps = {
  plan: TravelPlan;
  originPlace?: PlaceSelection | null;
  destinationPlace?: PlaceSelection | null;
  busy?: boolean;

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
};

function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  return `${y}-${m}-${day}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;

  base.setDate(base.getDate() + days);

  return toLocalIsoDate(base);
}

function isFutureIsoDate(isoDate?: string | null): boolean {
  if (!isoDate) return false;

  return isoDate > toLocalIsoDate(new Date());
}

function formatPlaceLabel(place: PlaceResult): string {
  const main =
    place.display_name || place.city_name || place.name || place.airport_name;

  if (main && place.iata_code && !main.includes(place.iata_code)) {
    return main;
  }

  return main || place.iata_code || "Unknown place";
}

function InlinePlaceInput({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: PlaceSelection;
  onSelect: (place: PlaceSelection) => void;
}) {
  const [text, setText] = useState(selected.label || selected.code);
  const [places, setPlaces] = useState<PlaceResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [placeError, setPlaceError] = useState("");
  const [open, setOpen] = useState(false);

  const isMatchedSelection =
    Boolean(selected.code) && text === (selected.label || selected.code);

  useEffect(() => {
    const query = text.trim();

    if (isMatchedSelection || query.length < 2) {
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(async () => {
      try {
        const res = await api.searchPlaces(query);

        if (!cancelled) {
          setPlaces(res.places || []);
        }
      } catch (err) {
        if (!cancelled) {
          setPlaces([]);
          setPlaceError(
            err instanceof Error
              ? err.message
              : "Unable to search places right now",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, isMatchedSelection]);

  const showEmpty =
    !loading &&
    !placeError &&
    places.length === 0 &&
    !isMatchedSelection &&
    text.trim().length >= 2;

  return (
    <label className="chat-field place-field">
      <span>{label}</span>

      <input
        type="text"
        value={text}
        placeholder="Search city or airport"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          const val = e.target.value;

          setText(val);
          onSelect({ code: "", label: val });
          setOpen(true);

          if (val.trim().length < 2) {
            setPlaces([]);
            setLoading(false);
            setPlaceError("");
          } else {
            setLoading(true);
            setPlaceError("");
          }
        }}
      />

      {open && (loading || placeError || places.length > 0 || showEmpty) && (
        <div className="place-suggestions" role="listbox">
          {loading && <div className="place-state">Searching places...</div>}

          {!loading && placeError && (
            <div className="place-state place-error">{placeError}</div>
          )}

          {showEmpty && (
            <div className="place-state">No matching places found</div>
          )}

          {!loading &&
            !placeError &&
            places.map((place) => {
              const displayName =
                place.city_name ||
                place.name ||
                place.airport_name ||
                "Unknown place";

              const airportName =
                place.airport_name && place.airport_name !== displayName
                  ? place.airport_name
                  : "";

              return (
                <button
                  type="button"
                  role="option"
                  key={`${place.id || place.iata_code}-${displayName}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (!place.iata_code) return;

                    const nextLabel = formatPlaceLabel(place);

                    setText(nextLabel);
                    setPlaces([]);
                    setLoading(false);
                    setPlaceError("");
                    setOpen(false);

                    onSelect({
                      code: place.iata_code.toUpperCase(),
                      label: nextLabel,
                      latitude: place.latitude,
                      longitude: place.longitude,
                    });
                  }}
                >
                  <span>
                    <b>{displayName}</b>

                    {airportName && <small>{airportName}</small>}

                    {place.iata_country_code && (
                      <small>{place.iata_country_code}</small>
                    )}
                  </span>

                  {place.iata_code && <strong>{place.iata_code}</strong>}
                </button>
              );
            })}
        </div>
      )}
    </label>
  );
}

export default function TravelPlanCard({
  plan,
  originPlace,
  destinationPlace,
  busy = false,
  onSearchFlights,
  onSearchHotels,
}: TravelPlanCardProps) {
  const intent = plan.intent || "general";

  const showFlights = intent === "flight" || intent === "both";
  const showHotels = intent === "hotel" || intent === "both";
  const showBookingForm = showFlights || showHotels;

  const [origin, setOrigin] = useState<PlaceSelection>(
    originPlace || {
      code: plan.origin_iata || "",
      label: plan.origin_iata || "",
    },
  );

  const [destination, setDestination] = useState<PlaceSelection>(
    destinationPlace || {
      code: plan.destination_iata || "",
      label: plan.hotel_destination || plan.destination_iata || "",
    },
  );

  const initialDepartureRaw = showFlights
    ? plan.departure_date
    : plan.hotel_check_in;

  const initialReturnRaw = showFlights
    ? plan.return_date
    : plan.hotel_check_out;

  const initialDeparture = isFutureIsoDate(initialDepartureRaw)
    ? initialDepartureRaw!
    : "";

  const initialReturn =
    initialReturnRaw &&
    (!initialDeparture || initialReturnRaw > initialDeparture)
      ? initialReturnRaw
      : "";

  const [departureDate, setDepartureDate] = useState(initialDeparture);
  const [returnDate, setReturnDate] = useState(initialReturn);

  const [adults, setAdults] = useState(
    Math.min(9, Math.max(1, plan.adults || 1)),
  );

  const [rooms, setRooms] = useState(1);
  const [validationError, setValidationError] = useState("");

  const [minDepartureDate] = useState(() =>
    addDaysIso(toLocalIsoDate(new Date()), 1),
  );

  const minReturnDate = departureDate
    ? addDaysIso(departureDate, 1)
    : minDepartureDate;

  const missingInformation = plan.missing_information ?? [];

  const originName =
    origin.label.replace(/\s*\([A-Z]{3}\)\s*$/, "") || "Origin";

  const destinationName =
    destination.label.replace(/\s*\([A-Z]{3}\)\s*$/, "") || "Destination";

  const handleFlightSearch = () => {
    if (origin.code.length !== 3 || destination.code.length !== 3) {
      setValidationError(
        "Select valid origin and destination places from suggestions.",
      );
      return;
    }

    if (!departureDate) {
      setValidationError("Select a departure date.");
      return;
    }

    if (!isFutureIsoDate(departureDate)) {
      setValidationError("Departure date must be in the future.");
      return;
    }

    if (returnDate && returnDate <= departureDate) {
      setValidationError("Return date must be after departure.");
      return;
    }

    setValidationError("");

    onSearchFlights({
      origin,
      destination,
      departureDate,
      returnDate,
      adults,
      cabinClass: plan.cabin_class || "economy",
    });
  };

  const handleHotelSearch = () => {
    if (!destination.code && !destination.label.trim()) {
      setValidationError("Select a hotel destination.");
      return;
    }

    if (!departureDate || !returnDate) {
      setValidationError("Select check-in and check-out dates.");
      return;
    }

    if (!isFutureIsoDate(departureDate)) {
      setValidationError("Check-in date must be in the future.");
      return;
    }

    if (returnDate <= departureDate) {
      setValidationError("Check-out must be after check-in.");
      return;
    }

    setValidationError("");

    onSearchHotels({
      destination,
      checkIn: departureDate,
      checkOut: returnDate,
      adults,
      rooms,
    });
  };

  return (
    <div className="travel-card ticket-card">
      <div className="travel-card-header">
        <span className="travel-badge">
          {showFlights ? <Plane size={13} /> : <Hotel size={13} />}

          {intent === "hotel" && "HOTEL BOOKING"}
          {intent === "flight" && "FLIGHT BOOKING"}
          {intent === "both" && "FLIGHT + HOTEL BOOKING"}
          {intent === "general" && "TRAVEL PLANNER"}
        </span>

        {plan.budget_inr != null && (
          <span className="travel-meta">
            Budget: {formatINR(plan.budget_inr)}
          </span>
        )}
      </div>

      {plan.summary && <p className="travel-summary">{plan.summary}</p>}

      {!showBookingForm && (
        <div className="travel-clarification">
          <strong>What would you like to book?</strong>
          <p>Please tell me whether you need a hotel, a flight, or both.</p>
        </div>
      )}

      {showFlights && (
        <>
          <div className="ticket-edit-heading">
            <Plane size={15} />
            <strong>Flight details</strong>
          </div>

          <div className="ticket-route">
            <div className="ticket-location">
              <span className="ticket-code">{origin.code || "---"}</span>
              <strong>{originName}</strong>
              <small>FROM</small>
            </div>

            <div className="ticket-route-middle">
              <Plane size={21} />
              <div className="ticket-route-line" />
              <span>FLIGHT ROUTE</span>
            </div>

            <div className="ticket-location ticket-destination">
              <span className="ticket-code">{destination.code || "---"}</span>
              <strong>{destinationName}</strong>
              <small>TO</small>
            </div>
          </div>

          <div className="ticket-details">
            <div>
              <CalendarDays size={16} />
              <span>DEPARTURE</span>
              <strong>
                {departureDate ? formatDateIN(departureDate) : "Select date"}
              </strong>
            </div>

            <div>
              <CalendarDays size={16} />
              <span>RETURN</span>
              <strong>
                {returnDate ? formatDateIN(returnDate) : "Not selected"}
              </strong>
            </div>

            <div>
              <Users size={16} />
              <span>TRAVELLERS</span>
              <strong>
                {adults} {adults === 1 ? "Adult" : "Adults"}
              </strong>
            </div>

            <div>
              <Plane size={16} />
              <span>CLASS</span>
              <strong>
                {(plan.cabin_class || "economy").replaceAll("_", " ")}
              </strong>
            </div>
          </div>
        </>
      )}

      {showHotels && (
        <div className="hotel-details">
          <div className="ticket-edit-heading">
            <Hotel size={15} />
            <strong>Hotel details</strong>
          </div>

          <div className="ticket-details">
            <div>
              <MapPin size={16} />
              <span>DESTINATION</span>
              <strong>{destination.label || "Select destination"}</strong>
            </div>

            <div>
              <CalendarDays size={16} />
              <span>CHECK-IN</span>
              <strong>
                {departureDate ? formatDateIN(departureDate) : "Select date"}
              </strong>
            </div>

            <div>
              <CalendarDays size={16} />
              <span>CHECK-OUT</span>
              <strong>
                {returnDate ? formatDateIN(returnDate) : "Select date"}
              </strong>
            </div>

            <div>
              <Users size={16} />
              <span>GUESTS / ROOMS</span>
              <strong>
                {adults} guests · {rooms} {rooms === 1 ? "room" : "rooms"}
              </strong>
            </div>
          </div>
        </div>
      )}

      {missingInformation.length > 0 && (
        <div className="travel-missing">
          <strong>Details needed:</strong>{" "}
          {missingInformation.join(", ").replaceAll("_", " ")}
        </div>
      )}

      {showBookingForm && (
        <>
          <div className="ticket-edit-heading">
            <MapPin size={15} />
            <strong>
              {intent === "hotel"
                ? "Customize your hotel stay"
                : intent === "flight"
                  ? "Customize your flight"
                  : "Customize your journey"}
            </strong>
          </div>

          <div className="travel-form-grid">
            {showFlights && (
              <InlinePlaceInput
                key={`origin-${originPlace?.code || plan.origin_iata || "none"}`}
                label="From"
                selected={origin}
                onSelect={setOrigin}
              />
            )}

            <InlinePlaceInput
              key={`dest-${destinationPlace?.code || plan.hotel_destination || plan.destination_iata || "none"}`}
              label="Destination"
              selected={destination}
              onSelect={setDestination}
            />

            <label className="chat-field">
              <span>
                {showHotels && !showFlights ? "Check-in" : "Departure"}
              </span>
              <input
                type="date"
                min={minDepartureDate}
                value={departureDate}
                onChange={(e) => setDepartureDate(e.target.value)}
              />
            </label>

            <label className="chat-field">
              <span>{showHotels && !showFlights ? "Check-out" : "Return"}</span>
              <input
                type="date"
                min={minReturnDate}
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
            </label>

            <label className="chat-field">
              <span>
                {showHotels && !showFlights ? "Guests" : "Travellers"}
              </span>
              <input
                type="number"
                min={1}
                max={9}
                value={adults}
                onChange={(e) =>
                  setAdults(
                    Math.min(9, Math.max(1, Number(e.target.value) || 1)),
                  )
                }
              />
            </label>

            {showHotels && (
              <label className="chat-field">
                <span>Rooms</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={rooms}
                  onChange={(e) =>
                    setRooms(
                      Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                    )
                  }
                />
              </label>
            )}

            {showFlights && (
              <label className="chat-field">
                <span>Cabin class</span>
                <select value={plan.cabin_class || "economy"} disabled>
                  <option value="economy">Economy</option>
                  <option value="premium_economy">Premium Economy</option>
                  <option value="business">Business</option>
                  <option value="first">First</option>
                </select>
              </label>
            )}
          </div>

          {validationError && (
            <p className="inline-error" role="alert">
              {validationError}
            </p>
          )}

          <div className="travel-card-actions">
            {showFlights && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={handleFlightSearch}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Plane size={16} />
                )}
                Search Flights
              </button>
            )}

            {showHotels && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={handleHotelSearch}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={16} />
                ) : (
                  <Hotel size={16} />
                )}
                Search Hotels
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
