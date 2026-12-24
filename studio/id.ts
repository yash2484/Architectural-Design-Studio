/** Sixteen random bytes as hex. `crypto.randomUUID` is missing on plain http addresses other than localhost. */
export const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('');
