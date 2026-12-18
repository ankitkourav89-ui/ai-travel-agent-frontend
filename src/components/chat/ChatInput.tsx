import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, LoaderCircle } from "lucide-react";

type ChatInputProps = {
  disabled?: boolean;
  onSend: (message: string) => void;
};

export default function ChatInput({ disabled = false, onSend }: ChatInputProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  const submit = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="chat-composer-wrap">
      <div className="chat-composer">
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          disabled={disabled}
          placeholder="Ask Voyara to plan a trip, search flights, find hotels, or check bookings..."
          aria-label="Message Voyara AI Travel Agent"
          onChange={(e) => {
            setValue(e.target.value);
            resize();
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="send-btn"
          aria-label="Send message"
          disabled={disabled || !value.trim()}
          onClick={submit}
        >
          {disabled ? (
            <LoaderCircle className="spin" size={18} />
          ) : (
            <ArrowUp size={18} />
          )}
        </button>
      </div>
      <p className="composer-hint">
        Enter to send · Shift+Enter for new line · Bookings require explicit approval
      </p>
    </div>
  );
}
