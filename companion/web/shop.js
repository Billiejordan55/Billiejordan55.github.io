// What the store shows. Rooms are real and free. Everything else is a sample until outfits and payments exist.
export const ROOMS = {
  dawn: { name: 'First light', wall: [1, 1, 1], rim: null, art: ['#5e7578', '#a9c0c0'] },
  ember: { name: 'Ember', wall: [1.35, 0.74, 0.5], rim: '#ff9a55', art: ['#6b3b27', '#d99567'] },
  rose: { name: 'Rose dusk', wall: [1.25, 0.66, 0.84], rim: '#ff9fb4', art: ['#643848', '#cf8ba1'] },
  city: { name: 'City rain', wall: [0.52, 0.62, 1.5], rim: '#ff5fa8', art: ['#26346b', '#7486dd'] },
};
const roomArt = ([dark, light]) => `<svg viewBox="0 0 100 100"><defs><radialGradient id="g${dark.slice(1)}" cx=".32" cy=".4" r=".6"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs><path fill="url(#g${dark.slice(1)})" d="M0 0h100v100H0z"/><path fill="#0c1316" opacity=".35" d="M54 0h2v78h-2zM84 0h2v78h-2z"/><path fill="#0c1316" opacity=".75" d="M0 78h100v22H0z"/></svg>`;

const art = body => `<svg viewBox="0 0 100 100">${body}</svg>`, hanger = '<path fill="none" stroke="#8d9a9c" stroke-width="1.6" d="M50 19v-3c3-1 4-3 4-5a4 4 0 0 0-8 0M50 19 27 31M50 19l23 12"/>';
const top = (c, dark, more = '', hem = 86) => art(`${hanger}<path fill="${dark}" d="M34 26 18 36 10 72l11 3 9-27zM66 26l16 10 8 36-11 3-9-27z"/><path fill="${c}" d="M34 26c5 6 27 6 32 0l8 8-3 ${hem - 34}H29l-3-${hem - 34}z"/>${more}`);
const swirl = '<g fill="none" stroke="#dcb970" stroke-width="1.3"><path d="M36 48c0-6 9-6 9 0s-7 5-6 1M64 58c0-6-9-6-9 0s7 5 6 1M37 74c0-6 9-6 9 0s-7 5-6 1"/><path d="M50 32v54"/></g><g fill="#b3262e"><circle cx="60" cy="43" r="4.5"/><circle cx="40" cy="62" r="4"/><circle cx="61" cy="75" r="4"/></g><path fill="#101a1d" d="M41 28v-7l9 5 9-5v7c-5 4-13 4-18 0z"/>';
// A head from behind, so only the hair matters.
const head = hair => art(`<path fill="#33454c" d="M22 100c2-18 14-22 28-22s26 4 28 22z"/><path fill="#c69a80" d="M43 60h14v20c-4 4-10 4-14 0z"/>${hair}`);
const shine = '<path fill="none" stroke="#8a5d43" stroke-width="2" stroke-linecap="round" d="M37 38c4-8 10-11 17-11"/>';

export const SHELVES = [
  { title: 'Outfits', items: [
    { name: 'Gold brocade', price: 'Wearing now', on: true, art: top('#172226', '#0a1012', swirl), about: 'Her high-collared jacket in black, gold and red.' },
    { name: 'Red slip dress', price: '$8', art: art(`${hanger}<path fill="none" stroke="#8f1f27" stroke-width="2" d="M40 24v14M60 24v14"/><path fill="#a82832" d="M38 37c5 5 8 4 12 1 4 3 7 4 12-1l3 18 9 37c-14 5-34 5-48 0l9-37z"/><path fill="#7d1a22" d="M50 38c4 3 7 4 12-1l3 18 9 37c-5 2-10 3-15 3.500C58 76 57 56 50 38z"/>`), about: 'Bias-cut satin that falls below the knee.' },
    { name: 'Wool coat', price: '$12', art: top('#8a7a68', '#66594b', '<path fill="#a39280" d="M41 28 50 54l9-26-9 4z"/><path stroke="#5a4e41" stroke-width="1.5" d="M50 54v41"/><g fill="#40372e"><circle cx="55" cy="62" r="1.8"/><circle cx="55" cy="73" r="1.8"/></g>', 95), about: 'Heavy, warm and a size too big, for walks in bad weather.' },
    { name: 'Soft knit', price: '$5', art: top('#d8cdbd', '#b4a896', '<g stroke="#b9ad9b" stroke-width="1.2"><path d="M36 34v46M43 34v46M50 34v46M57 34v46M64 34v46"/></g><path fill="#b4a896" d="M28 78h44l-.5 6h-43zM42 27c4 4 12 4 16 0l1 4c-5 4-13 4-18 0z"/>', 84), about: 'An oversized jumper for staying in.' },
  ] },
  { title: 'Hair', items: [
    { name: 'Loosely tied', price: 'Wearing now', on: true, art: head(`<path fill="#4a2d20" d="M31 48c-2-20 7-28 19-28s21 8 19 28c-1 11-8 20-19 20s-18-9-19-20z"/><circle cx="50" cy="44" r="10" fill="#5e3a29"/><path fill="none" stroke="#4a2d20" stroke-width="1.5" d="M33 56c-3 8-2 14-4 20M67 56c3 8 1 14 4 21"/>${shine}`), about: 'Tied up in a hurry, with a few strands left out.' },
    { name: 'Blunt bob', price: '$4', art: head(`<path fill="#1f1a1c" d="M29 68c-3-32 4-48 21-48s24 16 21 48c-13 3-29 3-42 0z"/><path fill="none" stroke="#5b5157" stroke-width="2" stroke-linecap="round" d="M37 38c4-8 10-11 17-11"/>`), about: 'Cut straight at the jaw.' },
    { name: 'Long waves', price: '$6', art: head(`<path fill="#6b412b" d="M30 46c-2-18 7-26 20-26s22 8 20 26c0 10 6 14 3 24s4 14-1 22c-14 4-30 4-44 0-5-8 2-12-1-22s3-14 3-24z"/>${shine}<path fill="none" stroke="#543120" stroke-width="1.8" d="M42 50c-3 12 4 20 0 38M57 50c3 12-4 20 1 38"/>`), about: 'Left down, a little past the shoulders.' },
    { name: 'High ponytail', price: '$4', art: head(`<path fill="#33231d" d="M31 46c-2-18 7-26 19-26s21 8 19 26c-1 12-8 19-19 19s-18-7-19-19z"/><path fill="#4d352b" d="M50 24c9 0 12 8 11 20-1 16 3 26-6 42-8-6-13-22-13-38 0-14 1-24 8-24z"/><path stroke="#b3262e" stroke-width="5" stroke-linecap="round" d="M44 27h12"/>`), about: 'Pulled up out of the way, tied with a red band.' },
  ] },
  { title: 'Little things', items: [
    { name: 'Gold drops', price: '$3', art: art('<g fill="none" stroke="#dcb970" stroke-width="2"><path d="M34 34c0-8 8-8 8 0v8M60 34c0-8 8-8 8 0v8"/></g><path fill="#dcb970" d="M42 42c8 12 8 24 0 26-8-2-8-14 0-26zM68 42c8 12 8 24 0 26-8-2-8-14 0-26z"/><path fill="#a9863f" d="M42 42c8 12 8 24 0 26zM68 42c8 12 8 24 0 26z"/>'), about: 'Drop earrings that catch the light when she turns.' },
    { name: 'Round glasses', price: '$3', art: art('<g fill="#9fb8bc33" stroke="#d9d4c8" stroke-width="2.5"><circle cx="31" cy="52" r="15"/><circle cx="69" cy="52" r="15"/><path fill="none" d="M46 50c2-3 6-3 8 0M16 50l-8-6M84 50l8-6"/></g><path stroke="#fff" stroke-width="2" opacity=".5" d="m23 53 8-9M61 53l8-9"/>'), about: 'Thin metal frames, for reading and for arguing.' },
    { name: 'Paper lantern', price: '$4', art: art('<path stroke="#8d9a9c" stroke-width="1.5" d="M50 0v22"/><ellipse cx="50" cy="50" rx="40" ry="42" fill="#b3262e" opacity=".18"/><ellipse cx="50" cy="50" rx="25" ry="28" fill="#c8353d"/><ellipse cx="50" cy="50" rx="13" ry="28" fill="#e2604f"/><path fill="#dcb970" d="M40 21h20v4H40zM40 75h20v4H40z"/><path stroke="#dcb970" stroke-width="1.5" d="M46 79v11M50 79v14M54 79v11"/>'), about: 'A warm light to hang in her room.' },
    { name: 'Silk scarf', price: '$3', art: art('<path fill="#8f1f27" d="M55 48c10 10 8 26 14 40l-13 4c-6-14-6-28-9-42z"/><path fill="#b3262e" d="M47 50c2 14-6 26-8 40l-13-3c4-14 6-28 12-38z"/><path fill="#c8353d" d="M20 32c14 12 46 12 60 0 2 14-12 24-30 24S18 46 20 32z"/><path fill="none" stroke="#dcb970" stroke-width="1.5" d="M23 40c14 11 40 11 54 0M27 83l13 3M57 88l11-3"/>'), about: 'Red silk with a gold edge.' },
  ] },
];

export const PLANS = [
  { name: 'What you have now', price: 'Free', points: ['Chat and voice', 'Memories', 'Every move and room'] },
  { name: 'Mira Plus', price: 'Sample price: $9 a month', points: ['Hands-free voice chats', 'Outfits and hair included', 'Longer memory'] },
];

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const picture = html => el('span', { className: 'art', innerHTML: html }); // only ever the drawings above
export function buildStore(root, { onRoom, onItem }) {
  const shelf = (title, ...tiles) => root.append(el('h2', { textContent: title }), el('div', { className: 'shelf' }, ...tiles));
  const tile = (html, name, small, onclick) => el('button', { type: 'button', onclick }, picture(html), name, el('small', { textContent: small }));
  const rooms = Object.entries(ROOMS).map(([id, r]) => { const b = tile(roomArt(r.art), r.name, 'Free', () => onRoom(id)); b.dataset.room = id; return b; });
  shelf('Rooms', ...rooms);
  for (const s of SHELVES) shelf(s.title, ...s.items.map(i => { const b = tile(i.art, i.name, i.price, () => onItem(i, picture(i.art))); if (i.on) b.setAttribute('aria-pressed', true); return b; }));
  root.append(el('h2', { textContent: 'Membership' }), el('div', { className: 'plans' }, ...PLANS.map(p => el('div', {}, el('h3', { textContent: p.name }), el('p', { textContent: p.price }), el('ul', {}, ...p.points.map(t => el('li', { textContent: t })))))));
  return current => rooms.forEach(b => { const on = b.dataset.room === current; b.setAttribute('aria-pressed', on); b.querySelector('small').textContent = on ? 'In use' : 'Free'; });
}

// Repaints the room that look.js built: the wall behind her and the light on her edges.
export function paintRoom(scene, id) {
  const room = ROOMS[id] ?? ROOMS.dawn;
  scene.traverse(o => {
    if (o.isMesh && o.geometry.type === 'CylinderGeometry' && o.material.isMeshBasicMaterial) o.material.color.setRGB(...room.wall);
    if (o.isSpotLight && o.position.z < 0) { o.userData.first ??= o.color.clone(); if (room.rim) o.color.set(room.rim); else o.color.copy(o.userData.first); }
  });
}
