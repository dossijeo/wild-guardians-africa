import {checkGuardian} from '../../actors/guardian-check.mjs';

const [actors, tutorial] = process.argv.slice(2);
console.log('Android guardian', checkGuardian(actors, {allowAstc: true, tutorial}));
