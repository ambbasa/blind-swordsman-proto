export async function resolve(spec, ctx, next) {
  if (spec === 'three') return { url: new URL('../../v2/vendor/three.module.min.js', import.meta.url).href, shortCircuit: true };
  if (spec === 'yuka') return { url: new URL('../../v2/vendor/yuka.module.js', import.meta.url).href, shortCircuit: true };
  return next(spec, ctx);
}
