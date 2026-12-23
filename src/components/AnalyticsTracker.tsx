import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { onConsentChange } from "@/lib/consent";
import { analyticsConfigured, syncAnalytics, trackPageView } from "@/lib/analytics";

/**
 * Keeps GA4 and Google Ads in line with the choice saved by the cookie window (CookieConsent),
 * on every route and whenever the choice changes, in this tab or another one.
 * Renders nothing and does nothing when no tag ID is configured.
 */
export default function AnalyticsTracker() {
  const { pathname } = useLocation();
  const [choiceVersion, setChoiceVersion] = useState(0);
  const lastView = useRef<string | null>(null);
  const configured = analyticsConfigured();

  useEffect(() => {
    if (!configured) return;
    return onConsentChange(() => setChoiceVersion((n) => n + 1));
  }, [configured]);

  useEffect(() => {
    if (!configured) return;
    const on = syncAnalytics(undefined, pathname);
    if (!on.ga4) { lastView.current = null; return; }
    // One page view per page; a consent change on the same page does not repeat it,
    // except the first one after measurement was granted.
    if (lastView.current === pathname) return;
    lastView.current = pathname;
    trackPageView(pathname);
  }, [configured, pathname, choiceVersion]);

  return null;
}
