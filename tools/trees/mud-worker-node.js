import {parentPort} from 'node:worker_threads';
import {buildMudWorkerResult, mudResultBuffers} from './mud-worker-result.js';

parentPort.on('message', ({id, input}) => {
  try {
    const start = performance.now();
    const result = buildMudWorkerResult(input);
    parentPort.postMessage({id, result, elapsed: performance.now() - start}, mudResultBuffers(result));
  } catch (error) {
    parentPort.postMessage({id, error: String(error.stack ?? error)});
  }
});
