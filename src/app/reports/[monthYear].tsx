import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { MonthlyReportContent } from '@/components/reports/MonthlyReportContent';

export default function FullMonthlyReportScreen() {
  const { monthYear } = useLocalSearchParams<{ monthYear: string }>();
  return <MonthlyReportContent monthYear={monthYear ?? ''} />;
}
