import { SearchField } from "heroui-native";

/** HeroUI draws the clear button 24 px square, in the search field's trailing edge. */
const BUTTON_SIZE = 24;

/** Reaches out on every side so the target is 44 px, the phone minimum (DESIGN.md §4). */
export const CLEAR_SEARCH_HIT_SLOP = (44 - BUTTON_SIZE) / 2;

/**
 * The "×" that empties a search field. It looks the same as HeroUI's own, but its
 * touch target is 44 px rather than 40, so it's easy to hit with a thumb.
 */
export function SearchClearButton() {
  return (
    <SearchField.ClearButton accessibilityLabel="Clear search" hitSlop={CLEAR_SEARCH_HIT_SLOP} />
  );
}
