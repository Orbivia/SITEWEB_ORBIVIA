# Orbivia Print — pages de retour Checkout
Production : https://orbivia.fr/paiement-retour.html et https://orbivia.fr/paiement-annule.html
Sandbox : https://orbivia.fr/paiement-test-retour.html et https://orbivia.fr/paiement-test-annule.html

Pages statiques noindex/nofollow/noarchive hors sitemap et plan. Aucun script, donnée bancaire,
session, paramètre reflété, cookie, stockage local, formulaire, appel Stripe ou tracking.
Pas de `{CHECKOUT_SESSION_ID}` nécessaire dans les URL futures. La page n'est jamais preuve
de paiement ; seule la vérification authentifiée Stripe du compte, session, PaymentIntent,
montant et devis autorise confirmation e-mail et suite opérateur. En retour annulation,
le client retrouve son lien d'origine, contacte avant tout renouvellement douteux.
Ne pas créer une nouvelle session pour réparer une ancienne redirection d'une transaction
déjà complète ; garder ses preuves. Aucun changement Worker, CGV ou paiement dans ce PR.
Source Stripe : https://docs.stripe.com/payments/existing-customers?platform=web&ui=stripe-hosted
