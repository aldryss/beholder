# ADR 0003 — Expo SDK 54 épinglé pour le MVP

- Statut : accepté, à réviser avant soumission aux stores
- Date : 2026-12

## Contexte

Au moment de l'écriture, le SDK Expo courant est plus récent (58). Le MVP a été écrit et validé sur le SDK 54 (React Native 0.81, New Architecture, expo-router 6), dont les API sont connues et stables ; les versions de modules natifs sont alignées sur `bundledNativeModules.json` du SDK.

## Décision

Rester sur SDK 54 pour le MVP. Monter vers le SDK courant (`npx expo install expo@latest --fix`) avant la première soumission aux stores.

## Conséquences

- Apple et Google imposent régulièrement des SDK cibles minimaux (Xcode, `targetSdkVersion`) : la montée de version est **obligatoire** avant publication, et inscrite en P0 de la V1.
- Le code n'utilise que des API stables (expo-router Tabs/Stack, expo-notifications, AsyncStorage), ce qui limite le coût de migration.
