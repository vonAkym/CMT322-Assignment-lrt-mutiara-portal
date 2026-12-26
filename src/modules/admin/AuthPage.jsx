// The frame shared by the account pages (sign in, create an account, email confirmation): the page's title and form
// on one side, and on the other the city photo with the Mutiara Line and the works under way today.
// On small screens the photo is a short band above the title, without the line and the works.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import Icon from '../../shared/Icon.jsx';
import { dateRange } from '../../shared/util.js';
import { isUrgent, listAdvisories, photoUrl } from '../advisories/api.js';
import { LINE_PATHS, STATIONS } from '../map/line.js';

// Turns a map position into a position in the drawing: 1 unit is 0.001 degrees, with north at the top.
const xy = ([lat, lng]) => [(lng - 100.267) * 1000, (5.414 - lat) * 1000];
const STOPS = STATIONS.map((s) => ({ name: s.name, at: xy([s.lat, s.lng]) }));
const PATHS = LINE_PATHS.map((path) => path.map((p) => xy(p).map((n) => n.toFixed(1)).join(',')).join(' '));

// The stations that get a name, and the side of the dot it goes on.
const NAMED = {
  Komtar: 'left',
  'Penang Sentral': 'below',
  'Jalan Universiti (USM)': 'right',
  'Penang International Airport': 'right',
  'Silicon Island': 'right',
};
const LABEL = {
  left: { dx: -5, dy: 1.4, textAnchor: 'end' },
  right: { dx: 5, dy: 1.4, textAnchor: 'start' },
  below: { dx: 0, dy: 8, textAnchor: 'middle' },
};

// Decoration only (the Map page has the real map), so screen readers skip it.
function LineDrawing() {
  return (
    <svg className="auth-line" viewBox="-4 -8 128 172" preserveAspectRatio="xMinYMid meet" aria-hidden="true" focusable="false">
      {PATHS.map((points) => <polyline key={points} points={points} />)}
      {STOPS.map(({ name, at: [x, y] }) => (
        <g key={name}>
          <circle cx={x} cy={y} r={NAMED[name] ? 2.2 : 1.2} />
          {NAMED[name] && <text x={x} y={y} {...LABEL[NAMED[name]]}>{name}</text>}
        </g>
      ))}
    </svg>
  );
}

const SHOWN = 3; // how many works fit beside the line

// The works under way today, urgent ones first. When they cannot be loaded, only the heading is shown:
// nobody comes here for the list, so it is not worth an error message.
function WorksNow() {
  const [works, setWorks] = useState(null);
  useEffect(() => {
    let live = true;
    listAdvisories({ status: 'Ongoing' }).then((l) => { if (live) setWorks(l); }, (e) => console.error(e));
    return () => { live = false; };
  }, []);

  const count = works?.length;
  const top = works ? [...works].sort((a, b) => isUrgent(b) - isUrgent(a)).slice(0, SHOWN) : [];
  return (
    <>
      <div className="auth-now">
        <h2>What’s happening on the line</h2>
        {works && <p>{count ? `${count} ${count === 1 ? 'advisory' : 'advisories'} under way today` : 'No works are under way today.'}</p>}
      </div>
      {works && (
        <div className="auth-works">
          {top.length > 0 && (
            <ul>
              {top.map((a) => (
                <li key={a.id}>
                  <Link to={`/advisories/${a.id}`}>
                    {a.photo_paths?.[0]
                      ? <img src={photoUrl(a.photo_paths[0])} alt="" />
                      : <span className="auth-ph"><Icon name={a.category} size={28} /></span>}
                    <span><b>{a.title}</b><small>{dateRange(a.starts_on, a.ends_on)}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {count ? <Link className="auth-all" to="/advisories">View all advisories</Link>
            : <Link className="auth-all" to="/schedule">See what is planned</Link>}
        </div>
      )}
    </>
  );
}

export default function AuthPage({ title, sub, children }) {
  // A full address: a url() inside a CSS variable would otherwise be read relative to the stylesheet.
  const src = new URL('assets/img/hero.jpg', document.baseURI).href;
  return (
    <section className="auth">
      <div className="auth-main">
        <div className="auth-in">
          <h1>{title}</h1>
          {sub && <p className="auth-sub">{sub}</p>}
          {children}
        </div>
      </div>
      {/* After the form, so that the keyboard and screen readers reach the form first. */}
      <aside className="auth-photo" aria-label="Works under way" style={{ '--img': `url("${src}")` }}>
        <div className="auth-photo-in"><LineDrawing /><WorksNow /></div>
      </aside>
    </section>
  );
}
