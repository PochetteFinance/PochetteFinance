import React from 'react';
import { StyleSheet, Text as NativeText, TextInput as NativeInput, type TextStyle, type StyleProp } from 'react-native';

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

export function TextInput({ style, ...props }: React.ComponentProps<typeof NativeInput>) {
  return <NativeInput {...props} style={[style, fontStyle(style)]} />;
}
