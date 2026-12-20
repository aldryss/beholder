import Constants from "expo-constants";

/** Base URL of the Conflux web app (public API). Set in app.json → expo.extra.apiBaseUrl. */
export const API_BASE_URL: string = (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ?? "http://localhost:3000";
