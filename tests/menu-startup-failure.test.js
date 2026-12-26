import test from 'node:test';
import assert from 'node:assert/strict';
import {menuStartupFailure} from '../src/app/menu-startup-failure.js';

test('menu startup explains how to recover from a WebGPU failure in both languages',()=>{
 const error=new Error('WebGPU unavailable');
 const es=menuStartupFailure(error,'es-ES'),en=menuStartupFailure(error,'en-US');
 assert.match(es,/No se pudo iniciar WebGPU/);
 assert.match(es,/Vuelve a abrir/);
 assert.match(en,/WebGPU could not start/);
 assert.match(en,/Reopen the application/);
 for(const message of [es,en]) assert(message.endsWith('Wild UI · WebGPU unavailable'));
});

test('other startup failure details survive without attributing them to WebGPU',()=>{
 for(const locale of ['es','en']){
  const message=menuStartupFailure(new Error('<asset failed>'),locale);
  assert(message.endsWith('Wild UI · <asset failed>'));
  assert.doesNotMatch(message,/WebGPU/);
 }
 assert(menuStartupFailure('unexpected').endsWith('Wild UI · unexpected'));
});
