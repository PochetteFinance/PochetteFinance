import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Typography';
import { router } from 'expo-router';
import { useTheme, SPACING, TYPOGRAPHY } from '@/theme';
import { BrandLogo } from '@/components/BrandLogo';
import { Button, ScreenContainer } from '@/components/ui';

export default function NotFoundScreen() {
  const { colors } = useTheme();

  return (
    <ScreenContainer>
      <View style={styles.container}>
        <BrandLogo size={52} />
        <Text style={[TYPOGRAPHY.title1, { color: colors.textPrimary, marginTop: SPACING.lg }]}>
          Page not found
        </Text>
        <Text
          style={[
            TYPOGRAPHY.subheadline,
            { color: colors.textSecondary, textAlign: 'center', marginTop: SPACING.xs, maxWidth: 280 },
          ]}
        >
          The screen you tried to open does not exist or has moved.
        </Text>
        <Button
          title="Return to Home"
          onPress={() => router.replace('/(tabs)')}
          style={{ marginTop: SPACING.xl }}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
});
