// 선으로 그린 아이콘 (24×24, 선 색은 글자색을 따른다)
const MOON = 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z';
const WIND = 'M3 8h10a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h7a2.5 2.5 0 1 1-2.5 2.5';
const FLAME = 'M12 21c4 0 6.5-2.8 6.5-6.3 0-3.2-2-5-3.2-7.2-.5 1.6-1.4 2.4-2.3 2.8C13.2 7.5 12 5 9.5 3c.3 3-2 4.8-3.3 7-.7 1.3-.7 3-.7 4.7C5.5 18.2 8 21 12 21z';
const P = {
  today: MOON, moon: MOON,
  compass: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z',
  path: 'M4 19h5v-5h5V9h6',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
  prev: 'M18 6l-8 6 8 6zM7 6v12', next: 'M6 6l8 6-8 6zM17 6v12',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  x: 'M6 6l12 12M18 6L6 18', chevR: 'M9 5l7 7-7 7', chevL: 'M15 5l-7 7 7 7', chevD: 'M5 9l7 7 7-7', chevU: 'M5 15l7-7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM20 20l-4-4',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 1 0 0-4a2 2 0 0 0 0 4zM9 19a2 2 0 1 0 0-4a2 2 0 0 0 0 4z',
  timer: 'M12 21a8 8 0 1 0 0-16a8 8 0 0 0 0 16zM12 9v4l2.5 2M9.5 2.5h5',
  breath: WIND, wind: WIND,
  wave: 'M2 9c2.5 0 2.5-3 5-3s2.5 3 5 3 2.5-3 5-3 2.5 3 5 3M2 16c2.5 0 2.5-3 5-3s2.5 3 5 3 2.5-3 5-3 2.5 3 5 3',
  scene: 'M2.5 18.5l6-8 4 5 2.6-3.2 6.4 6.2zM16.6 8a1.9 1.9 0 1 0 0-3.8a1.9 1.9 0 0 0 0 3.8z',
  gem: 'M6 4h12l3.5 5L12 20 2.5 9 6 4zM2.5 9h19M9 4l3 5 3-5M12 9v11',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  sun: 'M12 16a4 4 0 1 0 0-8a4 4 0 0 0 0 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
  clock: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 7v5l3 2',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  share: 'M12 15V4M8 8l4-4 4 4M5 12v7h14v-7', download: 'M12 4v11M8 11l4 4 4-4M5 19h14', upload: 'M12 15V4M8 8l4-4 4 4M5 19h14',
  volume: 'M4 10v4h3l5 4V6L7 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  subtitle: 'M4 6h16v12H4zM7 14h4M13 14h4M7 10.5h2M11 10.5h6',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  calendar: 'M5 6h14v14H5zM5 10h14M9 3v5M15 3v5',
  list: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01',
  flame: FLAME, streak: FLAME,
  leaf: 'M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19c3-5 6-8 10-10',
  rain: 'M7 15a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 8.5a3.3 3.3 0 0 1-.5 6.5zM9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5',
  storm: 'M7 14a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 7.5a3.3 3.3 0 0 1-.5 6.5M12.5 12l-2.5 4.5h3.5L11 21',
  drop: 'M12 3.5c3.5 4.2 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2-5.8 5.5-10z',
  train: 'M7 4h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2zM5 11h14M9 15h.01M15 15h.01M8 18l-2 3M16 18l2 3',
  fan: 'M12 13.5a1.5 1.5 0 1 0 0-3a1.5 1.5 0 0 0 0 3zM12 10.5C12 6 9 4 7 6s1 4.5 5 4.5zM13.5 12c4.5 0 6.5-3 4.5-5s-4.5 1-4.5 5zM12 13.5c0 4.5 3 6.5 5 4.5s-1-4.5-5-4.5zM10.5 12c-4.5 0-6.5 3-4.5 5s4.5-1 4.5-5z',
  cat: 'M5 4l3.5 3.5h7L19 4v9a7 7 0 0 1-14 0zM9.5 12h.01M14.5 12h.01M11 15.5l1 1 1-1',
  noise: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4',
  bowl: 'M4 11h16a8 8 0 0 1-16 0zM9 20.5h6M14 3.5l5 5',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0a2.5 2.5 0 0 1 5 0z',
  info: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  target: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8a4 4 0 0 0 0 8z',
  medal: 'M12 15a5 5 0 1 0 0-10a5 5 0 0 0 0 10zM9 14l-1.5 7L12 18.5l4.5 2.5L15 14',
  chart: 'M5 20V10M12 20V4M19 20v-7',
  stop: 'M7 7h10v10H7z',
};
const FILLED = { play: 'M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z', pause: 'M7 5h3.4v14H7zM13.6 5H17v14h-3.4z', heartFill: P.heart };

export function Icon({ name, size = 22, sw = 1.7 }) {
  if (FILLED[name]) return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path d={FILLED[name]} fill="currentColor" /></svg>;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width={sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={P[name] || P.info} />
    </svg>
  );
}
