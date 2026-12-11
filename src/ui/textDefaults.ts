import { Text, TextInput } from 'react-native';

/** Large system text must not push words out of their space. Text grows to 130 percent, then holds. */
export const MAX_FONT_SCALE = 1.3;

function cap(component: unknown) {
  const c = component as { render?: (props: Record<string, unknown>, ref: unknown) => unknown; __capped?: boolean };
  if (!c || typeof c.render !== 'function' || c.__capped) return;
  const orig = c.render;
  c.render = function (props, ref) {
    return orig.call(this, { maxFontSizeMultiplier: MAX_FONT_SCALE, ...props }, ref);
  };
  c.__capped = true;
}
cap(Text);
cap(TextInput);
