# Pré-analyse géométrique FDM Orbivia Print

Module autonome : `js/printability.mjs`, `js/printability-worker.mjs`. Aucun lien vers le prix ou les formulaires dans le module. **Ce n'est pas un trancheur**, ni une réparation du maillage, ni une garantie de fabrication. Ces résultats sont une aide avant devis ; préparation et validation finales dans Bambu Studio.

## Intégration navigateur

```js
import {analyzePrintabilityAsync} from './js/printability.mjs';
let auditAbort;
// Au nouveau fichier (ou nouvelle orientation), annuler l'analyse précédente :
auditAbort?.abort();
auditAbort = new AbortController();
const myController = auditAbort;
const target = Array.isArray(mesh.parts) ? mesh.parts : mesh;
const diagnostic = await analyzePrintabilityAsync(target, {}, {signal:myController.signal});
// Ne pas rendre le résultat d'un fichier remplacé :
if (myController.signal.aborted) return;
// Ou vérifier l'epoch du parseur.
// Le prix existant continue à vérifier matière, risque, dimensions, etc.
// Pour une erreur certaine, ajouter un refus automatique :
if (diagnostic.blocking) { /* contacter Orbivia pour revue/réparation */ }
// Un avertissement, analyse non exécutée ou heuristique ne constitue PAS un blocage.
```

Entrée par pièce : `{preview: Float32Array, dims?: [x,y,z], triangleCount?: number}`. `preview` est une triangle soup **complète** de 9 coordonnées par triangle, en mm. Float64Array également accepté. Transformations déjà appliquées. Pour un 3MF multi-pièces, fournir `mesh.parts` afin que chaque pièce soit analysée indépendamment ; ne pas souder leurs sommets entre elles. Une géométrie partielle/sous-échantillonnée n'autorise aucun diagnostic d'étanchéité. La quantité commandée ne doit pas dupliquer ces calculs.

Exports : `analyzePrintability(mesh, options={})`, `analyzePrintabilityPieces(meshes, options={})` (synchrones, réservé usage hors UI), `analyzePrintabilityAsync(meshOrPieces, options={}, {signal, timeoutMs}={})` (Web Worker même origine, jamais de fallback synchrone coûteux). Aucune requête distante, aucun nom client transmis, pas de transfert destructif du buffer. Web Worker indisponible/expiré/annulé => `not_executed`. Annuler au changement de fichier. Limite par défaut 25 000 triangles par pièce, plafond 40 000, total 40 000 triangles, 32 pièces, timeout 4 s au maximum. Il n'y a pas d'échantillonnage caché : au-delà du budget, indiquer non exécuté. Le `compute` existant reste indépendant et peut imposer d'autres limites.

Retour :
- `status: 'blocked' | 'warning' | 'ok' | 'not_executed'`, `blocking: boolean` (seulement erreur géométrique claire). « ok » signifie aucun défaut détecté par les contrôles exécutés, jamais validation de fabrication.
- `issues: [{code,severity:'error'|'warning'|'info',message,metrics?}]`. Dans un lot, `pieceIndex` (index à partir de zéro). Utiliser `blocking` pour la gate supplémentaire ; ne pas interpréter automatiquement `warning` ou `not_executed` comme défaut critique.
- `metrics` : dimensions mesurées, orientation actuelle H2S (`fitsCurrentOrientation`, facultatif si non-exécuté), permutations orthogonales possibles (`axisPermutationMayFit`, indication uniquement), triangles dégénérés, surface/volume orienté, arêtes ouvertes, arêtes non-manifold, orientation, coques, appui estimé, surfaces descendantes indicatives.
- `checks` contient l'état par contrôle, notamment `not_executed`, `limited`, `invalid`, `heuristic`, `warning`, `outside`. Ces valeurs ne substituent pas `blocking`.
- Agrégat : `pieces:[{index,...résultat}]`, `metrics.pieceCount` ; chaque pièce indépendante. Les coordonnées d'origine et pile de plaques 3MF ne suffisent pas à démontrer leur disposition fabricable. Ne pas conclure compatibilité du lot simplement à partir de la compatibilité des pièces. Les avertissements d'assemblage/plateaux du parseur 3MF et la gate manuelle existante priment.

## Méthodes et signification

- **Géométrie certaine** : coordonnées finies ; liste complète, dimensions non nulles ; triangles dont aire exactement nulle ou extrêmement faible. Un triangle dégénéré isolé n'impose pas de refus si la coque restante est exploitable. Totalité de triangles dégénérés, coordonnée non finie, enveloppe nulle => refus.
- **Arêtes** : rapprochement spatial de sommets dans une tolérance nominale 0,1 μm (0,0001 mm), adaptée à la précision Float32, plafonnée à 1 μm (0,001 mm). Le rapprochement conserve des représentants bornés, pas de propagation arbitraire par chaînes de sommets. Compter arêtes à une face (ouvertes) et à plus de deux faces (non-manifold). Refus auto seulement si défaut topologique suffisamment fiable. Exact non-manifold bloque ; non-manifold proche du seuil, ambiguïté ou triangles soudés par tolérance => avertissement/contrôle limité. Ne détecte pas exhaustivement les défauts de sommet non-manifold, jonctions en T, auto-intersections, chevauchements, relations intérieur/extérieur de coques, ou réparation nécessaire.
- **Orientation et volume** : conflits d'arêtes parcourues dans le même sens, volume orienté autour d'un coin mesuré. Volume nul certain sur coque unique fermée cohérente => refus. Volume annulé entre plusieurs coques ou supérieur à l'enveloppe => avertissement, pas certification d'intersection. Inversion globale cohérente et incohérence locale => avertissement. La précision insuffisante ou un aperçu incohérent rendent la vérification non exécutée.
- **Volume H2S** : 340 × 320 × 340 mm orientation verticale actuelle, rotation dans XY autorisée comme dans le simulateur. Hors enveloppe => avertissement clair ; le calcul de prix existant bloque déjà cette orientation. Une autre rotation/permutation, découpe ou réorientation réelle reste à vérifier. Pas de calcul de réservation de brim, supports, purge ou collision entre objets.
- **Appui** : aire projetée de faces situées près du point le plus bas (0,02 mm) si la pièce est placée individuellement sur le plateau. Alerte sous 1 mm² ou 0,5 % de l'enveloppe XY. Ceci n'est pas l'aire réelle de la première couche d'un trancheur ; une première couche peut créer de l'appui même sans faces parfaitement horizontales. Pas de conclusion sur adhérence matériau/plateau.
- **Surplombs** : surface dont normale est dirigée vers le bas hors zone d'appui, inclinaison heuristique 45° par rapport à l'horizontale (normal vers le bas). Calcul seulement si coque unique fermée et orientation suffisamment cohérente, inversion globale prise en compte. Ponts, supports, matériau, refroidissement et réorientation non simulés. Pour plusieurs coques dans une même pièce, résultat de surplombs non exécuté. Aucun support déclaré obligatoire sur cette seule base.
- **Enveloppe fine** : dimension globale < 0,8 mm => avertissement uniquement. Ce n'est pas une mesure d'épaisseur de paroi locale ni une preuve de défaut.
- **Non mesuré** : épaisseurs locales, jeux/tolérances fonctionnelles, auto-intersections, risques de rupture, stabilité mécanique, retrait et qualité. Rendre ces limites visibles. Validation de fabrication et prix définitif après tranchage vrai.

## Vérification

`node --test tests/printability.test.mjs` : cube, trou, triangulation non-manifold, dégénérés, volume nul, orientation, contact et porte-à-faux, multi-coques/pièces, tolérance, quantité de triangles/complexité, protocole Worker/timeout/annulation, exécution réelle du module Worker dans worker_threads de Node avec adaptateur du protocole navigateur. Les tests sont des géométries synthétiques, aucune donnée client.

Le test Chromium headless local a été tenté mais le binaire Chromium absent de cette image n'a pas démarré ; pas d'installation opérée. La validation UI navigateur réelle reste à réaliser pendant l'intégration HTML. Le module n'est pas encore intégré à la page dans cette PR.
