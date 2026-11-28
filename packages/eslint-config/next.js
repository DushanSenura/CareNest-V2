import next from '@next/eslint-plugin-next';
import react from './react.js';

export default [...react, next.configs['core-web-vitals']];
