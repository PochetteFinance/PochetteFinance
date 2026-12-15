import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { RADII, SPACING, TYPOGRAPHY, useTheme } from '@/theme';
import {
  parseAssistantBlocks,
  parseInlineSegments,
} from '@/utils/assistantMessageFormat';

interface AssistantMessageTextProps {
  content: string;
}

function RichInline({ text, baseColor }: { text: string; baseColor: string }) {
  const { colors } = useTheme();
  const segments = useMemo(() => parseInlineSegments(text), [text]);

  return (
    <>
      {segments.map((seg, idx) => (
        <Text
          key={idx}
          style={[
            { color: baseColor },
            seg.bold && { fontWeight: '700', color: colors.textPrimary },
            seg.italic && { fontStyle: 'italic' },
            seg.code && {
              fontWeight: '600',
              color: colors.accent,
              backgroundColor: colors.accentSoft,
            },
          ]}
        >
          {seg.text}
        </Text>
      ))}
    </>
  );
}

export function AssistantMessageText({ content }: AssistantMessageTextProps) {
  const { colors } = useTheme();
  const blocks = useMemo(() => parseAssistantBlocks(content), [content]);

  if (blocks.length === 0) return null;

  return (
    <View style={styles.root}>
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <Text
              key={idx}
              style={[
                styles.heading,
                {
                  color: colors.textPrimary,
                  marginTop: idx > 0 ? 4 : 0,
                },
              ]}
            >
              {block.text}
            </Text>
          );
        }

        if (block.type === 'bullets') {
          return (
            <View key={idx} style={styles.list}>
              {block.items.map((item, itemIdx) => (
                <View key={itemIdx} style={styles.listRow}>
                  <View style={[styles.bulletDot, { backgroundColor: colors.accent }]} />
                  <Text style={[TYPOGRAPHY.body, styles.listText, { color: colors.textPrimary }]}>
                    <RichInline text={item} baseColor={colors.textPrimary} />
                  </Text>
                </View>
              ))}
            </View>
          );
        }

        if (block.type === 'numbered') {
          return (
            <View key={idx} style={styles.list}>
              {block.items.map((item, itemIdx) => (
                <View key={itemIdx} style={styles.listRow}>
                  <View
                    style={[
                      styles.numBadge,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Text style={[styles.numText, { color: colors.accent }]}>
                      {item.index}
                    </Text>
                  </View>
                  <Text style={[TYPOGRAPHY.body, styles.listText, { color: colors.textPrimary }]}>
                    <RichInline text={item.text} baseColor={colors.textPrimary} />
                  </Text>
                </View>
              ))}
            </View>
          );
        }

        if (block.type === 'callout') {
          return (
            <View
              key={idx}
              style={[
                styles.callout,
                {
                  backgroundColor: colors.surfaceSubtle,
                  borderColor: colors.border,
                  borderLeftColor: colors.accent,
                },
              ]}
            >
              <Text style={[styles.calloutLabel, { color: colors.accent }]}>
                {block.label.toUpperCase()}
              </Text>
              <Text style={[TYPOGRAPHY.subheadline, styles.calloutText, { color: colors.textPrimary }]}>
                <RichInline text={block.text} baseColor={colors.textPrimary} />
              </Text>
            </View>
          );
        }

        return (
          <Text
            key={idx}
            style={[
              TYPOGRAPHY.body,
              styles.paragraph,
              { color: colors.textPrimary },
            ]}
          >
            <RichInline text={block.text} baseColor={colors.textPrimary} />
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 10,
  },
  heading: {
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
    letterSpacing: -0.2,
  },
  paragraph: {
    lineHeight: 23,
    fontVariant: ['tabular-nums'],
  },
  list: {
    gap: 7,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginTop: 9,
  },
  numBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    marginTop: 2,
  },
  numText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  listText: {
    flex: 1,
    lineHeight: 23,
    fontVariant: ['tabular-nums'],
  },
  callout: {
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.sm,
    gap: 3,
    marginTop: 2,
  },
  calloutLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  calloutText: {
    lineHeight: 21,
    fontVariant: ['tabular-nums'],
  },
});
