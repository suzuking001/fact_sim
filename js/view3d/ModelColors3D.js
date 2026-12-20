(function(root){
  'use strict';
  const world = root.FactSim3D;
  world.modelColors = [
    ['','Standard color'],
    ['#426eab','Blue'], ['#6ba8d3','Sky blue'], ['#29958e','Turquoise'], ['#558c5c','Green'],
    ['#e8bc43','Yellow'], ['#dc844c','Orange'], ['#c95852','Red'], ['#8c6aad','Purple'],
    ['#e8e8e2','White'], ['#4a5159','Charcoal']
  ];
  world.normalizeModelColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';

  class ModelColors3D {
    constructor(){ this.variants = new Map(); }
    material(base,color,shade = 1){
      if(!color) return base;
      let choices = this.variants.get(base);
      if(!choices){ choices = new Map(); this.variants.set(base,choices); }
      const key = shade === 1 ? color : color + ':' + shade;
      if(!choices.has(key)){
        const material = base.clone();
        material.color.set(color).multiplyScalar(shade);
        choices.set(key,material);
      }
      return choices.get(key);
    }
    dispose(){
      for(const choices of this.variants.values()) for(const material of choices.values()) material.dispose();
      this.variants.clear();
    }
  }
  world.ModelColors3D = ModelColors3D;
})(window);
