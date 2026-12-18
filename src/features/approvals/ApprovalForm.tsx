import { useState } from "react";

type ApprovalFormProps = {
  onApprove: () => Promise<void>;
  onReject: () => Promise<void>;
};

export default function ApprovalForm({
  onApprove,
  onReject,
}: ApprovalFormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleAction = async (action: () => Promise<void>) => {
    if (busy) return;

    try {
      setBusy(true);
      setError("");

      await action();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Booking action failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="approval-form" aria-label="Booking approval">
      <p className="safety-note">
        Approval creates real provider bookings only after explicit
        confirmation. Your approval token is generated automatically. No card,
        CVV or UPI PIN is collected.
      </p>

      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}

      <div className="drawer-actions">
        <button
          type="button"
          className="danger"
          onClick={() => handleAction(onReject)}
          disabled={busy}
        >
          {busy ? "Processing..." : "Reject"}
        </button>

        <button
          type="button"
          className="primary"
          onClick={() => handleAction(onApprove)}
          disabled={busy}
        >
          {busy ? "Processing..." : "Approve & book"}
        </button>
      </div>
    </div>
  );
}
