/** Links to the Terms of Service and the Privacy Policy, and the line that says using the game means agreeing to them. */
import type { ReactNode } from "react";
import { inDiscord, openExternal } from "./discord";

/** The game's web address: the legal pages live there, and inside Discord they open in the player's browser. */
const SITE = "https://majority-map.muhammademadk.workers.dev";
export const TERMS_URL = `${SITE}/terms`;
export const PRIVACY_URL = `${SITE}/privacy`;

function PageLink({ href, testId, children }: { href: string; testId: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      onClick={(e) => {
        // An Activity can't open links itself: Discord opens it, after asking the player.
        if (inDiscord()) {
          e.preventDefault();
          void openExternal(href);
        }
      }}
    >
      {children}
    </a>
  );
}

/** "Terms · Privacy", for the foot of a screen. */
export function LegalLinks() {
  return (
    <span className="legal-links" data-testid="legal-links">
      <PageLink href={TERMS_URL} testId="link-terms">
        Terms
      </PageLink>
      <span aria-hidden="true"> · </span>
      <PageLink href={PRIVACY_URL} testId="link-privacy">
        Privacy
      </PageLink>
    </span>
  );
}

/** "By <action> you agree to the Terms and the Privacy Policy." Under every button that makes or signs in to an account. */
export function LegalNote({ action = "continuing" }: { action?: string }) {
  return (
    <p className="legal-note" data-testid="legal-note">
      By {action} you agree to the{" "}
      <PageLink href={TERMS_URL} testId="note-terms">
        Terms
      </PageLink>{" "}
      and the{" "}
      <PageLink href={PRIVACY_URL} testId="note-privacy">
        Privacy Policy
      </PageLink>
      .
    </p>
  );
}
