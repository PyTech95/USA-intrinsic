import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { API, getToken } from '../lib/api';

// A random browser ID, not a person identifier. No cookies, and no query strings apart from the
// utm_source tag. The first page of a visit also carries the host name of the referring site
// (never its full address); the server uses both only when visitor identification is switched
// on in the admin panel (backend/visitors.py).
let entrySent = false;

const entryDetails = (params) => {
  const details = {};
  try {
    const host = document.referrer ? new URL(document.referrer).hostname : '';
    if (host && host !== window.location.hostname) details.referrer = host;
  } catch { /* An unreadable referrer is left out. */ }
  const tag = params.get('utm_source');
  if (tag) details.utm_source = tag.slice(0, 60);
  return details;
};

export const VisitorTracker = () => {
  const { pathname, search } = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (pathname.startsWith('/admin') || pathname.startsWith('/api') || getToken() || window.self !== window.top || params.has('edit') || params.has('review') || navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return;
    const timer = setTimeout(() => {
      try {
        let visitor = localStorage.getItem('intr_visitor_id');
        if (!visitor) {
          visitor = crypto.randomUUID();
          localStorage.setItem('intr_visitor_id', visitor);
        }
        const entry = entrySent ? {} : entryDetails(params);
        entrySent = true;
        fetch(`${API}/analytics/pageview`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
          body: JSON.stringify({ visitor_id: visitor, event_id: crypto.randomUUID(), path: pathname, ...entry }),
        }).catch(() => {});
      } catch { /* Browsers denying storage are not tracked. */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [pathname, search]);
  return null;
};
