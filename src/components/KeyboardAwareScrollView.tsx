import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  type KeyboardEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type TextInput as NativeTextInput,
  useWindowDimensions,
} from 'react-native';

export interface KeyboardScrollContextValue {
  notifyFocus: (node: React.ComponentRef<typeof NativeTextInput> | null) => void;
  notifyBlur: (node: React.ComponentRef<typeof NativeTextInput> | null) => void;
}

export const KeyboardScrollContext = createContext<KeyboardScrollContextValue | null>(null);

export function useKeyboardFrame() {
  const [frame, setFrame] = useState<KeyboardEvent['endCoordinates'] | null>(
    () => Platform.OS === 'web' ? null : Keyboard.metrics() ?? null,
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      const next = event.endCoordinates;
      if (!next || next.height <= 0) {
        setFrame((prev) => (prev === null ? prev : null));
        return;
      }
      setFrame((prev) =>
        prev &&
        prev.height === next.height &&
        prev.screenY === next.screenY &&
        prev.width === next.width
          ? prev
          : next,
      );
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setFrame((prev) => (prev === null ? prev : null));
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return frame;
}

export function useKeyboardHeight(): number {
  return useKeyboardFrame()?.height ?? 0;
}

export type ScrollViewRef = React.ComponentRef<typeof ScrollView>;

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  /** Extra clearance above the keyboard in pixels when scrolling a focused input into view. */
  extraScrollHeight?: number;
  /** Whether to add bottom padding equal to keyboard height while the keyboard is open. */
  padForKeyboard?: boolean;
  scrollRef?: React.RefObject<ScrollViewRef | null>;
}

export function KeyboardAwareScrollView({
  children,
  extraScrollHeight = 32,
  padForKeyboard = true,
  scrollRef: externalRef,
  onScroll,
  onLayout,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
  ...rest
}: KeyboardAwareScrollViewProps) {
  const internalRef = useRef<ScrollViewRef | null>(null);
  const scrollViewRef = externalRef ?? internalRef;
  const scrollOffsetYRef = useRef(0);
  const focusedNodeRef = useRef<React.ComponentRef<typeof NativeTextInput> | null>(null);
  const keyboardFrame = useKeyboardFrame();
  const keyboardFrameRef = useRef(keyboardFrame);
  const queuedScroll = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { height: windowHeight } = useWindowDimensions();

  const scrollNodeIntoView = useCallback(
    (node: React.ComponentRef<typeof NativeTextInput> | null) => {
      const frame = keyboardFrameRef.current;
      if (Platform.OS === 'web' || !node || !frame) return;
      const scroller = scrollViewRef.current;
      const viewport = scroller?.getNativeScrollRef();
      if (
        !scroller ||
        !viewport ||
        typeof viewport.measureInWindow !== 'function' ||
        typeof node.measureInWindow !== 'function'
      ) {
        return;
      }

      try {
        viewport.measureInWindow((_x, top, _width, height) => {
          if (focusedNodeRef.current !== node || typeof node.measureInWindow !== 'function') return;
          try {
            node.measureInWindow((_inputX, y, _inputWidth, inputHeight) => {
              if (focusedNodeRef.current !== node || keyboardFrameRef.current !== frame || height <= 0 || inputHeight <= 0) return;
              const bottom = padForKeyboard ? Math.min(top + height, frame.screenY) : top + height;
              const clearance = Math.min(extraScrollHeight, Math.max(0, (bottom - top - inputHeight) / 2));
              const delta = y < top + clearance
                ? y - top - clearance
                : Math.max(0, y + inputHeight - bottom + clearance);
              if (Math.abs(delta) > 1) {
                scroller.scrollTo({ y: Math.max(0, scrollOffsetYRef.current + delta), animated: true });
              }
            });
          } catch {
            // Ignore measurement failures if the input unmounted mid-transition.
          }
        });
      } catch {
        // Ignore measurement failures if the scroll view unmounted mid-transition.
      }
    },
    [extraScrollHeight, padForKeyboard, scrollViewRef],
  );

  const scheduleFocusedScroll = useCallback(() => {
    if (queuedScroll.current !== null) clearTimeout(queuedScroll.current);
    if (Platform.OS === 'web' || !keyboardFrameRef.current) return;
    queuedScroll.current = setTimeout(() => {
      queuedScroll.current = null;
      scrollNodeIntoView(focusedNodeRef.current);
    }, 65);
  }, [scrollNodeIntoView]);

  useEffect(() => {
    keyboardFrameRef.current = keyboardFrame;
    scheduleFocusedScroll();
    return () => {
      if (queuedScroll.current !== null) clearTimeout(queuedScroll.current);
    };
  }, [keyboardFrame, scheduleFocusedScroll, windowHeight]);

  const notifyFocus = useCallback(
    (node: React.ComponentRef<typeof NativeTextInput> | null) => {
      focusedNodeRef.current = node;
      scheduleFocusedScroll();
    },
    [scheduleFocusedScroll],
  );

  const notifyBlur = useCallback((node: React.ComponentRef<typeof NativeTextInput> | null) => {
    if (focusedNodeRef.current === node) {
      focusedNodeRef.current = null;
    }
  }, []);

  const contextValue = useMemo<KeyboardScrollContextValue>(
    () => ({ notifyFocus, notifyBlur }),
    [notifyFocus, notifyBlur],
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetYRef.current = event.nativeEvent.contentOffset.y;
      onScroll?.(event);
    },
    [onScroll],
  );
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    onLayout?.(event);
    scheduleFocusedScroll();
  }, [onLayout, scheduleFocusedScroll]);

  return (
    <KeyboardScrollContext.Provider value={contextValue}>
      <ScrollView
        ref={scrollViewRef}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        automaticallyAdjustKeyboardInsets={padForKeyboard && Platform.OS === 'ios'}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onLayout={handleLayout}
        contentContainerStyle={[
          contentContainerStyle,
          padForKeyboard && keyboardFrame ? { paddingBottom: keyboardFrame.height + 40 } : null,
        ]}
        {...rest}
      >
        {children}
      </ScrollView>
    </KeyboardScrollContext.Provider>
  );
}

export function useKeyboardScroll(): KeyboardScrollContextValue | null {
  return useContext(KeyboardScrollContext);
}
