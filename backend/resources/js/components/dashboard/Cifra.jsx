import { useConteo, useVisto } from './movimiento';
import { num } from './formato';

/** Una cifra que cuenta hasta su valor cuando entra en pantalla. */
export default function Cifra({ valor, formato = num }) {
    const visto = useVisto();
    return formato(useConteo(visto ? valor : 0));
}
