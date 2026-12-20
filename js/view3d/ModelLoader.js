(function(root){
  'use strict';
  const view3d = root.FactSim3D;
  const base = new URL('../../', document.currentScript.src);
  const vendor = new URL('js/vendor/three/', base);
  const version = '20261220three';
  const loadScript = (file, property) => {
    if(view3d[property]) return Promise.resolve(view3d[property]);
    return new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = new URL(file + '?v=' + version,vendor).href;
      script.onload = () => {
        if(view3d[property]) resolve(view3d[property]);
        else { script.remove(); reject(new Error('Could not initialize ' + file)); }
      };
      script.onerror = () => { script.remove(); reject(new Error('Could not load ' + file)); };
      document.head.appendChild(script);
    });
  };
  let enginePromise, loadersPromise;
  view3d.loadThree = () => enginePromise ||= loadScript('three.min.js','THREE')
    .catch(error => { enginePromise = null; throw error; });
  const loadAddons = () => loadersPromise ||= loadScript('gltf.min.js','threeLoaders')
    .catch(error => { loadersPromise = null; throw error; });

  class ModelLoader {
    constructor(renderer, registry = view3d.models){
      this.renderer = renderer; this.registry = registry; this.cache = new Map(); this.disposed = false;
    }
    async load(source){
      const addons = await loadAddons();
      if(this.disposed) return null;
      if(!this.loader){
        this.draco = new addons.DRACOLoader().setDecoderPath(new URL('draco/',vendor).href).setWorkerLimit(2);
        this.ktx2 = new addons.KTX2Loader().setTranscoderPath(new URL('basis/',vendor).href).setWorkerLimit(2).detectSupport(this.renderer);
        this.loader = new addons.GLTFLoader().setDRACOLoader(this.draco).setKTX2Loader(this.ktx2).setMeshoptDecoder(addons.MeshoptDecoder);
      }
      const imported = typeof source === 'string'
        ? await this.loader.loadAsync(new URL(source,base).href)
        : await this.loader.parseAsync(await source.arrayBuffer(),base.href);
      if(this.disposed){ this.disposeAsset(imported); return null; }
      return imported;
    }
    async instantiate(source){
      if(!this.cache.has(source)){
        this.cache.set(source,this.load(source).catch(error => { this.cache.delete(source); throw error; }));
      }
      const imported = await this.cache.get(source);
      if(!imported || this.disposed) return null;
      const model = new view3d.THREE.Group();
      // Preserve the facing of glTF assets registered with existing factory layouts.
      model.scale.x = -1;
      model.add(view3d.threeLoaders.clone(imported.scene));
      return model;
    }
    disposeAsset(imported){
      const geometry = new Set(), materials = new Set(), textures = new Set(), skeletons = new Set();
      for(const scene of imported.scenes) scene.traverse(object => {
        if(object.geometry) geometry.add(object.geometry);
        if(object.skeleton) skeletons.add(object.skeleton);
        if(object.material) for(const material of [].concat(object.material)){
          materials.add(material);
          for(const value of Object.values(material)) if(value?.isTexture) textures.add(value);
        }
      });
      for(const resource of [...geometry,...materials,...textures,...skeletons]) resource.dispose();
      for(const image of new Set([...textures].map(texture => texture.image))) image?.close?.();
    }
    dispose(){
      this.disposed = true;
      this.draco?.dispose(); this.ktx2?.dispose();
      for(const pending of this.cache.values()) pending.then(asset => { if(asset) this.disposeAsset(asset); }).catch(() => {});
      this.cache.clear();
    }
  }
  view3d.ModelLoader = ModelLoader;
})(window);
