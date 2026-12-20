# Slabsense — Spécifications fonctionnelles

> Version 0.1 — périmètre MVP + cible V1. Éléments **[V1]** / **[V2]** hors MVP.

## 1. Vision

Slabsense répond à une question que se posent chaque jour les collectionneurs et revendeurs de cartes (Pokémon, Magic, One Piece, Lorcana, cartes de sport) : **« Est-ce que ça vaut le coup de faire noter cette carte, chez qui, et à quel niveau de service ? »**

Promesse : *« Deux photos, et tu sais combien tu peux gagner — ou perdre — avant de payer PSA. »*

### 1.1 Problème

| Douleur | Situation actuelle |
|---|---|
| Faire noter coûte de 15 à plusieurs centaines par carte + port + assurance, et prend des semaines | La décision se prend « au feeling » |
| Une carte qui revient en 8 au lieu de 10 peut valoir moins que brute après frais | Personne ne calcule la probabilité de perte |
| Le centrage est le premier critère objectif, mais se mesure à l'œil ou avec des gabarits approximatifs | Mesures imprécises, erreurs coûteuses |
| Chaque société a ses seuils, ses tarifs, ses plafonds de valeur déclarée | Comparaison fastidieuse, surcoûts (upcharges) découverts après coup |
| Les frais d'envoi rendent les cartes moyennes rentables seulement en lot | Pas d'outil pour composer un envoi |

### 1.2 Cible

- **Payeurs** : revendeurs semi-pros (envoient 20 à 500 cartes par mois), collectionneurs actifs.
- **Hors cible** : expertise d'authenticité (contrefaçons), estimation de cartes scellées, cote officielle.

### 1.3 Ce que Slabsense n'est pas

- **Pas une note garantie.** Les sociétés de grading notent à la main ; les défauts de surface se voient mal en photo. Slabsense affiche des probabilités, un niveau de confiance, et ce qui limite la note.
- **Pas une cote de prix.** Au MVP, l'utilisateur saisit les prix vendus qu'il connaît ; un fournisseur de prix est prévu en V1.

## 2. Personas

**Sam — revendeur** (payeur principal). Achète des lots, envoie 80 cartes par trimestre chez PSA. Veut trier en 30 secondes par carte celles qui valent le coup, et voir l'espérance de gain de toute la boîte.

**Léa — collectionneuse**. Possède un Dracaufeu Set de Base qu'elle pense « mint ». Veut savoir si un PSA 10 est plausible avant d'investir dans un service Express.

## 3. Parcours

### 3.1 Analyse d'une carte (< 1 minute)

1. Photo recto (obligatoire) et verso (recommandé), carte à plat sur fond sombre uni.
2. Saisie du nom, de l'édition et de la **valeur brute** estimée.
3. Analyse (1 crédit) → page de décision :
   - **verdict** : *Worth grading* / *Borderline* / *Keep it raw* / *Enter graded prices* / *Ask for a quote* ;
   - gain attendu, coût total, ROI, **probabilité de perdre de l'argent** ;
   - mesures : centrage gauche/droite et haut/bas (ratios et millimètres), blanchiment des coins et des bords, problèmes de photo ;
   - par société (PSA, BGS, CGC, SGC) : distribution des notes, note la plus probable, confiance, facteurs limitants, niveau de service choisi, valeur déclarée, gain attendu.
4. Saisie des prix vendus des exemplaires notés (10, 9, 8, 7 par société) → recalcul immédiat.
5. Déclaration des défauts invisibles en photo (pli, rayures, lignes d'impression, taches/bosses) → recalcul immédiat, sans nouveau crédit.

### 3.2 Envoi groupé

1. Création d'une soumission (société, niveau de service ou « le moins cher par carte », coût d'envoi aller-retour + assurance).
2. Ajout des cartes → l'envoi est réparti ; gain attendu par carte et pour toute la boîte.
3. Statuts : brouillon → envoyée → revenue.

### 3.3 Boucle de retour

À réception, l'utilisateur saisit la note obtenue (et le numéro de certificat). Slabsense conserve la prédiction faite à ce moment et affiche la **précision** : exact, à ±1, biais. Ces données calibrent les versions suivantes du modèle (si l'utilisateur y consent).

## 4. Règles de calcul

### 4.1 Centrage

- Ratio « grande part » par axe : 57/43 = 0,57. Le pire des deux axes est comparé aux seuils publiés de chaque société, recto et verso.
- Tolérance de mesure ±1,5 point : si une mesure légèrement meilleure franchirait le seuil supérieur, une partie de la probabilité est reportée sur la note au-dessus.
- Cartes sans bordure (full art) ou à faible contraste bordure/illustration : **non mesurable**, affiché comme tel (jamais de valeur inventée).

### 4.2 Note la plus probable

`min(plafond centrage, plafond usure, plafond défauts déclarés)`, puis distribution autour de cette note, plus large si les photos sont floues, avec reflets, en basse résolution, ou sans verso.

### 4.3 Espérance de gain

- Prix d'une note inconnue : celui de la note connue immédiatement inférieure (jamais d'extrapolation vers le haut).
- Valeur déclarée : prix le plus élevé parmi les notes de probabilité ≥ 15 % (évite les surcoûts).
- Niveau de service : le moins cher qui accepte cette valeur déclarée ; aucun ⇒ *Ask for a quote* (jamais « garde-la brute » par défaut).
- Frais de vente de la plateforme (13 % par défaut) appliqués aux deux scénarios.
- `gain = Σ p(note) × prix(note) × (1 − frais) − valeur brute × (1 − frais) − frais de notation − port`
- *Worth grading* si gain ≥ seuil utilisateur (20 par défaut), ROI ≥ 25 % et probabilité de perte ≤ 50 %.

## 5. Offre

| | Gratuit | Pack 10 | Pack 50 | Pack 250 |
|---|---|---|---|---|
| Analyses | 3 à l'inscription | 10 | 50 | 250 |
| Prix | 0 | 9 $ | 35 $ | 129 $ |

- 1 crédit = 1 analyse photo (création ou nouvelles photos). Recalculs, prix, défauts, soumissions : gratuits et illimités.
- Crédit **remboursé** automatiquement si le service d'analyse échoue ou ne trouve pas de carte.
- Paiement unique Stripe, taxes calculées par Stripe Tax. [V1] Abonnement « Dealer » (analyses illimitées + prix automatiques) autour de 29 $/mois.

## 6. Exigences non fonctionnelles

- **Vie privée** : photos visibles uniquement par leur propriétaire ; usage pour l'entraînement uniquement sur consentement explicite (désactivé par défaut) ; suppression d'une carte = suppression de ses photos.
- **Transparence** : version du modèle affichée ; tarifs des sociétés marqués comme « exemples à vérifier » tant qu'ils ne sont pas vérifiés ; mention claire « estimation, pas garantie ».
- **Performance** : analyse < 5 s pour une photo de 12 Mpx.
- **International** : devises USD, EUR, GBP, CAD, AUD, JPY ; interface en anglais.

## 7. Indicateurs

- Activation : % d'inscrits qui saisissent des prix après la première analyse (cible 50 %).
- Conversion vers un pack payant (cible 8 %).
- Précision ±1 sur les retours enregistrés (cible > 75 % après calibration V1).
- Rachat de pack à 60 jours (cible 35 %).

## 8. Hors périmètre MVP

Demi-notes (BGS 9.5), sous-notes BGS, fournisseur de prix automatique, détection de contrefaçons, analyse de surface par IA, application mobile native, comptes équipe. Voir [roadmap.md](roadmap.md).
