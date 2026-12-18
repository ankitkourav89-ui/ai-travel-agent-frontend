import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Hotel,
  LoaderCircle,
} from "lucide-react";
import type { StayResult } from "../../types";
import { formatDateIN, formatINR } from "../../utils/format";

type HotelResultsProps = {
  stays: StayResult[];
  destinationLabel: string;
  checkIn: string;
  checkOut: string;
  selectedRateId?: string;
  onFetchRates: (stayId: string) => Promise<Record<string, unknown>[]>;
  onSelectRate: (stay: StayResult, rate: Record<string, unknown>) => void;
};

const INITIAL_STAY_LIMIT = 8;
const INITIAL_RATE_LIMIT = 3;

export default function HotelResults({
  stays,
  destinationLabel,
  checkIn,
  checkOut,
  selectedRateId,
  onFetchRates,
  onSelectRate,
}: HotelResultsProps) {
  const [ratesByStay, setRatesByStay] = useState<
    Record<string, Record<string, unknown>[]>
  >({});

  const [openRates, setOpenRates] = useState<Record<string, boolean>>({});
  const [showAllRates, setShowAllRates] = useState<Record<string, boolean>>({});
  const [showAllStays, setShowAllStays] = useState(false);
  const [loadingStayId, setLoadingStayId] = useState("");
  const [rateError, setRateError] = useState("");

  const visibleStays = showAllStays
    ? stays
    : stays.slice(0, INITIAL_STAY_LIMIT);

  const handleLoadRates = async (stayId: string) => {
    // Already loaded: simply expand or collapse.
    if (Object.prototype.hasOwnProperty.call(ratesByStay, stayId)) {
      setOpenRates((prev) => ({
        ...prev,
        [stayId]: !prev[stayId],
      }));
      return;
    }

    setLoadingStayId(stayId);
    setRateError("");

    try {
      const loaded = await onFetchRates(stayId);

      setRatesByStay((prev) => ({
        ...prev,
        [stayId]: loaded,
      }));

      setOpenRates((prev) => ({
        ...prev,
        [stayId]: true,
      }));
    } catch (err) {
      setRateError(
        err instanceof Error ? err.message : "Could not load hotel rates",
      );
    } finally {
      setLoadingStayId("");
    }
  };

  const handleToggleAllRates = (stayId: string) => {
    setShowAllRates((prev) => ({
      ...prev,
      [stayId]: !prev[stayId],
    }));
  };

  return (
    <div className="travel-card hotel-results-card">
      <div className="travel-card-header">
        <span className="travel-badge">
          <Hotel size={13} />
          Hotels near {destinationLabel}
        </span>

        <span className="travel-meta">
          {formatDateIN(checkIn)} – {formatDateIN(checkOut)}
          {" · "}
          {stays.length} stays
        </span>
      </div>

      {rateError && (
        <p className="inline-error" role="alert">
          {rateError}
        </p>
      )}

      {stays.length === 0 ? (
        <p className="travel-empty">
          No hotel stays were returned for this destination and dates.
        </p>
      ) : (
        <>
          <div className="result-list hotel-result-list">
            {visibleStays.map((stay, index) => {
              const stayRates = ratesByStay[stay.id];
              const isLoading = loadingStayId === stay.id;
              const isOpen = Boolean(openRates[stay.id]);
              const isLoaded = stayRates !== undefined;

              const visibleRates = showAllRates[stay.id]
                ? stayRates || []
                : (stayRates || []).slice(0, INITIAL_RATE_LIMIT);

              return (
                <div key={stay.id || `stay-${index}`} className="stay-block">
                  <div className="offer-item hotel-offer-item">
                    <div className="offer-main">
                      <strong>{stay.name || "Hotel name unavailable"}</strong>

                      {typeof stay.category === "string" && (
                        <small>{stay.category}</small>
                      )}
                    </div>

                    <div className="offer-side">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isLoading}
                        aria-expanded={isOpen}
                        onClick={() => void handleLoadRates(stay.id)}
                      >
                        {isLoading ? (
                          <>
                            <LoaderCircle className="spin" size={15} />
                            Loading...
                          </>
                        ) : isOpen ? (
                          <>
                            <ChevronUp size={15} />
                            Hide Rates
                          </>
                        ) : (
                          <>
                            <ChevronDown size={15} />
                            {isLoaded ? "View Rates" : "View Rates"}
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="hotel-rates-panel">
                      {!stayRates || stayRates.length === 0 ? (
                        <p className="travel-empty">
                          No rates available for this hotel.
                        </p>
                      ) : (
                        <>
                          <div className="rate-list">
                            {visibleRates.map((rate, _rateIndex) => {
                              const actualIndex = (stayRates || []).indexOf(
                                rate,
                              );

                              const rateId = String(
                                rate.id || `rate-${actualIndex}`,
                              );

                              const amount = String(
                                rate.total_amount ?? rate.total ?? "0",
                              );

                              const isSelected = selectedRateId === rateId;

                              return (
                                <div
                                  key={`${stay.id}-${rateId}`}
                                  className={`rate-item ${
                                    isSelected ? "selected" : ""
                                  }`}
                                >
                                  <div className="hotel-rate-info">
                                    <strong>
                                      {String(rate.room_name || "Room")}
                                    </strong>

                                    <small>
                                      {String(rate.board_name || "Room only")}
                                    </small>

                                    <strong className="hotel-rate-price">
                                      {formatINR(amount)}
                                    </strong>
                                  </div>

                                  <button
                                    type="button"
                                    className={
                                      isSelected
                                        ? "btn-primary"
                                        : "btn-secondary"
                                    }
                                    onClick={() => onSelectRate(stay, rate)}
                                  >
                                    {isSelected ? (
                                      <>
                                        <CheckCircle2 size={14} />
                                        Selected
                                      </>
                                    ) : (
                                      "Select Rate"
                                    )}
                                  </button>
                                </div>
                              );
                            })}
                          </div>

                          {stayRates.length > INITIAL_RATE_LIMIT && (
                            <button
                              type="button"
                              className="hotel-show-more-btn"
                              onClick={() => handleToggleAllRates(stay.id)}
                            >
                              {showAllRates[stay.id]
                                ? "Show fewer rates"
                                : `Show all ${stayRates.length} rates`}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {stays.length > INITIAL_STAY_LIMIT && (
            <button
              type="button"
              className="hotel-show-more-btn hotel-show-more-stays"
              onClick={() => setShowAllStays((prev) => !prev)}
            >
              {showAllStays
                ? "Show fewer hotels"
                : `Show all ${stays.length} hotels`}
            </button>
          )}
        </>
      )}
    </div>
  );
}
