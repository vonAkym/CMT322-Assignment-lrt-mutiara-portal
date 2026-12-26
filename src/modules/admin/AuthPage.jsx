// The frame shared by the account pages (sign in, create an account, email confirmation): the city photo with the
// Mutiara Line drawn over it on one side, and the page's title and form on the other. On small screens the photo is
// a short band above the title.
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
    <svg className="auth-line" viewBox="-8 -8 128 172" aria-hidden="true" focusable="false">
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

export default function AuthPage({ title, sub, children }) {
  // A full address: a url() inside a CSS variable would otherwise be read relative to the stylesheet.
  const src = new URL('assets/img/hero.jpg', document.baseURI).href;
  return (
    <section className="auth">
      <div className="auth-photo" style={{ '--img': `url("${src}")` }}><LineDrawing /></div>
      <div className="auth-main">
        <div className="auth-in">
          <h1>{title}</h1>
          {sub && <p className="auth-sub">{sub}</p>}
          {children}
        </div>
      </div>
    </section>
  );
}
