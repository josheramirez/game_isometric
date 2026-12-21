/// <reference types="vite/client" />

// three ships this file without types
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    /** Returns the new index and the error it introduced (relative to the model's size). */
    simplify(index: Uint32Array, positions: Float32Array, stride: number, targetIndexCount: number, targetError: number, flags?: string[]): [Uint32Array, number];
  };
}
