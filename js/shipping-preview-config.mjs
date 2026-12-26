// BROUILLON seulement. Ne pas activer sans chaîne signée, chiffrage colis,
// validation opérateur, conditions de vente et recette d'envoi vérifiées.
export const SHIPPING_PREVIEW_ENABLED=false;
export function shippingSelection(enabled,mode,preference){
 if(enabled!==true||mode!=='delivery')return Object.freeze({mode:'pickup',preference:'pickup',directEligible:true,summary:''});
 const labels={relay:'Point relais',home:'Domicile',undecided:'À définir'};
 const selected=Object.hasOwn(labels,preference)?preference:'undecided';
 // Legacy signed v2 has no fulfilment field. Delivery preview stays manual;
 // no unsigned hidden fields are added to the transport.
 return Object.freeze({mode:'delivery',preference:selected,directEligible:false,summary:'Remise : Livraison en France métropolitaine (sur devis) · Préférence : '+labels[selected]+'. Adresse à confirmer séparément.'});
}
