import { useEffect, useState } from "react";
import { api } from "../api/client.js";
import { ErrorState, Message, Page } from "../components/ui.jsx";
import { Link } from "../router.jsx";
import { useShop } from "../state/shop.jsx";
import { date } from "../utils/format.js";

export default function Notifications() {
  const { notes, notesError, refreshNotes } = useShop();
  const [message, setMessage] = useState(null);
  useEffect(() => { refreshNotes(); }, [refreshNotes]);
  const act = (path, method) => api(path, { method }).then(refreshNotes).catch((e) => setMessage({ type: "failure", text: e.message }));
  return (
    <Page eyebrow="Account" title="Notifications"
      action={<button type="button" className="btn btn-outline btn-sm" disabled={!notes.unreadCount} onClick={() => act("/notifications/read-all", "POST")}>Mark all as read</button>}>
      <Message message={message} />
      {notesError ? <ErrorState error={notesError} onRetry={refreshNotes} />
        : notes.notifications.length === 0 ? <p className="state-message">No notifications yet.</p> : (
          <ul aria-live="polite">
            {notes.notifications.map((n) => (
              <li className={`notif${n.isRead ? "" : " unread"}`} key={n._id}>
                <div><strong>{n.message}</strong><br /><span className="muted">{date(n.createdAt)}</span>
                  {n.orderId && <> · <Link to={`/orders/${n.orderId}`} className="link-more">View order</Link></>}</div>
                {!n.isRead && <button type="button" className="btn btn-outline btn-sm" onClick={() => act(`/notifications/${n._id}/read`, "PATCH")}>Mark read</button>}
              </li>
            ))}
          </ul>
        )}
    </Page>
  );
}
