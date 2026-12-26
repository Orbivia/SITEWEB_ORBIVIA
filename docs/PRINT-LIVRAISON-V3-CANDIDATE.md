# BROUILLON — contrat de remise signé V3
Aucune publication/déploiement demandé. Le Worker actif demeure en V2. Branche
distincte de la maquette de site PR48. Relecture + recette receiver requises.

## Contrat exact
- Flags backend ORBIVIA_SHIPPING_V3_ENABLED=1 uniquement après validation
  collecteur; absent, autre valeur ou false = REFUS des champs remis explicites,
  jamais de repli silencieux. Toute ancienne demande sans ces champs produit
  l'enveloppe V2 byte-for-byte identique (retrait par défaut, non déclaré explicitement).
- La FormData future contient une seule occurrence chacun :
  fulfilment_mode=pickup|delivery, shipping_preference=pickup|relay|home|undecided.
  Couples stricts : pickup/pickup ; delivery/relay, delivery/home, delivery/undecided.
  Aucun code postal, adresse, contact livraison, tarif ou poids/dims de colis demandé
  à ce stade. Les champs shipping_* inconnus, choix incomplets, doublons, mode
  invalide ou champs hors FDM sont refusés avant Turnstile/envoi.
- Enveloppe ASCII signée Ed25519 : v3. + base64url sans padding du JSON UTF-8 compact
  (ordre exact : ref, ts, email, material, color, filament_ref, quantity, risk,
  attachment_name, attachment_sha256, attachment_size, fulfilment_mode,
  shipping_preference). Le préfixe v3 est inclus dans la signature. Clé de
  signature actuelle peut être conservée si son usage est autorisé à ce flux
  même compte ; pas de nouveau secret dans la branche. Les champs V2 gardent le
  même sens, aucune estimation autoritative, original fichier signé 5 Mo max.
- SMTP même destinataire print@, mêmes trois en-têtes; v2/v3 seuls acceptés.
  Test limite 5 000 000 octets, e-mail 254, nom 100 et valeurs longues respecte
  la ligne RFC 998 octets. Encodage et SHA du fichier restent identiques.

## Receiver obligatoire avant mise en production
Le module candidates/shipping-v3/receiver_shadow.py illustre uniquement la
classification après preuve existante complète : ne le déployer ni appeler seul.
Étendre le parser strict Ed25519 actuel : accepter version 3 seulement si clé
publique pin identique, JSON canonical strict/aucun doublon, ordre/ensemble exact;
v2 et v3 partagent le registre anti-rejeu UUID et SHA d'origine. Vérifier TTL,
en-têtes MIME, enveloppe, contenu, paramètres, signature et attachement avant
classification. V2 ne peut pas porter les champs V3. V3 inconnue ou malformée =
quarantaine/revue, jamais pickup automatique. V3 livraison = revue opérateur
obligatoire et pas de devis prix ferme, même si tranchage calculable. Les données
remise dans le texte mail ne sont pas autoritatives. Conserver la préférence dans
snapshot, manifeste et rapport opérateur. V2 legacy pickup et V3 pickup gardent
barème/flux normal, aucune taxe/port. Tests de rejeu croisé v2/v3, dépassement
limite, mismatch MIME, signature corrompue, ressortie snapshot/manifest et
régression des vrais STI/STEP à faire dans copie isolée du collecteur exact.
Ne pas remplacer le collecteur vivant avant tests serveur et idle.

## Mise en service future, après accord
1. Finaliser puis tester collecteur/bridge compatible V2 + V3 sans activer la
   route client. Orchestrer rollback/idle comme précédents changements.
2. Tester et déployer Worker exact gated OFF, vérifier que les requêtes V2
   actuelles restent valides (y compris originales STEP), sans réémettre.
3. En environnement contrôlé, activer explicitement backend V3 et vérifier
   bout-en-bout accord livraison, signature et snapshot local ; aucun prix
   ni paiement au client avant validation humaine. Pas de nouvel envoi réel
   hors recette explicitement approuvée.
4. Mettre à jour la maquette PR48 : remplacer le fallback mailto temporaire
   par les deux champs FormData sur le formulaire direct uniquement lorsque
   le receiver et Worker sont validés ; V2 legacy retrait possible. Ajouter
   test navigateur mode ON avec Worker/collecteur mock V3 (original SHA + champs).
5. Prix transport distinct (transport+emballage, non remisé) après colis emballé,
   dimensions, poids, destination et tarif vérifié ; total exact manufacturing +
   shipping, quote et checkout même empreinte/montant. Coordonnées privées
   seulement au stade où utiles. CGV/restrictions/délai validés.
Rollback d'abord retirer les options/champs frontend, puis retourner Worker au
gated OFF, puis conserver receiver V2+V3 pour demandes déjà reçues. Ne jamais
supprimer les preuves ou rejouer une soumission. Aucun nouveau secret, mail ni
facturation pendant la préparation.
