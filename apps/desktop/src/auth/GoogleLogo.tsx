import googleG from "./google-g.png";
import googleG2x from "./google-g@2x.png";
import googleG3x from "./google-g@3x.png";

/**
 * Google's current "G", from Google's official sign-in asset bundle
 * (developers.google.com/identity/branding-guidelines), as PNGs rendered from the official SVG
 * so it looks the same in every webview. Its colours are Google's and must not change, so they
 * aren't theme tokens. Decorative: the button says "Google".
 */
export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <img
      src={googleG}
      srcSet={`${googleG} 1x, ${googleG2x} 2x, ${googleG3x} 3x`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      className="shrink-0"
    />
  );
}
