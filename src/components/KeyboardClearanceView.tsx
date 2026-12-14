import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, View, type ViewProps } from 'react-native';
import { useKeyboardFrame } from './KeyboardAwareScrollView';

export function KeyboardClearanceView({
  style, onLayout, keyboardVerticalOffset, ...props
}: ViewProps & { keyboardVerticalOffset?: number }) {
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const keyboard = useKeyboardFrame();
  const [clearance, setClearance] = useState(0);
  const measureOverlap = useCallback(() => {
    if (Platform.OS !== 'android' || !keyboard) return;
    viewport.current?.measureInWindow((_x, top, _width, height) => {
      // Some edge-to-edge Android windows stay full-height; others have
      // already resized. Inset only the part still covered by the IME.
      if (height > 0) setClearance(Math.round(Math.max(0, top + height - keyboard.screenY)));
    });
  }, [keyboard]);

  useEffect(() => {
    const frame = requestAnimationFrame(measureOverlap);
    return () => cancelAnimationFrame(frame);
  }, [measureOverlap]);

  if (Platform.OS === 'ios') {
    return <KeyboardAvoidingView {...props} style={style} onLayout={onLayout}
      behavior="padding" keyboardVerticalOffset={keyboardVerticalOffset} />;
  }

  return <View {...props} ref={viewport} collapsable={false} style={[style,
    Platform.OS === 'android' && keyboard ? { paddingBottom: clearance } : null,
  ]} onLayout={event => {
    onLayout?.(event);
    measureOverlap();
  }} />;
}
