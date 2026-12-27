// Puts every module's pages inside the shared layout.
// To add a page: add it to the routes.jsx of its module. To add a module: create src/modules/<name>/routes.jsx and list it here.
import { useRef } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import Layout from './shared/Layout.jsx';
import { StaffProvider, useStaff } from './shared/staff.jsx';
import advisories from './modules/advisories/routes.jsx';
import map from './modules/map/routes.jsx';
import complaints from './modules/complaints/routes.jsx';
import admin from './modules/admin/routes.jsx';
import landing from './landing-alternatives/routes.jsx';

const PAGES = [...advisories, ...map, ...complaints, ...admin];

// Staff pages (staff: true in routes.jsx) and resident pages (resident: true) send everyone else to the sign-in page,
// which brings them back here afterwards if they sign in with the right kind of account.
// Nothing shows while the saved session is still being checked, so a refresh does not bounce anyone away.
// Someone who signs out while on such a page (here or in another tab) goes home instead of to the sign-in page.
function SignedInOnly({ need, children }) {
  const { ready, kind } = useStaff();
  const { pathname } = useLocation();
  const wasIn = useRef(false);
  if (kind === need) wasIn.current = true;
  if (!ready) return <p className="mut" role="status" style={{ padding: '40px 0' }}>Checking your sign-in…</p>;
  if (kind === need) return children;
  return wasIn.current ? <Navigate to="/" replace /> : <Navigate to="/login" replace state={{ from: pathname, need }} />;
}

// Each page gets its own guard (key): React would otherwise reuse one guard across pages, and its memory of
// "was signed in here" would carry over, e.g. sending a resident from My complaints to /admin home, not to sign in.
const guard = (p) => {
  const need = p.staff ? 'staff' : p.resident ? 'resident' : null;
  return need ? <SignedInOnly key={p.path} need={need}>{p.element}</SignedInOnly> : p.element;
};

export default function App() {
  return (
    // HashRouter keeps the page address after a # (e.g. /#/advisories/12), so GitHub Pages needs no extra setup.
    <HashRouter>
      <StaffProvider>
        <Routes>
          <Route element={<Layout />}>
            {PAGES.map((p) => <Route key={p.path} path={p.path} element={guard(p)} />)}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
          {/* Landing page alternatives have their own navbar and footer (src/landing-alternatives). */}
          {landing.map((p) => <Route key={p.path} path={p.path} element={p.element} />)}
        </Routes>
      </StaffProvider>
    </HashRouter>
  );
}
