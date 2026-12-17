import type React from 'react';

export interface LandingPageProps {
  onOpenApp: () => void;
  onSignIn: () => void;
  onStartLocal: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = () => null;
