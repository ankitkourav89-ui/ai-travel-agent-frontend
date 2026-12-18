import { useMemo, useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Plane } from "lucide-react";

import type { FlightOffer } from "../../types";
import { formatDateIN, formatDateTimeIN, formatINR } from "../../utils/format";

type FlightResultsProps = {
  offers: FlightOffer[];
  originLabel: string;
  destinationLabel: string;
  departureDate: string;
  returnDate?: string;
  selectedFlightId?: string;
  onSelectFlight: (offer: FlightOffer) => void;
};

type FlightSegment = {
  marketing_carrier?: {
    name?: string;
  };
  operating_carrier?: {
    name?: string;
  };
  marketing_carrier_flight_number?: string;
  operating_carrier_flight_number?: string;
  flight_number?: string;
  departing_at?: string;
  arriving_at?: string;
  origin?: {
    city_name?: string;
    name?: string;
    iata_code?: string;
  };
  destination?: {
    city_name?: string;
    name?: string;
    iata_code?: string;
  };
};

type FlightSlice = {
  segments?: FlightSegment[];
};

const INITIAL_VISIBLE_OFFERS = 10;

function getAirlineName(segment: FlightSegment | undefined, fallback?: string) {
  return (
    segment?.marketing_carrier?.name ||
    segment?.operating_carrier?.name ||
    fallback ||
    "Airline name unavailable"
  );
}

function getFlightNumber(segment: FlightSegment) {
  return (
    segment.marketing_carrier_flight_number ||
    segment.operating_carrier_flight_number ||
    segment.flight_number ||
    "Flight number unavailable"
  );
}

function getLocation(
  location: FlightSegment["origin"] | FlightSegment["destination"],
  fallback: string,
) {
  return (
    location?.city_name || location?.iata_code || location?.name || fallback
  );
}

/**
 * Returns the offer total in INR rupees, or null if it is not known.
 *
 * Priority:
 * 1. total_inr added by the backend (already converted)
 * 2. total_amount when the offer itself is in INR
 *
 * A non-INR amount is never treated as rupees.
 */
function getOfferInr(offer: FlightOffer): number | null {
  const converted = offer.total_inr;

  if (converted !== undefined && converted !== null && converted !== "") {
    const value = Number(converted);

    if (Number.isFinite(value)) {
      return value;
    }
  }

  if (String(offer.total_currency || "").toUpperCase() === "INR") {
    const value = Number(offer.total_amount);

    if (Number.isFinite(value)) {
      return value;
    }
  }

  return null;
}

function formatOriginalAmount(offer: FlightOffer): string {
  const amount = Number(offer.total_amount);
  const currency = String(offer.total_currency || "").toUpperCase();

  if (!Number.isFinite(amount)) {
    return "Price unavailable";
  }

  const formatted = amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return currency ? `${currency} ${formatted}` : formatted;
}

function isOfferExpired(offer: FlightOffer): boolean {
  if (!offer.expires_at) {
    return false;
  }

  const expiry = Date.parse(offer.expires_at);

  return Number.isFinite(expiry) && expiry <= Date.now();
}

export default function FlightResults({
  offers,
  originLabel,
  destinationLabel,
  departureDate,
  returnDate,
  selectedFlightId,
  onSelectFlight,
}: FlightResultsProps) {
  const [showAll, setShowAll] = useState(false);

  // Cheapest first, but only when every offer has a known INR price.
  // Otherwise the original order is kept so we never sort mixed currencies.
  const sortedOffers = useMemo(() => {
    const keyed = offers.map((offer) => ({
      offer,
      inr: getOfferInr(offer),
    }));

    if (keyed.some((item) => item.inr === null)) {
      return offers;
    }

    return [...keyed]
      .sort((a, b) => (a.inr as number) - (b.inr as number))
      .map((item) => item.offer);
  }, [offers]);

  const visibleOffers = showAll
    ? sortedOffers
    : sortedOffers.slice(0, INITIAL_VISIBLE_OFFERS);

  const remainingOffers = Math.max(0, offers.length - INITIAL_VISIBLE_OFFERS);

  return (
    <div className="travel-card flight-results-card">
      {/* HEADER */}

      <div className="travel-card-header">
        <span className="travel-badge">
          <Plane size={14} />
          Flight Results
        </span>

        <span className="travel-meta">
          {offers.length} offer{offers.length === 1 ? "" : "s"} found
        </span>
      </div>

      {/* ROUTE SUMMARY */}

      <div className="flight-route-summary">
        <div className="flight-route-location">
          <strong>{originLabel}</strong>
          <small>Departure</small>
        </div>

        <div className="flight-route-icon">
          <Plane size={18} />
          <span />
        </div>

        <div className="flight-route-location flight-route-destination">
          <strong>{destinationLabel}</strong>
          <small>Destination</small>
        </div>

        <div className="flight-route-dates">
          <span>{formatDateIN(departureDate)}</span>

          {returnDate && (
            <>
              <span>–</span>
              <span>{formatDateIN(returnDate)}</span>
            </>
          )}
        </div>
      </div>

      {/* EMPTY STATE */}

      {offers.length === 0 ? (
        <div className="flight-empty-state">
          <Plane size={26} />

          <strong>No flights found</strong>

          <p>
            No flight offers were returned for this route and date combination.
            Try another date or destination.
          </p>
        </div>
      ) : (
        <>
          {/* FLIGHT LIST */}

          <div className="flight-results-list">
            {visibleOffers.map((offer, offerIndex) => {
              const isSelected = selectedFlightId === offer.id;
              const expired = isOfferExpired(offer);
              const priceInr = getOfferInr(offer);

              const slices: FlightSlice[] = Array.isArray(offer.slices)
                ? (offer.slices as FlightSlice[])
                : [];

              const firstSegment = slices[0]?.segments?.[0];

              const airlineName = getAirlineName(
                firstSegment,
                offer.owner?.name,
              );

              const totalStops = slices.reduce(
                (total, slice) =>
                  total + Math.max(0, (slice.segments?.length ?? 1) - 1),
                0,
              );

              return (
                <article
                  key={offer.id || `flight-${offerIndex}`}
                  className={`offer-item flight-offer-item ${
                    isSelected ? "selected flight-selected" : ""
                  }`}
                >
                  {/* AIRLINE */}

                  <div className="flight-offer-main">
                    <div className="flight-airline-header">
                      <div className="flight-airline-icon">
                        <Plane size={16} />
                      </div>

                      <div className="flight-airline-info">
                        <strong>{airlineName}</strong>

                        <small>
                          {totalStops === 0
                            ? "Non-stop flight"
                            : `${totalStops} stop${totalStops === 1 ? "" : "s"}`}
                        </small>
                      </div>
                    </div>

                    {/* SEGMENTS */}

                    {slices.length > 0 ? (
                      <div className="flight-slices">
                        {slices.map((slice, sliceIndex) => (
                          <div
                            key={`slice-${sliceIndex}`}
                            className="flight-slice"
                          >
                            {slices.length > 1 && (
                              <small className="flight-slice-label">
                                {sliceIndex === 0
                                  ? "Outbound"
                                  : `Return / Journey ${sliceIndex + 1}`}
                              </small>
                            )}

                            {slice.segments?.map((segment, segmentIndex) => {
                              const from = getLocation(
                                segment.origin,
                                originLabel,
                              );

                              const to = getLocation(
                                segment.destination,
                                destinationLabel,
                              );

                              const segmentAirline = getAirlineName(
                                segment,
                                airlineName,
                              );

                              return (
                                <div
                                  key={`segment-${sliceIndex}-${segmentIndex}`}
                                  className="flight-segment"
                                >
                                  <div className="flight-segment-top">
                                    <span>{segmentAirline}</span>

                                    <small>{getFlightNumber(segment)}</small>
                                  </div>

                                  <div className="flight-segment-route">
                                    <div>
                                      <strong>{from}</strong>

                                      {segment.departing_at && (
                                        <small>
                                          {formatDateTimeIN(
                                            segment.departing_at,
                                          )}
                                        </small>
                                      )}
                                    </div>

                                    <div className="flight-segment-arrow">
                                      <Plane size={14} />
                                      <span />
                                    </div>

                                    <div className="flight-segment-arrival">
                                      <strong>{to}</strong>

                                      {segment.arriving_at && (
                                        <small>
                                          {formatDateTimeIN(
                                            segment.arriving_at,
                                          )}
                                        </small>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <small className="flight-missing-details">
                        Detailed flight information is unavailable.
                      </small>
                    )}

                    {offer.expires_at && (
                      <small className="flight-expiry">
                        {expired ? "Offer expired: " : "Offer expires: "}
                        {formatDateTimeIN(offer.expires_at)}
                      </small>
                    )}
                  </div>

                  {/* PRICE AND ACTION */}

                  <div className="flight-offer-side">
                    <div className="flight-price-block">
                      <span className="flight-price">
                        {priceInr !== null
                          ? formatINR(priceInr)
                          : formatOriginalAmount(offer)}
                      </span>

                      <small>
                        {priceInr !== null
                          ? "Total fare"
                          : "Total fare · INR shown at review"}
                      </small>
                    </div>

                    <button
                      type="button"
                      className={
                        isSelected
                          ? "btn-primary flight-select-button"
                          : "btn-secondary flight-select-button"
                      }
                      onClick={() => onSelectFlight(offer)}
                      disabled={!offer.id || expired}
                    >
                      {expired ? (
                        "Offer expired"
                      ) : isSelected ? (
                        <>
                          <CheckCircle2 size={15} />
                          Selected
                        </>
                      ) : (
                        "Select & Book"
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* SHOW MORE / LESS */}

          {remainingOffers > 0 && (
            <button
              type="button"
              className="flight-show-more"
              onClick={() => setShowAll((previous) => !previous)}
            >
              {showAll ? (
                <>
                  Show fewer flights
                  <ChevronUp size={16} />
                </>
              ) : (
                <>
                  Show all {offers.length} flights
                  <span>({remainingOffers} more)</span>
                  <ChevronDown size={16} />
                </>
              )}
            </button>
          )}
        </>
      )}
    </div>
  );
}
