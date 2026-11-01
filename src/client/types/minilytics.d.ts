interface MinilyticsAttribution {
  ml_visitor_id?: string;
  ml_session_id?: string;
}

interface Minilytics {
  (method: 'goal' | 'identify' | 'pageview', ...args: unknown[]): void;
  attribution?: () => MinilyticsAttribution;
}

declare global {
  interface Window {
    minilytics?: Minilytics;
  }
}

export {};
