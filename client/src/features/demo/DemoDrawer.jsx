import {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {useDemo} from '../../app/DemoContext.jsx';
import {Sheet} from '../../components/Sheet.jsx';
import {formatISTTime} from '../../lib/clock.js';
import {sourceName} from '../../lib/source.js';

const titles={'one-more':'Rehearse success · 14 others','missed-min':'Rehearse missed minimum · 13 others','plan-dinner':'Empty draft'};
export function DemoDrawer() {
  const {snapshot,foodStatus,demoDrawerOpen,setDemoDrawerOpen,setRecordingMode,runDemoAction,switchScene,sseMode}=useDemo();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const navigate=useNavigate();
  if(!snapshot) return null;
  const {batch}=snapshot;
  function close(){setDemoDrawerOpen(false);setError('');}
  function go(path){close();navigate('/'+path);}
  async function run(action,scene=false) {
    setBusy(true);
    setError('');
    const res=await (scene?switchScene(action):runDemoAction(action));
    setBusy(false);
    if(!res.ok) return setError(res.error.message);
    if(scene) go(['plan-dinner','discovery-unavailable'].includes(action)?'operator':action==='ready-to-collect'?'student/order':'student');
    else if(action!=='failNextPayment') close();
  }
  return <Sheet drawer open={demoDrawerOpen} onClose={close} title="Demo tools">
    <div className="role-grid">{['Student','Operator','Kitchen','Pickup'].map(name=>
      <button disabled={busy} key={name} onClick={()=>go(name==='Student' && snapshot.hasFeaturedReservation?'student/order':name.toLowerCase())}>{name}</button>)}</div>
    <div><b>Paused · {formatISTTime(snapshot.clockIso)}</b><p>{sourceName(foodStatus)} · {sseMode.toUpperCase()}</p></div>
    {error && <p role="alert">{error}</p>}
    <div className="actions">
      {batch?.state==='OPEN' && <button className="primary" disabled={busy} onClick={()=>run('closeWindow')}>Jump to 6:30 PM</button>}
      {batch?.refundPendingCount>0 && <button className="primary" disabled={busy} onClick={()=>run('finishRefunds')}>Finish simulated refunds</button>}
      {snapshot.canSeed14 && <button disabled={busy} onClick={()=>run('seed14')}>Simulate 14 other residents joining</button>}
      {batch?.state==='OPEN' && !snapshot.hasFeaturedReservation && <button disabled={busy || snapshot.failNextPayment} onClick={()=>run('failNextPayment')}>
        {snapshot.failNextPayment?'Payment failure armed':'Fail next payment'}</button>}
    </div>
    <div className="actions">
      <b>Restart a scene</b>
      {snapshot.scenes.slice(0,3).map(s=><button key={s.id} disabled={busy} onClick={()=>run(s.id,true)}>{titles[s.id]}</button>)}
      <button disabled={busy} onClick={()=>run(snapshot.scene,true)}>Reset current scene</button>
      <details><summary>Other scenes</summary><div className="actions">
        {snapshot.scenes.slice(3).map(s=><button key={s.id} disabled={busy} onClick={()=>run(s.id,true)}>{s.label}</button>)}
      </div></details>
      <button onClick={()=>{setRecordingMode(true);close();}}>Recording view</button>
    </div>
  </Sheet>;
}