import {
  History,
  MessageSquare,
  Moon,
  Plane,
  Plus,
  Sun,
  Trash2,
  X,
} from "lucide-react";

export type SidebarConversation = {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
};

type ChatSidebarProps = {
  conversations: SidebarConversation[];
  activeId: string;
  open: boolean;
  theme: "light" | "dark";
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onDeleteChat: (id: string) => void;
  onShowBookings: () => void;
  onToggleTheme: () => void;
};

export default function ChatSidebar({
  conversations,
  activeId,
  open,
  theme,
  onClose,
  onNewChat,
  onSelectChat,
  onDeleteChat,
  onShowBookings,
  onToggleTheme,
}: ChatSidebarProps) {
  return (
    <>
      <aside className={`chat-sidebar ${open ? "open" : ""}`}>
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <span className="brand-badge">
              <Plane size={17} />
            </span>
            <div>
              <strong>Voyara</strong>
              <small>AI Travel Agent</small>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only"
            aria-label="Close sidebar"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <button
          type="button"
          className="new-chat-btn"
          onClick={() => {
            onNewChat();
            onClose();
          }}
        >
          <Plus size={16} />
          <span>New Chat</span>
        </button>

        <div className="sidebar-section-label">Conversations</div>
        <nav className="chat-history-list" aria-label="Conversation history">
          {conversations.length === 0 ? (
            <p className="sidebar-empty">No conversations yet.</p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={`chat-history-item ${conv.id === activeId ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="chat-history-select"
                  onClick={() => {
                    onSelectChat(conv.id);
                    onClose();
                  }}
                >
                  <MessageSquare size={15} />
                  <span>{conv.title}</span>
                </button>
                {conversations.length > 1 && (
                  <button
                    type="button"
                    className="chat-history-delete"
                    aria-label={`Delete ${conv.title}`}
                    onClick={() => onDeleteChat(conv.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            ))
          )}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={() => {
              onShowBookings();
              onClose();
            }}
          >
            <History size={16} />
            <span>Booking History</span>
          </button>
          <button
            type="button"
            className="sidebar-action-btn"
            onClick={onToggleTheme}
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
        </div>
      </aside>

      {open && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={onClose}
        />
      )}
    </>
  );
}
