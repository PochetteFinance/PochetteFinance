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

export function useKeyboardHeight(): number {
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return keyboardHeight;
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
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
  ...rest
}: KeyboardAwareScrollViewProps) {
  const internalRef = useRef<ScrollViewRef | null>(null);
  const scrollViewRef = externalRef ?? internalRef;
  const scrollOffsetYRef = useRef(0);
  const focusedNodeRef = useRef<React.ComponentRef<typeof NativeTextInput> | null>(null);
  const keyboardHeightRef = useRef(0);
  const { height: windowHeight } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();

  const scrollNodeIntoView = useCallback(
    (node: React.ComponentRef<typeof NativeTextInput> | null, kbHeight: number) => {
      if (Platform.OS === 'web' || !node || kbHeight <= 0) return;
      const scroller = scrollViewRef.current;
      if (!scroller || typeof node.measureInWindow !== 'function') return;

      node.measureInWindow((_x, y, _w, h) => {
        if (!Number.isFinite(y) || !Number.isFinite(h)) return;
        const inputBottom = y + h;
        const visibleBottom = windowHeight - kbHeight - extraScrollHeight;
        if (inputBottom > visibleBottom) {
          const delta = inputBottom - visibleBottom;
          scroller.scrollTo({
            y: Math.max(0, scrollOffsetYRef.current + delta),
            animated: true,
          });
        } else if (y < 72) {
          const delta = 72 - y;
          scroller.scrollTo({
            y: Math.max(0, scrollOffsetYRef.current - delta),
            animated: true,
          });
        }
      });
    },
    [extraScrollHeight, scrollViewRef, windowHeight],
  );

  useEffect(() => {
    keyboardHeightRef.current = keyboardHeight;
    if (keyboardHeight > 0 && focusedNodeRef.current) {
      const node = focusedNodeRef.current;
      const timer = setTimeout(() => {
        scrollNodeIntoView(node, keyboardHeight);
      }, 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [keyboardHeight, scrollNodeIntoView]);

  const notifyFocus = useCallback(
    (node: React.ComponentRef<typeof NativeTextInput> | null) => {
      focusedNodeRef.current = node;
      const kbHeight = keyboardHeightRef.current;
      if (kbHeight > 0) {
        setTimeout(() => {
          scrollNodeIntoView(node, keyboardHeightRef.current || kbHeight);
        }, 80);
      }
    },
    [scrollNodeIntoView],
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

  return (
    <KeyboardScrollContext.Provider value={contextValue}>
      <ScrollView
        ref={scrollViewRef}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        contentContainerStyle={[
          contentContainerStyle,
          padForKeyboard && keyboardHeight > 0 ? { paddingBottom: keyboardHeight + 40 } : null,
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
