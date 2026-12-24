import type { Application as QuickSendApplication } from "./index";

declare global {
  namespace Express {
    interface Request {
      /** The application the request acts for (set by `authenticateTenant`). */
      tenant?: QuickSendApplication;
      /** True when the request carried the admin key. */
      isAdmin?: boolean;
      /** Set when the request was authorised with a subscriber token. */
      subscriberId?: string;
    }
  }
}

export {};
