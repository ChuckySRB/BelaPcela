import { useEffect, useRef, useState } from 'react';

let registration: Promise<ServiceWorkerRegistration> | undefined;
export function OfflineStatus() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const applying = useRef(false);
  const reloading = useRef(false);
  const reloadOnce = () => { if (!reloading.current) { reloading.current = true; window.location.reload(); } };
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let disposed = false; let registered: ServiceWorkerRegistration | undefined;
    const installed = () => {
      if (disposed || !registered) return;
      if (registered.waiting) setWaiting(registered.waiting);

    };
    const found = () => { registered?.installing?.addEventListener('statechange', installed); };
    const controlled = () => { if (applying.current) reloadOnce(); };
    registration ??= navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' });
    void registration.then(value => { if (disposed) return; registered = value; value.addEventListener('updatefound', found); found(); installed(); }).catch(() => { registration = undefined; });
    navigator.serviceWorker.addEventListener('controllerchange', controlled);
    return () => { disposed = true; registered?.removeEventListener('updatefound', found); navigator.serviceWorker.removeEventListener('controllerchange', controlled); };
  }, []);
  if (!waiting) return null;
  return <div className="offline-status"><span>Доступна је нова верзија. Прво сачувајте отворен унос.</span><button className="text-button" onClick={() => {
    applying.current = true;
    const activated = () => { if (waiting.state === 'activated') { waiting.removeEventListener('statechange', activated); reloadOnce(); } };
    waiting.addEventListener('statechange', activated); waiting.postMessage('SKIP_WAITING'); activated();
  }}>Ажурирај и поново отвори</button></div>;
}
