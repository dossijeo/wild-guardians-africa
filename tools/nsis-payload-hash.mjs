import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

// Tauri patches the first bundle marker before embedding the executable in NSIS.
// https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.1/crates/tauri-bundler/src/bundle.rs#L35-L91
export function nsisPayloadHash(bytes){
 const token=Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK');
 const offset=bytes.indexOf(token);
 if(offset<0)throw Error('Missing Tauri bundle type marker');
 return createHash('sha256')
  .update(bytes.subarray(0,offset))
  .update('__TAURI_BUNDLE_TYPE_VAR_NSS')
  .update(bytes.subarray(offset+token.length))
  .digest('hex');
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 console.log(nsisPayloadHash(readFileSync(process.argv[2])));
