# ADR 0001 — Séparer la mesure (Python) de l'interprétation (TypeScript)

- Statut : accepté
- Date : 2026-12

## Contexte

La vision par ordinateur est l'écosystème de Python (OpenCV, NumPy, futurs modèles appris). Le reste du produit est en TypeScript. Le modèle de note va évoluer souvent ; les photos ne doivent pas être ré-analysées (coût, crédits) à chaque évolution.

## Décision

- Worker Python sans état : il renvoie des **mesures** (centrage, usure, qualité), jamais de note.
- Les mesures brutes sont stockées ; la note, la distribution et la recommandation sont recalculées en TypeScript à l'affichage.

## Conséquences

- Changer les seuils ou le modèle n'impose ni migration ni re-analyse.
- Deux langages, mais le worker est petit (~300 lignes) et isolé derrière un contrat validé par zod.
- Le worker se met à l'échelle indépendamment (CPU), le web reste léger.
