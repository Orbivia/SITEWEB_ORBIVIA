"""REFERENCE ONLY: call after existing full Ed25519 verification, TTL, replay,
sender/ref, material/SKU, attachment readback/hash checks. This is NOT a verifier.
Unknown/malformed version or fields must be quarantined, never downgraded.
"""
BASE=('ref','ts','email','material','color','filament_ref','quantity','risk','attachment_name','attachment_sha256','attachment_size')
def classify_verified(version, json_fields):
    """json_fields uses existing collector's strict duplicate rejecting decoder."""
    if version==2 and tuple(json_fields)==BASE:
        return {'fulfilment_mode':'pickup','shipping_preference':'pickup','review_required':False,'legacy':True}
    if version!=3 or tuple(json_fields)!=BASE+('fulfilment_mode','shipping_preference'):
        raise ValueError('Version/structure remise non reconnue; revue/quarantaine')
    m,p=json_fields['fulfilment_mode'],json_fields['shipping_preference']
    if m=='pickup' and p=='pickup':
        return {'fulfilment_mode':m,'shipping_preference':p,'review_required':False,'legacy':False}
    if m=='delivery' and p in ('relay','home','undecided'):
        return {'fulfilment_mode':m,'shipping_preference':p,'review_required':True,'legacy':False}
    raise ValueError('Choix remise invalide; revue/quarantaine')
