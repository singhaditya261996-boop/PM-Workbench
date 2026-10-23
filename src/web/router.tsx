import { useEffect, useState } from 'react';

export interface Route {
  path: string;
  segments: string[];
}

function currentRoute(): Route {
  const raw = window.location.hash.replace(/^#/u, '');
  const path = raw === '' ? '/' : raw;
  return { path, segments: path.split('/').filter(Boolean) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(currentRoute);
  useEffect(() => {
    const onChange = (): void => setRoute(currentRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(to: string): void {
  const target = to.startsWith('#') ? to : `#${to}`;
  if (window.location.hash === target) return;
  window.location.hash = target;
}

export function Link(props: {
  to: string;
  children: React.ReactNode;
  className?: string;
  current?: boolean;
  title?: string;
}): React.ReactElement {
  return (
    <a
      href={props.to.startsWith('#') ? props.to : `#${props.to}`}
      className={props.className}
      {...(props.current ? { 'aria-current': 'page' as const } : {})}
      {...(props.title ? { title: props.title } : {})}
    >
      {props.children}
    </a>
  );
}
