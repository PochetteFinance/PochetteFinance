import { integrateWithRouter, type StackRouterOptions } from 'expo-router';
import {
  createJSStackProps,
  unstable_createStandardStackNavigator,
  type StackNavigationConfig,
  type StackNavigationOptions,
  type StackNavigatorCreateProps,
  type StandardStackNavigationEventMap,
} from 'expo-router/js-stack';
import { uniqueAndroidStackRouter } from '@/utils/androidStackRouter';

type AndroidStackState = Parameters<ReturnType<typeof uniqueAndroidStackRouter>['getStateForAction']>[0];

export const AndroidStack = integrateWithRouter<
  StackNavigationOptions,
  AndroidStackState,
  StandardStackNavigationEventMap,
  StackNavigationConfig,
  StackRouterOptions,
  StackNavigatorCreateProps
>(unstable_createStandardStackNavigator, uniqueAndroidStackRouter, {
  activityDefaultThreshold: 2,
  createProps: createJSStackProps,
});
