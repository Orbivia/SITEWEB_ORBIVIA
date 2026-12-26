// BROUILLON seulement. Ne pas activer sans chaîne signée, chiffrage colis,
// validation opérateur, conditions de vente et recette d'envoi vérifiées.
export const SHIPPING_PREVIEW_ENABLED=false;
export const SHIPPING_V3_DIRECT_ENABLED=false;
export function shippingSelection(enabled,mode,preference,v3Direct=false){
 if(enabled!==true||mode!=='delivery')return Object.freeze({mode:'pickup',preference:'pickup',directEligible:true,summary:''});
 const labels={relay:'Point relais',home:'Domicile',undecided:'À définir'};
 const selected=Object.hasOwn(labels,preference)?preference:'undecided';
 // Delivery is manual unless both flags are explicitly enabled after the
 // V3 backend and receiver pass end-to-end validation. Never send new fields
 // into the legacy V2 Worker.
 return Object.freeze({mode:'delivery',preference:selected,directEligible:v3Direct===true,summary:'Remise : Livraison en France métropolitaine (sur devis) · Préférence : '+labels[selected]+'. Adresse à confirmer séparément.'});
}
