import { useState } from "react";

const CONSENT_KEY = "okb:consent:v1";

type ConsentState = "granted" | "denied" | null;

function readSavedConsent(): ConsentState {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    return raw === "granted" || raw === "denied" ? raw : null;
  } catch {
    return null;
  }
}

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export function ConsentBanner() {
  const [choice, setChoice] = useState<ConsentState>(readSavedConsent);

  if (choice !== null) return null;

  const choose = (next: "granted" | "denied") => {
    setChoice(next);
    try {
      localStorage.setItem(CONSENT_KEY, next);
    } catch {
      // ignore storage errors
    }
    if (typeof window.gtag === "function") {
      window.gtag("consent", "update", {
        analytics_storage: next,
      });
      if (next === "granted") {
        window.gtag("event", "consent_accepted");
      }
    }
  };

  return (
    <aside
      className="consent-bar"
      role="dialog"
      aria-live="polite"
      aria-label="Analytics and cookie notice"
    >
      <p className="consent-text">
        We store your portfolio preferences locally in your browser and use
        anonymous Google Tag analytics to understand site traffic.
      </p>
      <div className="consent-actions">
        <button
          type="button"
          className="consent-btn"
          onClick={() => choose("denied")}
        >
          Essential Only
        </button>
        <button
          type="button"
          className="consent-btn consent-btn-accept"
          onClick={() => choose("granted")}
        >
          Accept
        </button>
      </div>
    </aside>
  );
}
