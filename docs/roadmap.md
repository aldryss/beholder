# Conflux — Roadmap

## MVP (ce dépôt)

- Organisations, événements, fuseaux horaires, publication, archivage automatique
- Programme : salles, thématiques, intervenants, sessions, import CSV FR/EN, détection de conflits
- Changements en direct : flux, notifications ciblées sur les favoris (outbox), annonces notifiées
- PWA visiteurs hors ligne (service worker, ETag/304), favoris locaux, export .ics, manifeste par événement
- App mobile Expo : mêmes écrans, cache hors ligne, notifications, liens profonds
- Exposants, QR code imprimable, analytics anonymes + export CSV
- Offres Free / Community / Pro en paiement unique Stripe

## V1 — avant la première saison (≈ 6 semaines)

| Priorité | Élément |
|---|---|
| P0 | Montée Expo SDK courant, EAS Build, soumission App Store / Play Store |
| P0 | Upload d'images (logo, plan, photos) vers un stockage S3 |
| P0 | Limitation de débit (`/devices`, auth), CSP, vérification d'email |
| P0 | Receipts Expo (confirmation de livraison) |
| P1 | Plan interactif : épingles des salles (`mapX`/`mapY` déjà stockés), « où est ma prochaine session » |
| P1 | Dupliquer un événement pour l'édition suivante (−20 %) |
| P1 | Paiement de la différence lors d'une montée de gamme |
| P1 | Interface visiteurs FR / ES / DE / JA |
| P2 | Synchronisation continue depuis Google Sheets |
| P2 | Widget « programme » intégrable sur le site de la convention |

## V2

- Apps en marque blanche publiées sous le compte de l'organisateur (option Pro +1 500)
- Inscriptions aux ateliers avec jauge, file d'attente virtuelle pour les dédicaces
- Sondages et votes du public (concours cosplay)
- Intégrations billetterie (Weezevent, HelloAsso, Eventbrite) pour estimer la fréquentation

## Critères de passage MVP → V1

- 3 conventions pilotes (dont 1 > 3 000 visiteurs) utilisant l'app le jour J
- Taux d'adoption appareils / visiteurs > 15 %
- 0 notification perdue mesurée sur les pilotes
