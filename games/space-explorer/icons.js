// 태양계 3D 탐험대 — 선 아이콘
// 이모지는 기기마다 모양이 달라 화면 인상이 흔들리므로 같은 굵기의 선 아이콘만 쓴다.

const PATHS = {
  tour: '<path d="M12 3c3.6 2.2 5 5.6 5 9.4L14.6 16H9.4L7 12.4C7 8.600 8.400 5.200 12 3z"/><circle cx="12" cy="9.800" r="1.800"/><path d="M7.200 12.800 4.500 15.500l.8 3.500 4-2.600M16.800 12.800l2.700 2.700-.8 3.500-4-2.600M12 18.500V21"/>',
  compare: '<circle cx="8.500" cy="13" r="5.500"/><circle cx="18" cy="16" r="2.500"/><path d="M3 21h18"/>',
  codex: '<path d="M4 5.500A2.500 2.500 0 0 1 6.500 3H20v15H6.500A2.500 2.500 0 0 0 4 20.500z"/><path d="M4 20.500A2.500 2.500 0 0 0 6.500 21H20v-3"/><circle cx="12.500" cy="10" r="3"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18V6L7.500 9.500z"/><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18V6L7.500 9.500z"/><path d="m16 9.500 5 5M21 9.500l-5 5"/>',
  voice: '<path d="M4 5h16v11h-8l-4.500 4V16H4z"/><path d="M8.500 9h7M8.500 12h4.500"/>',
  orbit: '<ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-20 12 12)"/><circle cx="12" cy="12" r="2.200"/>',
  label: '<path d="M4 5h9l7 7-7 7H4z"/><circle cx="8.500" cy="12" r="1.200"/>',
  effects: '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M6.500 6.500l2 2M15.500 15.500l2 2M17.500 6.500l-2 2M8.500 15.500l-2 2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700"/><path d="M12 16.800v.1"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  next: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
  play: '<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>',
  pause: '<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M6 12h12M12 6v12"/>',
  calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="2.500"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',
  system: '<circle cx="12" cy="12" r="2.500"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="9.500" stroke-dasharray="3 2.500"/>',
  target: '<circle cx="12" cy="12" r="4"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
  mission: '<path d="M5 21V4M5 4.500h11.500L14 8.500l2.500 4H5"/>',
  badge: '<circle cx="12" cy="9.500" r="6"/><path d="m8.500 14.500-1.500 6.500 5-2.500 5 2.500-1.500-6.500"/><path d="m9.800 9.700 1.600 1.600 3-3.200"/>',
  star: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>',
  hint: '<path d="M9 17.500h6M10 20.500h4"/><path d="M12 3.500a6 6 0 0 0-3.500 10.900V17h7v-2.600A6 6 0 0 0 12 3.500z"/>',
  weight: '<path d="M5 20 7 9h10l2 11z"/><circle cx="12" cy="6" r="2.500"/>',
  retry: '<path d="M19.500 12a7.500 7.500 0 1 1-2.200-5.300L19.500 9"/><path d="M19.500 4v5h-5"/>',
  lock: '<rect x="5.500" y="10.500" width="13" height="10" rx="2.500"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
  touch: '<path d="M9 12V5.500a1.700 1.700 0 0 1 3.400 0V11l5 1.200c1 .3 1.600 1.200 1.500 2.200L18 21h-7.500L6 15.500c-.8-1 .6-2.500 1.700-1.700z"/>',
  rotate: '<path d="M4 12a8 8 0 0 1 14-5.300L20 9M20 12a8 8 0 0 1-14 5.300L4 15"/><path d="M20 4.500V9h-4.500M4 19.500V15h4.500"/>',
  zoom: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5M10.500 8v5M8 10.500h5"/>',
  keyboard: '<rect x="3" y="6.500" width="18" height="11" rx="2.500"/><path d="M7 10.500h.1M11 10.500h.1M15 10.500h.1M8.500 14h7"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>',
};

export function icon(name) {
  return (
    `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ` +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${PATHS[name]}</svg>`
  );
}

/** HTML에 적어 둔 data-icon 자리에 아이콘을 채운다. */
export function hydrateIcons(root) {
  for (const holder of root.querySelectorAll("[data-icon]")) {
    holder.innerHTML = icon(holder.dataset.icon);
  }
}
