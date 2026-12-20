# Three.js static distribution

Three.js r187 comes from the `three@0.187.0` npm distribution under the MIT license. The app serves these files locally on demand.

- `three.min.js` bundles `build/three.module.js` and its WebGL dependencies. It exposes `FactSim3D.THREE`.
- `gltf.min.js` bundles `GLTFLoader`, `DRACOLoader`, `KTX2Loader`, `MeshoptDecoder`, and `SkeletonUtils.clone` from the package addons. It exposes `FactSim3D.threeLoaders` and shares the already loaded Three.js classes.
- `draco/` and `basis/` contain the decoder files from `examples/jsm/libs/draco/gltf/` and `examples/jsm/libs/basis/`. Their license files come from the Draco and Basis Universal projects.
- `THIRD_PARTY_LICENSES.txt` contains the licenses for meshoptimizer, ktx-parse, and zstddec bundled with the glTF addons.

The bundles use esbuild 0.28.1 with `--bundle --format=iife --target=es2022 --legal-comments=inline`. Use `--minify --global-name=FactSim3D.THREE` for the WebGL entry. For the addons entry, re-export the named addons listed above and alias its `three` imports to a shim exporting the corresponding names from `window.FactSim3D.THREE`. Use `--minify-whitespace --minify-syntax --global-name=FactSim3D.threeLoaders` and resolve addon asset URLs against the loading script using `--define:import.meta.url=__factSimThreeLoaderUrl`. The wrapper binds `__factSimThreeLoaderUrl` to `document.currentScript.src` and `FactSim3D` to `window.FactSim3D` before running the addon bundle.

Update both bundles and the decoder files together. Update the asset version in `js/view3d/ModelLoader.js` and run the 3D browser tests.
