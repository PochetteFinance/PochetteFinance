import { extendRouterActions, RouterActionHandling, StackRouter } from 'expo-router';

export const uniqueAndroidStackRouter = extendRouterActions(StackRouter, (state, action, { baseRouter, routeNames, routeGetIdList }) => {
  if (action.type !== 'NAVIGATE' && action.type !== 'PUSH') return RouterActionHandling.Delegate;

  const { name } = action.payload;
  // The JavaScript stack reads identities from the router config. Path params
  // distinguish records; query params such as edit or mode update the screen.
  const pathKeys = [...name.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/g)].map(match => match[1]);
  return baseRouter.getStateForAction(state, action, {
    routeNames,
    routeGetIdList: {
      ...routeGetIdList,
      [name]: ({ params }) => JSON.stringify(pathKeys.map(key => params?.[key] ?? null)),
    },
  });
});
