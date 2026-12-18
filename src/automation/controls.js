// SPDX-FileCopyrightText: 2026 chibifire
// SPDX-License-Identifier: MIT
import {Vector2} from 'three'
import {photo} from '../app/photo.js'
import {measurementReport} from '../app/measurement-report.js'
import {controlCatalog,listControls,setControls} from './controls-catalog.js'
import {CommandError} from './errors.js'

// Keep the reframe, draw and restore synchronous. No intermediate frame is
// exposed to the user, and only the model canvas is encoded (no editor UI).
function capture(ctx,args){
  const {width,height,angle,focus,side}=args
  const {stage,view}=ctx,{camera,renderer}=stage
  if(ctx.dom.references?.active)throw new CommandError('Exit the reference board before capturing the character.')
  const saved=view.save(),spin=view.spin,aspect=camera.aspect
  const before=renderer.getSize(new Vector2()),ratio=renderer.getPixelRatio()
  let canvas
  try{
    const angles=angle==='triptych'?['front','threeQuarter','left']:[angle]
    const tile=Math.floor(width/angles.length)
    renderer.setDrawingBufferSize(tile,height,1)
    camera.aspect=tile/height
    camera.updateProjectionMatrix()
    if(angles.length>1){
      canvas=document.createElement('canvas')
      canvas.width=width
      canvas.height=height
    }
    for(const [i,direction] of angles.entries()){
      view.focus(focus,direction==='45'?'front':direction,false,side)
      if(direction==='45'){
        camera.position.sub(stage.orbit.target).applyAxisAngle(camera.up,Math.PI/4).add(stage.orbit.target)
        stage.orbit.update()
      }
      const frame=photo(ctx)
      if(angles.length===1)canvas=frame
      else{
        const x=Math.round(i*width/angles.length)
        const end=Math.round((i+1)*width/angles.length)
        canvas.getContext('2d').drawImage(frame,x,0,end-x,height)
      }
    }
  }finally{
    renderer.setDrawingBufferSize(before.x,before.y,ratio)
    camera.aspect=aspect
    camera.updateProjectionMatrix()
    view.restore(saved)
    if(spin)view.turntable()
  }
  const data=canvas.toDataURL('image/png').split(',')[1]
  if(!data)throw new CommandError('PNG capture failed. Try a smaller size.')
  return {...args,image:{mimeType:'image/png',data}}
}

export function run(ctx,name,args,{signal,progress}){
  signal.throwIfAborted()
  switch(name){
    case 'atelier_list_controls':return listControls(controlCatalog(ctx),args)
    case 'atelier_set_controls':
      progress('Updating character…')
      return setControls(ctx,controlCatalog(ctx),args.changes)
    case 'atelier_measurements':return measurementReport(ctx)
    case 'atelier_capture':
      progress('Rendering viewport…')
      return capture(ctx,args)
    default:throw new CommandError('Unknown control operation.')
  }
}
