// Starts the React app inside <div id="root"> in index.html.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { openEmailLink } from './shared/emailLink.js';
import { sb } from './shared/supabase.js';
import './shared/styles.css';

// Only waits when the page was opened from the link in one of our account emails.
openEmailLink(sb.auth).then(() => {
  createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
});
