import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanContext} from '../js/contact-core.mjs';
import {failure} from '../js/delivery.mjs';

test('le contexte du projet est nettoyé et limité', () => {
  assert.equal(cleanContext(' test\n ',4),'test');
  assert.equal(cleanContext(null),'');
  assert.equal(cleanContext('A\x00B\x7fC'),'ABC');
});

test('une erreur propose la messagerie sans confirmer la transmission', () => {
  for (const reason of ['verification','incertain','relais']) {
    const message = failure(new Error(reason));
    assert.match(message,/messagerie/);
    assert.doesNotMatch(message,/Demande transmise/);
  }
});
