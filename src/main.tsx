import { useCallback, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import { Splash } from './Brand'
import { Guest } from './Guest'
import { applyDispatch, expireOffers, type DispatchAction, type Inventory, type StayRequest } from './features/dispatch/model'
import { Operations, baseRooms, properties } from './Operations'
import { useStored } from './ui'
import './style.css'

type Role='guest'|'property'|'admin'
const preview=import.meta.env.VITE_ENABLE_PREVIEWS!=='false'
function readRoute(){
  const [section,page,reference]=location.hash.slice(1).split('/')
  const role:Role=preview&&(section==='property'||section==='admin')?section:'guest'
  return {role,reference:section===role?reference:undefined,page:section===role&&page?page:role==='guest'?'home':'overview'}
}
function shouldShowSplash() {
  try {
    return sessionStorage.getItem('ntlo-intro-seen') !== 'yes'
  } catch {
    return true
  }
}
function App(){
  const [{role,page,reference},setRoute]=useState(readRoute)
  const [dark,setDark]=useStored('ntlo-dark',true)
  const [showSplash,setShowSplash]=useState(shouldShowSplash)
  const [requests,setRequests]=useStored<StayRequest[]>('ntlo-dispatch',[])
  const [propertyList,setProperties]=useStored('ntlo-properties',properties)
  const [rooms,setRooms]=useStored('ntlo-rooms',baseRooms)
  const [blocks,setBlocks]=useStored<Record<string,boolean>>('ntlo-blocks',{})
  const inventory=useMemo<Inventory>(()=>{
    const blockedDates:Inventory['blockedDates']={}
    const propertyByRoom=new Map(rooms.map(room=>[room.id,room.property]))
    for(const [key,blocked] of Object.entries(blocks)){
      const [room,date]=key.split(':')
      const property=propertyByRoom.get(room)
      if(blocked&&property&&date)(blockedDates[property]??=[]).push(date)
    }
    return {verified:propertyList.filter(item=>item.status==='Verified').map(item=>item.name),blockedDates}
  },[propertyList,rooms,blocks])
  const dispatch=useCallback((action:DispatchAction)=>{
    const at=Date.now()
    setRequests(items=>applyDispatch(items,action,at,inventory))
  },[inventory,setRequests])
  useEffect(()=>{
    const deadlines=requests.flatMap(item=>item.deadline===undefined?[]:[item.deadline])
    if(!deadlines.length)return
    const timer=window.setTimeout(()=>setRequests(items=>expireOffers(items,Date.now(),inventory)),Math.max(0,Math.min(...deadlines)-Date.now()))
    return ()=>window.clearTimeout(timer)
  },[requests,inventory,setRequests])
  const dismissSplash=useCallback(()=>{
    try { sessionStorage.setItem('ntlo-intro-seen','yes') } catch { /* Storage can be disabled. */ }
    setShowSplash(false)
  },[])
  useEffect(()=>{
    document.documentElement.dataset.theme=dark?'dark':'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#111311':'#f5f2eb')
  },[dark])
  useEffect(()=>{
    if(!showSplash)return
    const timer=window.setTimeout(dismissSplash,1800)
    return ()=>window.clearTimeout(timer)
  },[showSplash,dismissSplash])
  useEffect(()=>{const update=()=>{setRoute(readRoute());window.scrollTo(0,0)};window.addEventListener('hashchange',update);return ()=>window.removeEventListener('hashchange',update)},[])
  const go=useCallback((next:string)=>{location.hash=role+'/'+next},[role])
  const toggle=()=>setDark(value=>!value)
  if(showSplash)return <Splash onContinue={dismissSplash}/>
  return <>{preview&&<div className="preview-strip"><span>Ntlo prototype</span><label>Preview as <select value={role} onChange={e=>{const next=e.target.value;location.hash=next+'/'+(next==='guest'?(requests[0]?(requests[0].status==='Confirmed'?'trip/':'request/')+requests[0].ref:'home'):'overview')}}><option value="guest">Guest</option><option value="property">Property</option><option value="admin">Admin</option></select></label></div>}{role==='guest'?<Guest requests={requests} dispatch={dispatch} reference={reference} page={page} go={go} dark={dark} toggle={toggle}/>:<Operations requestsInFlight={requests} dispatch={dispatch} reference={reference} propertyList={propertyList} setProperties={setProperties} rooms={rooms} setRooms={setRooms} blocks={blocks} setBlocks={setBlocks} key={role} role={role} page={page} go={go} dark={dark} toggle={toggle} switchRole={()=>{location.hash='guest/home'}}/>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)
