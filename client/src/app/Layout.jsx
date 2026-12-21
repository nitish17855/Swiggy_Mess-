import { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { SlidersHorizontal } from 'lucide-react';
import { useDemo } from './DemoContext.jsx';
import { DemoDrawer } from '../features/demo/DemoDrawer.jsx';

export function Layout() {
  const { snapshot, error, setDemoDrawerOpen, recordingMode, setRecordingMode, announcement, refreshAll } = useDemo();
  const {pathname, search} = useLocation();
  const operator = pathname === '/operator';
  const tab = new URLSearchParams(search).get('tab') || 'pairing';
  useEffect(() => { window.scrollTo(0, 0); }, [pathname, tab, snapshot?.generation]);
  return <>
    <header><div className="wrap mast">
      <Link className="brand" aria-label="Mess+ Student" to={snapshot?.hasFeaturedReservation ? '/student/order' : '/student'}>
        <svg width="36" height="34" viewBox="0 0 36 34" aria-hidden="true">
          <path d="M1 14h34q-1 13-14 15h-6Q3 27 1 14M12 31h12v2H12" fill="currentColor"/>
          <path d="M8 10q0-4 5-4 3-7 9-2 5-1 6 6Z" fill="#ff641e"/>
        </svg>Mess<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2 8h12" stroke="#ff641e" strokeWidth="4" strokeLinecap="round"/></svg>
      </Link>
      <nav aria-label="Views">
        <Link to="/operator" aria-current={operator?'page':undefined}>Plan dinner</Link>
        <Link to={snapshot?.hasFeaturedReservation?'/student/order':'/student'} aria-current={pathname.startsWith('/student')?'page':undefined}>Student</Link>
      </nav>
      {['/kitchen','/pickup'].includes(pathname) && <b className="role">{pathname==='/kitchen'?'Kitchen':'Pickup'}</b>}
      <span className="demo-label">Simulated checkout</span>
      {recordingMode ? <button onClick={()=>setRecordingMode(false)}>Exit recording</button> :
        <button className="tools" onClick={()=>setDemoDrawerOpen(true)}><SlidersHorizontal size={17}/>Demo tools</button>}
    </div></header>
    <main className="wrap">
      {error && <div role="alert">{error} <button onClick={()=>refreshAll({force:true})}>Retry</button></div>}
      {snapshot ? <Outlet key={snapshot.generation}/> : !error && <p role="status">Loading dinner…</p>}
    </main>
    <DemoDrawer/>
    <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
  </>;
}