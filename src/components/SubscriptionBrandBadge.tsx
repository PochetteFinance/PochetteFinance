import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Text } from '@/components/Typography';
import { IconBadge } from '@/components/ui';
import { RADII, useTheme } from '@/theme';
import { BRAND_SVG_PATHS } from './subscriptionBrandPaths';

export interface BrandMatch {
  slug?: string;
  monogram?: string;
  label: string;
  group?: 'AI & Work' | 'Streaming' | 'Music' | 'Cloud & Security' | 'Gaming & Social' | 'Lifestyle';
  bg: string;
  fg: string;
}

const BRAND_RULES: readonly { pattern: RegExp; brand: BrandMatch }[] = [
  // AI
  { pattern: /\b(chatgpt|openai|gpt)\b/i, brand: { slug: 'openai', label: 'ChatGPT', group: 'AI & Work', bg: '#10A37F', fg: '#FFFFFF' } },
  { pattern: /\b(gemini|google\s*ai)\b/i, brand: { slug: 'googlegemini', label: 'Gemini', group: 'AI & Work', bg: '#131314', fg: '#FFFFFF' } },
  { pattern: /\b(claude)\b/i, brand: { slug: 'claude', label: 'Claude', group: 'AI & Work', bg: '#D97757', fg: '#FFFFFF' } },
  { pattern: /\b(anthropic)\b/i, brand: { slug: 'anthropic', label: 'Anthropic', group: 'AI & Work', bg: '#191919', fg: '#FFFFFF' } },
  { pattern: /\b(perplexity)\b/i, brand: { slug: 'perplexity', label: 'Perplexity', group: 'AI & Work', bg: '#1FB8CD', fg: '#FFFFFF' } },

  // Streaming & Video
  { pattern: /\b(netflix)\b/i, brand: { slug: 'netflix', label: 'Netflix', group: 'Streaming', bg: '#141414', fg: '#E50914' } },
  { pattern: /\b(shahid|shahed)\b/i, brand: { monogram: 'SH', label: 'Shahid', group: 'Streaming', bg: '#00C875', fg: '#091510' } },
  { pattern: /\b(youtube\s*music)\b/i, brand: { slug: 'youtubemusic', label: 'YouTube Music', group: 'Music', bg: '#FF0000', fg: '#FFFFFF' } },
  { pattern: /\b(youtube|yt\s*premium)\b/i, brand: { slug: 'youtube', label: 'YouTube', group: 'Streaming', bg: '#FF0000', fg: '#FFFFFF' } },
  { pattern: /\b(apple\s*tv\+?|appletv)\b/i, brand: { slug: 'appletv', label: 'Apple TV+', group: 'Streaming', bg: '#111111', fg: '#FFFFFF' } },
  { pattern: /\b(amazon|prime\s*video)\b/i, brand: { slug: 'amazonprime', label: 'Amazon Prime', group: 'Streaming', bg: '#00A8E1', fg: '#FFFFFF' } },
  { pattern: /\b(disney\+?)\b/i, brand: { monogram: 'D+', label: 'Disney+', group: 'Streaming', bg: '#113CCF', fg: '#FFFFFF' } },
  { pattern: /\b(hbo|max)\b/i, brand: { slug: 'hbo', label: 'HBO / Max', group: 'Streaming', bg: '#141414', fg: '#FFFFFF' } },
  { pattern: /\b(osn\+?)\b/i, brand: { monogram: 'OSN', label: 'OSN+', group: 'Streaming', bg: '#E11D48', fg: '#FFFFFF' } },
  { pattern: /\b(starz\s*play|starzplay)\b/i, brand: { monogram: 'SP', label: 'STARZPLAY', group: 'Streaming', bg: '#F97316', fg: '#FFFFFF' } },
  { pattern: /\b(bein|bein\s*sports)\b/i, brand: { monogram: 'beIN', label: 'beIN Sports', group: 'Streaming', bg: '#5C2D91', fg: '#FFFFFF' } },
  { pattern: /\b(crunchyroll)\b/i, brand: { slug: 'crunchyroll', label: 'Crunchyroll', group: 'Streaming', bg: '#F47521', fg: '#FFFFFF' } },
  { pattern: /\b(twitch)\b/i, brand: { slug: 'twitch', label: 'Twitch', group: 'Streaming', bg: '#9146FF', fg: '#FFFFFF' } },

  // Music & Audio
  { pattern: /\b(spotify)\b/i, brand: { slug: 'spotify', label: 'Spotify', group: 'Music', bg: '#1DB954', fg: '#FFFFFF' } },
  { pattern: /\b(anghami)\b/i, brand: { monogram: 'A', label: 'Anghami', group: 'Music', bg: '#8B2CF5', fg: '#FFFFFF' } },
  { pattern: /\b(apple\s*music)\b/i, brand: { slug: 'applemusic', label: 'Apple Music', group: 'Music', bg: '#FA243C', fg: '#FFFFFF' } },
  { pattern: /\b(soundcloud)\b/i, brand: { slug: 'soundcloud', label: 'SoundCloud', group: 'Music', bg: '#FF5500', fg: '#FFFFFF' } },
  { pattern: /\b(audible)\b/i, brand: { slug: 'audible', label: 'Audible', group: 'Music', bg: '#F8991C', fg: '#111827' } },
  { pattern: /\b(tidal)\b/i, brand: { slug: 'tidal', label: 'TIDAL', group: 'Music', bg: '#09090B', fg: '#FFFFFF' } },

  // Cloud, Apple & Security
  { pattern: /\b(icloud|icloud\+)\b/i, brand: { slug: 'icloud', label: 'iCloud+', group: 'Cloud & Security', bg: '#3693F3', fg: '#FFFFFF' } },
  { pattern: /\b(apple(?:\s*(?:one|arcade|care|fitness))?)\b/i, brand: { slug: 'apple', label: 'Apple', group: 'Cloud & Security', bg: '#18181B', fg: '#FFFFFF' } },
  { pattern: /\b(google\s*one|google\s*drive)\b/i, brand: { monogram: 'G1', label: 'Google One', group: 'Cloud & Security', bg: '#4285F4', fg: '#FFFFFF' } },
  { pattern: /\b(dropbox)\b/i, brand: { slug: 'dropbox', label: 'Dropbox', group: 'Cloud & Security', bg: '#0061FF', fg: '#FFFFFF' } },
  { pattern: /\b(1password)\b/i, brand: { slug: '1password', label: '1Password', group: 'Cloud & Security', bg: '#0094F5', fg: '#FFFFFF' } },
  { pattern: /\b(bitwarden)\b/i, brand: { slug: 'bitwarden', label: 'Bitwarden', group: 'Cloud & Security', bg: '#175DDC', fg: '#FFFFFF' } },
  { pattern: /\b(nordvpn|nord)\b/i, brand: { slug: 'nordvpn', label: 'NordVPN', group: 'Cloud & Security', bg: '#4687FF', fg: '#FFFFFF' } },
  { pattern: /\b(proton\s*vpn)\b/i, brand: { slug: 'protonvpn', label: 'Proton VPN', group: 'Cloud & Security', bg: '#6D4AFF', fg: '#FFFFFF' } },
  { pattern: /\b(proton(?:\s*mail)?)\b/i, brand: { slug: 'proton', label: 'Proton', group: 'Cloud & Security', bg: '#6D4AFF', fg: '#FFFFFF' } },
  { pattern: /\b(expressvpn)\b/i, brand: { slug: 'expressvpn', label: 'ExpressVPN', group: 'Cloud & Security', bg: '#DA3940', fg: '#FFFFFF' } },

  // Productivity, Work & Learning
  { pattern: /\b(github|copilot)\b/i, brand: { slug: 'github', label: 'GitHub', group: 'AI & Work', bg: '#181717', fg: '#FFFFFF' } },
  { pattern: /\b(notion)\b/i, brand: { slug: 'notion', label: 'Notion', group: 'AI & Work', bg: '#191919', fg: '#FFFFFF' } },
  { pattern: /\b(figma)\b/i, brand: { slug: 'figma', label: 'Figma', group: 'AI & Work', bg: '#1E1E1E', fg: '#FFFFFF' } },
  { pattern: /\b(canva)\b/i, brand: { slug: 'canva', label: 'Canva', group: 'AI & Work', bg: '#00C4CC', fg: '#FFFFFF' } },
  { pattern: /\b(adobe|creative\s*cloud|photoshop)\b/i, brand: { monogram: 'Ae', label: 'Adobe', group: 'AI & Work', bg: '#FA0F00', fg: '#FFFFFF' } },
  { pattern: /\b(microsoft|office\s*365)\b/i, brand: { monogram: '365', label: 'Microsoft 365', group: 'AI & Work', bg: '#D83B01', fg: '#FFFFFF' } },
  { pattern: /\b(grammarly)\b/i, brand: { slug: 'grammarly', label: 'Grammarly', group: 'AI & Work', bg: '#15C39A', fg: '#FFFFFF' } },
  { pattern: /\b(slack)\b/i, brand: { slug: 'slack', label: 'Slack', group: 'AI & Work', bg: '#4A154B', fg: '#FFFFFF' } },
  { pattern: /\b(zoom)\b/i, brand: { slug: 'zoom', label: 'Zoom', group: 'AI & Work', bg: '#0B5CFF', fg: '#FFFFFF' } },
  { pattern: /\b(evernote)\b/i, brand: { slug: 'evernote', label: 'Evernote', group: 'AI & Work', bg: '#00A82D', fg: '#FFFFFF' } },
  { pattern: /\b(todoist)\b/i, brand: { slug: 'todoist', label: 'Todoist', group: 'AI & Work', bg: '#E44332', fg: '#FFFFFF' } },
  { pattern: /\b(duolingo)\b/i, brand: { slug: 'duolingo', label: 'Duolingo', group: 'AI & Work', bg: '#58CC02', fg: '#FFFFFF' } },
  { pattern: /\b(coursera)\b/i, brand: { slug: 'coursera', label: 'Coursera', group: 'AI & Work', bg: '#0056D2', fg: '#FFFFFF' } },
  { pattern: /\b(udemy)\b/i, brand: { slug: 'udemy', label: 'Udemy', group: 'AI & Work', bg: '#A435F0', fg: '#FFFFFF' } },
  { pattern: /\b(vercel)\b/i, brand: { slug: 'vercel', label: 'Vercel', group: 'AI & Work', bg: '#09090B', fg: '#FFFFFF' } },
  { pattern: /\b(supabase)\b/i, brand: { slug: 'supabase', label: 'Supabase', group: 'AI & Work', bg: '#1C1C1C', fg: '#3ECF8E' } },

  // Gaming & Social
  { pattern: /\b(playstation|ps\s*plus|psn)\b/i, brand: { slug: 'playstation', label: 'PlayStation', group: 'Gaming & Social', bg: '#003791', fg: '#FFFFFF' } },
  { pattern: /\b(xbox|game\s*pass)\b/i, brand: { monogram: 'XB', label: 'Xbox Game Pass', group: 'Gaming & Social', bg: '#107C10', fg: '#FFFFFF' } },
  { pattern: /\b(steam)\b/i, brand: { slug: 'steam', label: 'Steam', group: 'Gaming & Social', bg: '#171A21', fg: '#FFFFFF' } },
  { pattern: /\b(ea\s*play)\b/i, brand: { slug: 'ea', label: 'EA Play', group: 'Gaming & Social', bg: '#FF4747', fg: '#FFFFFF' } },
  { pattern: /\b(discord|nitro)\b/i, brand: { slug: 'discord', label: 'Discord', group: 'Gaming & Social', bg: '#5865F2', fg: '#FFFFFF' } },
  { pattern: /\b(telegram)\b/i, brand: { slug: 'telegram', label: 'Telegram', group: 'Gaming & Social', bg: '#26A5E4', fg: '#FFFFFF' } },
  { pattern: /\b(twitter|x\s*premium)\b/i, brand: { slug: 'x', label: 'X Premium', group: 'Gaming & Social', bg: '#09090B', fg: '#FFFFFF' } },
  { pattern: /\b(snapchat|snap\+?)\b/i, brand: { slug: 'snapchat', label: 'Snapchat+', group: 'Gaming & Social', bg: '#FFFC00', fg: '#09090B' } },
  { pattern: /\b(reddit)\b/i, brand: { slug: 'reddit', label: 'Reddit', group: 'Gaming & Social', bg: '#FF4500', fg: '#FFFFFF' } },
  { pattern: /\b(patreon)\b/i, brand: { slug: 'patreon', label: 'Patreon', group: 'Gaming & Social', bg: '#09090B', fg: '#FFFFFF' } },
  { pattern: /\b(linkedin)\b/i, brand: { monogram: 'in', label: 'LinkedIn', group: 'AI & Work', bg: '#0A66C2', fg: '#FFFFFF' } },

  // Lifestyle, News & Delivery
  { pattern: /\b(strava)\b/i, brand: { slug: 'strava', label: 'Strava', group: 'Lifestyle', bg: '#FC4C02', fg: '#FFFFFF' } },
  { pattern: /\b(medium)\b/i, brand: { slug: 'medium', label: 'Medium', group: 'Lifestyle', bg: '#09090B', fg: '#FFFFFF' } },
  { pattern: /\b(substack)\b/i, brand: { slug: 'substack', label: 'Substack', group: 'Lifestyle', bg: '#FF6719', fg: '#FFFFFF' } },
  { pattern: /\b(uber\s*eats)\b/i, brand: { slug: 'ubereats', label: 'Uber Eats', group: 'Lifestyle', bg: '#06C167', fg: '#FFFFFF' } },
  { pattern: /\b(uber\s*one|uber)\b/i, brand: { slug: 'uber', label: 'Uber One', group: 'Lifestyle', bg: '#09090B', fg: '#FFFFFF' } },
  { pattern: /\b(toters)\b/i, brand: { monogram: 'T', label: 'Toters', group: 'Lifestyle', bg: '#00A859', fg: '#FFFFFF' } },
];

export function matchSubscriptionBrand(title: string): BrandMatch | null {
  const trimmed = title.trim();
  if (!trimmed) return null;
  for (const entry of BRAND_RULES) {
    if (entry.pattern.test(trimmed)) return entry.brand;
  }
  return null;
}

export interface SubscriptionBrandBadgeProps {
  title: string;
  isSubscription?: boolean;
  fallbackIcon?: string;
  fallbackColor?: string;
  size?: number;
}

export function SubscriptionBrandBadge({
  title,
  isSubscription = false,
  fallbackIcon = 'repeat',
  fallbackColor,
  size = 40,
}: SubscriptionBrandBadgeProps) {
  const { colors } = useTheme();
  const brand = matchSubscriptionBrand(title);
  const pathData = brand?.slug ? BRAND_SVG_PATHS[brand.slug] : undefined;

  if (brand && pathData) {
    const iconSize = Math.round(size * 0.56);
    const isGemini = brand.slug === 'googlegemini';
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            backgroundColor: brand.bg,
          },
        ]}
      >
        <Svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none">
          {isGemini ? (
            <Defs>
              <LinearGradient id="geminiSparkle" x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#4E86F5" />
                <Stop offset="52%" stopColor="#9B72CB" />
                <Stop offset="100%" stopColor="#D96570" />
              </LinearGradient>
            </Defs>
          ) : null}
          <Path d={pathData} fill={isGemini ? 'url(#geminiSparkle)' : brand.fg} />
        </Svg>
      </View>
    );
  }

  if (brand?.monogram) {
    const len = brand.monogram.length;
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            backgroundColor: brand.bg,
          },
        ]}
      >
        <Text
          style={[
            styles.monogram,
            {
              color: brand.fg,
              fontSize: len >= 4 ? Math.round(size * 0.25) : len === 3 ? Math.round(size * 0.28) : len === 2 ? Math.round(size * 0.34) : Math.round(size * 0.44),
            },
          ]}
        >
          {brand.monogram}
        </Text>
      </View>
    );
  }

  if (isSubscription && title.trim().length > 0) {
    const initials = title
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('');
    const accentBg = fallbackColor ? `${fallbackColor}1E` : colors.accentSoft;
    const accentFg = fallbackColor ?? colors.accent;
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.3),
            backgroundColor: accentBg,
          },
        ]}
      >
        <Text
          style={[
            styles.monogram,
            {
              color: accentFg,
              fontSize: initials.length > 1 ? Math.round(size * 0.34) : Math.round(size * 0.42),
            },
          ]}
        >
          {initials}
        </Text>
      </View>
    );
  }

  return (
    <IconBadge
      name={fallbackIcon}
      size={size}
      color={fallbackColor ?? colors.accent}
      backgroundColor={fallbackColor ? `${fallbackColor}1E` : colors.accentSoft}
    />
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADII.md,
    flexShrink: 0,
  },
  monogram: {
    fontWeight: '800',
    letterSpacing: -0.4,
  },
});
