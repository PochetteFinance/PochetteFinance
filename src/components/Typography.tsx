import React, { useCallback, useRef } from 'react';
import {
  StyleSheet,
  Text as NativeText,
  TextInput as NativeInput,
  type TextStyle,
  type StyleProp,
} from 'react-native';
import { useKeyboardScroll } from './KeyboardAwareScrollView';

// Named font files use a normal weight on Android. Resolve each weight
// before passing text to the platform so it never synthesizes a bold face.
function fontStyle(style: StyleProp<TextStyle>) {
  const { fontFamily, fontWeight } = StyleSheet.flatten(style) ?? {};
  const weight = fontWeight === 'bold' ? 700 : Number(fontWeight);
  const family = weight >= 700 ? 'DMSansBold'
    : weight >= 600 ? 'DMSansSemibold'
    : weight >= 500 ? 'DMSansMedium'
    : fontFamily ?? 'DMSansRegular';
  return { fontFamily: family, fontWeight: 'normal' as const };
}

export function Text({ style, ...props }: React.ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[style, fontStyle(style)]} />;
}

export function TextInput({
  style,
  ref,
  onFocus,
  onBlur,
  ...props
}: React.ComponentProps<typeof NativeInput>) {
  const localRef = useRef<React.ComponentRef<typeof NativeInput> | null>(null);
  const keyboardScroll = useKeyboardScroll();

  const mergedRef = useCallback(
    (node: React.ComponentRef<typeof NativeInput> | null) => {
      localRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref && typeof ref === 'object' && 'current' in ref) {
        (ref as React.MutableRefObject<React.ComponentRef<typeof NativeInput> | null>).current =
          node;
      }
    },
    [ref],
  );

  return (
    <NativeInput
      {...props}
      ref={mergedRef}
      style={[style, fontStyle(style)]}
      onFocus={(e) => {
        keyboardScroll?.notifyFocus(localRef.current);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        keyboardScroll?.notifyBlur(localRef.current);
        onBlur?.(e);
      }}
    />
  );
}
