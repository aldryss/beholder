# Babelforge — Roadmap

## MVP (livré dans ce dépôt)

- Comptes, projets, langues, rôles et restrictions par langue
- Import/export : JSON plat, JSON imbriqué, PO, CSV Godot, CSV Unity
- Synchronisation de la source avec obsolescence et archivage
- Éditeur : filtres, recherche, pagination, contexte, captures, limites de caractères, QA live
- Relecture (approuver / renvoyer), historique des révisions
- Liens d'invitation, jetons d'API, API CI v1
- Offres Free / Indie / Studio, Stripe Checkout + portail + webhooks

## V1 — « prêt pour le lancement public » (≈ 6 semaines)

| Priorité | Élément | Pourquoi |
|---|---|---|
| P0 | Driver de stockage S3 | Déploiement multi-instance |
| P0 | Limitation de débit, en-têtes CSP, vérification d'email | Ouverture publique |
| P0 | Connexion Discord OAuth | Onboarding des bénévoles en 2 clics |
| P0 | Réinitialisation de mot de passe | Support |
| P1 | Pluriels (PO `msgid_plural`, ICU) | Les jeux en ont toujours |
| P1 | XLIFF 1.2/2.0 | Studios plus gros, outils de traduction pros |
| P1 | Commentaires par chaîne + mentions | Questions traducteur → dev |
| P1 | Suggestions de traduction automatique (DeepL) dans les quotas d'offre | Accélère les bénévoles, justifie le Studio |
| P2 | Glossaire par projet (noms propres, termes du jeu) + contrôle QA associé | Cohérence |
| P2 | Notifications Discord (webhook) : nouvelles chaînes, langue terminée | Engagement communautaire |

## V2 — croissance

- Plugins Godot et Unity : synchronisation depuis l'éditeur du moteur
- Action GitHub officielle + PR automatiques de traductions
- Captures partagées avec zones surlignées, capture depuis le jeu via SDK
- Mémoire de traduction inter-projets (opt-in)
- Organisations multi-projets avec facturation unique
- Formats Ren'Py, Yarn Spinner, Ink
- Classement des contributeurs et crédits exportables pour le générique du jeu

## Critères de passage MVP → V1

- 10 projets réels en bêta privée, dont 3 ayant exporté vers un build
- Taux d'activation (export dans les 24 h) > 40 %
- Aucune perte de données signalée
