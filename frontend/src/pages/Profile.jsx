import { Page } from "../components/ui.jsx";
import { Link } from "../router.jsx";
import { useAuth } from "../state/auth.jsx";
import { ROLE_LABEL, accountLinks } from "../utils/permissions.js";

// Read-only: shows who is signed in, from the real login. Nothing here can be edited yet.
export default function Profile() {
  const { user } = useAuth();
  const where = accountLinks(user).filter((l) => l.to !== "/profile");
  return (
    <Page eyebrow="Account" title="Profile">
      <dl className="profile-list">
        <div><dt>Name</dt><dd>{user.fullName || user.name}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        {user.phone && <div><dt>Phone</dt><dd>{user.phone}</dd></div>}
        <div><dt>Role</dt><dd>{ROLE_LABEL[user.role] || user.role}</dd></div>
      </dl>
      {where.length > 0 && (
        <p>Your pages: {where.map((l, i) => <span key={l.to}>{i > 0 && ", "}<Link to={l.to} className="link-more">{l.label}</Link></span>)}</p>
      )}
    </Page>
  );
}
