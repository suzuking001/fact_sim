(function(root){
  'use strict';
  const App=root.App=root.App || {},model=App.FlowModel;
  const t = label => App.i18n?.t(label) || label;
  const stateSymbols = { IDLE:'○', PROCESS:'▶', WAIT:'Ⅱ', RECOVERY:'↺', ERROR:'!' };
  App.equipmentStateLabel = state => (stateSymbols[state] || '•') + '  ' + t(state);
  const graphFont = 'system-ui, sans-serif';
  function ensurePorts(node){
    for(const [direction,ports] of [['in',node.inputs],['out',node.outputs]])(ports || []).forEach((port,index)=>{
      port.portId ||= `${direction}-${index+1}`;port.type='entity';port.channel='entity';
      if(Object.hasOwn(port,'label')) return;
      // LiteGraph draws label and keeps name for addressing the port.
      Object.defineProperty(port,'label',{
        configurable:true,
        get(){
          const slot = String(this.name).match(/^(?:in|out)Port(\d+)$/);
          return slot ? t(direction === 'in' ? 'IN' : 'OUT') + ' ' + slot[1] : this.name;
        },
        set(value){
          Object.defineProperty(this,'label',{configurable:true,enumerable:true,writable:true,value});
        }
      });
    });
  }
  function syncPortsFromFlow(node,flow=node?.properties?.flow){
    if(!node || flow?.version!==2 || !Array.isArray(flow.nodes))return {inputs:0,outputs:0,removed:0,added:0};
    ensurePorts(node);let removed=0,added=0;
    for(const spec of [
      {kind:'inPort',key:'inputs',prefix:'in',add:'addInput',remove:'removeInput',name:'inPort'},
      {kind:'outPort',key:'outputs',prefix:'out',add:'addOutput',remove:'removeOutput',name:'outPort'}
    ]){
      const boundaries=flow.nodes.filter(item=>item?.kind===spec.kind),ports=node[spec.key] || (node[spec.key]=[]),claimed=new Set(),ids=new Set(),assignments=[];
      const nextId=base=>{base=String(base || spec.prefix).trim() || spec.prefix;let id=base,n=1;while(ids.has(id) || ports.some(port=>port.portId===id && !claimed.has(port)))id=`${base}-${++n}`;return id;};
      for(const [index,item] of boundaries.entries()){
        item.config ||= {};const requested=String(item.config.portId || '').trim();
        let port=requested && !ids.has(requested) ? ports.find(candidate=>!claimed.has(candidate) && candidate.portId===requested) : null;
        if(!port)port=(!claimed.has(ports[index]) && ports[index]) || ports.find(candidate=>!claimed.has(candidate)) || null;
        let portId;
        if(port){claimed.add(port);portId=String(port.portId || '').trim();if(!portId || ids.has(portId)){portId=nextId(item.id || `${spec.prefix}-${index+1}`);port.portId=portId;}}
        else portId=requested && !ids.has(requested) ? requested : nextId(item.id || `${spec.prefix}-${index+1}`);
        ids.add(portId);item.config.portId=portId;assignments.push({item,port,portId});
      }
      for(let index=ports.length-1;index>=0;index--)if(!claimed.has(ports[index])){node[spec.remove](index);removed++;}
      for(const assignment of assignments)if(!assignment.port){node[spec.add](assignment.item.id || `${spec.name}${node[spec.key].length+1}`,'entity');assignment.port=node[spec.key][node[spec.key].length-1];assignment.port.portId=assignment.portId;added++;}
      for(const [index,port] of node[spec.key].entries()){port.name=`${spec.name}${index+1}`;port.type='entity';port.channel='entity';port.flowManaged=true;}
    }
    ensurePorts(node);
    node.setDirtyCanvas?.(true,true);
    return {inputs:node.inputs.length,outputs:node.outputs.length,removed,added};
  }
  function syncGraphPorts(graph){
    const result={nodes:0,removed:0,added:0};
    for(const node of graph?._nodes || [])if(node?.type==='factory/basic'){
      const change=syncPortsFromFlow(node);result.nodes++;result.removed+=change.removed;result.added+=change.added;
    }
    return result;
  }
  const templates={source:['Source',0,1],sink:['Sink',1,0],pack:['Palletizing',2,1],merge:['Palletizing',2,1],unpack:['DePalletizing',1,2],router:['Router',1,2],machine:['Machine',1,1],inspection:['Inspection',1,1],buffer:['Buffer',1,1],conveyor:['Conveyor',1,1],shuttle:['Shuttle',1,1],basic:['Equipment',1,1]};
  const sensorColors=['#e67e22','#2d8f6f','#4f7fc7','#b05cc5','#d1495b','#5f8f29','#2b9eb3','#8c6d31'];
  const sensorPalette={metricFill:'rgba(255,255,255,.82)',metricStroke:'rgba(72,91,116,.22)',metricLabel:'#526176',metricValue:'#24364a',chartFill:'rgba(37,57,83,.05)',chartStroke:'rgba(72,91,116,.2)',chartGrid:'rgba(72,91,116,.12)',chartAxis:'#66788d',chartEmpty:'#8b98a8'};
  function formatTph(value){const n=Number(value);if(!Number.isFinite(n) || n<=0)return '0.00';if(n>=1000)return n.toFixed(0);if(n>=100)return n.toFixed(1);return n.toFixed(2);}
  class BasicNode extends root.LiteGraph.LGraphNode{
    constructor(){
      super();this.size=[230,110];this.properties={basicNodeVersion:3,role:'equipment',initialContents:[],flow:model.empty()};this.applyTemplate('basic');this._state='IDLE';this._stateName='idle';this._until=0;root.enableFlipIO?.(this);
    }
    applyTemplate(kind){
      const preset=templates[kind] || templates.basic;
      if(App.FlowRuntime.isActive(this))throw new Error('Reset before replacing an active Flow.');
      while(this.inputs?.length)this.removeInput(this.inputs.length-1);while(this.outputs?.length)this.removeOutput(this.outputs.length-1);
      for(let i=0;i<preset[1];i++)this.addInput('inPort'+(i+1),'entity');for(let i=0;i<preset[2];i++)this.addOutput('outPort'+(i+1),'entity');ensurePorts(this);
      this.title=preset[0];this.properties.role=kind==='source' || kind==='sink' ? kind : 'equipment';this.properties.flow=model.template(this,kind);
      if(kind==='sink')this._recv=[];else delete this._recv;this._sent=0;
      if(kind==='source')this.properties.source={entries:[],intervalSec:0,repeat:true};else delete this.properties.source;
      delete this._flowRuntime;return this;
    }
    configure(data){this._isConfiguring=true;this.inputs=[];this.outputs=[];try{return super.configure({...data,pos:data.pos ? Array.from(Object.values(data.pos)) : [0,0],size:data.size ? Array.from(Object.values(data.size)) : [230,110]});}finally{this._isConfiguring=false;}}
    onConfigure(){ensurePorts(this);if(this.properties.role==='source' && !this.properties.flow?.nodes?.some(node=>node.kind==='sourceSequence'))this.properties.flow=model.template(this,'source');else if(this.properties.role==='sink' && !this.properties.flow?.nodes?.some(node=>node.kind==='entitySink'))this.properties.flow=model.template(this,'sink');else model.addRecoveryCycle(this.properties.flow);delete this._flowRuntime;this._state='IDLE';this._stateName='idle';this._until=0;if(this.properties.role==='sink')this._recv=[];else delete this._recv;this._sent=0;}
    onSerialize(data){data.properties=model.clone(this.properties);data.properties.basicNodeVersion=3;if(this.view3d)data.view3d=model.clone(this.view3d);}
    onAdded(){if(this.properties.role==='source' && !this.properties.source.entries.length){const type=App.entityModelForGraph?.(this.graph)?.list()[0];if(type)this.properties.source.entries.push({typeId:type.typeId,count:1});}}
    removeInput(slot){if(App.FlowRuntime.isActive(this) && !this._isConfiguring)throw new Error('Reset before removing a port in an active Flow.');return super.removeInput(slot);}
    removeOutput(slot){if(App.FlowRuntime.isActive(this) && !this._isConfiguring)throw new Error('Reset before removing a port in an active Flow.');return super.removeOutput(slot);}
    hasEntityContents(){return true;}
    getCurrentContents(){const store=App.runtimeInstancesForGraph(this.graph);return {summary:store.summaryAt(this.id),instances:store.treesAt(this.id)};}
    canAcceptEntityInput(slot,entity){return App.FlowRuntime.canAccept(this,slot,entity);}
    acknowledgeEntityOutput(entity,targetId,slot){App.FlowRuntime.acknowledge(this,entity,targetId,slot);}
    setOutputData(slot,entity){const previous=this.outputs?.[slot]?._data;super.setOutputData(slot,entity);if(this.graph && previous!==entity){this.graph.__outputDirty=true;this.graph.__dirtyNodeIds ||= new Set();for(const id of this.outputs?.[slot]?.links || []){const link=this.graph.links[id];if(link)this.graph.__dirtyNodeIds.add(link.target_id);}}}
    onExecute(){App.FlowRuntime.execute(this);}
    getEventUntil(){return App.FlowRuntime.eventUntil(this);}
    getInspectorSchema(){return {fields:[]};}
    onPropertyChanged(){if(this._isConfiguring)return;model.pause();ensurePorts(this);if(this.graph)App.FlowRuntime.retime(this);}
    _sensorChartLayout(count,options={}){
      const fontScale=Math.max(1,Number(options.fontScale) || 1),width=Math.max(300,Number(options.width) || Number(this.size?.[0]) || 0),inner=width-20,columnWidth=150*fontScale,columns=Math.max(1,Math.floor(inner/columnWidth)),rows=Math.max(1,Math.ceil(count/columns)),legendRowHeight=34*fontScale,legendHeight=rows*legendRowHeight,top=Number.isFinite(Number(options.top)) ? Number(options.top) : 28,gap=8*fontScale,chartTop=top+legendHeight+6*fontScale;
      const availableHeight=Number(options.height),chartHeight=Number.isFinite(availableHeight) ? Math.max(70*fontScale,(availableHeight-chartTop-gap-12*fontScale)/2) : 70*fontScale;
      return {width,columns,rows,legendRowHeight,legendHeight,chartHeight,top,chartTop,gap,fontScale,minHeight:chartTop+chartHeight*2+gap+12*fontScale};
    }
    _ensureSensorChartSize(count, top){
      const layout=this._sensorChartLayout(count,{top}),width=Math.max(layout.width,Number(this.size?.[0]) || 0),height=Math.max(layout.minHeight,Number(this.size?.[1]) || 0);
      if(width===this.size[0] && height===this.size[1])return false;this.size[0]=width;this.size[1]=height;this.setDirtyCanvas?.(true,true);return true;
    }
    _drawSensorLegend(ctx,series,layout){
      const scale=layout.fontScale || 1,gap=6*scale,cellWidth=(layout.width-20-gap*(layout.columns-1))/layout.columns;
      ctx.save();
      try{
        series.forEach((entry,index)=>{
          const row=Math.floor(index/layout.columns),column=index%layout.columns,x=10+column*(cellWidth+gap),y=layout.top+row*layout.legendRowHeight,color=sensorColors[index%sensorColors.length],summary=entry.summary,cardHeight=28*scale;
          ctx.fillStyle=sensorPalette.metricFill;ctx.strokeStyle=sensorPalette.metricStroke;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(x,y,cellWidth,cardHeight,6*scale);ctx.fill();ctx.stroke();
          ctx.fillStyle=color;ctx.fillRect(x+6*scale,y+6*scale,7*scale,16*scale);ctx.fillStyle=sensorPalette.metricValue;ctx.font=`bold ${10*scale}px sans-serif`;ctx.fillText(entry.item.id,x+18*scale,y+11*scale);
          ctx.fillStyle=sensorPalette.metricLabel;ctx.font=`${9*scale}px sans-serif`;ctx.fillText(`${t('Count')} ${summary.count}  ${t('Last CT')} ${(summary.lastCycleMs/1000).toFixed(1)}s  ${formatTph(summary.throughputPerHour)}/h`,x+18*scale,y+23*scale);
        });
      }finally{ctx.restore();}
    }
    _drawSensorSeriesChart(ctx,config){
      const {x,y,width,height,label,maxValue,minTime,timeSpan,series,value,format}=config,scale=Math.max(1,Number(config.fontScale) || 1),plotTop=18*scale,plotBottom=6*scale,plotHeight=Math.max(18,height-plotTop-plotBottom),divisions=3;
      ctx.save();ctx.translate(x,y);ctx.fillStyle=sensorPalette.chartFill;ctx.strokeStyle=sensorPalette.chartStroke;ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(0,0,width,height,7*scale);ctx.fill();ctx.stroke();ctx.fillStyle=sensorPalette.metricValue;ctx.font=`bold ${10*scale}px sans-serif`;ctx.fillText(label,8*scale,12*scale);
      for(let i=0;i<=divisions;i++){const yy=plotTop+(i/divisions)*plotHeight;ctx.strokeStyle=sensorPalette.chartGrid;ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(width,yy);ctx.stroke();ctx.fillStyle=sensorPalette.chartAxis;ctx.font=`${9*scale}px sans-serif`;ctx.fillText(format(maxValue*(1-i/divisions)),width+5*scale,Math.max(10*scale,yy+3*scale));}
      let points=0;series.forEach((entry,index)=>{const samples=entry.summary.history || [];if(!samples.length)return;ctx.strokeStyle=sensorColors[index%sensorColors.length];ctx.lineWidth=2;ctx.beginPath();samples.forEach((sample,sampleIndex)=>{const xx=((Number(sample.time) || 0)-minTime)/timeSpan*width,raw=Math.max(0,Number(value(sample)) || 0),yy=plotTop+plotHeight-(raw/maxValue)*Math.max(8,plotHeight-6)-3;if(sampleIndex===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy);points++;});ctx.stroke();if(samples.length===1){const sample=samples[0],xx=((Number(sample.time) || 0)-minTime)/timeSpan*width,raw=Math.max(0,Number(value(sample)) || 0),yy=plotTop+plotHeight-(raw/maxValue)*Math.max(8,plotHeight-6)-3;ctx.fillStyle=sensorColors[index%sensorColors.length];ctx.beginPath();ctx.arc(xx,yy,2.5,0,Math.PI*2);ctx.fill();}});
      if(!points){ctx.fillStyle=sensorPalette.chartEmpty;ctx.font=`${10*scale}px sans-serif`;ctx.fillText(App.i18n?.t('No samples yet') || 'No samples yet',8*scale,plotTop+16*scale);}ctx.restore();
    }
    _drawSensorCharts(ctx,series,options={}){
      const layout=this._sensorChartLayout(series.length,options);this._drawSensorLegend(ctx,series,layout);
      const samples=series.flatMap(entry=>entry.summary.history || []),times=samples.map(sample=>Number(sample.time) || 0),minTime=times.length ? Math.min(...times) : 0,maxTime=times.length ? Math.max(...times) : 1,timeSpan=Math.max(1,maxTime-minTime),axisWidth=38*layout.fontScale,chartWidth=Math.max(80,layout.width-20-axisWidth),cycles=samples.map(sample=>Number(sample.cycleMs) || 0),tph=samples.map(sample=>Number(sample.throughputPerHour) || 0),common={minTime,timeSpan,series,fontScale:layout.fontScale};
      this._drawSensorSeriesChart(ctx,{...common,x:10,y:layout.chartTop,width:chartWidth,height:layout.chartHeight,label:t('Cycle time'),maxValue:Math.max(1,...cycles),value:sample=>sample.cycleMs,format:value=>`${(value/1000).toFixed(1)}s`});
      this._drawSensorSeriesChart(ctx,{...common,x:10,y:layout.chartTop+layout.chartHeight+layout.gap,width:chartWidth,height:layout.chartHeight,label:t('Items per hour'),maxValue:Math.max(1,...tph),value:sample=>sample.throughputPerHour,format:formatTph});
      if(options.interactive){
        this.__sensorChartRect={x:10,y:layout.chartTop,width:layout.width-20,height:layout.chartHeight*2+layout.gap};
        ctx.save();ctx.fillStyle=sensorPalette.chartAxis;ctx.font='9px sans-serif';ctx.textAlign='right';ctx.fillText(App.i18n?.t('Click to enlarge  ⛶') || 'Click to enlarge  ⛶',layout.width-14,layout.chartTop+12);ctx.restore();
      }
      return layout;
    }
    getSensorChartSeries(time=Number(root.simNow?.()) || 0){
      return (this.properties.flow?.nodes || []).filter(item=>item.kind==='sensor').map(item=>({item,summary:App.FlowRuntime.getSensorSummary(this,item.id,time)}));
    }
    drawSensorChart(ctx,options={}){
      const series=this.getSensorChartSeries(options.time);if(!series.length)return null;return {series,layout:this._drawSensorCharts(ctx,series,options)};
    }
    onMouseDown(event,position){
      if((event?.button ?? 0)!==0 || !Array.isArray(position) || !this.__sensorChartRect)return false;
      const rect=this.__sensorChartRect,x=Number(position[0]),y=Number(position[1]);if(x<rect.x || y<rect.y || x>rect.x+rect.width || y>rect.y+rect.height)return false;
      if(typeof App.openSensorChart==='function'){event?.preventDefault?.();event?.stopPropagation?.();App.openSensorChart(this);return true;}return false;
    }
    onDrawTitleText(ctx, height, size, scale){
      // LiteGraph omits titles below 50% zoom. Keep them legible on the
      // larger model while there is still enough room for a short name.
      if(scale >= .5 || scale < .32 || !this.title) return;
      const width = size[0] - height - 5;
      if(width < 20) return;
      ctx.save();
      ctx.font = '650 22px ' + graphFont;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#202123';
      const title = root._trimOverlayText?.(ctx,this.title,width) || this.title;
      ctx.fillText(title,height,-height/2,width);
      ctx.restore();
    }
    onDrawForeground(ctx, canvas){
      this.__sensorChartRect = null;
      this.__factInspectorDetailActionRect = null;
      this.__factInspectorDetailCardRect = null;
      if(this.flags.collapsed || this.properties.overlayCompactDisabled) return;
      const scale = canvas?.ds?.scale || 1;
      const width = this.size[0] - 24;
      const portBottom = root._measureOverlayPortBottom?.(this) || 22;
      const top = Math.max(34, portBottom + 9);
      if(top > this.size[1] - 6) return;
      const state = this._flowRuntime?.error ? 'ERROR' : this._state || 'IDLE';
      const palette = root._getNodeStatePalette(state);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.ink;
      ctx.font = '650 14px ' + graphFont;
      const status = stateSymbols[state] || '•';
      ctx.fillText(scale < .45 ? status : App.equipmentStateLabel(state),12,top,width);
      const showAction = scale >= .6 && (this.is_selected || this.mouseOver) && this.size[1] - top >= 54;
      if(scale >= .72 || showAction){
        const steps = this.properties.flow.nodes;
        const sensorItems = steps.filter(item=>item.kind === 'sensor');
        if(scale >= .72){
          const time = Number(root.simNow?.()) || 0;
          if(sensorItems.length) this._drawSensorNode(ctx, sensorItems, time, top + 14);
          else if(top + 18 < this.size[1] - 4) this._drawNodeMetrics(ctx, steps, state, time, top, width);
        }
        if(showAction && !sensorItems.length) this._drawDetailsAction(ctx, width);
      }
      ctx.restore();
    }
    _drawSensorNode(ctx, items, time, top){
      const series = items.map(item=>({item, summary:App.FlowRuntime.getSensorSummary(this,item.id,time)}));
      if(this._ensureSensorChartSize(series.length, top)) return;
      this._drawSensorCharts(ctx,series,{interactive:true,top});
      if(this.is_selected || this.mouseOver){
        ctx.save();
        this._drawDetailsAction(ctx,this.size[0] - 24,top - 14);
        ctx.restore();
      }
    }
    _drawDetailsAction(ctx, width, y = this.size[1] - 14){
      const text = t('Details');
      ctx.font = '650 11px ' + graphFont;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      const actionWidth = Math.min(width, ctx.measureText(text).width + 10);
      ctx.fillStyle = '#175788';
      ctx.fillText(text,12 + width,y,actionWidth);
      this.__factInspectorDetailActionRect = {x:this.pos[0] + 12 + width - actionWidth,y:this.pos[1] + y - 9,w:actionWidth,h:18};
    }
    _drawNodeMetrics(ctx, steps, state, time, top, width){
      ctx.font = '12px ' + graphFont;
      ctx.fillStyle = '#424b59';
      const settings = [];
      const role = this.properties.role;
      if(role === 'sink') settings.push(t('Completed') + ' ' + (this._recv?.length || 0));
      else if(role === 'source') settings.push(t('Generated') + ' ' + (this._sent || 0));
      else{
        for(const [kind, label] of [['process','Process'],['recovery','Recovery']]){
          const timers = steps.filter(step=>step.kind === kind);
          if(timers.length === 1) settings.push(t(label) + ' ' + timers[0].config.seconds + ' s');
          else if(timers.length > 1) settings.push(t(label) + ' ×' + timers.length);
        }
      }
      const remaining = (this._until - time) / 1000;
      if(state === 'ERROR') ctx.fillText(t('Check details'),12,top + 18,width);
      else if(remaining > 0 && (state === 'PROCESS' || state === 'RECOVERY')){
        ctx.fillText(t('Remaining') + ' ' + remaining.toFixed(1) + ' s',12,top + 18,width);
        if(top + 35 < this.size[1] - 26) ctx.fillText(settings.join('   ·   '),12,top + 35,width);
      }else if(state === 'WAIT' && role === 'equipment'){
        const count = App.runtimeInstancesForGraph(this.graph).rootCountAt(this.id);
        ctx.fillText(t('Items at equipment') + ' ' + count,12,top + 18,width);
        if(top + 35 < this.size[1] - 26) ctx.fillText(settings.join('   ·   '),12,top + 35,width);
      }else ctx.fillText(settings.join('   ·   '),12,top + 18,width);
    }
  }
  function assertFormat(data){
    if(data?.__factSimFormat!==2 || !Array.isArray(data.nodes))throw new Error('Unsupported file format. Open a Flow v2 file. The current graph has not been changed.');
    // Validate storage structure before the live graph is cleared. Incomplete
    // (but editable) process logic is still allowed until the start check.
    const record=value=>value && typeof value==='object' && !Array.isArray(value);
    const records=value=>Array.isArray(value) && value.every(record);
    const invalid=()=>{ throw new Error('Invalid equipment or connection data. Check the saved model and try again.'); };
    const nodes=new Map();
    if(!records(data.groups ?? [])) invalid();
    for(const node of data.nodes){
      if(!record(node) || node.id==null || nodes.has(String(node.id)) || !node.type) invalid();
      nodes.set(String(node.id),node);
      if(node.type!=='factory/basic') continue;
      const flow=node.properties?.flow;
      if(node.properties?.basicNodeVersion!==3 || flow?.version!==2)throw new Error('Unsupported node format. All equipment must use Flow v2.');
      if(!records(node.inputs ?? []) || !records(node.outputs ?? []) || !records(flow.nodes) || !records(flow.links)) invalid();
      for(const step of flow.nodes){
        if(!step.kind || !step.id || !record(step.config) || !records(step.inputs) || !records(step.outputs)) invalid();
      }
      if(flow.links.some(link=>link.from==null || link.to==null || link.input==null || link.output==null)) invalid();
    }
    if(data.links!=null){
      if(typeof data.links!=='object') invalid();
      const linkIds=new Set();
      const validSlot=(node,side,slot)=>node && Number.isInteger(slot) && slot>=0 &&
        (node[side]==null || slot<node[side].length);
      for(const [key,link] of Object.entries(data.links)){
        if(!Array.isArray(link) && !record(link)) invalid();
        const [id,from,outSlot,to,inSlot]=Array.isArray(link) ? link :
          [link.id ?? key,link.origin_id,link.origin_slot,link.target_id,link.target_slot];
        if(id==null || linkIds.has(String(id)) || !validSlot(nodes.get(String(from)),'outputs',outSlot) ||
           !validSlot(nodes.get(String(to)),'inputs',inSlot)) invalid();
        linkIds.add(String(id));
      }
    }
    return data;
  }
  App.ensureBasicNodePortIds=ensurePorts;App.syncBasicNodePortsFromFlow=syncPortsFromFlow;App.syncBasicNodePortsForGraph=syncGraphPorts;App.applyBasicTemplate=(node,kind)=>node.applyTemplate(kind);App.basicNodeBehavior=node=>node?.properties?.role || 'equipment';
  App.assertFlowFileFormat=assertFormat;
  App.prepareSerializedGraphForSave=data=>{
    const saved=model.clone(data);
    // Use the same port metadata on the first save as after a Flow v2 reload.
    for(const node of saved.nodes || []){
      if(node.type!=='factory/basic')continue;
      for(const port of [...(node.inputs || []),...(node.outputs || [])])port.flowManaged ??= true;
    }
    return {data:{...saved,__factSimFormat:2}};
  };
  root.BasicNode=BasicNode;
  const remove=root.LGraph.prototype.remove;root.LGraph.prototype.remove=function(node){if(App.FlowRuntime.isActive(node))throw new Error('Reset before deleting equipment with an active Flow.');return remove.call(this,node);};
})(typeof window==='undefined' ? globalThis : window);
