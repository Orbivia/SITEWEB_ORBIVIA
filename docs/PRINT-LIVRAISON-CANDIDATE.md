# Orbivia Print — livraison, brouillon NON PUBLIÉ
Les deux flags SHIPPING_PREVIEW_ENABLED et SHIPPING_V3_DIRECT_ENABLED sont false ; retrait à Wattignies inchangé.
Le mode livraison futur propose une préférence point relais / domicile / à
définir en France métropolitaine, sans imposer adresse, téléphone, CP ni
choix de relais au dépôt initial. La fabrication seule garde son estimation ;
port et emballage calculés au devis. Aucun tarif de transport inventé.
Le parcours direct signé v2 ne contient pas la remise. Avec seul le premier flag
ON pour recette locale, livraison reste mailto manuel (préférence non autoritative).
Le deuxième flag ON en plus du premier active les deux champs FormData V3, testés
en mock navigateur uniquement, avec fichier original intact. Ne pas activer ce
second flag avant validation Worker V3 et collecteur. Pas de fallback e-mail
imposé pour les demandes valides dans le futur mode V3.
Le retrait conserve le formulaire et les champs v2 à l'identique.
Avant toute activation :
1. Contrat signé Worker/collector versionné et vérifié du mode de remise,
   préférence et révision du devis; aucune donnée personnelle superflue.
2. Chiffrage opérateur du colis réellement emballé, poids/dimensions, destination
   France métro et tarif transporteur réellement disponible; transport et
   emballage non remisés. Choix privé du domicile/point relais après nécessaire.
3. Devis : manufacturing_cents + shipping_cents = amount_cents, breakdown
   interne transport/emballage/poids/dimensions/rate_reference/rate_valid_until,
   retrait shipping_cents=0. Validation humaine explicite, lien Checkout même
   version/montant exact, aucun paiement/expédition automatique non autorisé.
4. Texte CGV et informations délai/transport/restrictions approuvés; essais
   refus et livraison réelle contrôlée avant déploiement. Ne pas fusionner ce
   brouillon ni faire croire à un service actif.
