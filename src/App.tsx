import { ObsReceiver } from './obs/obsReceiver';
import { StudioApp } from './ui/StudioApp';

export function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '');
  if (pathname === '/obs' || pathname === '/popout') {
    return <ObsReceiver />;
  }
  return <StudioApp />;
}
