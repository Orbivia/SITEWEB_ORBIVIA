# Mise à jour du relais PR38 — plan, non exécuté

Cette mise à jour est indépendante de la recette STL simple déjà prévue, de STEP, de la rétractation et des CGV. Ne lancer aucune commande Cloudflare avant autorisation explicite du compte, du Worker et de l'opération exacte. Ne réutiliser aucun jeton temporaire hors de son contexte ; s'il a expiré, l'administrateur autorise un nouveau jeton limité au Worker existant. Aucun secret à copier dans le dépôt ou le chat.

## Diff vérifié

La version signée antérieure a été construite depuis le commit `f943870b9ea4c771fe34730c099ba1c3fde1edf7` (run 52000776948, 20 tests réussis). Le code PR38 est présent dans main `a4bcfe01b294fead189c6dccebe893d4f638708d` ; comparer les blobs pour établir la provenance exacte du code à déployer, et vérifier la version active dans le tableau de bord au moment de toute action. Le préfixe de version Cloudflare ne se déduit pas d'un hash Git.

| Fichier | Version signée antérieure | PR38 |
|---|---|---|
| handler.mjs | 5039c6c46c046bfab6b971661b07ac34422f20e0 | e9526884c9c66456808d3e451bc338005982f54c |
| smtp.mjs | 54f9b3636061ef3d0fa0e562ba330533f62980df | 7054e5d795c2e3c4d25846285be008fbea61bc0d |
| intake.mjs | 0e58eae4bbf54d42eba2f964facd0f2cd004e08e | identique |
| worker.mjs | 001e54d25f516ca05e560bf61d2b64144b1e2963 | identique |
| wrangler.toml | 1d8d9d46b0d343470c96f77448f4e41bea578e60 | identique |

PR38 ajoute la lecture bornée et vérifie exactement la longueur du corps multipart, refuse les champs dupliqués, types incongrus et fichiers vides ; distingue le résultat SMTP final incertain d'un refus explicite 4xx/5xx. La limite directe reste 5 000 000 octets, le routage et les signatures Ed25519 v2 ne changent pas. Le navigateur propose déjà un e-mail manuel en cas d'incertitude et pour STEP/les gros fichiers. Aucun nouveau dépôt, clé, boîte mail, variable, destinataire, paiement ou lancement d'impression.

## Contrôles préalables sans réseau ni secrets

1. Checkout isolé, propre, au commit main exact indiqué ; vérifier les cinq blobs avec `git rev-parse HEAD:services/formulaires/<fichier>`. Tout écart arrête la recette.
2. Exécuter `node --test tests/delivery.test.mjs tests/fdm-pricing.test.cjs`. Vérifier notamment STL intact, signature et empreinte v2 connues, refus origine/Turnstile/champs/format, 5 Mo signés et reconstruits, troncature et SMTP 250/refus/coupure après DATA. Fixtures strictement fictives. CI complète du site déjà passée ; aucune réception réelle n'est attestée par ces seuls tests.
3. Vérifier la clé publique épinglée et l'état du collecteur existant sans lire la clé privée ni le contenu client. Ne pas modifier le collecteur pour cette mise à jour de relais.

## Après autorisation dédiée (exclusivement sur le compte et Worker existants)

- Utiliser Wrangler version figée 4.176.1 dans un environnement autorisé (pas le token d'un autre projet), et vérifier en lecture seule `wrangler deployments list` et `wrangler versions list`. Noter l'UUID complet de la version active, vérifier 100 % du trafic et version attendue ; **si la version la plus récente diffère de l'active, arrêter**, ne pas hériter par erreur d'une configuration de recette. Vérifier noms/types des bindings requis, jamais leurs valeurs. Ne pas créer un nouveau Worker ou environnement.
- Depuis `services/formulaires`, préparer **seulement une version** avec `wrangler versions upload --config wrangler.toml --keep-vars --message "PR38 code-only (commit exact)"`. Ne pas passer `--secrets-file`, ne pas créer, relire, remplacer ou faire tourner les secrets. Aucun déploiement via cette commande. Cloudflare documente que les secrets existants ne sont pas supprimés, et `--keep-vars` préserve les variables du tableau de bord. Relever l'UUID de la version préparée et vérifier via métadonnées uniquement que la version active n'a pas changé, que les bindings requis sont présents, et que la clé publique épinglée reste celle de l'actif. Si ambiguïté, arrêter.
- Le passage à 100 % est une opération distincte, uniquement après autorisation précise du nouvel UUID et du retour arrière. `wrangler versions deploy <NOUVEL_UUID>@100% --yes --config wrangler.toml`. Ne pas utiliser `wrangler deploy` qui combine upload et activation. Vérifier nouvelle version active 100 % ; pas de mélange entre versions.
- Contrôler dans un créneau convenu une recette **fictive et explicitement autorisée** dans une boîte de recette maîtrisée : Contact/Project, STL simple et fichier proche de 5 Mo. Vérifier réception réelle, routage fixe, octets intacts, en-têtes uniques, signature v2 et mise en quarantaine des altérations. Un 250 SMTP seul n'est pas une preuve de réception. Ne jamais adresser de mail à un client réel ni lancer devis/commande/impression. Les tests de refus doivent rester sans envoi.
- Si écart de version/binding, panne ou réception signée incorrecte : arrêt du test ; remettre à 100 % l'UUID actif précédent et vérifier le trafic (`wrangler rollback <UUID_ACTIF_PRÉCÉDENT> --config wrangler.toml`, ou tableau de bord). Ne pas revenir à une version antérieure à la signature v2 ; ne pas régénérer les clés. Refaire le contrôle de santé autorisé. Conserver la version préparée pour analyse sans nouvelle publication.

Sources Cloudflare officielles : https://developers.cloudflare.com/workers/wrangler/commands/workers/ ; https://developers.cloudflare.com/workers/configuration/secrets/ ; https://developers.cloudflare.com/workers/versions-and-deployments/ ; https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/.
