import hljs from 'highlight.js';
import nix from './nix';

hljs.registerLanguage('nix', nix);

export default hljs;
