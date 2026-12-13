export interface WidgetPalette {
  surface: string;
  primary: string;
  secondary: string;
  accent: string;
  onAccent: string;
  accentSoft?: string;
}

export interface WidgetThemeProps {
  light?: WidgetPalette;
  dark?: WidgetPalette;
  appearance?: 'light' | 'dark' | 'system';
}

export interface QuickExpenseProps extends WidgetThemeProps {
  logoUri?: string;
}

export interface RemindersProps extends WidgetThemeProps {
  bills?: { title: string; detail: string; day?: string; month?: string; amount?: string; overdue?: boolean }[];
  scheduledCount?: number;
  locked?: boolean;
}

export interface SpendingProps extends WidgetThemeProps {
  month?: string;
  spent?: string;
  income?: string;
  partial?: boolean;
  private?: boolean;
}
