import { Link } from 'expo-router';
import { Text } from '@/components/Typography';
import { contactHref, POCHETTE_EMAIL, type ContactAddress } from '@/constants/contact';
import { TYPOGRAPHY, useTheme } from '@/theme';

export function ContactLink({
  address,
  subject,
  label,
}: {
  address: ContactAddress;
  subject: string;
  label?: string;
}) {
  const { colors } = useTheme();
  return (
    <Link
      href={contactHref(address, subject)}
      accessibilityRole="link"
      accessibilityLabel={label ? `${label}, ${POCHETTE_EMAIL[address]}` : undefined}
    >
      <Text
        style={[
          TYPOGRAPHY.subheadline,
          { color: colors.textPrimary, textDecorationLine: 'underline' },
        ]}
      >
        {label ?? POCHETTE_EMAIL[address]}
      </Text>
    </Link>
  );
}
