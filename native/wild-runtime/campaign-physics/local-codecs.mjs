import {LocalTextEncoder, LocalTextDecoder} from './text-codec.mjs';
globalThis.TextEncoder ??= LocalTextEncoder;
globalThis.TextDecoder ??= LocalTextDecoder;
