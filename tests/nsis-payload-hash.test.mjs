import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {nsisPayloadHash} from '../tools/nsis-payload-hash.mjs';

test('NSIS payload verification accounts only for the first bundle marker',()=>{
 const fixture=type=>Buffer.from('MZ\0binary\xff__TAURI_BUNDLE_TYPE_VAR_'+type+'\0more__TAURI_BUNDLE_TYPE_VAR_UNK','latin1');
 const original=fixture('UNK'),installed=fixture('NSS');
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const expected=nsisPayloadHash(original);
 assert.equal(expected,hash(installed));
 assert.deepEqual(original,fixture('UNK'));
 for(const offset of [2,17,installed.length-1]){
  const other=Buffer.from(installed);
  other[offset]^=1;
  assert.notEqual(expected,hash(other));
 }
 assert.throws(()=>nsisPayloadHash(Buffer.from('MZ')),/Missing/);
});
