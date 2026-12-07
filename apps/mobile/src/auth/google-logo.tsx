import { Image } from "react-native";

/**
 * Google's current "G", from Google's official sign-in asset bundle
 * (developers.google.com/identity/branding-guidelines). It is a gradient react-native-svg can't
 * draw, so it ships as PNGs rendered from the official SVG. Its colours are Google's and must
 * not change, so they aren't theme tokens. Decorative: the button says "Google".
 */
export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <Image
      source={require("../../assets/google-g.png")}
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
