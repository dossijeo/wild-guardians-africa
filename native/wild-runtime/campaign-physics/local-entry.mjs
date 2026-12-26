// Install the codecs before frames.mjs creates its encoder.
import './local-codecs.mjs';
export {openLocal,encodeFrame} from './local-rules.mjs';
export {createSession} from './embedded.mjs';
