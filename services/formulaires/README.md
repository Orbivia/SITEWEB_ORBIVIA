# Orbivia – recette et confirmation des demandes

Le relais existant transmet les trois parcours (contact, projet, impression 3D) à la boîte professionnelle via IONOS. Il utilise Turnstile et n'annonce une réussite qu'après le code SMTP 250 final. L'affichage indique la référence intégrale ; une réponse SMTP ou réseau incertaine ne déclenche aucun renouvellement automatique. Les gros fichiers (au-delà de 5 Mo) sont transmis depuis la messagerie du client.

## Accusé par e-mail (fonction optionnelle)

Désactivé par défaut : le formulaire conserve sa confirmation à l'écran. Pour l'activer, la boîte IONOS doit autoriser l'envoi vers les destinataires externes. Le texte est fixe, la réponse revient à l'adresse professionnelle Orbivia ; aucun contenu, pièce jointe, lien de paiement ou autre champ saisissable ne repart vers l'adresse fournie. L'accusé n'est déclenché qu'après acceptation de la demande par le relais SMTP, et son échec ne fait pas répéter l'envoi initial.

Avant activation :
1. Valider le texte de l'accusé dans `smtp.mjs`, la politique de confidentialité et l'usage des limites de débit.
2. Vérifier dans Cloudflare les identifiants de namespaces inutilisés, le plan existant et la prise en charge de trois limiteurs (Wrangler ≥4.36). Aucune migration payante nécessaire ni autorisée par défaut.
3. Ajouter trois bindings de type Rate Limiting : `ACK_GLOBAL` (par exemple 4/60s), `ACK_IP` (2/60s), `ACK_EMAIL` (1/60s), chacun avec un identifiant distinct. Les limites Cloudflare sont approximatives et par point de présence, pas des plafonds mondiaux stricts. Les clés d'IP et d'adresse sont hachées ; pas d'archive applicative supplémentaire. Le hachage n'est pas une anonymisation.
4. Mettre `ACKNOWLEDGEMENTS_ENABLED=1` seulement en environnement de recette, conserver les secrets SMTP et Turnstile dans les secrets Cloudflare, jamais en Git. Tester uniquement vers des boîtes autorisées. Cette configuration ne garantit pas la propriété de l'adresse saisie ; en cas d'abus désactiver immédiatement l'accusé, sans interrompre le formulaire.
5. Les tests de recette doivent couvrir les trois parcours, un fichier synthétique, les limites, le retour SMTP et la boîte destinataire. Comparer les références et le SHA-256 du fichier envoyé/reçu. Vérifier les messages indésirables, le Reply-To et le rendu sur téléphone. Maintenir le bouton de contact par e-mail.

Documentation des limiteurs : https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Recette sans envoi réel

```sh
node --test tests/delivery.test.mjs
python scripts/review-quotes.py
```

Le second script utilise un navigateur avec interceptions locales et n'envoie rien sur le réseau. Ne publier qu'après recette locale, vérification des versions Worker et site, puis essai métier vers la boîte Orbivia. Prévoir retour à la version précédente du Worker si la réception réelle est dégradée.
