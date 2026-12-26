import {analyzePrintability,analyzePrintabilityPieces} from './printability.mjs?v=20261226-neutral';

// Worker de même origine ; pas de réseau, pas de stockage, pas de donnée de commande.
self.onmessage=({data})=>{
 const result=Array.isArray(data?.meshes)
   ?analyzePrintabilityPieces(data.meshes,data.options)
   :analyzePrintability(data?.mesh,data?.options);
 self.postMessage(result);
};
