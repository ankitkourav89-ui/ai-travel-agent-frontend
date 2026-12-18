import type { BookingDetail } from "../../types";
import { formatDateTimeIN, formatINR } from "../../utils/format";

type Data = Record<string, unknown>;

function asObject(value: unknown): Data | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Data)
    : null;
}

function asArray(value: unknown): Data[] {
  return Array.isArray(value)
    ? value.map(asObject).filter((item): item is Data => item !== null)
    : [];
}

function getText(value: unknown, fallback = "N/A"): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : fallback;
}

function unwrap(value: unknown): Data | null {
  const outer = asObject(value);
  if (!outer) return null;

  return asObject(outer.data) || outer;
}

function statusClass(status: string): string {
  const normalized = status.toLowerCase();

  if (normalized.includes("fail") || normalized.includes("cancel")) {
    return "booking-status-failed";
  }

  if (normalized.includes("pending") || normalized.includes("partial")) {
    return "booking-status-pending";
  }

  if (
    normalized.includes("confirm") ||
    normalized.includes("booked") ||
    normalized.includes("ticket")
  ) {
    return "booking-status-success";
  }

  return "booking-status-neutral";
}

export default function BookingDetailView({
  detail,
}: {
  detail: BookingDetail;
}) {
  const flightOrder = unwrap(detail.result?.flight);
  const hotelResult = unwrap(detail.result?.hotel);

  const flightOwner = asObject(flightOrder?.owner);
  const airlineName = getText(flightOwner?.name, "Airline");

  const bookingReference =
    getText(flightOrder?.booking_reference, "") ||
    getText(flightOrder?.id, "N/A");

  const flightOrderId = getText(flightOrder?.id);

  const flightType = getText(flightOrder?.type, "").toLowerCase();

  const flightStatus =
    flightType === "hold"
      ? "On Hold (Payment Pending)"
      : getText(flightOrder?.status, "N/A");

  const slices = asArray(flightOrder?.slices);
  const passengers = asArray(flightOrder?.passengers);

  const hotelBooking = asObject(hotelResult?.booking);
  const hotelStatus = getText(
    hotelResult?.status || hotelBooking?.status,
    "Pending Confirmation",
  );

  const hotelReference = getText(hotelResult?.id || hotelBooking?.reference);

  const formattedTotal = formatINR(detail.total_inr);

  return (
    <div className="booking-detail">
      <div className="booking-detail-heading">
        <span className="booking-detail-label">Booking Details</span>
        <span className="booking-detail-id">Booking ID: {detail.id}</span>
      </div>

      <div className="booking-summary-grid">
        <div className="booking-summary-item">
          <span>Status</span>
          <strong className={statusClass(detail.status)}>
            {detail.status}
          </strong>
        </div>

        <div className="booking-summary-item">
          <span>Total Price</span>
          <strong>{formattedTotal}</strong>
          <small>INR</small>
        </div>

        <div className="booking-summary-item">
          <span>Booking Reference / ID</span>
          <strong>{bookingReference}</strong>
        </div>
      </div>

      {detail.error && (
        <div className="booking-error">
          <strong>Booking Error</strong>
          <p>{detail.error}</p>
        </div>
      )}

      {flightOrder && (
        <section className="booking-section">
          <h3>✈ Flight Booking ({airlineName})</h3>

          <div className="booking-info-grid">
            <div className="booking-info-item">
              <span>Flight Order ID</span>
              <strong>{flightOrderId}</strong>
            </div>

            <div className="booking-info-item">
              <span>Type / Hold Status</span>
              <strong>{flightStatus}</strong>
            </div>

            <div className="booking-info-item">
              <span>Airline</span>
              <strong>{airlineName}</strong>
            </div>

            <div className="booking-info-item">
              <span>Booking Reference (PNR)</span>
              <strong>{bookingReference}</strong>
            </div>
          </div>

          {slices.length > 0 && (
            <div className="booking-subsection">
              <h4>Route & Schedule</h4>

              {slices.map((slice, index) => {
                const origin = asObject(slice.origin) || {};
                const destination = asObject(slice.destination) || {};
                const segments = asArray(slice.segments);

                const originName = getText(
                  origin.city_name || origin.iata_code,
                  "Origin",
                );

                const destinationName = getText(
                  destination.city_name || destination.iata_code,
                  "Destination",
                );

                return (
                  <div className="booking-route-card" key={index}>
                    <div className="booking-route-title">
                      {originName} ({getText(origin.iata_code, "")})
                      <span>→</span>
                      {destinationName} ({getText(destination.iata_code, "")})
                    </div>

                    {segments.map((segment, segmentIndex) => {
                      const carrier = asObject(segment.marketing_carrier) || {};

                      const departure =
                        typeof segment.departing_at === "string"
                          ? formatDateTimeIN(segment.departing_at)
                          : "N/A";

                      const arrival =
                        typeof segment.arriving_at === "string"
                          ? formatDateTimeIN(segment.arriving_at)
                          : "N/A";

                      return (
                        <div className="booking-segment" key={segmentIndex}>
                          <div>
                            <span>Flight</span>
                            <strong>
                              {getText(carrier.name, airlineName)}{" "}
                              {getText(
                                segment.operating_carrier_flight_number ||
                                  segment.flight_number,
                                "",
                              )}
                            </strong>
                          </div>

                          <div>
                            <span>Departure</span>
                            <strong>{departure} IST</strong>
                          </div>

                          <div>
                            <span>Arrival</span>
                            <strong>{arrival} IST</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {passengers.length > 0 && (
            <div className="booking-subsection">
              <h4>Passengers</h4>

              <ul className="booking-passenger-list">
                {passengers.map((passenger, index) => (
                  <li key={index}>
                    {getText(passenger.title, "")}{" "}
                    {getText(passenger.given_name, "")}{" "}
                    {getText(passenger.family_name, "")}
                    <span>({getText(passenger.type, "adult")})</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {hotelResult && (
        <section className="booking-section">
          <h3>Hotel Booking</h3>

          <div className="booking-info-grid">
            <div className="booking-info-item">
              <span>Hotel Booking Reference</span>
              <strong>{hotelReference}</strong>
            </div>

            <div className="booking-info-item">
              <span>Hotel Status</span>
              <strong className={statusClass(hotelStatus)}>
                {hotelStatus}
              </strong>
            </div>

            <div className="booking-info-item">
              <span>Provider</span>
              <strong>{getText(hotelResult.provider)}</strong>
            </div>
          </div>
        </section>
      )}

      {!flightOrder && !hotelResult && (
        <div className="booking-empty-result">
          Provider booking details are not available for this record.
        </div>
      )}

      <details className="booking-raw-details">
        <summary>View Raw JSON Data</summary>
        <pre>
          {JSON.stringify(
            {
              flight_quote: detail.flight_quote,
              hotel_quote: detail.hotel_quote,
              result: detail.result,
            },
            null,
            2,
          )}
        </pre>
      </details>
    </div>
  );
}
