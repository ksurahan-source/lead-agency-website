// Lets node --test import Next edge routes: resolves the "@/" alias and replaces
// the Cloudflare request context with globalThis.__testEnv.
import { registerHooks } from 'node:module';

const ROOT = new URL('../', import.meta.url);
const CONTEXT_STUB = `data:text/javascript,${encodeURIComponent(
  'export const getRequestContext = () => ({ env: globalThis.__testEnv, ctx: { waitUntil: (p) => (globalThis.__later ??= []).push(p) } });',
)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@cloudflare/next-on-pages') {
      return { url: CONTEXT_STUB, shortCircuit: true };
    }
    if (specifier === 'next/server') return nextResolve('next/server.js', context);
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`${specifier.slice(2)}.js`, ROOT).href, context);
    }
    return nextResolve(specifier, context);
  },
});
