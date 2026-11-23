/* D3 7.9.0; data comes only from the archived experiment. No network requests. */
(() => {
  'use strict';
  const D = window.TIMESTRAL_EXPERIMENT;
  if (!window.d3 || !D) return;
  const BLUE='#176b9a', ORANGE='#c55b20';
  let serial=0;
  const fmt=(n,d=1)=>n===null?'not reached':Number(n).toFixed(d);
  const signed=n=>n===null?'unavailable':`${n>=0?'+':''}${n.toFixed(1)} min`;
  const title=p=>p.test==='T1'?'T1 · unchanged schedule':`T2 · ${p.offset===0?'reference':(p.offset>0?'+':'')+p.offset+' min start'}`;
  const clock=(s,m)=>{
    const [h,mm]=s.s0.split(':').map(Number);
    const t=Math.round(h*60+mm+m);
    return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
  };
  const met=(s,t)=>t===null?'not reached':clock(s,t);
  function select(root,label,options,initial){
    const l=root.append('label').text(label), el=l.append('select');
    options.forEach(([value,text])=>el.append('option').attr('value',value).text(text));
    el.property('value',initial);return el;
  }
  const sampleOptions=D.map(s=>[s.id,`#${s.id} · ${s.date} · T1 error ${signed(s.panels[0].err)}`]);
  function legend(root){
    const l=root.append('div').attr('class','tsfm-legend');
    [['EnergyPlus',BLUE,''],['Timestral median',ORANGE,''],['q10–q90 (pointwise)',ORANGE,'band'],['HVAC available','#b2c2cc','band'],['Setpoint / threshold','#57656e','']].forEach(([t,c,k])=>l.append('span').attr('class',k).style('--swatch',c).text(t));
  }
  function chart(root,s,p,opts={}){
    const large=!!opts.large, W=large?Math.max(300,Math.round(root.node().getBoundingClientRect().width)):360,H=large?(W<500?300:360):240;
    const m={top:23,right:15,bottom:38,left:47}, w=W-m.left-m.right,h=H-m.top-m.bottom;
    const ymin=opts.ymin??d3.min([...p.truth,...p.lo,...p.setpoint,s.threshold])-.3;
    const ymax=opts.ymax??d3.max([...p.truth,...p.hi,...p.setpoint,s.threshold])+.3;
    const x=d3.scaleLinear().domain([-60,660]).range([0,w]), y=d3.scaleLinear().domain([ymin,ymax]).nice().range([h,0]);
    const svg=root.append('svg').attr('viewBox',`0 0 ${W} ${H}`).attr('role','img').attr('aria-label',`${s.date}, ${title(p)}: EnergyPlus and Timestral zone temperatures`);
    svg.append('title').text(`${title(p)}. E+ reaches threshold at ${met(s,p.tmetTruth)}; forecast ${met(s,p.tmetForecast)}. Error ${signed(p.err)}.`);
    const g=svg.append('g').attr('transform',`translate(${m.left},${m.top})`);
    g.append('rect').attr('x',x(p.offset)).attr('y',0).attr('width',x(p.x.at(-1))-x(p.offset)).attr('height',h).attr('fill','#edf2f5');
    g.append('g').call(d3.axisLeft(y).ticks(large?6:4).tickSize(-w)).call(g=>g.select('.domain').remove());
    g.append('g').attr('transform',`translate(0,${h})`).call(d3.axisBottom(x).tickValues(large&&W>=500?[-60,60,180,300,420,540,660]:[0,180,360,540]).tickFormat(t=>clock(s,t)));
    g.append('text').attr('x',0).attr('y',-9).text('Zone temperature · °C');
    g.append('text').attr('x',w).attr('y',h+33).attr('text-anchor','end').text('Simulation clock');
    g.append('line').attr('x1',x(p.offset)).attr('x2',x(p.offset)).attr('y1',0).attr('y2',h).attr('stroke','#9cabb4').attr('stroke-dasharray','2 3');
    g.append('line').attr('x1',0).attr('x2',w).attr('y1',y(s.threshold)).attr('y2',y(s.threshold)).attr('stroke','#57656e').attr('stroke-dasharray','4 4');
    const line=key=>d3.line().x((v,i)=>x(p.x[i])).y(v=>y(v))(p[key]);
    g.append('path').attr('d',d3.line().curve(d3.curveStepAfter).x((v,i)=>x(p.x[i])).y(v=>y(v))(p.setpoint)).attr('fill','none').attr('stroke','#7e8c93').attr('stroke-width',1.1);
    g.append('path').attr('d',line('truth')).attr('fill','none').attr('stroke',BLUE).attr('stroke-width',large?2.7:2);
    const marker=(layer,t,color)=>{if(t!==null)layer.append('line').attr('x1',x(t)).attr('x2',x(t)).attr('y1',0).attr('y2',h).attr('stroke',color).attr('stroke-width',1).attr('stroke-dasharray','5 4');};
    marker(g,p.tmetTruth,BLUE);
    const forecast=g.append('g').attr('class','tsfm-forecast');
    forecast.append('path').attr('d',d3.area().x((v,i)=>x(p.x[i])).y0((v,i)=>y(p.lo[i])).y1((v,i)=>y(p.hi[i]))(p.x)).attr('fill',ORANGE).attr('opacity',.16);
    forecast.append('path').attr('d',line('median')).attr('fill','none').attr('stroke',ORANGE).attr('stroke-width',large?2.7:2).attr('stroke-dasharray','6 3');
    marker(forecast,p.tmetForecast,ORANGE);
    if(!opts.reveal) return;
    const id=`tsfm-clip-${++serial}`;
    const clip=svg.append('defs').append('clipPath').attr('id',id).attr('clipPathUnits','userSpaceOnUse').append('rect').attr('x',0).attr('y',-2).attr('height',h+4);
    forecast.attr('clip-path',`url(#${id})`);
    const handle=g.append('g').attr('class','tsfm-drag').attr('aria-hidden','true');
    handle.append('rect').attr('x',-14).attr('y',-9).attr('width',28).attr('height',h+18).attr('fill','transparent');
    handle.append('line').attr('y1',-4).attr('y2',h+4).attr('stroke',ORANGE).attr('stroke-width',2);
    handle.append('circle').attr('cy',h/2).attr('r',13).attr('fill','white').attr('stroke',ORANGE).attr('stroke-width',2);
    handle.append('text').attr('text-anchor','middle').attr('y',h/2+4).style('fill',ORANGE).text('↔');
    const update=value=>{
      const v=Math.max(0,Math.min(100,Number(value))),pos=w*v/100;
      clip.attr('width',pos);handle.attr('transform',`translate(${pos},0)`);
      opts.onReveal(v,clock(s,x.invert(pos)));
    };
    handle.call(d3.drag().container(g.node()).on('drag',event=>update(event.x/w*100)));
    update(opts.value??50);
    return update;
  }
  function initExplorer(node){
    const r=d3.select(node).classed('tsfm',true);
    r.html('');r.append('div').attr('class','tsfm-kicker').text('Interactive 01 / inspect all 30 dates');
    r.append('h3').text('How does the forecast change when we move the start?');
    r.append('p').text('Choose a date to compare the unchanged schedule with all five start-time scenarios. The axes are shared within each date.');
    const controls=r.append('div').attr('class','tsfm-controls');
    const picker=select(controls,'Sample',sampleOptions,0);
    const summary=r.append('div').attr('class','tsfm-summary');legend(r);
    const grid=r.append('div').attr('class','tsfm-grid');
    r.append('p').attr('class','tsfm-note').text('Shading starts when HVAC becomes available. Gray solid line: setpoint; gray dashed line: comfort threshold. Vertical blue/orange dashed lines: setpoint-met times.');
    function render(){
      const s=D.find(s=>s.id===Number(picker.property('value')));grid.html('');
      summary.text(`Sample #${s.id} · ${s.date} · T2 origin outdoor temperature ${s.outdoor.toFixed(1)} °C · comfort threshold ${s.threshold.toFixed(2)} °C`);
      const ymin=d3.min(s.panels.flatMap(p=>[...p.truth,...p.lo,...p.setpoint]))-.3,ymax=d3.max(s.panels.flatMap(p=>[...p.truth,...p.hi,...p.setpoint,s.threshold]))+.3;
      s.panels.forEach(p=>{
        const card=grid.append('div').attr('class','tsfm-panel');card.append('h4').text(title(p));
        card.append('div').attr('class','tsfm-stats').text(`Timing error: ${p.err===null?'censored':signed(p.err)}${p.test==='T2'&&p.offset!==0?' · shift error: '+signed(p.shift):''}`);
        chart(card,s,p,{ymin,ymax});
      });
    }
    picker.on('change',render);render();
  }
  function initReveal(node){
    const r=d3.select(node).classed('tsfm',true);r.html('');
    r.append('div').attr('class','tsfm-kicker').text('Interactive 02 / reveal the forecast');
    r.append('h3').text('Interactive individual forecast explorer');
    r.append('p').text('Drag the orange cursor, or use the slider, to reveal Timestral on top of EnergyPlus. The blue simulation stays visible throughout.');
    const c=r.append('div').attr('class','tsfm-controls');
    const sample=select(c,'Sample',sampleOptions,14);
    const scenario=select(c,'Scenario',D[0].panels.map((p,i)=>[i,title(p)]),5);
    legend(r);const box=r.append('div');
    const row=r.append('div').attr('class','tsfm-slider-row');const lab=row.append('label').text('Forecast reveal');
    const slider=lab.append('input').attr('type','range').attr('min',0).attr('max',100).attr('step',.1).attr('value',50).attr('aria-label','Forecast reveal percentage');
    const readout=r.append('div').attr('class','tsfm-readout').attr('aria-live','off');
    const stats=r.append('div').attr('class','tsfm-timing');
    const note=r.append('p').attr('class','tsfm-note');
    let update,percent=50;
    row.append('button').attr('type','button').text('Hide forecast').on('click',()=>update(0));
    row.append('button').attr('type','button').text('Show all').on('click',()=>update(100));
    slider.on('input',()=>update(slider.property('value')));
    function render(){
      const s=D.find(s=>s.id===Number(sample.property('value'))),p=s.panels[Number(scenario.property('value'))];
      box.html('');stats.html('');
      update=chart(box,s,p,{large:true,reveal:true,value:percent,onReveal:(v,time)=>{percent=v;slider.property('value',v).attr('aria-valuetext',`${Math.round(v)} percent of chart width; visible through ${time}`);readout.text(`${s.date} · ${title(p)} · forecast visible through ${time} (${Math.round(v)}% of chart width)`);}});
      [`E+ reaches comfort: ${met(s,p.tmetTruth)}`,`Timestral: ${met(s,p.tmetForecast)}`,`Timing error: ${p.err===null?'censored':signed(p.err)}`].forEach(t=>stats.append('span').text(t));
      note.text(`Threshold: ${s.threshold.toFixed(2)} °C. HVAC start: ${clock(s,p.offset)}. Dashed vertical lines are setpoint-met times. The q10–q90 band shows uncertainty at each temperature step.`);
    }
    sample.on('change',render);scenario.on('change',render);render();
    let lastWidth=node.getBoundingClientRect().width;
    if(window.ResizeObserver)new ResizeObserver(()=>{const w=node.getBoundingClientRect().width;if(Math.abs(w-lastWidth)>2){lastWidth=w;requestAnimationFrame(render);}}).observe(node);
  }
  function init(){document.querySelectorAll('[data-tsfm="explorer"]').forEach(initExplorer);document.querySelectorAll('[data-tsfm="reveal"]').forEach(initReveal);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
