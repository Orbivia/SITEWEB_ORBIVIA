const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('Pages légales : justification des seuls paragraphes, césure et mots longs',()=>{
 const css=read('css/legal.css');
 assert.match(css,/\.legal-page\s+\.legal-article\s*>\s*p\s*\{[^}]*text-align:\s*justify\s*;/);
 assert.match(css,/hyphens:\s*auto\s*;/);
 assert.match(css,/overflow-wrap:\s*anywhere\s*;/);
 for(const page of ['confidentialite.html','mentions-legales.html','conditions-prestations.html']){
  const html=read(page);
  assert.match(html,/<html\s+lang="fr"/);
  assert.match(html,/href="\/css\/legal\.css\?v=20261224"/);
  assert.match(html,/<body class="legal-page"/);
  assert.match(html,/<article class="legal-article">/);
 }
});
